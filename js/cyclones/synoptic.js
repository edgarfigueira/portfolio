/**
 * Hybrid Global (15° × 15°) + North Atlantic High-Resolution (5° × 5°)
 * Live Synoptic Pressure Engine.
 *
 * Fetches real-time Mean Sea-Level Pressure (MSL, hPa) from Open-Meteo
 * (free, no API key, native CORS) via compact parallel batch requests cached
 * locally for 30 minutes in sessionStorage:
 * - Global planetary grid: 15° × 15° (-60°S..75°N, -180°..+165°, wrapped seamlessly at ±180°)
 * - North Atlantic / Macaronesia / Europe detail grid: 5° × 5° (15°N..65°N, -65°W..10°E)
 *
 * Computes client-side:
 * - Seamless global + high-res North Atlantic 4 hPa isobars (Marching Squares + Chaikin smoothing)
 *   with automatic clipping of coarse global cells inside the fine Atlantic window (zero double lines)
 * - Global & North Atlantic High (A/H) and Low (B/L) barometric centers with sub-grid parabolic
 *   refinement, local pressure gradient (hPa / 500 km), and hemisphere-accurate Coriolis sense
 * - Instantaneous Azores–Iceland barometric dipole (NAO proxy: Ponta Delgada − Reykjavík)
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";

export const NATL_GRID_LATS = [15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65];
export const NATL_GRID_LONS = [
  -65, -60, -55, -50, -45, -40, -35, -30, -25, -20, -15, -10, -5, 0, 5, 10
];

export const GLOBAL_GRID_LATS = [-60, -45, -30, -15, 0, 15, 30, 45, 60, 75];
export const GLOBAL_QUERY_LONS = [
  -180, -165, -150, -135, -120, -105, -90, -75, -60, -45, -30, -15,
  0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165
];
// Wrapped longitude axis includes +180° (duplicate of -180°) for seamless antimeridian contours
export const GLOBAL_GRID_LONS = [...GLOBAL_QUERY_LONS, 180];

// Legacy exports kept for backward compatibility
export const SYNOPTIC_GRID_LATS = NATL_GRID_LATS;
export const SYNOPTIC_GRID_LONS = NATL_GRID_LONS;

const NATL_BOUNDS = { minLat: 15, maxLat: 65, minLon: -65, maxLon: 10 };
const CACHE_KEY = "cyclone-synoptic-hybrid-v2";
const CACHE_TTL_MS = 30 * 60 * 1000;
const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

function readCache() {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - (parsed.fetchedAt || 0) > CACHE_TTL_MS) return null;
    if (!Array.isArray(parsed.natlGrid) && !Array.isArray(parsed.globalGrid)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(payload) {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota */
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 12000) {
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

/** 1-pass binomial 3×3 filter on interior grid cells (wrapping longitude seamlessly when global). */
export function smoothPressureGrid(rawGrid, { wrapLon = false } = {}) {
  const rows = rawGrid.length;
  const cols = rawGrid[0]?.length || 0;
  const out = Array.from({ length: rows }, (_, r) => [...rawGrid[r]]);
  const uniqueCols = wrapLon ? cols - 1 : cols;

  for (let r = 1; r < rows - 1; r++) {
    const cStart = wrapLon ? 0 : 1;
    const cEnd = wrapLon ? uniqueCols : cols - 1;
    for (let c = cStart; c < cEnd; c++) {
      const center = rawGrid[r][c];
      if (!Number.isFinite(center)) continue;
      let sum = 0;
      let wSum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          let nc = c + dc;
          if (wrapLon) nc = (nc + uniqueCols) % uniqueCols;
          const val = rawGrid[r + dr]?.[nc];
          if (!Number.isFinite(val)) continue;
          const w = (dr === 0 ? 2 : 1) * (dc === 0 ? 2 : 1);
          sum += val * w;
          wSum += w;
        }
      }
      if (wSum > 0) out[r][c] = sum / wSum;
    }
    if (wrapLon && cols > 1) out[r][cols - 1] = out[r][0];
  }
  return out;
}

