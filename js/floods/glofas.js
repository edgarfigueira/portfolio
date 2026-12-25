/**
 * Live GloFAS v4 River Discharge Engine & 72h Precipitation Isohyets Loader.
 *
 * 1. Official Copernicus GloFAS v4 river discharge (m³/s) via Open-Meteo Flood API
 *    (`https://flood-api.open-meteo.com/v1/flood`, free, native CORS, zero API key)
 *    for all 22 benchmark river gauges (14 days observed + 14 days forecast hydrograph),
 *    computing live Q / Q_mean anomaly ratios and return-period severity classes.
 *
 * 2. Live 72-hour Precipitation Accumulation Isohyets (mm) over Iberia, Madeira, Azores
 *    & Western Europe (`30°N–55°N, -32°W–12°E`, 4° × 4° grid) via Open-Meteo Forecast API,
 *    contoured client-side via Marching Squares (15, 30, 60, 100, 150 mm) with Chaikin smoothing.
 *
 * Cached locally for 30 minutes in sessionStorage to keep requests ultra-fast and light.
 */

import { GLOFAS_GAUGE_STATIONS } from "./config.js";
import { classifyFloodSeverity } from "./physics.js";

const GLOFAS_API = "https://flood-api.open-meteo.com/v1/flood";
const PRECIP_API = "https://api.open-meteo.com/v1/forecast";

const GLOFAS_CACHE_KEY = "floods-glofas-v1";
const PRECIP_CACHE_KEY = "floods-precip-72h-v1";
const CACHE_TTL_MS = 30 * 60 * 1000;

export const PRECIP_GRID_LATS = [30, 34, 38, 42, 46, 50, 54];
export const PRECIP_GRID_LONS = [-32, -28, -24, -20, -16, -12, -8, -4, 0, 4, 8, 12];
const ISOHYET_LEVELS_MM = [15, 30, 60, 100, 150];

function readCache(key) {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - (parsed.fetchedAt || 0) > CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(key, val) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* ignore storage quota */
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 11000) {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    window.clearTimeout(timer);
  }
}

/** Parse GloFAS v4 multi-station response into live telemetry + 28-day hydrographs. */
export function parseGlofasStationsResponse(rawResp, fetchedAt = Date.now()) {
  const arr = Array.isArray(rawResp) ? rawResp : [rawResp];
  const readingsById = {};
  const alertItems = [];

  GLOFAS_GAUGE_STATIONS.forEach((st, idx) => {
    const row = arr[idx];
    const daily = row?.daily;
    if (!daily || !Array.isArray(daily.time) || !Array.isArray(daily.river_discharge)) return;

    const times = daily.time;
    const qArr = daily.river_discharge.map((v) => (Number.isFinite(Number(v)) ? Number(v) : null));
    const meanArr = Array.isArray(daily.river_discharge_mean)
      ? daily.river_discharge_mean.map((v) => (Number.isFinite(Number(v)) ? Number(v) : null))
      : [];
    const maxArr = Array.isArray(daily.river_discharge_max)
      ? daily.river_discharge_max.map((v) => (Number.isFinite(Number(v)) ? Number(v) : null))
      : [];

    const todayIso = new Date().toISOString().slice(0, 10);
    let todayIdx = times.indexOf(todayIso);
    if (todayIdx < 0) todayIdx = Math.min(times.length - 1, Math.floor(times.length / 2));

    const currentQ = qArr[todayIdx] ?? qArr.find((x) => x != null) ?? 0;
    const validMeans = meanArr.filter((x) => Number.isFinite(x) && x > 0);
    const baselineQ =
      meanArr[todayIdx] ||
      (validMeans.length ? validMeans.reduce((a, b) => a + b, 0) / validMeans.length : Math.max(1, currentQ));

    let forecastPeakQ = currentQ;
    let forecastPeakDate = times[todayIdx] || todayIso;
    for (let i = todayIdx; i < qArr.length; i++) {
      const qVal = Math.max(qArr[i] ?? 0, (maxArr[i] ?? 0) * 0.85);
      if (qVal > forecastPeakQ) {
        forecastPeakQ = qVal;
        forecastPeakDate = times[i] || forecastPeakDate;
      }
    }

    const ratio = baselineQ > 0.5 ? +(forecastPeakQ / baselineQ).toFixed(2) : 1.0;
    const severity = classifyFloodSeverity({ ratio });

    const hydrograph = times
      .map((iso, i) => [i - todayIdx, qArr[i] != null ? +qArr[i].toFixed(1) : 0, iso])
      .filter((pt) => Number.isFinite(pt[1]));

    const reading = {
      stationId: st.id,
      currentQ: +currentQ.toFixed(1),
      baselineQ: +baselineQ.toFixed(1),
      forecastPeakQ: +forecastPeakQ.toFixed(1),
      forecastPeakDate,
      ratio,
      severity,
      todayIdx,
      hydrograph
    };
    readingsById[st.id] = reading;

    // Surface stations exceeding 2-year / elevated GloFAS anomaly as active Live alerts
    if (severity !== "NORMAL" && forecastPeakQ >= 12) {
      alertItems.push({
        id: `glofas-${st.id}-${forecastPeakDate}`,
        name: `${st.name}`,
        region: st.region,
        basin: st.basin,
        year: new Date(fetchedAt).getUTCFullYear(),
        dateIso: forecastPeakDate,
        cause: "fluvial",
        severity,
        returnPeriodYr: severity === "EXTREME" ? 50 : severity === "WARNING" ? 20 : severity === "WATCH" ? 5 : 2,
        peakDischargeM3s: reading.forecastPeakQ,
        baselineDischargeM3s: reading.baselineQ,
        dischargeRatio: reading.ratio,
        rainfallMm: null,
        inundatedAreaKm2: null,
        lat: st.lat,
        lon: st.lon,
        time: fetchedAt,
        source: "glofas",
        sourceLabel: "GloFAS v4",
        url: "https://www.globalfloods.eu/",
        altUrl: "https://mapping.emergency.copernicus.eu/",
        hydrograph: reading.hydrograph
      });
    }
  });

  const elevatedCount = Object.values(readingsById).filter((r) => r.severity !== "NORMAL").length;
  return {
    fetchedAt,
    readingsById,
    alertItems,
    totalGauges: Object.keys(readingsById).length,
    elevatedCount
  };
}

