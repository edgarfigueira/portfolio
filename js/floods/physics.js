/**
 * Hydrology & Open-Channel Flood Hydraulics Utilities:
 * - Rational Method peak discharge: Qp = 0.278 * C * I * A * ARF(A)  [m³/s]
 * - Manning open-channel mean velocity: v = (1/n) * Rh^(2/3) * S^(1/2)  [m/s]
 * - Kirpich time of concentration: tc = 0.01947 * L^0.77 * S^-0.385  [minutes]
 * - Kleitz–Seddon kinematic flood-wave celerity: cw = (5/3) * v
 * - Return-period severity classification (GloFAS / Copernicus EMS thresholds)
 * - Nearest GloFAS river stations + flood-wave routing ETA
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";
import { FLOOD_SEVERITY_SCALE, GLOFAS_GAUGE_STATIONS } from "./config.js";

/** Classify flood severity ID from GloFAS discharge ratio (Q / Q_mean) or return period (years). */
export function classifyFloodSeverity({ ratio = null, returnPeriodYr = null, alertLevel = null } = {}) {
  const al = String(alertLevel || "").toUpperCase();
  if (al === "EXTREME" || al === "RED_EXTREME") return "EXTREME";
  if (al === "RED" || al === "WARNING") return "WARNING";
  if (al === "ORANGE" || al === "WATCH") return "WATCH";
  if (al === "GREEN" || al === "ADVISORY") return "ADVISORY";

  if (Number.isFinite(returnPeriodYr) && returnPeriodYr > 0) {
    if (returnPeriodYr >= 50) return "EXTREME";
    if (returnPeriodYr >= 20) return "WARNING";
    if (returnPeriodYr >= 5) return "WATCH";
    if (returnPeriodYr >= 2) return "ADVISORY";
    return "NORMAL";
  }

  if (Number.isFinite(ratio) && ratio > 0) {
    if (ratio >= 4.0) return "EXTREME";
    if (ratio >= 2.8) return "WARNING";
    if (ratio >= 1.9) return "WATCH";
    if (ratio >= 1.35) return "ADVISORY";
  }
  return "NORMAL";
}

export function getSeverityMeta(sevId) {
  return (
    FLOOD_SEVERITY_SCALE.find((s) => s.id === sevId) ||
    FLOOD_SEVERITY_SCALE[FLOOD_SEVERITY_SCALE.length - 1]
  );
}

/**
 * Rational Method Peak Discharge Qp (m³/s) with standard UK/WMO Areal Reduction Factor (ARF)
 * so large basins remain physically realistic alongside flash-flood urban/island catchments.
 */
export function rationalPeakDischargeM3s(runoffC, rainMmH, areaKm2) {
  const C = Math.max(0.1, Math.min(0.95, Number(runoffC) || 0.5));
  const I = Math.max(2, Number(rainMmH) || 35);
  const A = Math.max(1, Number(areaKm2) || 50);
  // Areal Reduction Factor decays gently for large catchments (> 25 km²)
  const arf = A <= 25 ? 1 : Math.max(0.28, 1 - 0.14 * Math.log10(A / 25));
  return +(0.278 * C * I * A * arf).toFixed(1);
}

/** Manning's Open-Channel Flow Velocity v (m/s) from slope (%) and hydraulic radius estimate. */
export function manningVelocityMs(slopePct, manningN = 0.035, areaKm2 = 100) {
  const S = Math.max(0.0002, (Number(slopePct) || 0.5) / 100);
  const n = Math.max(0.015, Math.min(0.12, Number(manningN) || 0.035));
  // Empirical hydraulic radius Rh (m) scaling with basin size (~1.1 m small creek -> ~4.2 m large river)
  const Rh = Math.max(0.8, Math.min(4.8, 0.75 + 0.85 * Math.log10(Math.max(10, areaKm2))));
  const v = (1 / n) * Math.pow(Rh, 2 / 3) * Math.sqrt(S);
  return +Math.max(0.4, Math.min(9.5, v)).toFixed(2);
}

