/**
 * Configuration for the Global Tsunami Atlas (tsunamis.html).
 * Reuses the exact 6-basemap gallery from earthquakes/config.js.
 */

import { BASEMAPS } from "../earthquakes/config.js";

export { BASEMAPS };

export const INITIAL_VIEW = {
  center: [22, -20],
  desktopZoom: 2.5,
  mobileZoom: 2,
  minZoom: 2,
  maxZoom: 14
};

export const NORTH_ATLANTIC_BOUNDS = [
  [25, -45],
  [46, -4]
];

export const TSUNAMI_ALERT_TIERS = [
  { id: "WARNING", rank: 4, color: "#dc2626" },
  { id: "WATCH", rank: 3, color: "#ea580c" },
  { id: "ADVISORY", rank: 2, color: "#d97706" },
  { id: "STATEMENT", rank: 1, color: "#0284c7" },
  { id: "HISTORICAL", rank: 0, color: "#0e7490" }
];

export const CAUSE_TYPES = [
  { id: "all" },
  { id: "earthquake" },
  { id: "volcano" },
  { id: "landslide" },
  { id: "meteorological" }
];

export const SOLOVIEV_SCALE = [
  { intensity: -1, heightLabel: "< 0.3 m", color: "#0ea5e9" },
  { intensity: 0, heightLabel: "0.5–1 m", color: "#0284c7" },
  { intensity: 1, heightLabel: "1.5–2 m", color: "#22c55e" },
  { intensity: 2, heightLabel: "3–4 m", color: "#eab308" },
  { intensity: 3, heightLabel: "6–8 m", color: "#ea580c" },
  { intensity: 4, heightLabel: "≥ 12 m", color: "#dc2626" }
];

export const BATHYMETRY_PRESETS = [
  { id: "coastal", depthM: 50, label: "50 m" },
  { id: "shelf", depthM: 200, label: "200 m" },
  { id: "slope", depthM: 1500, label: "1.5 km" },
  { id: "abyssal", depthM: 4000, label: "4 km" },
  { id: "trench", depthM: 6500, label: "6.5 km" }
];

export const COASTAL_STATIONS = [
  { id: "lisbon", name: "Lisboa", lat: 38.707, lon: -9.136 },
  { id: "pdl", name: "Ponta Delgada (Açores)", lat: 37.739, lon: -25.668 },
  { id: "funchal", name: "Funchal (Madeira)", lat: 32.648, lon: -16.908 },
  { id: "cadiz", name: "Cádiz", lat: 36.529, lon: -6.292 },
  { id: "vigo", name: "Vigo", lat: 42.24, lon: -8.72 },
  { id: "brest", name: "Brest", lat: 48.39, lon: -4.486 },
  { id: "reykjavik", name: "Reykjavík", lat: 64.147, lon: -21.943 },
  { id: "stjohns", name: "St. John's", lat: 47.561, lon: -52.712 },
  { id: "sanjuan", name: "San Juan", lat: 18.466, lon: -66.106 },
  { id: "hilo", name: "Hilo (Hawaii)", lat: 19.724, lon: -155.088 },
  { id: "tokyo", name: "Tokyo Bay", lat: 35.443, lon: 139.638 },
  { id: "padang", name: "Padang", lat: -0.947, lon: 100.417 },
  { id: "valparaiso", name: "Valparaíso", lat: -33.047, lon: -71.613 },
  { id: "messina", name: "Messina", lat: 38.193, lon: 15.554 },
  { id: "crete", name: "Heraklion", lat: 35.339, lon: 25.144 }
];