/** Bilinearly interpolate MSL pressure (hPa) at any (lat, lon) within grid bounds. */
export function samplePressureBilinear(grid, lats, lons, lat, lon) {
  const rows = lats.length;
  const cols = lons.length;
  if (rows < 2 || cols < 2) return null;

  const rStep = lats[1] - lats[0];
  const cStep = lons[1] - lons[0];
  const rFrac = Math.max(0, Math.min(rows - 1.0001, (lat - lats[0]) / rStep));
  const cFrac = Math.max(0, Math.min(cols - 1.0001, (lon - lons[0]) / cStep));
  const r0 = Math.floor(rFrac);
  const c0 = Math.floor(cFrac);
  const ty = rFrac - r0;
  const tx = cFrac - c0;

  const v00 = grid[r0]?.[c0];
  const v01 = grid[r0]?.[c0 + 1];
  const v10 = grid[r0 + 1]?.[c0];
  const v11 = grid[r0 + 1]?.[c0 + 1];
  if (![v00, v01, v10, v11].every(Number.isFinite)) return null;

  const top = v00 * (1 - tx) + v01 * tx;
  const bot = v10 * (1 - tx) + v11 * tx;
  return top * (1 - ty) + bot * ty;
}

function classifySynopticZone(lat, lon) {
  if (lat < -46) return "southern_ocean";
  if (lat < 0) {
    if (lon >= -55 && lon <= 20) return "south_atlantic";
    if (lon > 20 && lon <= 125) return "indian_ocean";
    return "south_pacific";
  }
  if (lat >= 56 && lon >= -36 && lon <= -6) return "iceland";
  if (lat >= 26 && lat <= 44 && lon >= -38 && lon <= -12) return "azores_madeira";
  if (lat >= 34 && lat <= 58 && lon > -12 && lon <= 28) return "iberia_europe";
  if (lon >= -75 && lon < -38) return "west_atlantic";
  if (lon >= -75 && lon <= 0) return "north_atlantic";
  if (lon > 28 && lon <= 140) return "eurasia";
  if (lon > -135 && lon < -75) return "americas";
  return "north_pacific";
}

/**
 * Detect High (H) and Low (L) barometric pressure centers with sub-grid parabolic
 * refinement, non-maximum suppression, and local barometric gradient.
 */
