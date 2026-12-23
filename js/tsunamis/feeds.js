/**
 * Multi-source Tsunami Data Loader (Live & Historical).
 * Live sources:
 * 1. NOAA NWS / PTWC / NTWC active tsunami bulletins (api.weather.gov)
 * 2. USGS past-30-day earthquakes with tsunami flag or shallow M >= 6.0
 * 3. Unified 24h seismic feed (IPMA + EMSC + GeoNet) for shallow offshore watch events
 *
 * Historical sources:
 * 1. NOAA NCEI Historical Tsunami Events API (merged with curated baseline)
 * 2. Curated global & North Atlantic / Mediterranean archive (catalog.js)
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";
import { fetchUnifiedSeismicFeed } from "../earthquakes/utils/seismicFeeds.js";
import { HISTORICAL_TSUNAMIS } from "./catalog.js";
import { solovievIntensity } from "./physics.js";

const NOAA_ALERTS_URL =
  "https://api.weather.gov/alerts/active?event=Tsunami%20Warning,Tsunami%20Watch,Tsunami%20Advisory,Tsunami%20Statement";
const USGS_MONTH_URL =
  "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson";
const NCEI_HIST_URL =
  "https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/tsunamis/events?minYear=1900&minMaxWaterHeight=1.0&itemsPerPage=80";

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

function mapNoaaAlertTier(eventName = "") {
  const e = String(eventName).toLowerCase();
  if (e.includes("warning")) return "WARNING";
  if (e.includes("watch")) return "WATCH";
  if (e.includes("advisory")) return "ADVISORY";
  return "STATEMENT";
}

function centroidFromGeoJson(geom) {
  if (!geom || !geom.coordinates) return null;
  if (geom.type === "Point") {
    const [lon, lat] = geom.coordinates;
    return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
  }
  const coords = [];
  const collect = (arr) => {
    if (!Array.isArray(arr)) return;
    if (typeof arr[0] === "number" && typeof arr[1] === "number") {
      coords.push(arr);
    } else {
      for (const item of arr) collect(item);
    }
  };
  collect(geom.coordinates);
  if (!coords.length) return null;
  let sumLat = 0;
  let sumLon = 0;
  for (const [lon, lat] of coords) {
    sumLat += lat;
    sumLon += lon;
  }
  return [sumLat / coords.length, sumLon / coords.length];
}

function normalizeNceiCause(code) {
  switch (Number(code)) {
    case 1:
    case 2:
    case 3:
      return "earthquake";
    case 4:
    case 5:
    case 6:
    case 7:
      return "volcano";
    case 8:
    case 9:
      return "landslide";
    case 10:
      return "meteorological";
    default:
      return "earthquake";
  }
}

export async function fetchLiveTsunamis() {
  const items = [];
  let noaaCount = 0;
  let usgsCount = 0;
  let regionalCount = 0;
  let partialWarning = false;

  const [noaaRes, usgsRes, unifiedRes] = await Promise.allSettled([
    fetchJsonWithTimeout(NOAA_ALERTS_URL, 9000),
    fetchJsonWithTimeout(USGS_MONTH_URL, 11000),
    fetchUnifiedSeismicFeed({ feedKey: "day" })
  ]);

  if (noaaRes.status === "fulfilled" && Array.isArray(noaaRes.value?.features)) {
    for (const f of noaaRes.value.features) {
      const p = f.properties || {};
      const center = centroidFromGeoJson(f.geometry);
      if (!center) continue;
      const tier = mapNoaaAlertTier(p.event);
      noaaCount++;
      items.push({
        id: `noaa-${f.id || p.id || `${center[0]}-${center[1]}`}`,
        name: p.headline || p.event || "NOAA Tsunami Alert",
        country: p.areaDesc || "Ocean Basin",
        region: p.senderName || "NOAA / PTWC / NTWC",
        lat: center[0],
        lon: center[1],
        colorCode: tier,
        cause: "earthquake",
        magnitude: null,
        depthKm: null,
        maxHeightM: null,
        depthM: 4000,
        time: p.sent ? Date.parse(p.sent) : Date.now(),
        description: p.description || p.instruction || "",
        source: "noaa",
        sourceLabel: "NOAA NWS",
        url: p["@id"] || "https://www.tsunami.gov/",
        altUrl: "https://www.tsunami.gov/"
      });
    }
  } else {
    partialWarning = true;
  }

  if (usgsRes.status === "fulfilled" && Array.isArray(usgsRes.value?.features)) {
    for (const f of usgsRes.value.features) {
      const p = f.properties || {};
      const coords = f.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;
      const mag = Number(p.mag);
      const depthKm = Number(coords[2]);
      const flagged = Number(p.tsunami) === 1;
      const shallowMajor =
        Number.isFinite(mag) && mag >= 6.0 && (!Number.isFinite(depthKm) || depthKm <= 70);
      if (!flagged && !shallowMajor) continue;
      const tier = flagged
        ? mag >= 7.8
          ? "WARNING"
          : mag >= 7.0
            ? "WATCH"
            : "ADVISORY"
        : mag >= 7.0
          ? "ADVISORY"
          : "STATEMENT";
      usgsCount++;
      items.push({
        id: `usgs-${f.id}`,
        name: p.place || `M ${mag.toFixed(1)}`,
        country: p.place || "Global",
        region: flagged ? "Tsunami Flag · USGS" : "Shallow M≥6 · USGS",
        lat: coords[1],
        lon: coords[0],
        colorCode: tier,
        cause: "earthquake",
        magnitude: Number.isFinite(mag) ? mag : null,
        depthKm: Number.isFinite(depthKm) ? depthKm : null,
        maxHeightM: null,
        depthM: 4000,
        tsunamiFlag: flagged,
        time: p.time || Date.now(),
        description: flagged
          ? "USGS tsunami flag active (check PTWC/NTWC/NEAMTWS bulletins)."
          : "Shallow major earthquake monitored for potential tsunamigenic displacement.",
        source: "usgs",
        sourceLabel: "USGS",
        url: p.url || "https://www.tsunami.gov/",
        altUrl: "https://www.tsunami.gov/"
      });
    }
  } else {
    partialWarning = true;
  }

  const unifiedFeatures =
    unifiedRes.status === "fulfilled"
      ? unifiedRes.value?.geojson?.features || unifiedRes.value?.features || []
      : [];

  for (const f of unifiedFeatures) {
    const p = f.properties || {};
    const coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const src = String(p.source || p.agency || "").toLowerCase();
    if (src === "usgs") continue;
    const mag = Number(p.mag);
    const depthKm = Number(coords[2]);
    if (!Number.isFinite(mag) || mag < 5.0 || (Number.isFinite(depthKm) && depthKm > 60)) continue;
    const lat = coords[1];
    const lon = coords[0];
    const dup = items.some(
      (ex) =>
        haversineKm(ex.lat, ex.lon, lat, lon) < 35 &&
        Math.abs((ex.time || 0) - (p.time || 0)) < 1800000
    );
    if (dup) continue;
    regionalCount++;
    const label = String(src || "EMSC").toUpperCase();
    items.push({
      id: `reg-${f.id || `${src}-${lat}-${lon}`}`,
      name: p.place || `M ${mag.toFixed(1)}`,
      country: p.place || "Regional",
      region: `${label} · Watch`,
      lat,
      lon,
      colorCode: mag >= 6.5 ? "ADVISORY" : "STATEMENT",
      cause: "earthquake",
      magnitude: mag,
      depthKm: Number.isFinite(depthKm) ? depthKm : null,
      maxHeightM: null,
      depthM: 3200,
      tsunamiFlag: false,
      time: p.time || Date.now(),
      description: `Shallow regional event (${label}) monitored for NEAMTWS/local tsunami risk.`,
      source: "regional",
      sourceLabel: label,
      url: p.url || "https://www.emsc-csem.org/",
      altUrl: "https://www.tsunami.gov/"
    });
  }

  items.sort((a, b) => (b.time || 0) - (a.time || 0));

  return {
    items,
    partialWarning,
    stats: {
      noaaCount,
      usgsCount,
      regionalCount,
      total: items.length
    }
  };
}

export async function fetchHistoricalTsunamis() {
  const merged = HISTORICAL_TSUNAMIS.map((it) => ({
    ...it,
    colorCode: "HISTORICAL",
    time: it.year > 0 ? Date.UTC(it.year, 0, 1) : null,
    altUrl: "https://www.ngdc.noaa.gov/hazard/tsu_db.shtml"
  }));
  let nceiLiveCount = 0;

  try {
    const data = await fetchJsonWithTimeout(NCEI_HIST_URL, 10000);
    const list = Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : [];
    for (const row of list) {
      const lat = Number(row.latitude);
      const lon = Number(row.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const year = Number(row.year);
      const dup = merged.some(
        (ex) => Math.abs((ex.year || 0) - year) <= 0 && haversineKm(ex.lat, ex.lon, lat, lon) < 120
      );
      if (dup) continue;
      const h = Number(row.maxWaterHeight);
      const maxHeightM = Number.isFinite(h) && h > 0 ? h : null;
      nceiLiveCount++;
      merged.push({
        id: `ncei-${row.id || `${year}-${lat.toFixed(2)}-${lon.toFixed(2)}`}`,
        name: row.locationName || row.country || `Tsunami ${year}`,
        country: row.country || "Global",
        region: row.area || "Global",
        year: Number.isFinite(year) ? year : null,
        dateStr: year
          ? `${year}${row.month ? `-${String(row.month).padStart(2, "0")}` : ""}${row.day ? `-${String(row.day).padStart(2, "0")}` : ""}`
          : "—",
        lat,
        lon,
        magnitude: Number.isFinite(Number(row.eqMagnitude)) ? Number(row.eqMagnitude) : null,
        maxHeightM,
        soloviev: maxHeightM ? solovievIntensity(maxHeightM) : null,
        cause: normalizeNceiCause(row.causeCode),
        deaths: Number.isFinite(Number(row.deaths)) ? Number(row.deaths) : null,
        depthM: 4000,
        colorCode: "HISTORICAL",
        source: "ncei",
        sourceLabel: "NOAA NCEI",
        url: row.id
          ? `https://www.ngdc.noaa.gov/hazel/view/hazards/tsunami/event-more-info/${row.id}`
          : "https://www.ngdc.noaa.gov/hazard/tsu_db.shtml",
        altUrl: "https://www.ngdc.noaa.gov/hazard/tsu_db.shtml"
      });
    }
  } catch {
    /* keep curated baseline cleanly */
  }

  merged.sort((a, b) => (b.year ?? -99999) - (a.year ?? -99999));

  return {
    items: merged,
    stats: {
      total: merged.length,
      nceiLiveCount
    }
  };
}
