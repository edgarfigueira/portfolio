/**
 * Configuration for the Global Cyclone, Hurricane & Atlantic Storm Observatory (cyclones.html).
 * Reuses the exact 6-basemap gallery from earthquakes/config.js.
 */

import { BASEMAPS } from "../earthquakes/config.js";

export { BASEMAPS };

export const INITIAL_VIEW = {
  center: [26, -34],
  desktopZoom: 2.5,
  mobileZoom: 2,
  minZoom: 2,
  maxZoom: 13
};

/** Focus bounds covering Azores, Madeira, Canary Islands, and Mainland Portugal. */
export const MACARONESIA_ATLANTIC_BOUNDS = [
  [25.5, -36.5],
  [44.5, -5.0]
];

/** Saffir–Simpson Hurricane Wind Scale & Sub/Extratropical classifications (1-min sustained wind). */
export const SAFFIR_SIMPSON_SCALE = [
  { id: "CAT5", short: "Cat 5", rank: 7, minKt: 137, minKmh: 252, pressureLabel: "< 920 hPa", windLabel: "≥ 252 km/h (≥ 137 kt)", color: "#be123c" },
  { id: "CAT4", short: "Cat 4", rank: 6, minKt: 113, minKmh: 209, pressureLabel: "920–944 hPa", windLabel: "209–251 km/h (113–136 kt)", color: "#dc2626" },
  { id: "CAT3", short: "Cat 3", rank: 5, minKt: 96, minKmh: 178, pressureLabel: "945–964 hPa", windLabel: "178–208 km/h (96–112 kt)", color: "#ea580c" },
  { id: "CAT2", short: "Cat 2", rank: 4, minKt: 83, minKmh: 154, pressureLabel: "965–979 hPa", windLabel: "154–177 km/h (83–95 kt)", color: "#d97706" },
  { id: "CAT1", short: "Cat 1", rank: 3, minKt: 64, minKmh: 119, pressureLabel: "980–989 hPa", windLabel: "119–153 km/h (64–82 kt)", color: "#eab308" },
  { id: "TS", short: "TS", rank: 2, minKt: 34, minKmh: 63, pressureLabel: "990–1004 hPa", windLabel: "63–118 km/h (34–63 kt)", color: "#0284c7" },
  { id: "EX", short: "EX / TD", rank: 1, minKt: 0, minKmh: 0, pressureLabel: "≥ 950–1012 hPa", windLabel: "< 63 km/h (< 34 kt)", color: "#64748b" }
];

/** Filter tiers grouped cleanly into 5 full-width orange-active chips for Live & Historical filtering. */
export const CYCLONE_FILTER_TIERS = [
  { id: "MAJOR_45", cats: ["CAT5", "CAT4"], color: "#be123c", rank: 5 },
  { id: "MAJOR_3", cats: ["CAT3"], color: "#ea580c", rank: 4 },
  { id: "HUR_12", cats: ["CAT2", "CAT1"], color: "#eab308", rank: 3 },
  { id: "TS", cats: ["TS"], color: "#0284c7", rank: 2 },
  { id: "SUB_EX", cats: ["EX", "TD"], color: "#64748b", rank: 1 }
];

export const OCEAN_BASINS = [
  { id: "all" },
  { id: "MACARONESIA" },
  { id: "NATL" },
  { id: "EPAC" },
  { id: "WPAC" },
  { id: "IO_SH" }
];

export const SST_PRESETS = [
  { id: "azores", sstC: 22.0, label: "22 °C" },
  { id: "madeira", sstC: 24.0, label: "24 °C" },
  { id: "threshold", sstC: 26.5, label: "26.5 °C" },
  { id: "caribbean", sstC: 29.0, label: "29 °C" },
  { id: "gulf", sstC: 31.0, label: "31 °C" }
];

/** Synoptic & Coastal Meteorological Reference Stations (emphasis on Azores, Madeira, Mainland Portugal & Atlantic). */
export const SYNOPTIC_STATIONS = [
  { id: "flores", name: "Flores (IPMA)", regionId: "azores_w", lat: 39.455, lon: -31.131 },
  { id: "horta", name: "Horta · Faial (IPMA)", regionId: "azores_c", lat: 38.52, lon: -28.63 },
  { id: "angra", name: "Angra do Heroísmo · Terceira (IPMA)", regionId: "azores_c", lat: 38.655, lon: -27.22 },
  { id: "pdl", name: "Ponta Delgada · São Miguel (IPMA)", regionId: "azores_e", lat: 37.741, lon: -25.697 },
  { id: "santamaria", name: "Santa Maria (IPMA)", regionId: "azores_e", lat: 36.971, lon: -25.171 },
  { id: "funchal", name: "Funchal (IPMA)", regionId: "madeira", lat: 32.647, lon: -16.891 },
  { id: "portosanto", name: "Porto Santo (IPMA)", regionId: "madeira", lat: 33.073, lon: -16.35 },
  { id: "figueira", name: "Figueira da Foz (IPMA)", regionId: "portugal", lat: 40.148, lon: -8.864 },
  { id: "lisboa", name: "Lisboa · Cabo da Roca (IPMA)", regionId: "portugal", lat: 38.78, lon: -9.498 },
  { id: "sagres", name: "Sagres (IPMA)", regionId: "portugal", lat: 37.023, lon: -8.996 },
  { id: "tenerife", name: "Santa Cruz de Tenerife (AEMET)", regionId: "canaries", lat: 28.463, lon: -16.251 },
  { id: "sal", name: "Sal (INMG)", regionId: "capeverde", lat: 16.741, lon: -22.949 },
  { id: "bermuda", name: "Bermuda Weather Service", regionId: "natl_w", lat: 32.364, lon: -64.678 },
  { id: "sanjuan", name: "San Juan (NWS)", regionId: "caribbean", lat: 18.439, lon: -66.002 },
  { id: "miami", name: "Miami · NOAA NHC", regionId: "florida", lat: 25.755, lon: -80.383 },
  { id: "neworleans", name: "New Orleans (NWS)", regionId: "gulf", lat: 29.993, lon: -90.258 },
  { id: "guam", name: "Guam · JTWC / NWS", regionId: "wpac", lat: 13.484, lon: 144.797 },
  { id: "tokyo", name: "Tokyo · JMA RSMC", regionId: "wpac", lat: 35.69, lon: 139.76 },
  { id: "reunion", name: "La Réunion · Météo-France RSMC", regionId: "swio", lat: -20.89, lon: 55.51 }
];

/** Reference Climatological Cyclogenesis Belts (26.5 °C SST tropical genesis zone & North Atlantic–Macaronesia recurvature track). */
export const CYCLOGENESIS_CORRIDORS = [
  {
    id: "mdr-natl",
    coords: [
      [10, -20],
      [10, -62],
      [21, -62],
      [21, -20],
      [10, -20]
    ],
    dashed: true
  },
  {
    id: "macaronesia-recurve",
    coords: [
      [24, -55],
      [30, -43],
      [36.5, -31],
      [39.5, -26],
      [40.2, -9.5]
    ],
    dashed: false
  }
];
