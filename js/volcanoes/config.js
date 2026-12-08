/**
 * Configuration constants for the Global Volcano Observatory.
 */

export const INITIAL_VIEW = {
  center: [24, -18],
  zoom: 2,
  minZoom: 2,
  maxZoom: 14
};

export const MACARONESIA_BOUNDS = [
  [27.0, -32.5],
  [40.2, -13.0]
];

export const BASEMAPS = {
  light: {
    id: "light",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
    maxZoom: 19
  },
  dark: {
    id: "dark",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
    maxZoom: 19
  },
  satellite: {
    id: "satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution:
      'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>',
    maxZoom: 18
  },
  terrain: {
    id: "terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC-BY-SA</a>)',
    maxZoom: 17
  }
};

export const VOLCANO_APIS = {
  usgsElevated: "https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes",
  usgsVolcano: "https://volcanoes.usgs.gov/hans-public/api/volcano/getVolcano/",
  eonetOpen: "https://eonet.gsfc.nasa.gov/api/v3/events?category=volcanoes&status=open&limit=150",
  eonetClosed: "https://eonet.gsfc.nasa.gov/api/v3/events?category=volcanoes&status=closed&limit=250"
};

export const ALERT_TIERS = [
  { id: "RED", color: "#dc2626", rank: 4 },
  { id: "ORANGE", color: "#ea580c", rank: 3 },
  { id: "YELLOW", color: "#eab308", rank: 2 },
  { id: "GREEN", color: "#16a34a", rank: 1 },
  { id: "HISTORICAL", color: "#0284c7", rank: 0 }
];

export const VEI_SCALE = [
  { vei: 0, label: "VEI 0", descKey: "vei_0", color: "#64748b" },
  { vei: 1, label: "VEI 1", descKey: "vei_1", color: "#0ea5e9" },
  { vei: 2, label: "VEI 2", descKey: "vei_2", color: "#22c55e" },
  { vei: 3, label: "VEI 3", descKey: "vei_3", color: "#eab308" },
  { vei: 4, label: "VEI 4", descKey: "vei_4", color: "#f97316" },
  { vei: 5, label: "VEI 5", descKey: "vei_5", color: "#ea580c" },
  { vei: 6, label: "VEI 6", descKey: "vei_6", color: "#dc2626" },
  { vei: 7, label: "VEI 7–8", descKey: "vei_7", color: "#991b1b" }
];

export const MORPHOLOGY_TYPES = ["all", "stratovolcano", "shield", "caldera", "submarine"];
