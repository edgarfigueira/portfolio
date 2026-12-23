/**
 * Shallow-water tsunami propagation physics utilities.
 * - Celerity: c = sqrt(g * h)
 * - Wavelength: lambda = c * T
 * - Green's Law shoaling: Hc = H0 * (h0 / hc)^(1/4)
 * - Soloviev–Imamura tsunami intensity: I = 0.5 + log2(H)
 * - Nearest DART® buoy detection ETA & coastal station ETAs
 */

import { haversineKm } from "../earthquakes/utils/cartography.js";
import { COASTAL_STATIONS, DART_BUOYS } from "./config.js";

const GRAVITY = 9.80665;

/** Wave phase speed in m/s for ocean depth h (meters). */
export function waveCelerityMs(depthM) {
  const h = Math.max(1, Number(depthM) || 4000);
  return Math.sqrt(GRAVITY * h);
}

/** Wave phase speed in km/h. */
export function waveCelerityKmh(depthM) {
  return waveCelerityMs(depthM) * 3.6;
}

/** Wavelength in km given ocean depth (m) and wave period (minutes). */
export function wavelengthKm(depthM, periodMin = 15) {
  const T = Math.max(1, Number(periodMin) || 15) * 60;
  return (waveCelerityMs(depthM) * T) / 1000;
}

/** Green's Law coastal wave height amplification (m) from deep ocean (h0) to shallow shore (hc). */
export function greensLawHeightM(deepWaveM, deepDepthM, coastalDepthM = 10) {
  const h0 = Math.max(1, Number(deepDepthM) || 4000);
  const hc = Math.max(0.5, Number(coastalDepthM) || 10);
  const H0 = Math.max(0.01, Number(deepWaveM) || 0.5);
  return H0 * Math.pow(h0 / hc, 0.25);
}

/** Soloviev–Imamura tsunami intensity I = 0.5 + log2(H_avg). */
export function solovievIntensity(runupM) {
  const h = Number(runupM);
  if (!Number.isFinite(h) || h <= 0) return null;
  return 0.5 + Math.log2(h);
}

/** Proportional marker/legend radius (px) scaled logarithmically by run-up height (m). */
export function getRunupRadius(heightM) {
  const h = Number(heightM);
  if (!Number.isFinite(h) || h <= 0) return 6;
  if (h >= 15) return 18;
  if (h >= 6) return 14;
  if (h >= 2) return 10;
  if (h >= 0.5) return 7;
  return 5.5;
}

/** Travel time in hours for great-circle distance (km) and effective ocean depth (m). */
export function travelTimeHours(distanceKm, depthM = 4000) {
  const cKmh = waveCelerityKmh(depthM);
  if (cKmh <= 0) return 0;
  return distanceKm / cKmh;
}

/** Format hours as compact HHh MMm string. */
export function formatEta(hours) {
  if (!Number.isFinite(hours) || hours < 0) return "—";
  const totalMin = Math.round(hours * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  if (hh === 0) return `${mm}m`;
  return `${hh}h ${String(mm).padStart(2, "0")}m`;
}

/** Compute nearest coastal station ETAs plus optional user GPS point. */
export function computeNearestEtas(lat, lon, depthM = 4000, userLocation = null, limit = 5) {
  const list = COASTAL_STATIONS.map((st) => {
    const distKm = haversineKm(lat, lon, st.lat, st.lon);
    return {
      ...st,
      distKm,
      etaHours: travelTimeHours(distKm, depthM),
      isUser: false
    };
  });

  const uLat = userLocation?.lat;
  const uLon = userLocation?.lng ?? userLocation?.lon;
  if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
    const distKm = haversineKm(lat, lon, uLat, uLon);
    list.push({
      id: "user",
      name: "GPS",
      lat: uLat,
      lon: uLon,
      distKm,
      etaHours: travelTimeHours(distKm, depthM),
      isUser: true
    });
  }

  list.sort((a, b) => a.distKm - b.distKm);
  const nearest = list.slice(0, limit);
  const userEntry = list.find((item) => item.isUser);
  if (userEntry && !nearest.some((item) => item.isUser)) {
    nearest.push(userEntry);
  }
  return nearest;
}

/** Find nearest NOAA DART® deep-ocean buoy for early tsunami confirmation ETA. */
export function findNearestDartBuoy(lat, lon, depthM = 4000) {
  let best = null;
  for (const buoy of DART_BUOYS) {
    const distKm = haversineKm(lat, lon, buoy.lat, buoy.lon);
    if (!best || distKm < best.distKm) {
      best = {
        ...buoy,
        distKm,
        etaHours: travelTimeHours(distKm, depthM)
      };
    }
  }
  return best;
}

/** Radius in meters of the tsunami wave front after elapsedHours at depthM. */
export function waveFrontRadiusMeters(elapsedHours, depthM = 4000) {
  return waveCelerityMs(depthM) * Math.max(0, elapsedHours) * 3600;
}