export async function fetchGlofasLive({ force = false } = {}) {
  if (!force) {
    const cached = readCache(GLOFAS_CACHE_KEY);
    if (cached?.raw) return parseGlofasStationsResponse(cached.raw, cached.fetchedAt);
  }
  const latParam = GLOFAS_GAUGE_STATIONS.map((s) => s.lat).join(",");
  const lonParam = GLOFAS_GAUGE_STATIONS.map((s) => s.lon).join(",");
  const url = `${GLOFAS_API}?latitude=${latParam}&longitude=${lonParam}&daily=river_discharge,river_discharge_mean,river_discharge_max&past_days=14&forecast_days=14`;
  const raw = await fetchJsonWithTimeout(url, 12000);
  const fetchedAt = Date.now();
  writeCache(GLOFAS_CACHE_KEY, { fetchedAt, raw });
  return parseGlofasStationsResponse(raw, fetchedAt);
}

/* --- 72h Live Precipitation Isohyets (Marching Squares + Chaikin smoothing) --- */

function stitchSegments(segments) {
  if (!segments.length) return [];
  const keyOf = (pt) => `${pt[0].toFixed(3)},${pt[1].toFixed(3)}`;
  const adj = new Map();
  segments.forEach((seg, idx) => {
    const kA = keyOf(seg[0]);
    const kB = keyOf(seg[1]);
    if (!adj.has(kA)) adj.set(kA, []);
    if (!adj.has(kB)) adj.set(kB, []);
    adj.get(kA).push({ idx, other: seg[1], otherKey: kB });
    adj.get(kB).push({ idx, other: seg[0], otherKey: kA });
  });
  const used = new Uint8Array(segments.length);
  const chains = [];
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const ch = [segments[i][0], segments[i][1]];
    let cur = keyOf(ch[ch.length - 1]);
    while (true) {
      const nxt = (adj.get(cur) || []).find((e) => !used[e.idx]);
      if (!nxt) break;
      used[nxt.idx] = 1;
      ch.push(nxt.other);
      cur = nxt.otherKey;
    }
    cur = keyOf(ch[0]);
    while (true) {
      const prv = (adj.get(cur) || []).find((e) => !used[e.idx]);
      if (!prv) break;
      used[prv.idx] = 1;
      ch.unshift(prv.other);
      cur = prv.otherKey;
    }
    chains.push(ch);
  }
  return chains;
}

function smoothPolyline(pts) {
  if (pts.length < 3) return pts;
  const closed =
    Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 0.01 &&
    Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 0.01;
  const out = closed ? [] : [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
    out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
  }
  if (closed) out.push(out[0]);
  else out.push(pts[pts.length - 1]);
  return out;
}

