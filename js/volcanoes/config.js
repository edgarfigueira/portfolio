/**
 * Configuration constants for the Global Volcanic Atlas (volcanoes.html).
 * Reuses the exact 6-basemap gallery from earthquakes/config.js so all
 * CSS thumbnail previews, reference overlays, and dark/light sync match 1:1.
 */

import { BASEMAPS } from "../earthquakes/config.js";

export { BASEMAPS };

export const INITIAL_VIEW = {
  center: [22, -18],
  desktopZoom: 2.5,
  mobileZoom: 1.5,
  minZoom: 1.5,
  maxZoom: 18
};

export const MACARONESIA_BOUNDS = [
  [27.0, -32.5],
  [40.2, -13.0]
];

export const VOLCANO_APIS = {
  usgsElevated: "https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes",
  usgsMonitored: "https://volcanoes.usgs.gov/hans-public/api/volcano/getMonitoredVolcanoes",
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
