/**
 * Tropical & Extratropical Cyclone Meteorology & Physics Utilities:
 * - Unit conversions: knots <-> km/h
 * - Saffir–Simpson classification from 1-min sustained wind (knots)
 * - Atkinson & Holliday (1977) / Holland (1980) Wind–Pressure relationship:
 *   Vmax (kt) = 6.7 * (1013 - Pc)^0.644
 * - Emanuel (1988) SST Maximum Potential Intensity (MPI) thermodynamic cap
 * - Structural wind radii R34 / R50 / R64 (km)
 * - Coastal Storm Surge estimate (inverted barometer + wind stress)
 * - Accumulated Cyclone Energy: ACE = 10^-4 * sum(Vmax_kt^2) for 6-hourly V >= 35 kt
 * - Closest Point of Approach (CPA) & translation ETA to Azores/Madeira/Portugal/Atlantic stations
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";
import { CYCLONE_FILTER_TIERS, SAFFIR_SIMPSON_SCALE, SYNOPTIC_STATIONS } from "./config.js";

const AMBIENT_PRESSURE_HPA = 1013;

export function ktToKmh(kt) {
  const v = Number(kt);
  return Number.isFinite(v) ? v * 1.852 : 0;
}

export function kmhToKt(kmh) {
  const v = Number(kmh);
  return Number.isFinite(v) ? v / 1.852 : 0;
}

/** Determine Saffir–Simpson category ID from sustained wind in knots (and optional extratropical flag). */
export function classifyCyclone(windKt, isExtratropical = false) {
  const kt = Number(windKt) || 0;
  if (kt >= 137) return "CAT5";
  if (kt >= 113) return "CAT4";
  if (kt >= 96) return "CAT3";
  if (kt >= 83) return "CAT2";
  if (kt >= 64) return "CAT1";
  if (kt >= 34) return isExtratropical ? "EX" : "TS";
  return "EX";
}

export function getCategoryMeta(catId) {
  return (
    SAFFIR_SIMPSON_SCALE.find((s) => s.id === catId) ||
    SAFFIR_SIMPSON_SCALE[SAFFIR_SIMPSON_SCALE.length - 1]
  );
}

export function getTierForCategory(catId) {
  const found = CYCLONE_FILTER_TIERS.find((t) => t.cats.includes(catId));
  return found ? found.id : "SUB_EX";
}

/** Atkinson & Holliday (1977) empirical gradient wind from central pressure Pc (hPa). */
export function windKtFromPressure(pcHpa, forwardKmh = 20) {
  const pc = Math.min(1012, Math.max(860, Number(pcHpa) || 980));
  const dp = Math.max(1, AMBIENT_PRESSURE_HPA - pc);
  const baseKt = 6.7 * Math.pow(dp, 0.644);
  const transBonusKt = 0.5 * kmhToKt(Math.max(0, Number(forwardKmh) || 0));
  return Math.round(baseKt + transBonusKt);
}

/** Inverse pressure estimate from wind speed (kt) when pressure is missing in live feeds. */
export function estimatePressureFromWindKt(windKt) {
  const v = Math.max(20, Number(windKt) || 45);
  const dp = Math.pow(v / 6.7, 1 / 0.644);
  return Math.round(Math.max(870, Math.min(1010, AMBIENT_PRESSURE_HPA - dp)));
}

/** Emanuel-inspired thermodynamic Maximum Potential Intensity (MPI) in knots from SST (°C). */
export function mpiWindKtFromSst(sstC) {
  const sst = Number(sstC) ?? 27;
  if (sst < 20) return 45;
  if (sst < 24.5) return Math.round(45 + (sst - 20) * 5.2); // Sub/post-tropical transition regime (Azores/Madeira)
  if (sst < 26.5) return Math.round(68 + (sst - 24.5) * 11); // Marginal Cat 1–2 threshold
  // Above 26.5 °C cyclogenesis threshold: steep thermodynamic potential growth
  return Math.round(Math.min(185, 90 + (sst - 26.5) * 19.5));
}