export function computePrecipIsohyets(grid, lats = PRECIP_GRID_LATS, lons = PRECIP_GRID_LONS) {
  const rows = lats.length;
  const cols = lons.length;
  let maxMm = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (Number.isFinite(grid[r]?.[c]) && grid[r][c] > maxMm) maxMm = grid[r][c];
    }
  }
  const contours = [];
  const interp = (a, b, va, vb, lv) => {
    const d = vb - va;
    const t = Math.abs(d) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, (lv - va) / d));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };

  for (const level of ISOHYET_LEVELS_MM) {
    if (level > maxMm) continue;
    const segs = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const vbl = grid[r][c];
        const vbr = grid[r][c + 1];
        const vtr = grid[r + 1][c + 1];
        const vtl = grid[r + 1][c];
        if (![vbl, vbr, vtr, vtl].every(Number.isFinite)) continue;
        const pbl = [lats[r], lons[c]];
        const pbr = [lats[r], lons[c + 1]];
        const ptr = [lats[r + 1], lons[c + 1]];
        const ptl = [lats[r + 1], lons[c]];
        const mask =
          (vbl >= level ? 1 : 0) |
          (vbr >= level ? 2 : 0) |
          (vtr >= level ? 4 : 0) |
          (vtl >= level ? 8 : 0);
        if (mask === 0 || mask === 15) continue;
        const eBot = () => interp(pbl, pbr, vbl, vbr, level);
        const eRight = () => interp(pbr, ptr, vbr, vtr, level);
        const eTop = () => interp(ptl, ptr, vtl, vtr, level);
        const eLeft = () => interp(pbl, ptl, vbl, vtl, level);
        switch (mask) {
          case 1:
          case 14: segs.push([eLeft(), eBot()]); break;
          case 2:
          case 13: segs.push([eBot(), eRight()]); break;
          case 3:
          case 12: segs.push([eLeft(), eRight()]); break;
          case 4:
          case 11: segs.push([eTop(), eRight()]); break;
          case 5: {
            const m = (vbl + vbr + vtr + vtl) / 4;
            if (m >= level) { segs.push([eLeft(), eTop()], [eBot(), eRight()]); }
            else { segs.push([eLeft(), eBot()], [eTop(), eRight()]); }
            break;
          }
          case 6:
          case 9: segs.push([eBot(), eTop()]); break;
          case 7:
          case 8: segs.push([eLeft(), eTop()]); break;
          case 10: {
            const m = (vbl + vbr + vtr + vtl) / 4;
            if (m >= level) { segs.push([eLeft(), eBot()], [eTop(), eRight()]); }
            else { segs.push([eLeft(), eTop()], [eBot(), eRight()]); }
            break;
          }
        }
      }
    }
    const polylines = stitchSegments(segs).map(smoothPolyline).filter((pl) => pl.length >= 3);
    if (!polylines.length) continue;
    const longest = polylines.reduce((a, b) => (b.length > a.length ? b : a), polylines[0]);
    contours.push({
      level,
      polylines,
      labelPoint: longest.length >= 5 ? longest[Math.floor(longest.length / 2)] : null
    });
  }

  return { maxMm: +maxMm.toFixed(1), contours };
}

export async function fetchPrecip72hIsohyets({ force = false } = {}) {
  if (!force) {
    const cached = readCache(PRECIP_CACHE_KEY);
    if (cached?.grid) {
      return { fetchedAt: cached.fetchedAt, ...computePrecipIsohyets(cached.grid) };
    }
  }
  const coords = [];
  for (let r = 0; r < PRECIP_GRID_LATS.length; r++) {
    for (let c = 0; c < PRECIP_GRID_LONS.length; c++) {
      coords.push({ r, c, lat: PRECIP_GRID_LATS[r], lon: PRECIP_GRID_LONS[c] });
    }
  }
  const latParam = coords.map((p) => p.lat).join(",");
  const lonParam = coords.map((p) => p.lon).join(",");
  const url = `${PRECIP_API}?latitude=${latParam}&longitude=${lonParam}&daily=precipitation_sum&past_days=2&forecast_days=1`;
  const resp = await fetchJsonWithTimeout(url, 11000);
  const arr = Array.isArray(resp) ? resp : [resp];
  const grid = Array.from({ length: PRECIP_GRID_LATS.length }, () =>
    new Array(PRECIP_GRID_LONS.length).fill(0)
  );
  coords.forEach((pt, idx) => {
    const sums = arr[idx]?.daily?.precipitation_sum || [];
    const total = sums.reduce((acc, v) => acc + (Number.isFinite(Number(v)) ? Number(v) : 0), 0);
    grid[pt.r][pt.c] = +total.toFixed(1);
  });
  const fetchedAt = Date.now();
  writeCache(PRECIP_CACHE_KEY, { fetchedAt, grid });
  return { fetchedAt, ...computePrecipIsohyets(grid) };
}