/** Kirpich Time of Concentration tc (hours) from catchment area (km²) and mean channel slope (%). */
export function kirpichConcentrationHours(areaKm2, slopePct) {
  const A = Math.max(1, Number(areaKm2) || 50);
  const S = Math.max(0.0005, (Number(slopePct) || 1.0) / 100);
  // Hack's Law main channel length L (m) ≈ 1400 * A^0.6
  const L = 1400 * Math.pow(A, 0.6);
  const tcMin = 0.01947 * Math.pow(L, 0.77) * Math.pow(S, -0.385);
  return +(Math.max(8, tcMin) / 60).toFixed(2);
}

/** Kleitz–Seddon Kinematic Flood-Wave Celerity (km/h) ≈ (5/3) * v_mean. */
export function floodWaveCelerityKmh(velocityMs) {
  return +((5 / 3) * Math.max(0.4, Number(velocityMs) || 1.5) * 3.6).toFixed(1);
}

/** Estimate qualitative return period from specific discharge q = Qp / A (m³/s/km²). */
export function estimateReturnPeriodFromSpecificQ(specificQ) {
  const q = Number(specificQ) || 0;
  if (q >= 8.0) return { yr: 100, sev: "EXTREME" };
  if (q >= 4.2) return { yr: 50, sev: "EXTREME" };
  if (q >= 2.2) return { yr: 20, sev: "WARNING" };
  if (q >= 1.1) return { yr: 5, sev: "WATCH" };
  if (q >= 0.45) return { yr: 2, sev: "ADVISORY" };
  return { yr: 1, sev: "NORMAL" };
}

/** Proportional marker diameter by severity & optional inundated area. */
export function getFloodMarkerSize(sevId, isSelected = false) {
  const map = { EXTREME: 24, WARNING: 22, WATCH: 19, ADVISORY: 17, NORMAL: 15 };
  const base = map[sevId] || 17;
  return isSelected ? base + 5 : base;
}

/** Format discharge cleanly (e.g. "2 450 m³/s" or "128.4 m³/s"). */
export function formatDischarge(q) {
  const n = Number(q);
  if (!Number.isFinite(n)) return "—";
  if (n >= 1000) return `${Math.round(n).toLocaleString("en-US").replaceAll(",", " ")} m³/s`;
  if (n >= 100) return `${Math.round(n)} m³/s`;
  return `${n.toFixed(1)} m³/s`;
}

/** Format duration hours cleanly ("42m", "3h 15m", "2.4d"). */
export function formatHydroDuration(hours) {
  if (!Number.isFinite(hours) || hours < 0) return "—";
  const mins = Math.round(hours * 60);
  if (mins < 60) return `${mins}m`;
  const hh = Math.floor(mins / 60);
  const mm = mins % 60;
  if (hh >= 48) return `${(hours / 24).toFixed(1)}d`;
  return `${hh}h ${String(mm).padStart(2, "0")}m`;
}

/**
 * Compute nearest GloFAS river gauging stations (+ optional user GPS) with
 * flood-wave kinematic routing ETA based on Kleitz–Seddon celerity.
 */
export function computeNearestGaugesRouting(item, celerityKmh = 12, userLocation = null, limit = 4) {
  const lat = Number(item?.lat);
  const lon = Number(item?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const speed = Math.max(2, Number(celerityKmh) || 12);

  const candidates = GLOFAS_GAUGE_STATIONS.map((st) => ({ ...st, isUser: false }));
  const uLat = userLocation?.lat;
  const uLon = userLocation?.lng ?? userLocation?.lon;
  if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
    candidates.push({
      id: "user",
      name: "GPS",
      basin: "GPS",
      region: "GPS",
      lat: uLat,
      lon: uLon,
      isUser: true
    });
  }

  const rows = candidates.map((st) => {
    const distKm = haversineKm(lat, lon, st.lat, st.lon);
    return {
      ...st,
      distKm,
      etaHours: distKm / speed
    };
  });

  rows.sort((a, b) => a.distKm - b.distKm);
  const top = rows.slice(0, limit);
  const uRow = rows.find((r) => r.isUser);
  if (uRow && !top.some((r) => r.isUser)) top.push(uRow);
  return top;
}