/** Structural wind radii estimates (km) for 34 kt (gale), 50 kt (storm), and 64 kt (hurricane). */
export function estimateWindRadiiKm(windKt, lat = 25) {
  const v = Math.max(25, Number(windKt) || 50);
  const latFactor = 1 + Math.min(0.45, Math.max(0, (Math.abs(lat) - 20) * 0.015)); // High-latitude wind-field expansion (e.g. Lorenzo/Sandy)
  const r34 = v >= 34 ? Math.round((85 + (v - 34) * 1.95) * latFactor) : 0;
  const r50 = v >= 50 ? Math.round((45 + (v - 50) * 1.15) * latFactor) : 0;
  const r64 = v >= 64 ? Math.round((24 + (v - 64) * 0.68) * latFactor) : 0;
  return { r34, r50, r64 };
}

/** Coastal storm surge estimate (m): inverted barometer (~1 cm/hPa) + quadratic wind stress + forward speed factor. */
export function estimateStormSurgeM(pcHpa, windKt, forwardKmh = 22) {
  const pc = Math.min(1013, Math.max(865, Number(pcHpa) || 985));
  const v = Math.max(20, Number(windKt) || 50);
  const f = Math.max(5, Number(forwardKmh) || 20);
  const ibM = (AMBIENT_PRESSURE_HPA - pc) * 0.01;
  const windSetupM = Math.pow(v / 36, 2.08) * 0.36 * (1 + Math.min(0.3, f / 130));
  return +(ibM + windSetupM).toFixed(2);
}

/** Compute Accumulated Cyclone Energy (10^4 kt^2) from track points [[lat, lon, windKt, presHpa, timeLabel], ...]. */
export function computeTrackAce(track = []) {
  if (!Array.isArray(track) || !track.length) return 0;
  let sum = 0;
  for (const pt of track) {
    const v = Number(pt[2]) || 0;
    if (v >= 35) sum += (v * v) / 10000;
  }
  return +sum.toFixed(1);
}

/** Proportional legend / marker radius helper. */
export function getCycloneMarkerSize(catId, isSelected = false) {
  const map = { CAT5: 25, CAT4: 23, CAT3: 21, CAT2: 19, CAT1: 18, TS: 16, EX: 15, TD: 15 };
  const base = map[catId] || 16;
  return isSelected ? base + 5 : base;
}

/** Format translation ETA hours cleanly. */
export function formatEtaHours(hours) {
  if (!Number.isFinite(hours) || hours < 0) return "—";
  const mins = Math.round(hours * 60);
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  if (hh >= 48) {
    const days = (hours / 24).toFixed(1);
    return `${days}d`;
  }
  return hh === 0 ? `${mm}m` : `${hh}h ${String(mm).padStart(2, "0")}m`;
}

/**
 * Compute Closest Point of Approach (CPA) along a storm track (or current position)
 * to Azores, Madeira, Portugal & Atlantic stations (+ optional user GPS).
 */
export function computeNearestStationsCpa(item, forwardKmh = 25, userLocation = null, limit = 4) {
  const pts =
    Array.isArray(item?.track) && item.track.length > 0
      ? item.track
      : [[item.lat, item.lon, item.maxWindKt || 50]];
  const curLat = Number(item.lat);
  const curLon = Number(item.lon);
  const speed = Math.max(8, Number(forwardKmh) || 25);

  const candidates = SYNOPTIC_STATIONS.map((st) => ({ ...st, isUser: false }));
  const uLat = userLocation?.lat;
  const uLon = userLocation?.lng ?? userLocation?.lon;
  if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
    candidates.push({
      id: "user",
      name: "GPS",
      regionId: "gps",
      lat: uLat,
      lon: uLon,
      isUser: true
    });
  }

  const results = candidates.map((st) => {
    let minDistKm = Infinity;
    let cpaLat = curLat;
    let cpaLon = curLon;
    for (const p of pts) {
      const d = haversineKm(p[0], p[1], st.lat, st.lon);
      if (d < minDistKm) {
        minDistKm = d;
        cpaLat = p[0];
        cpaLon = p[1];
      }
    }
    const curDistKm = haversineKm(curLat, curLon, st.lat, st.lon);
    return {
      ...st,
      cpaDistKm: minDistKm,
      curDistKm,
      cpaLat,
      cpaLon,
      etaHours: curDistKm / speed
    };
  });

  results.sort((a, b) => a.cpaDistKm - b.cpaDistKm);
  const top = results.slice(0, limit);
  const userRow = results.find((r) => r.isUser);
  if (userRow && !top.some((r) => r.isUser)) top.push(userRow);
  return top;
}
