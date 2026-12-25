/**
 * Configuration for the Global Flood & Hydrological Observatory (floods.html — Atlas de Inundações).
 * Reuses the exact 6-basemap gallery from earthquakes/config.js.
 */

import { BASEMAPS } from "../earthquakes/config.js";

export { BASEMAPS };

export const INITIAL_VIEW = {
  center: [32, -8],
  desktopZoom: 2.5,
  mobileZoom: 2,
  minZoom: 2,
  maxZoom: 13
};

/** Focus bounds covering Mainland Portugal, Madeira, Azores & Iberian Peninsula. */
export const IBERIA_ATLANTIC_BOUNDS = [
  [31.5, -32.5],
  [44.2, 4.5]
];

/** GloFAS / Copernicus EMS Return-Period & Flood Severity Scale. */
export const FLOOD_SEVERITY_SCALE = [
  { id: "EXTREME", short: "RP 50y+", rank: 5, minRatio: 4.0, returnLabel: "≥ 50–100 yr", color: "#7e22ce" },
  { id: "WARNING", short: "RP 20y", rank: 4, minRatio: 2.8, returnLabel: "20–50 yr", color: "#dc2626" },
  { id: "WATCH", short: "RP 5y", rank: 3, minRatio: 1.9, returnLabel: "5–20 yr", color: "#ea580c" },
  { id: "ADVISORY", short: "RP 2y", rank: 2, minRatio: 1.35, returnLabel: "2–5 yr", color: "#eab308" },
  { id: "NORMAL", short: "Base", rank: 1, minRatio: 0, returnLabel: "< 2 yr", color: "#0284c7" }
];

export const FLOOD_CAUSES = [
  { id: "all" },
  { id: "fluvial" },
  { id: "flash" },
  { id: "coastal" },
  { id: "dam_glof" }
];

export const HYDRO_REGIONS = [
  { id: "all" },
  { id: "IBERIA_PT" },
  { id: "EUROPE" },
  { id: "AMERICAS" },
  { id: "ASIA_PAC" },
  { id: "AFRICA_ME" }
];

/** Hydrological catchment presets (Runoff coefficient C, Manning n, representative slope %). */
export const CATCHMENT_PRESETS = [
  { id: "urban", C: 0.85, n: 0.022, slopePct: 1.2, areaKm2: 35, label: "C=0.85" },
  { id: "madeira", C: 0.72, n: 0.04, slopePct: 6.5, areaKm2: 45, label: "C=0.72" },
  { id: "tagus", C: 0.45, n: 0.032, slopePct: 0.35, areaKm2: 1800, label: "C=0.45" },
  { id: "agri", C: 0.35, n: 0.045, slopePct: 0.8, areaKm2: 350, label: "C=0.35" },
  { id: "forest", C: 0.2, n: 0.065, slopePct: 2.2, areaKm2: 240, label: "C=0.20" }
];

/**
 * 22 Global & Iberian GloFAS v4 River Discharge Monitoring Gauges
 * (queried live via flood-api.open-meteo.com/v1/flood for real-time 28-day hydrographs).
 */