export function detectPressureCenters(
  grid,
  lats,
  lons,
  { wrapLon = false, minSpacingKm = 900, maxHighs = 4, maxLows = 4, scope = "natl" } = {}
) {
  const rows = lats.length;
  const cols = lons.length;
  if (rows < 3 || cols < 3) return [];

  const uniqueCols = wrapLon ? cols - 1 : cols;
  const rawHighs = [];
  const rawLows = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < uniqueCols; c++) {
      const p = grid[r][c];
      if (!Number.isFinite(p)) continue;

      const isLatBorder = r === 0 || r === rows - 1;
      const isLonBorder = !wrapLon && (c === 0 || c === cols - 1);
      const isBorder = isLatBorder || isLonBorder;

      let isMax = true;
      let isMin = true;
      let hasStrictGt = false;
      let hasStrictLt = false;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          if (nr < 0 || nr >= rows) continue;
          let nc = c + dc;
          if (wrapLon) nc = (nc + uniqueCols) % uniqueCols;
          else if (nc < 0 || nc >= cols) continue;

          const nv = grid[nr][nc];
          if (!Number.isFinite(nv)) continue;
          if (nv > p) isMax = false;
          if (nv < p) isMin = false;
          if (p > nv) hasStrictGt = true;
          if (p < nv) hasStrictLt = true;
        }
      }

      const highThresh = isBorder ? 1022 : scope === "global" ? 1018 : 1016;
      const lowThresh = isBorder ? 999 : scope === "global" ? 1006 : 1008;
      const qualifyHigh = isMax && hasStrictGt && p >= highThresh;
      const qualifyLow = isMin && hasStrictLt && p <= lowThresh;
      if (!qualifyHigh && !qualifyLow) continue;

      let dR = 0;
      let dC = 0;
      if (!isLatBorder) {
        const denomR = grid[r - 1][c] - 2 * p + grid[r + 1][c];
        if (Math.abs(denomR) > 0.05) {
          dR = Math.max(-0.45, Math.min(0.45, (0.5 * (grid[r - 1][c] - grid[r + 1][c])) / denomR));
        }
      }
      if (!isLonBorder) {
        const cPrev = wrapLon ? (c - 1 + uniqueCols) % uniqueCols : c - 1;
        const cNext = wrapLon ? (c + 1) % uniqueCols : c + 1;
        const denomC = grid[r][cPrev] - 2 * p + grid[r][cNext];
        if (Math.abs(denomC) > 0.05) {
          dC = Math.max(-0.45, Math.min(0.45, (0.5 * (grid[r][cPrev] - grid[r][cNext])) / denomC));
        }
      }

      const latStep = lats[1] - lats[0];
      const lonStep = lons[1] - lons[0];
      const lat = +(lats[r] + dR * latStep).toFixed(2);
      let lon = +(lons[c] + dC * lonStep).toFixed(2);
      if (lon > 180) lon = +(lon - 360).toFixed(2);
      if (lon < -180) lon = +(lon + 360).toFixed(2);

      // Local barometric gradient (hPa per 500 km)
      let gradSum = 0;
      let gradN = 0;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr;
        if (nr < 0 || nr >= rows) continue;
        let nc = c + dc;
        if (wrapLon) nc = (nc + uniqueCols) % uniqueCols;
        else if (nc < 0 || nc >= cols) continue;
        const nv = grid[nr][nc];
        if (!Number.isFinite(nv)) continue;
        const dKm = haversineKm(lats[r], lons[c], lats[nr], lons[nc]);
        if (dKm > 10) {
          gradSum += (Math.abs(p - nv) / dKm) * 500;
          gradN++;
        }
      }
      const gradientHpaPer500Km = gradN ? +(gradSum / gradN).toFixed(1) : 0;

      const entry = {
        id: `${scope}-${qualifyHigh ? "high" : "low"}-${r}-${c}`,
        scope,
        kind: qualifyHigh ? "high" : "low",
        pressureHpa: Math.round(p),
        pressureExact: +p.toFixed(1),
        anomalyHpa: +(p - 1013.2).toFixed(1),
        gradientHpaPer500Km,
        lat,
        lon,
        zone: classifySynopticZone(lat, lon),
        hemisphere: lat >= 0 ? "NH" : "SH"
      };

      if (qualifyHigh) rawHighs.push(entry);
      else rawLows.push(entry);
    }
  }

  rawHighs.sort((a, b) => b.pressureExact - a.pressureExact);
  rawLows.sort((a, b) => a.pressureExact - b.pressureExact);

  const suppress = (list, limit) => {
    const kept = [];
    for (const cand of list) {
      if (kept.length >= limit) break;
      const tooClose = kept.some((k) => haversineKm(k.lat, k.lon, cand.lat, cand.lon) < minSpacingKm);
      if (!tooClose) kept.push(cand);
    }
    return kept;
  };

  return [...suppress(rawHighs, maxHighs), ...suppress(rawLows, maxLows)];
}

function stitchSegments(segments) {
  if (!segments.length) return [];
  const keyOf = (pt) => `${pt[0].toFixed(3)},${pt[1].toFixed(3)}`;
  const adj = new Map();

  segments.forEach((seg, idx) => {
    const kA = keyOf(seg[0]);
    const kB = keyOf(seg[1]);
    if (!adj.has(kA)) adj.set(kA, []);
    if (!adj.has(kB)) adj.set(kB, []);
    adj.get(kA).push({ idx, pt: seg[0], other: seg[1], otherKey: kB });
    adj.get(kB).push({ idx, pt: seg[1], other: seg[0], otherKey: kA });
  });

  const used = new Uint8Array(segments.length);
  const polylines = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain = [segments[i][0], segments[i][1]];

    let curKey = keyOf(chain[chain.length - 1]);
    while (true) {
      const next = (adj.get(curKey) || []).find((e) => !used[e.idx]);
      if (!next) break;
      used[next.idx] = 1;
      chain.push(next.other);
      curKey = next.otherKey;
    }

    curKey = keyOf(chain[0]);
    while (true) {
      const prev = (adj.get(curKey) || []).find((e) => !used[e.idx]);
      if (!prev) break;
      used[prev.idx] = 1;
      chain.unshift(prev.other);
      curKey = prev.otherKey;
    }

    polylines.push(chain);
  }

  return polylines;
}

