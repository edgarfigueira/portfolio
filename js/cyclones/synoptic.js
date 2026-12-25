/**
 * North Atlantic, Macaronesia & Western Europe Live Synoptic Pressure Engine.
 * Fetches a 5° × 5° Mean Sea-Level Pressure (MSL) grid (15°N–65°N, 65°W–10°E)
 * from Open-Meteo (no API key, native CORS) in 2 lightweight batch requests
 * cached locally for 30 minutes, then computes client-side:
 * - Smoothed 4 hPa isobars via Marching Squares + Chaikin curve smoothing
 * - High (A/H) and Low (B/L) barometric centers with sub-grid parabolic refinement
 * - Local barometric gradient (hPa / 500 km) and Coriolis circulation regime
 * - Instantaneous Azores–Iceland barometric dipole (NAO proxy: Ponta Delgada − Reykjavík)
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";

export const SYNOPTIC_GRID_LATS = [15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65];
export const SYNOPTIC_GRID_LONS = [
  -65, -60, -55, -50, -45, -40, -35, -30, -25, -20, -15, -10, -5, 0, 5, 10
];

const CACHE_KEY = "cyclone-synoptic-natl-v1";
const CACHE_TTL_MS = 30 * 60 * 1000;
const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

function readCache() {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.grid) || Date.now() - (parsed.fetchedAt || 0) > CACHE_TTL_MS) {
      return null;
    }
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

/** 1-pass binomial 3×3 filter on interior grid cells to produce smooth meteorological contours. */
export function smoothPressureGrid(rawGrid) {
  const rows = rawGrid.length;
  const cols = rawGrid[0]?.length || 0;
  const out = Array.from({ length: rows }, (_, r) => [...rawGrid[r]]);
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const center = rawGrid[r][c];
      if (!Number.isFinite(center)) continue;
      let sum = 0;
      let wSum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const val = rawGrid[r + dr][c + dc];
          if (!Number.isFinite(val)) continue;
          const w = (dr === 0 ? 2 : 1) * (dc === 0 ? 2 : 1);
          sum += val * w;
          wSum += w;
        }
      }
      if (wSum > 0) out[r][c] = sum / wSum;
    }
  }
  return out;
}

/** Bilinearly interpolate MSL pressure (hPa) at any (lat, lon) within the grid bounds. */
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
  if (lat >= 56 && lon >= -36 && lon <= -6) return "iceland";
  if (lat >= 26 && lat <= 44 && lon >= -38 && lon <= -12) return "azores_madeira";
  if (lat >= 34 && lat <= 55 && lon > -12) return "iberia_europe";
  if (lon < -38) return "west_atlantic";
  return "north_atlantic";
}

/**
 * Detect High (H) and Low (L) barometric pressure centers with sub-grid parabolic
 * refinement, non-maximum suppression (~900 km), and local barometric gradient.
 */
export function detectPressureCenters(grid, lats, lons) {
  const rows = lats.length;
  const cols = lons.length;
  if (rows < 3 || cols < 3) return [];

  const rawHighs = [];
  const rawLows = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = grid[r][c];
      if (!Number.isFinite(p)) continue;

      const isBorder = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      let isMax = true;
      let isMin = true;
      let hasStrictGt = false;
      let hasStrictLt = false;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const nv = grid[nr][nc];
          if (!Number.isFinite(nv)) continue;
          if (nv > p) isMax = false;
          if (nv < p) isMin = false;
          if (p > nv) hasStrictGt = true;
          if (p < nv) hasStrictLt = true;
        }
      }

      const qualifyHigh = isMax && hasStrictGt && p >= (isBorder ? 1022 : 1016);
      const qualifyLow = isMin && hasStrictLt && p <= (isBorder ? 999 : 1008);
      if (!qualifyHigh && !qualifyLow) continue;

      // Sub-grid parabolic refinement on interior nodes
      let dR = 0;
      let dC = 0;
      if (!isBorder) {
        const denomR = grid[r - 1][c] - 2 * p + grid[r + 1][c];
        if (Math.abs(denomR) > 0.05) {
          dR = Math.max(-0.45, Math.min(0.45, (0.5 * (grid[r - 1][c] - grid[r + 1][c])) / denomR));
        }
        const denomC = grid[r][c - 1] - 2 * p + grid[r][c + 1];
        if (Math.abs(denomC) > 0.05) {
          dC = Math.max(-0.45, Math.min(0.45, (0.5 * (grid[r][c - 1] - grid[r][c + 1])) / denomC));
        }
      }

      const latStep = lats[1] - lats[0];
      const lonStep = lons[1] - lons[0];
      const lat = +(lats[r] + dR * latStep).toFixed(2);
      const lon = +(lons[c] + dC * lonStep).toFixed(2);

      // Local barometric gradient (hPa per 500 km)
      let gradSum = 0;
      let gradN = 0;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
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
        id: `${qualifyHigh ? "high" : "low"}-${r}-${c}`,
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
      const tooClose = kept.some((k) => haversineKm(k.lat, k.lon, cand.lat, cand.lon) < 900);
      if (!tooClose) kept.push(cand);
    }
    return kept;
  };

  return [...suppress(rawHighs, 4), ...suppress(rawLows, 4)];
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

    // Extend forward
    let curKey = keyOf(chain[chain.length - 1]);
    while (true) {
      const next = (adj.get(curKey) || []).find((e) => !used[e.idx]);
      if (!next) break;
      used[next.idx] = 1;
      chain.push(next.other);
      curKey = next.otherKey;
    }

    // Extend backward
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
 * Returns array of `{ level, polylines, labelPoint }`.
 */
