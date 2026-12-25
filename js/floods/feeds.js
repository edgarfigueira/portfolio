/**
 * Multi-source Global Flood Data Loader (Live & Historical).
 * Live sources:
 * 1. NASA EONET v3 Open Floods (`category=floods&status=open`)
 * 2. Copernicus EMS Rapid Mapping API + GDACS Flood Alerts GeoJSON
 * 3. GloFAS v4 Live River Discharge Anomaly Alerts (`flood-api.open-meteo.com/v1/flood`)
 *
 * Historical sources:
 * 1. Curated Copernicus EMS / GloFAS / Iberian Historical Flood Archive (`catalog.js`)
 * 2. NASA EONET v3 Closed Floods (`category=floods&status=closed`, merged & deduplicated)
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";
import { HISTORICAL_FLOODS } from "./catalog.js";
import { fetchGlofasLive } from "./glofas.js";
import { classifyFloodSeverity } from "./physics.js";

const EONET_OPEN_URL =
  "https://eonet.gsfc.nasa.gov/api/v3/events?category=floods&status=open&limit=60";
const EONET_CLOSED_URL =
  "https://eonet.gsfc.nasa.gov/api/v3/events?category=floods&status=closed&limit=60";
const COPERNICUS_EMS_URL =
  "https://mapping.emergency.copernicus.eu/activations/api/activations/?category=flood&limit=30";
const GDACS_FLOODS_URL =
  "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=FL&alertlevel=Green;Orange;Red";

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

export function inferHydroRegion(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "EUROPE";
  if (lat >= 31.5 && lat <= 44.5 && lon >= -33 && lon <= 4.5) return "IBERIA_PT";
  if (lat >= 35 && lat <= 72 && lon > -15 && lon <= 45) return "EUROPE";
  if (lon < -30) return "AMERICAS";
  if (lon >= 55) return "ASIA_PAC";
  return "AFRICA_ME";
}

function centroidFromGeoJson(geom) {
  if (!geom || !geom.coordinates) return null;
  if (geom.type === "Point") {
    const [lon, lat] = geom.coordinates;
    return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
  }
  const pts = [];
  const walk = (arr) => {
    if (!Array.isArray(arr)) return;
    if (typeof arr[0] === "number" && typeof arr[1] === "number") pts.push(arr);
    else for (const child of arr) walk(child);
  };
  walk(geom.coordinates);
  if (!pts.length) return null;
  let sLat = 0;
  let sLon = 0;
  for (const [lon, lat] of pts) {
    sLat += lat;
    sLon += lon;
  }
  return [sLat / pts.length, sLon / pts.length];
}

function inferCauseFromTitle(title = "") {
  const s = String(title).toLowerCase();
  if (/dam|levee|glof|glacial|burst|barrag/i.test(s)) return "dam_glof";
  if (/surge|coastal|tide|tidal|costeir/i.test(s)) return "coastal";
  if (/flash|torrent|mudslide|debris|dana|aluvi/i.test(s)) return "flash";
  return "fluvial";
}

function parseEonetFlood(ev, isHistorical = false) {
  const geomList = Array.isArray(ev?.geometry) ? ev.geometry : [];
  let center = null;
  let latestTs = Date.now();
  let dateIso = new Date().toISOString().slice(0, 10);

  for (const g of geomList) {
    const c = centroidFromGeoJson(g);
    if (c) {
      center = c;
      if (g.date) {
        latestTs = Date.parse(g.date) || latestTs;
        dateIso = String(g.date).slice(0, 10);
      }
    }
  }
  if (!center) return null;

  const title = String(ev.title || "Flood Event").trim();
  const cause = inferCauseFromTitle(title);
  const srcUrl = ev.sources?.[0]?.url || ev.link || "https://eonet.gsfc.nasa.gov/";
  const emsrMatch = /EMSR\d{3,4}/i.exec(`${title} ${srcUrl}`);
  const emsrCode = emsrMatch ? emsrMatch[0].toUpperCase() : null;

  return {
    id: `eonet-${ev.id}`,
    name: title,
    region: inferHydroRegion(center[0], center[1]),
    basin: emsrCode || "NASA EONET",
    year: new Date(latestTs).getUTCFullYear(),
    dateIso,
    cause,
    severity: emsrCode ? "WARNING" : "WATCH",
    returnPeriodYr: emsrCode ? 20 : 5,
    peakDischargeM3s: null,
    rainfallMm: null,
    inundatedAreaKm2: null,
    lat: center[0],
    lon: center[1],
    time: latestTs,
    emsrCode,
    source: "eonet",
    sourceLabel: "NASA EONET",
    isHistorical,
    url: srcUrl,
    altUrl: "https://mapping.emergency.copernicus.eu/"
  };
}

function parseCopernicusActivation(row) {
  const lat = Number(row?.lat ?? row?.latitude ?? row?.centroid?.coordinates?.[1]);
  const lon = Number(row?.lon ?? row?.longitude ?? row?.centroid?.coordinates?.[0]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const code = String(row.code || row.activation_code || "").toUpperCase();
  const title = String(row.name || row.title || `Copernicus EMS ${code}`).trim();
  const iso = String(row.activationTime || row.activation_time || new Date().toISOString()).slice(0, 10);
  const ts = Date.parse(iso) || Date.now();
  return {
    id: `ems-${code || `${lat.toFixed(2)}-${lon.toFixed(2)}`}`,
    name: code ? `${title} (${code})` : title,
    region: inferHydroRegion(lat, lon),
    basin: code || "Copernicus EMS",
    year: new Date(ts).getUTCFullYear(),
    dateIso: iso,
    cause: inferCauseFromTitle(title),
    severity: "WARNING",
    returnPeriodYr: 20,
    peakDischargeM3s: null,
    rainfallMm: null,
    inundatedAreaKm2: null,
    lat,
    lon,
    time: ts,
    emsrCode: code || null,
    source: "copernicus",
    sourceLabel: code ? `Copernicus ${code}` : "Copernicus EMS",
    url: code
      ? `https://mapping.emergency.copernicus.eu/activations/${code}/`
      : "https://mapping.emergency.copernicus.eu/",
    altUrl: "https://www.globalfloods.eu/"
  };
}

function parseGdacsFloodFeature(f) {
  const p = f?.properties || {};
  const center = centroidFromGeoJson(f?.geometry);
  if (!center) return null;
  const iso = String(p.fromdate || p.datemodified || new Date().toISOString()).slice(0, 10);
  const ts = Date.parse(p.fromdate || p.datemodified) || Date.now();
  const sev = classifyFloodSeverity({ alertLevel: p.alertlevel });
  const title = String(p.name || p.eventname || `Flood · ${p.country || "Global"}`).trim();
  return {
    id: `gdacs-${p.eventid || f.id || `${center[0].toFixed(2)}-${center[1].toFixed(2)}`}`,
    name: title,
    region: inferHydroRegion(center[0], center[1]),
    basin: p.country || "GDACS",
    year: new Date(ts).getUTCFullYear(),
    dateIso: iso,
    cause: inferCauseFromTitle(title),
    severity: sev,
    returnPeriodYr: sev === "WARNING" ? 20 : sev === "WATCH" ? 10 : 5,
    peakDischargeM3s: null,
    rainfallMm: null,
    inundatedAreaKm2: null,
    lat: center[0],
    lon: center[1],
    time: ts,
    emsrCode: null,
    source: "copernicus",
    sourceLabel: "GDACS · EMS",
    url: p.url?.report || "https://www.gdacs.org/",
    altUrl: "https://mapping.emergency.copernicus.eu/"
  };
}

export async function fetchLiveFloods({ forceGlofas = false } = {}) {
  const items = [];
  let eonetCount = 0;
  let copernicusCount = 0;
  let glofasCount = 0;
  let partialWarning = false;
  let glofasData = null;

  const [eonetRes, emsRes, gdacsRes, glofasRes] = await Promise.allSettled([
    fetchJsonWithTimeout(EONET_OPEN_URL, 10000),
    fetchJsonWithTimeout(COPERNICUS_EMS_URL, 9000),
    fetchJsonWithTimeout(GDACS_FLOODS_URL, 9000),
    fetchGlofasLive({ force: forceGlofas })
  ]);

  if (eonetRes.status === "fulfilled" && Array.isArray(eonetRes.value?.events)) {
    for (const ev of eonetRes.value.events) {
      const parsed = parseEonetFlood(ev, false);
      if (!parsed) continue;
      eonetCount++;
      items.push(parsed);
    }
  } else {
    partialWarning = true;
  }

  if (emsRes.status === "fulfilled") {
    const list = Array.isArray(emsRes.value?.results)
      ? emsRes.value.results
      : Array.isArray(emsRes.value)
        ? emsRes.value
        : [];
    for (const row of list) {
      const parsed = parseCopernicusActivation(row);
      if (!parsed) continue;
      const dup = items.some((ex) => haversineKm(ex.lat, ex.lon, parsed.lat, parsed.lon) < 90);
      if (dup) continue;
      copernicusCount++;
      items.push(parsed);
    }
  }

  if (gdacsRes.status === "fulfilled" && Array.isArray(gdacsRes.value?.features)) {
    for (const f of gdacsRes.value.features) {
      const parsed = parseGdacsFloodFeature(f);
      if (!parsed) continue;
      const dup = items.some((ex) => haversineKm(ex.lat, ex.lon, parsed.lat, parsed.lon) < 90);
      if (dup) continue;
      copernicusCount++;
      items.push(parsed);
    }
  } else if (emsRes.status !== "fulfilled") {
    partialWarning = true;
  }

  if (glofasRes.status === "fulfilled" && glofasRes.value) {
    glofasData = glofasRes.value;
    for (const item of glofasData.alertItems || []) {
      const dup = items.some((ex) => haversineKm(ex.lat, ex.lon, item.lat, item.lon) < 60);
      if (dup) continue;
      glofasCount++;
      items.push(item);
    }
  } else {
    partialWarning = true;
  }

  items.sort((a, b) => (b.time || 0) - (a.time || 0));

  return {
    items,
    glofasData,
    partialWarning,
    stats: {
      eonetCount,
      copernicusCount,
      glofasCount,
      total: items.length
    }
  };
}

export async function fetchHistoricalFloods() {
  const merged = HISTORICAL_FLOODS.map((it) => ({
    ...it,
    isHistorical: true,
    time: it.dateIso ? Date.parse(it.dateIso) : Date.UTC(it.year || 2000, 0, 1),
    altUrl: "https://mapping.emergency.copernicus.eu/"
  }));
  let eonetClosedCount = 0;

  try {
    const data = await fetchJsonWithTimeout(EONET_CLOSED_URL, 10000);
    const list = Array.isArray(data?.events) ? data.events : [];
    for (const ev of list) {
      const parsed = parseEonetFlood(ev, true);
      if (!parsed) continue;
      const dup = merged.some(
        (ex) =>
          Math.abs((ex.year || 0) - (parsed.year || 0)) <= 0 &&
          haversineKm(ex.lat, ex.lon, parsed.lat, parsed.lon) < 120
      );
      if (dup) continue;
      eonetClosedCount++;
      merged.push(parsed);
    }
  } catch {
    /* keep curated Copernicus/Iberian baseline cleanly */
  }

  merged.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.peakDischargeM3s ?? 0) - (a.peakDischargeM3s ?? 0));

  return {
    items: merged,
    stats: {
      total: merged.length,
      catalogCount: HISTORICAL_FLOODS.length,
      eonetClosedCount
    }
  };
}