export const GLOFAS_GAUGE_STATIONS = [
  { id: "tejo-santarem", name: "Rio Tejo · Santarém", basin: "Tejo", region: "IBERIA_PT", lat: 39.236, lon: -8.685 },
  { id: "douro-regua", name: "Rio Douro · Peso da Régua", basin: "Douro", region: "IBERIA_PT", lat: 41.163, lon: -7.787 },
  { id: "mondego-coimbra", name: "Rio Mondego · Coimbra", basin: "Mondego", region: "IBERIA_PT", lat: 40.205, lon: -8.429 },
  { id: "guadiana-mertola", name: "Rio Guadiana · Mértola", basin: "Guadiana", region: "IBERIA_PT", lat: 37.638, lon: -7.661 },
  { id: "vouga-aveiro", name: "Rio Vouga · Aveiro", basin: "Vouga", region: "IBERIA_PT", lat: 40.692, lon: -8.528 },
  { id: "tamega-amarante", name: "Rio Tâmega · Amarante", basin: "Douro / Tâmega", region: "IBERIA_PT", lat: 41.269, lon: -8.078 },
  { id: "funchal-madeira", name: "Ribeiras do Funchal · Madeira", basin: "Madeira", region: "IBERIA_PT", lat: 32.652, lon: -16.908 },
  { id: "sao-miguel-acores", name: "Ribeira Grande · São Miguel", basin: "Açores", region: "IBERIA_PT", lat: 37.819, lon: -25.519 },
  { id: "ebro-zaragoza", name: "Río Ebro · Zaragoza", basin: "Ebro", region: "IBERIA_PT", lat: 41.656, lon: -0.877 },
  { id: "guadalquivir-sevilla", name: "Río Guadalquivir · Sevilla", basin: "Guadalquivir", region: "IBERIA_PT", lat: 37.388, lon: -6.002 },
  { id: "turia-valencia", name: "Río Turia / Poyo · Valencia", basin: "Júcar / Turia", region: "IBERIA_PT", lat: 39.462, lon: -0.42 },
  { id: "rhine-cologne", name: "Rhine · Köln", basin: "Rhine", region: "EUROPE", lat: 50.938, lon: 6.961 },
  { id: "danube-budapest", name: "Danube · Budapest", basin: "Danube", region: "EUROPE", lat: 47.498, lon: 19.048 },
  { id: "seine-paris", name: "Seine · Paris", basin: "Seine", region: "EUROPE", lat: 48.853, lon: 2.35 },
  { id: "po-ferrara", name: "Po · Pontelagoscuro / Ferrara", basin: "Po", region: "EUROPE", lat: 44.888, lon: 11.608 },
  { id: "mississippi-stlouis", name: "Mississippi · St. Louis", basin: "Mississippi", region: "AMERICAS", lat: 38.627, lon: -90.184 },
  { id: "guaiba-portoalegre", name: "Lago Guaíba · Porto Alegre", basin: "Jacuí / Guaíba", region: "AMERICAS", lat: -30.032, lon: -51.23 },
  { id: "amazon-manaus", name: "Amazonas / Negro · Manaus", basin: "Amazon", region: "AMERICAS", lat: -3.136, lon: -60.025 },
  { id: "brahmaputra-dhaka", name: "Brahmaputra · Bahadurabad", basin: "Ganges–Brahmaputra", region: "ASIA_PAC", lat: 25.15, lon: 89.705 },
  { id: "indus-sukkur", name: "Indus · Sukkur Barrage", basin: "Indus", region: "ASIA_PAC", lat: 27.692, lon: 68.856 },
  { id: "yangtze-wuhan", name: "Yangtze · Wuhan", basin: "Yangtze", region: "ASIA_PAC", lat: 30.585, lon: 114.298 },
  { id: "nile-khartoum", name: "Nile · Khartoum", basin: "Nile", region: "AFRICA_ME", lat: 15.61, lon: 32.51 }
];

/** Schematic Hydrological River Corridors (Iberia & Major Global Floodplains) for reference overlay. */
export const MAJOR_RIVER_CORRIDORS = [
  { id: "tejo", name: "Rio Tejo", coords: [[40.32, -1.69], [39.86, -4.02], [39.82, -6.0], [39.66, -7.54], [39.46, -8.2], [39.24, -8.69], [38.71, -9.14]] },
  { id: "douro", name: "Rio Douro", coords: [[41.98, -2.8], [41.5, -5.75], [41.28, -6.5], [41.16, -7.79], [41.14, -8.67]] },
  { id: "mondego", name: "Rio Mondego", coords: [[40.42, -7.55], [40.35, -8.06], [40.21, -8.43], [40.15, -8.86]] },
  { id: "guadiana", name: "Rio Guadiana", coords: [[39.0, -3.5], [38.88, -6.97], [38.2, -7.5], [37.64, -7.66], [37.18, -7.4]] },
  { id: "ebro", name: "Río Ebro", coords: [[43.0, -4.4], [42.46, -2.45], [41.66, -0.88], [40.72, 0.85]] },
  { id: "rhine", name: "Rhine", coords: [[47.56, 7.59], [49.49, 8.46], [50.36, 7.6], [50.94, 6.96], [51.92, 4.48]] },
  { id: "danube", name: "Danube", coords: [[48.4, 10.0], [48.21, 16.37], [47.5, 19.05], [44.82, 20.46], [45.2, 29.6]] },
  { id: "mississippi", name: "Mississippi", coords: [[44.98, -93.26], [38.63, -90.18], [35.15, -90.05], [29.95, -90.07]] },
  { id: "amazon", name: "Amazonas", coords: [[-3.74, -73.25], [-3.14, -60.02], [-2.44, -54.71], [-0.03, -51.05]] },
  { id: "ganges-brahmaputra", name: "Ganges–Brahmaputra", coords: [[27.47, 94.91], [26.18, 91.74], [25.15, 89.71], [23.81, 90.41], [22.3, 90.7]] },
  { id: "indus", name: "Indus", coords: [[34.0, 72.7], [31.5, 70.9], [27.69, 68.86], [24.2, 67.6]] },
  { id: "yangtze", name: "Yangtze", coords: [[29.56, 106.55], [30.7, 111.28], [30.58, 114.3], [31.23, 121.47]] }
];