/** 1-pass Chaikin corner-cutting smoother for clean meteorological isobar curves. */
function smoothPolyline(pts) {
  if (pts.length < 3) return pts;
  const closed =
    Math.abs(pts[0][0] - pts[pts.length - 1][0]) < 0.01 &&
    Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 0.01;
  const out = [];
  if (!closed) out.push(pts[0]);

  const limit = pts.length - 1;
  for (let i = 0; i < limit; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    out.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
    out.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
  }

  if (closed) out.push(out[0]);
  else out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Generate smooth isobar polylines every `stepHpa` (default 4 hPa) via Marching Squares.
 * Supports optional `excludeRect` so the coarse global grid cleanly yields to the high-res
 * North Atlantic grid with zero overlapping double contours.
 */
export function computeIsobars(
  grid,
  lats,
  lons,
  stepHpa = 4,
  { excludeRect = null, scope = "natl" } = {}
) {
  const rows = lats.length;
  const cols = lons.length;
  let minP = Infinity;
  let maxP = -Infinity;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = grid[r][c];
      if (Number.isFinite(v)) {
        if (v < minP) minP = v;
        if (v > maxP) maxP = v;
      }
    }
  }
  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP - minP < 1) return [];

  const startLevel = Math.ceil(minP / stepHpa) * stepHpa;
  const endLevel = Math.floor(maxP / stepHpa) * stepHpa;
  const contours = [];

  const interp = (a, b, va, vb, lv) => {
    const denom = vb - va;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, (lv - va) / denom));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };

  for (let level = startLevel; level <= endLevel; level += stepHpa) {
    const segs = [];
    for (let r = 0; r < rows - 1; r++) {
      const cellMidLat = (lats[r] + lats[r + 1]) / 2;
      for (let c = 0; c < cols - 1; c++) {
        const cellMidLon = (lons[c] + lons[c + 1]) / 2;
        if (
          excludeRect &&
          cellMidLat >= excludeRect.minLat &&
          cellMidLat <= excludeRect.maxLat &&
          cellMidLon >= excludeRect.minLon &&
          cellMidLon <= excludeRect.maxLon
        ) {
          continue;
        }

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
          case 14:
            segs.push([eLeft(), eBot()]);
            break;
          case 2:
          case 13:
            segs.push([eBot(), eRight()]);
            break;
          case 3:
          case 12:
            segs.push([eLeft(), eRight()]);
            break;
          case 4:
          case 11:
            segs.push([eTop(), eRight()]);
            break;
          case 5: {
            const center = (vbl + vbr + vtr + vtl) / 4;
            if (center >= level) {
              segs.push([eLeft(), eTop()]);
              segs.push([eBot(), eRight()]);
            } else {
              segs.push([eLeft(), eBot()]);
              segs.push([eTop(), eRight()]);
            }
            break;
          }
          case 6:
          case 9:
            segs.push([eBot(), eTop()]);
            break;
          case 7:
          case 8:
            segs.push([eLeft(), eTop()]);
            break;
          case 10: {
            const center = (vbl + vbr + vtr + vtl) / 4;
            if (center >= level) {
              segs.push([eLeft(), eBot()]);
              segs.push([eTop(), eRight()]);
            } else {
              segs.push([eLeft(), eTop()]);
              segs.push([eBot(), eRight()]);
            }
            break;
          }
        }
      }
    }

    const stitched = stitchSegments(segs)
      .map((pl) => (scope === "global" ? smoothPolyline(smoothPolyline(pl)) : smoothPolyline(pl)))
      .filter((pl) => pl.length >= 3);
    if (!stitched.length) continue;

    // Emit clean non-cluttered label anchors along longer contours
    const labelPoints = [];
    for (const pl of stitched) {
      if (pl.length >= 7) {
        labelPoints.push(pl[Math.floor(pl.length / 2)]);
        if (scope === "global" && pl.length >= 26) {
          labelPoints.push(pl[Math.floor(pl.length / 4)]);
          labelPoints.push(pl[Math.floor((pl.length * 3) / 4)]);
        }
      }
    }

    contours.push({
      level,
      scope,
      isMajor: level % 8 === 0 || level === 1012 || level === 1016,
      polylines: stitched,
      labelPoints
    });
  }

  return contours;
}