/** Key active NOAA NDBC DART® tsunami detection buoy stations (deep ocean reference layer). */
export const DART_BUOYS = [
  { id: "44401", name: "DART 44401 · Bermuda", basin: "North Atlantic", lat: 37.56, lon: -50.0 },
  { id: "44402", name: "DART 44402 · SE New Jersey", basin: "North Atlantic", lat: 39.25, lon: -70.6 },
  { id: "44403", name: "DART 44403 · SE Cape Hatteras", basin: "North Atlantic", lat: 36.12, lon: -73.0 },
  { id: "41420", name: "DART 41420 · Puerto Rico Trench", basin: "Caribbean / Atlantic", lat: 23.48, lon: -67.64 },
  { id: "41421", name: "DART 41421 · Hispaniola", basin: "Caribbean / Atlantic", lat: 23.38, lon: -63.9 },
  { id: "41424", name: "DART 41424 · South Carolina", basin: "North Atlantic", lat: 32.94, lon: -72.46 },
  { id: "41425", name: "DART 41425 · NE Puerto Rico", basin: "Caribbean / Atlantic", lat: 21.6, lon: -61.8 },
  { id: "42407", name: "DART 42407 · S Puerto Rico", basin: "Caribbean Sea", lat: 15.27, lon: -68.24 },
  { id: "42409", name: "DART 42409 · W Gulf of Mexico", basin: "Gulf of Mexico", lat: 26.97, lon: -90.33 },
  { id: "46402", name: "DART 46402 · S Unalaska", basin: "North Pacific", lat: 51.07, lon: -164.0 },
  { id: "46403", name: "DART 46403 · SE Shumagin", basin: "North Pacific", lat: 52.65, lon: -156.94 },
  { id: "46404", name: "DART 46404 · W Astoria (Cascadia)", basin: "NE Pacific", lat: 45.85, lon: -128.78 },
  { id: "46407", name: "DART 46407 · W Newport", basin: "NE Pacific", lat: 42.68, lon: -128.88 },
  { id: "46409", name: "DART 46409 · SE Kodiak", basin: "North Pacific", lat: 55.3, lon: -148.51 },
  { id: "46411", name: "DART 46411 · W Mendocino", basin: "NE Pacific", lat: 39.34, lon: -127.06 },
  { id: "46412", name: "DART 46412 · SW San Diego", basin: "NE Pacific", lat: 32.45, lon: -120.57 },
  { id: "21413", name: "DART 21413 · SE Tokyo", basin: "NW Pacific", lat: 30.52, lon: 152.12 },
  { id: "21418", name: "DART 21418 · NE Tokyo (Japan Trench)", basin: "NW Pacific", lat: 38.71, lon: 148.69 },
  { id: "21419", name: "DART 21419 · SE Kuril", basin: "NW Pacific", lat: 44.45, lon: 155.73 },
  { id: "51407", name: "DART 51407 · W Hawaii", basin: "Central Pacific", lat: 19.62, lon: -156.51 },
  { id: "51425", name: "DART 51425 · NW Samoa", basin: "South Pacific", lat: -9.51, lon: -176.24 },
  { id: "55012", name: "DART 55012 · Coral Sea", basin: "SW Pacific", lat: -15.66, lon: 158.45 },
  { id: "55023", name: "DART 55023 · Tasman Sea", basin: "SW Pacific", lat: -14.79, lon: 153.55 },
  { id: "52406", name: "DART 52406 · NE Solomon", basin: "SW Pacific", lat: -5.3, lon: 165.0 },
  { id: "32401", name: "DART 32401 · W Arica (Chile)", basin: "SE Pacific", lat: -19.29, lon: -74.7 },
  { id: "32402", name: "DART 32402 · W Caldera (Chile)", basin: "SE Pacific", lat: -26.74, lon: -73.98 },
  { id: "32412", name: "DART 32412 · SW Lima (Peru)", basin: "SE Pacific", lat: -17.98, lon: -86.39 },
  { id: "23401", name: "DART 23401 · Andaman Sea", basin: "Indian Ocean", lat: 8.9, lon: 88.54 },
  { id: "53401", name: "DART 53401 · S Java", basin: "Indian Ocean", lat: -11.9, lon: 109.2 },
  { id: "23228", name: "DART 23228 · Bay of Bengal", basin: "Indian Ocean", lat: 13.6, lon: 92.8 },
  { id: "56001", name: "DART 56001 · NW Australia", basin: "Indian Ocean", lat: -13.94, lon: 110.0 }
];
