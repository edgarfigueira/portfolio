/**
 * Multi-source Cyclone, Hurricane & Atlantic Storm Data Loader (Live & Historical).
 * Live sources:
 * 1. NASA EONET v3 Severe Storms (open events with multi-node track geometry & wind knots)
 * 2. NOAA NHC ArcGIS Active Tropical Cyclones + NOAA NWS Hurricane/Tropical Storm Alerts
 * 3. Open-Meteo Atlantic / Macaronesia Synoptic Watch (Flores, Ponta Delgada, Funchal, Lisboa)
 *
 * Historical sources:
 * 1. Curated NOAA IBTrACS global & Macaronesia/Azores/Madeira/Portugal archive (catalog.js)
 * 2. NASA EONET v3 Closed Severe Storms (recent global storm archive merged & deduplicated)
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";
import { HISTORICAL_CYCLONES } from "./catalog.js";
import {
  classifyCyclone,
  computeTrackAce,
  estimatePressureFromWindKt,
  kmhToKt
} from "./physics.js";

const EONET_OPEN_URL =
  "https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=open&limit=60";
const EONET_CLOSED_URL =
  "https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=closed&limit=60";
const NHC_ACTIVE_URL =
  "https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather_summary/MapServer/2/query?where=1%3D1&outFields=*&f=geojson";
const NWS_CYCLONE_ALERTS_URL =
  "https://api.weather.gov/alerts/active?event=Hurricane%20Warning,Hurricane%20Watch,Tropical%20Storm%20Warning,Tropical%20Storm%20Watch,Typhoon%20Warning,Typhoon%20Watch,Extreme%20Wind%20Warning";
const OPEN_METEO_ATLANTIC_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=39.455,37.741,32.647,38.78&longitude=-31.131,-25.697,-16.891,-9.498&current=pressure_msl,wind_speed_10m,wind_gusts_10m&wind_speed_unit=kn";

const ATLANTIC_WATCH_SITES = [
  { id: "flores", name: "Flores · Açores (IPMA)", lat: 39.455, lon: -31.131 },
  { id: "pdl", name: "Ponta Delgada · São Miguel (IPMA)", lat: 37.741, lon: -25.697 },
  { id: "funchal", name: "Funchal · Madeira (IPMA)", lat: 32.647, lon: -16.891 },
  { id: "lisboa", name: "Lisboa · Cabo da Roca (IPMA)", lat: 38.78, lon: -9.498 }
];

async function fetchJsonWithTimeout(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: "application/geo+json, application/json" }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    window.clearTimeout(timer);
  }
}

export function inferOceanBasin(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "NATL";
  if (lat >= 25 && lat <= 52 && lon >= -38 && lon <= -4) return "MACARONESIA";
  if (lat >= 0 && lon >= -100 && lon <= 0) return "NATL";
  if (lat >= 0 && lon < -100) return "EPAC";
  if (lat >= 0 && lon >= 100) return "WPAC";
  return "IO_SH";
}

function toKnots(val, unit = "kts") {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = String(unit || "kts").toLowerCase();
  if (u.includes("km")) return Math.round(kmhToKt(n));
  if (u.includes("mph")) return Math.round(n * 0.868976);
  if (u.includes("m/s") || u.includes("ms")) return Math.round(n * 1.94384);
  return Math.round(n);
}

function centroidFromGeoJson(geom) {
  if (!geom || !geom.coordinates) return null;
  if (geom.type === "Point") {
    const [lon, lat] = geom.coordinates;
    return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
  }
  const coords = [];
  const walk = (arr) => {
    if (!Array.isArray(arr)) return;
    if (typeof arr[0] === "number" && typeof arr[1] === "number") coords.push(arr);
    else for (const child of arr) walk(child);
  };
  walk(geom.coordinates);
  if (!coords.length) return null;
  let sumLat = 0;
  let sumLon = 0;
  for (const [lon, lat] of coords) {
    sumLat += lat;
    sumLon += lon;
  }
  return [sumLat / coords.length, sumLon / coords.length];
}

function parseEonetStorm(ev, isHistorical = false) {
  const geomList = Array.isArray(ev?.geometry) ? ev.geometry : [];
  const points = geomList
    .filter((g) => g?.type === "Point" && Array.isArray(g.coordinates) && g.coordinates.length >= 2)
    .map((g) => {
      const [lon, lat] = g.coordinates;
      const windKt = toKnots(g.magnitudeValue, g.magnitudeUnit) ?? 40;
      const pres = estimatePressureFromWindKt(windKt);
      const ts = g.date ? Date.parse(g.date) : Date.now();
      const iso = g.date ? String(g.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
      return { lat: Number(lat), lon: Number(lon), windKt, pres, ts, iso };
    })
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .sort((a, b) => a.ts - b.ts);

  if (!points.length) return null;

  const latest = points[points.length - 1];
  const first = points[0];
  let maxWindKt = 35;
  let minPressureHpa = 1004;
  for (const p of points) {
    if (p.windKt > maxWindKt) maxWindKt = p.windKt;
    if (p.pres < minPressureHpa) minPressureHpa = p.pres;
  }
  const title = String(ev.title || "Severe Storm").trim();
  const isEx = /post-tropical|extratropical|subtropical|remnant|depression/i.test(title);
  const track = points.map((p) => [p.lat, p.lon, p.windKt, p.pres, p.iso]);
  const category = classifyCyclone(maxWindKt, isEx && maxWindKt < 64);
  const ace = computeTrackAce(track);
  const year = new Date(latest.ts || Date.now()).getUTCFullYear();
  const basin = inferOceanBasin(latest.lat, latest.lon);
  const srcUrl = ev.sources?.[0]?.url || ev.link || "https://eonet.gsfc.nasa.gov/";

  return {
    id: `eonet-${ev.id}`,
    name: title,
    basin,
    year,
    season: first.iso === latest.iso ? latest.iso : `${first.iso} → ${latest.iso}`,
    maxWindKt,
    minPressureHpa,
    category,
    ace,
    lat: latest.lat,
    lon: latest.lon,
    time: latest.ts,
    source: "eonet",
    sourceLabel: "NASA EONET",
    isHistorical,
    url: srcUrl,
    altUrl: "https://www.nhc.noaa.gov/",
    track
  };
}

function parseNhcFeature(f) {
  const p = f?.properties || {};
  const center = centroidFromGeoJson(f?.geometry);
  if (!center) return null;
  const windKt =
    Number(p.MAXWIND) ||
    Number(p.INTENSITY) ||
    Number(p.max_wind) ||
    toKnots(p.MAXWIND_MPH, "mph") ||
    45;
  const pres =
    Number(p.MSLP) ||
    Number(p.MINPRES) ||
    Number(p.pressure) ||
    estimatePressureFromWindKt(windKt);
  const stormName =
    String(p.STORMNAME || p.NAME || p.STORMID || "NHC Tropical System").trim();
  const stormType = String(p.STORMTYPE || p.TYPE || "").trim();
  const isEx = /EX|PT|LO|DB|SD|SS|TD/i.test(stormType) && windKt < 64;
  const category = classifyCyclone(windKt, isEx);
  const iso = new Date().toISOString().slice(0, 10);

  return {
    id: `nhc-${p.STORMID || p.ID || f.id || `${center[0].toFixed(1)}-${center[1].toFixed(1)}`}`,
    name: stormType ? `${stormType} ${stormName}` : stormName,
    basin: inferOceanBasin(center[0], center[1]),
    year: new Date().getUTCFullYear(),
    season: iso,
    maxWindKt: Math.round(windKt),
    minPressureHpa: Math.round(pres),
    category,
    ace: +((windKt * windKt) / 10000).toFixed(1),
    lat: center[0],
    lon: center[1],
    time: Date.now(),
    source: "nhc",
    sourceLabel: "NOAA NHC",
    url: p.ADVISORY_URL || "https://www.nhc.noaa.gov/",
    altUrl: "https://www.nhc.noaa.gov/",
    track: [[center[0], center[1], Math.round(windKt), Math.round(pres), iso]]
  };
}

function parseNwsAlertFeature(f) {
  const p = f?.properties || {};
  const center = centroidFromGeoJson(f?.geometry);
  if (!center) return null;
  const evName = String(p.event || "Tropical Alert");
  const low = evName.toLowerCase();
  let windKt = 45;
  if (low.includes("hurricane") || low.includes("typhoon")) windKt = low.includes("warning") ? 75 : 65;
  else if (low.includes("extreme wind")) windKt = 100;
  else if (low.includes("tropical storm")) windKt = 48;
  const pres = estimatePressureFromWindKt(windKt);
  const ts = p.sent ? Date.parse(p.sent) : Date.now();
  const iso = new Date(ts).toISOString().slice(0, 10);

  return {
    id: `nws-${f.id || p.id || `${center[0].toFixed(2)}-${center[1].toFixed(2)}`}`,
    name: p.headline || evName,
    basin: inferOceanBasin(center[0], center[1]),
    year: new Date(ts).getUTCFullYear(),
    season: iso,
    maxWindKt: windKt,
    minPressureHpa: pres,
    category: classifyCyclone(windKt, false),
    ace: +((windKt * windKt) / 10000).toFixed(1),
    lat: center[0],
    lon: center[1],
    time: ts,
    source: "nhc",
    sourceLabel: "NOAA NWS",
    url: p["@id"] || "https://www.nhc.noaa.gov/",
    altUrl: "https://www.nhc.noaa.gov/",
    track: [[center[0], center[1], windKt, pres, iso]]
  };
}

export async function fetchLiveCyclones() {
  const items = [];
  const stationReadings = {};
  let eonetCount = 0;
  let nhcCount = 0;
  let atlanticCount = 0;
  let partialWarning = false;

  const [eonetRes, nhcRes, nwsRes, meteoRes] = await Promise.allSettled([
    fetchJsonWithTimeout(EONET_OPEN_URL, 10000),
    fetchJsonWithTimeout(NHC_ACTIVE_URL, 9000),
    fetchJsonWithTimeout(NWS_CYCLONE_ALERTS_URL, 9000),
    fetchJsonWithTimeout(OPEN_METEO_ATLANTIC_URL, 9000)
  ]);

  if (eonetRes.status === "fulfilled" && Array.isArray(eonetRes.value?.events)) {
    for (const ev of eonetRes.value.events) {
      const parsed = parseEonetStorm(ev, false);
      if (!parsed) continue;
      eonetCount++;
      items.push(parsed);
    }
  } else {
    partialWarning = true;
  }

  if (nhcRes.status === "fulfilled" && Array.isArray(nhcRes.value?.features)) {
    for (const f of nhcRes.value.features) {
      const parsed = parseNhcFeature(f);
      if (!parsed) continue;
      const dup = items.some((ex) => haversineKm(ex.lat, ex.lon, parsed.lat, parsed.lon) < 120);
      if (dup) continue;
      nhcCount++;
      items.push(parsed);
    }
  }

  if (nwsRes.status === "fulfilled" && Array.isArray(nwsRes.value?.features)) {
    for (const f of nwsRes.value.features) {
      const parsed = parseNwsAlertFeature(f);
      if (!parsed) continue;
      const dup = items.some((ex) => haversineKm(ex.lat, ex.lon, parsed.lat, parsed.lon) < 120);
      if (dup) continue;
      nhcCount++;
      items.push(parsed);
    }
  } else if (nhcRes.status !== "fulfilled") {
    partialWarning = true;
  }

  if (meteoRes.status === "fulfilled") {
    const arr = Array.isArray(meteoRes.value) ? meteoRes.value : [meteoRes.value];
    const iso = new Date().toISOString().slice(0, 10);
    arr.forEach((row, idx) => {
      const site = ATLANTIC_WATCH_SITES[idx];
      const cur = row?.current;
      if (!site || !cur) return;
      const windKt = Number(cur.wind_speed_10m);
      const gustsKt = Number(cur.wind_gusts_10m);
      const pres = Number(cur.pressure_msl);
      stationReadings[site.id] = {
        windKt: Number.isFinite(windKt) ? Math.round(windKt) : null,
        gustsKt: Number.isFinite(gustsKt) ? Math.round(gustsKt) : null,
        pressureHpa: Number.isFinite(pres) ? Math.round(pres) : null
      };
      // Surface active gale / storm depression anomaly across Azores, Madeira or Mainland Portugal
      if (
        (Number.isFinite(windKt) && windKt >= 30) ||
        (Number.isFinite(gustsKt) && gustsKt >= 42) ||
        (Number.isFinite(pres) && pres <= 995)
      ) {
        const effWind = Math.max(Math.round(windKt || 30), Math.round((gustsKt || 35) * 0.78));
        const effPres = Number.isFinite(pres) ? Math.round(pres) : estimatePressureFromWindKt(effWind);
        atlanticCount++;
        items.push({
          id: `atlantic-${site.id}-${iso}`,
          name: `${site.name}`,
          basin: "MACARONESIA",
          year: new Date().getUTCFullYear(),
          season: iso,
          maxWindKt: effWind,
          minPressureHpa: effPres,
          category: classifyCyclone(effWind, effWind < 64),
          ace: +((effWind * effWind) / 10000).toFixed(1),
          lat: site.lat,
          lon: site.lon,
          time: Date.now(),
          source: "atlantic",
          sourceLabel: "IPMA · Open-Meteo",
          gustsKt: Number.isFinite(gustsKt) ? Math.round(gustsKt) : null,
          url: "https://www.ipma.pt/pt/otempo/prev-sam/",
          altUrl: "https://www.nhc.noaa.gov/",
          track: [[site.lat, site.lon, effWind, effPres, iso]]
        });
      }
    });
  } else {
    partialWarning = true;
  }

  items.sort((a, b) => (b.maxWindKt || 0) - (a.maxWindKt || 0) || (b.time || 0) - (a.time || 0));

  return {
    items,
    stationReadings,
    partialWarning,
    stats: {
      eonetCount,
      nhcCount,
      atlanticCount,
      total: items.length
    }
  };
}

export async function fetchHistoricalCyclones() {
  const merged = HISTORICAL_CYCLONES.map((it) => ({
    ...it,
    isHistorical: true,
    time: it.year ? Date.UTC(it.year, 8, 15) : null,
    altUrl: "https://www.ncei.noaa.gov/products/international-best-track-archive"
  }));
  let eonetClosedCount = 0;

  try {
    const data = await fetchJsonWithTimeout(EONET_CLOSED_URL, 10000);
    const list = Array.isArray(data?.events) ? data.events : [];
    for (const ev of list) {
      const parsed = parseEonetStorm(ev, true);
      if (!parsed) continue;
      const dup = merged.some(
        (ex) =>
          Math.abs((ex.year || 0) - (parsed.year || 0)) <= 0 &&
          haversineKm(ex.lat, ex.lon, parsed.lat, parsed.lon) < 180
      );
      if (dup) continue;
      eonetClosedCount++;
      merged.push(parsed);
    }
  } catch {
    /* keep curated NOAA IBTrACS baseline cleanly */
  }

  merged.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.maxWindKt ?? 0) - (a.maxWindKt ?? 0));

  return {
    items: merged,
    stats: {
      total: merged.length,
      ibtracsCount: HISTORICAL_CYCLONES.length,
      eonetClosedCount
    }
  };
}