/** Compute instantaneous Azores–Iceland barometric dipole (Ponta Delgada − Reykjavík). */
export function computeNaoDipole(grid, lats, lons) {
  const azores = samplePressureBilinear(grid, lats, lons, 37.741, -25.697);
  const iceland = samplePressureBilinear(grid, lats, lons, 64.147, -21.942);
  if (!Number.isFinite(azores) || !Number.isFinite(iceland)) return null;
  const deltaHpa = +(azores - iceland).toFixed(1);
  const phase = deltaHpa >= 22 ? "pos" : deltaHpa < 10 ? "neg" : "neutral";
  return {
    azoresHpa: Math.round(azores),
    icelandHpa: Math.round(iceland),
    deltaHpa,
    phase
  };
}

/**
 * Process raw hybrid grids (North Atlantic 5° × 5° + Global 15° × 15°) into
 * merged non-overlapping isobars, deduplicated global + Atlantic centers, and NAO dipole.
 */
export function analyzeHybridSynopticGrids({ natlRawGrid = null, globalRawGrid = null, fetchedAt = Date.now() }) {
  const natlGrid = natlRawGrid ? smoothPressureGrid(natlRawGrid, { wrapLon: false }) : null;
  const globalGrid = globalRawGrid ? smoothPressureGrid(globalRawGrid, { wrapLon: true }) : null;

  const natlIsobars = natlGrid
    ? computeIsobars(natlGrid, NATL_GRID_LATS, NATL_GRID_LONS, 4, { scope: "natl" })
    : [];
  const globalIsobars = globalGrid
    ? computeIsobars(globalGrid, GLOBAL_GRID_LATS, GLOBAL_GRID_LONS, 4, {
        excludeRect: natlGrid ? NATL_BOUNDS : null,
        scope: "global"
      })
    : [];

  const natlCenters = natlGrid
    ? detectPressureCenters(natlGrid, NATL_GRID_LATS, NATL_GRID_LONS, {
        wrapLon: false,
        minSpacingKm: 900,
        maxHighs: 4,
        maxLows: 4,
        scope: "natl"
      })
    : [];

  const rawGlobalCenters = globalGrid
    ? detectPressureCenters(globalGrid, GLOBAL_GRID_LATS, GLOBAL_GRID_LONS, {
        wrapLon: true,
        minSpacingKm: 1650,
        maxHighs: 12,
        maxLows: 12,
        scope: "global"
      })
    : [];

  // Prefer high-resolution North Atlantic centers inside & immediately adjacent to the 5° × 5° box
  const filteredGlobalCenters = rawGlobalCenters.filter((gc) => {
    if (!natlGrid) return true;
    const inNatlBox =
      gc.lat >= NATL_BOUNDS.minLat - 2 &&
      gc.lat <= NATL_BOUNDS.maxLat + 2 &&
      gc.lon >= NATL_BOUNDS.minLon - 2 &&
      gc.lon <= NATL_BOUNDS.maxLon + 2;
    if (inNatlBox) return false;
    return !natlCenters.some((nc) => haversineKm(nc.lat, nc.lon, gc.lat, gc.lon) < 1150);
  });

  const dipole = natlGrid
    ? computeNaoDipole(natlGrid, NATL_GRID_LATS, NATL_GRID_LONS)
    : globalGrid
      ? computeNaoDipole(globalGrid, GLOBAL_GRID_LATS, GLOBAL_GRID_LONS)
      : null;

  return {
    fetchedAt,
    hasGlobal: Boolean(globalGrid),
    hasNatl: Boolean(natlGrid),
    isobars: [...globalIsobars, ...natlIsobars],
    centers: [...natlCenters, ...filteredGlobalCenters],
    dipole
  };
}