export function computeIsobars(grid, lats, lons, stepHpa = 4) {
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
      for (let c = 0; c < cols - 1; c++) {
        // Cell corners: bl=(r,c), br=(r,c+1), tr=(r+1,c+1), tl=(r+1,c)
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

    const stitched = stitchSegments(segs).map(smoothPolyline).filter((pl) => pl.length >= 3);
    if (!stitched.length) continue;

    // Pick label anchor on longest polyline for clean non-cluttered hPa labels
    const longest = stitched.reduce((best, cur) => (cur.length > best.length ? cur : best), stitched[0]);
    const midPt = longest[Math.floor(longest.length / 2)];
    contours.push({
      level,
      isMajor: level % 8 === 0 || level === 1012 || level === 1016,
      polylines: stitched,
      labelPoint: longest.length >= 6 ? midPt : null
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

/** Process a raw 2D MSL pressure grid into smoothed isobars, H/L centers & NAO dipole. */
export function analyzeSynopticGrid(rawGrid, fetchedAt = Date.now()) {
  const grid = smoothPressureGrid(rawGrid);
  const isobars = computeIsobars(grid, SYNOPTIC_GRID_LATS, SYNOPTIC_GRID_LONS, 4);
  const centers = detectPressureCenters(grid, SYNOPTIC_GRID_LATS, SYNOPTIC_GRID_LONS);
  const dipole = computeNaoDipole(grid, SYNOPTIC_GRID_LATS, SYNOPTIC_GRID_LONS);
  return {
    fetchedAt,
    grid,
    isobars,
    centers,
    dipole
  };
}

/**
 * Fetch the North Atlantic / Macaronesia / Europe 5° × 5° live MSL pressure grid from Open-Meteo
 * (split into 2 compact parallel GET requests of 88 coordinates each, cached 30 min).
 */
export async function fetchNorthAtlanticSynoptic({ force = false } = {}) {
  if (!force) {
    const cached = readCache();
    if (cached) return analyzeSynopticGrid(cached.grid, cached.fetchedAt);
  }

  const coords = [];
  for (let r = 0; r < SYNOPTIC_GRID_LATS.length; r++) {
    for (let c = 0; c < SYNOPTIC_GRID_LONS.length; c++) {
      coords.push({ r, c, lat: SYNOPTIC_GRID_LATS[r], lon: SYNOPTIC_GRID_LONS[c] });
    }
  }

  const mid = Math.ceil(coords.length / 2);
  const chunks = [coords.slice(0, mid), coords.slice(mid)];

  const responses = await Promise.all(
    chunks.map((chunk) => {
      const latParam = chunk.map((pt) => pt.lat).join(",");
      const lonParam = chunk.map((pt) => pt.lon).join(",");
      const url = `${OPEN_METEO_ENDPOINT}?latitude=${latParam}&longitude=${lonParam}&current=pressure_msl`;
      return fetchJsonWithTimeout(url, 11000);
    })
  );

  const rows = SYNOPTIC_GRID_LATS.length;
  const cols = SYNOPTIC_GRID_LONS.length;
  const rawGrid = Array.from({ length: rows }, () => new Array(cols).fill(NaN));

  chunks.forEach((chunk, chunkIdx) => {
    const resp = responses[chunkIdx];
    const arr = Array.isArray(resp) ? resp : [resp];
    chunk.forEach((pt, idx) => {
      const p = Number(arr[idx]?.current?.pressure_msl);
      if (Number.isFinite(p)) rawGrid[pt.r][pt.c] = p;
    });
  });

  // Verify at least 75% valid readings before caching/rendering
  let validCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (Number.isFinite(rawGrid[r][c])) validCount++;
    }
  }
  if (validCount < coords.length * 0.75) {
    throw new Error("Incomplete Open-Meteo synoptic grid");
  }

  const fetchedAt = Date.now();
  writeCache({ fetchedAt, grid: rawGrid });
  return analyzeSynopticGrid(rawGrid, fetchedAt);
}