/** Back-compat helper for single North Atlantic grid analysis. */
export function analyzeSynopticGrid(rawGrid, fetchedAt = Date.now()) {
  return analyzeHybridSynopticGrids({ natlRawGrid: rawGrid, globalRawGrid: null, fetchedAt });
}

async function fetchGridChunks(lats, lons, chunkCount, { wrapLastCol = false } = {}) {
  const coords = [];
  for (let r = 0; r < lats.length; r++) {
    for (let c = 0; c < lons.length; c++) {
      coords.push({ r, c, lat: lats[r], lon: lons[c] });
    }
  }
  const chunkSize = Math.ceil(coords.length / chunkCount);
  const chunks = [];
  for (let i = 0; i < coords.length; i += chunkSize) {
    chunks.push(coords.slice(i, i + chunkSize));
  }

  const settled = await Promise.allSettled(
    chunks.map((chunk) => {
      const latParam = chunk.map((pt) => pt.lat).join(",");
      const lonParam = chunk.map((pt) => pt.lon).join(",");
      const url = `${OPEN_METEO_ENDPOINT}?latitude=${latParam}&longitude=${lonParam}&current=pressure_msl`;
      return fetchJsonWithTimeout(url, 12000);
    })
  );

  const outCols = wrapLastCol ? lons.length + 1 : lons.length;
  const rawGrid = Array.from({ length: lats.length }, () => new Array(outCols).fill(NaN));
  let valid = 0;

  settled.forEach((res, idx) => {
    if (res.status !== "fulfilled") return;
    const arr = Array.isArray(res.value) ? res.value : [res.value];
    chunks[idx].forEach((pt, j) => {
      const p = Number(arr[j]?.current?.pressure_msl);
      if (Number.isFinite(p)) {
        rawGrid[pt.r][pt.c] = p;
        valid++;
      }
    });
  });

  if (wrapLastCol) {
    for (let r = 0; r < lats.length; r++) {
      rawGrid[r][outCols - 1] = rawGrid[r][0];
    }
  }

  return valid >= coords.length * 0.7 ? rawGrid : null;
}

/**
 * Fetch Global (15° × 15°) + North Atlantic Detail (5° × 5°) live MSL pressure grids
 * concurrently from Open-Meteo (cached 30 min in sessionStorage).
 */
export async function fetchGlobalAndAtlanticSynoptic({ force = false } = {}) {
  if (!force) {
    const cached = readCache();
    if (cached) {
      return analyzeHybridSynopticGrids({
        natlRawGrid: cached.natlGrid,
        globalRawGrid: cached.globalGrid,
        fetchedAt: cached.fetchedAt
      });
    }
  }

  const [natlGrid, globalGrid] = await Promise.all([
    fetchGridChunks(NATL_GRID_LATS, NATL_GRID_LONS, 2, { wrapLastCol: false }),
    fetchGridChunks(GLOBAL_GRID_LATS, GLOBAL_QUERY_LONS, 3, { wrapLastCol: true })
  ]);

  if (!natlGrid && !globalGrid) {
    throw new Error("Open-Meteo synoptic grids unavailable");
  }

  const fetchedAt = Date.now();
  writeCache({ fetchedAt, natlGrid, globalGrid });
  return analyzeHybridSynopticGrids({ natlRawGrid: natlGrid, globalRawGrid: globalGrid, fetchedAt });
}

export const fetchNorthAtlanticSynoptic = fetchGlobalAndAtlanticSynoptic;
