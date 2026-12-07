/**
 * Cartographic & scientific configuration:
 * - Zero-API-key basemaps with adaptive contrast profiles
 * - USGS feeds & magnitude scale explanations
 * - Geological fault catalogs, kinematics descriptions & tectonic plate context
 */

export const INITIAL_VIEW = {
  center: [20, -18],
  desktopZoom: 2.5,
  mobileZoom: 1.5,
  minZoom: 1.5,
  maxZoom: 18
};

export const USGS_FEEDS = {
  hour: {
    key: "hour",
    label: "1 hora",
    subtitle: "Última hora",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson",
    durationMs: 60 * 60 * 1000,
    stepMs: 5 * 60 * 1000,
    windowLabel: "Janela 5 min"
  },
  day: {
    key: "day",
    label: "24 horas",
    subtitle: "Últimas 24h",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson",
    durationMs: 24 * 60 * 60 * 1000,
    stepMs: 60 * 60 * 1000,
    windowLabel: "Janela 1h"
  },
  week: {
    key: "week",
    label: "7 dias",
    subtitle: "Últimos 7 dias",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson",
    durationMs: 7 * 24 * 60 * 60 * 1000,
    stepMs: 6 * 60 * 60 * 1000,
    windowLabel: "Janela 6h"
  }
};

export const DATA_SOURCES = {
  combined: {
    key: "combined",
    badge: "USGS + IPMA + EMSC + GeoNet"
  },
  usgs: {
    key: "usgs",
    badge: "USGS"
  },
  ipma: {
    key: "ipma",
    badge: "IPMA"
  },
  emsc: {
    key: "emsc",
    badge: "EMSC"
  },
  geonet: {
    key: "geonet",
    badge: "GeoNet"
  }
};

export const IPMA_FEEDS = [
  {
    idArea: 7,
    regionKey: "continente_madeira",
    url: "https://api.ipma.pt/open-data/observation/seismic/7.json"
  },
  {
    idArea: 3,
    regionKey: "azores",
    url: "https://api.ipma.pt/open-data/observation/seismic/3.json"
  }
];

export const IPMA_PORTAL_URL = "https://www.ipma.pt/pt/geofisica/sismicidade/";

export const EMSC_CONFIG = {
  url: "https://www.seismicportal.eu/fdsnws/event/1/query",
  portalBase: "https://www.seismicportal.eu/event/?unid="
};

export const GEONET_CONFIG = {
  url: "https://api.geonet.org.nz/quake?MMI=2",
  portalBase: "https://www.geonet.org.nz/earthquake/"
};

export const PORTUGAL_SEISMIC_BOUNDS = [
  [31.5, -32.5],
  [43.5, -5.5]
];

export const DEDUP_THRESHOLDS = {
  maxDeltaTimeMs: 60 * 1000,
  maxDistanceKm: 50
};

export const BASEMAPS = {
  light: {
    id: "light",
    name: "Claro",
    thumbClass: "basemap-thumb--light",
    theme: "light",
    paletteKey: "light",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    referenceUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    options: {
      attribution: "Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ",
      maxZoom: 16
    }
  },
  dark: {
    id: "dark",
    name: "Escuro",
    thumbClass: "basemap-thumb--dark",
    theme: "dark",
    paletteKey: "dark",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    referenceUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    options: {
      attribution: "Tiles &copy; Esri &mdash; Esri, HERE, Garmin",
      maxZoom: 16
    }
  },
  ocean: {
    id: "ocean",
    name: "Oceano",
    thumbClass: "basemap-thumb--ocean",
    theme: "light",
    paletteKey: "terrain",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}",
    referenceUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Reference/MapServer/tile/{z}/{y}/{x}",
    options: {
      attribution: "Tiles &copy; Esri &mdash; GEBCO, NOAA, National Geographic",
      maxZoom: 13
    }
  },
  topo: {
    id: "topo",
    name: "Relevo",
    thumbClass: "basemap-thumb--topo",
    theme: "light",
    paletteKey: "terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    options: {
      attribution: "Map: &copy; OpenTopoMap (CC-BY-SA)",
      maxZoom: 17
    }
  },
  satellite: {
    id: "satellite",
    name: "Satélite",
    thumbClass: "basemap-thumb--satellite",
    theme: "dark",
    paletteKey: "dark",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    options: {
      attribution: "Imagery &copy; Esri",
      maxZoom: 18
    }
  },
  osm: {
    id: "osm",
    name: "OSM",
    thumbClass: "basemap-thumb--osm",
    theme: "light",
    paletteKey: "light",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    options: {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }
  }
};

export const ADAPTIVE_PALETTES = {
  light: {
    label: "Fundo claro",
    previewBg: "#e9edf1",
    previewInk: "#1e293b",
    stroke: "rgba(20, 25, 35, 0.72)",
    highlight: "#0284c7",
    plate: "#b45309",
    fault: "#334155",
    impact: "#ea580c",
    magColors: {
      0: { color: "#f6c945", textDark: true },
      2: { color: "#f59e0b", textDark: true },
      3: { color: "#ea7317", textDark: false },
      4: { color: "#dc3e15", textDark: false },
      5: { color: "#be123c", textDark: false },
      6: { color: "#7f0024", textDark: false }
    },
    depthColors: {
      shallow: "#d9480f",
      intermediate: "#0369a1",
      deep: "#1e293b",
      unknown: "#64748b"
    },
    heatmapGradient: {
      0.15: "#fef08a",
      0.38: "#f59e0b",
      0.6: "#ea580c",
      0.82: "#dc2626",
      0.96: "#7f0024"
    }
  },
  terrain: {
    label: "Relevo / Oceano",
    previewBg: "#cfe1ec",
    previewInk: "#0f172a",
    stroke: "#0f172a",
    highlight: "#0369a1",
    plate: "#9a3412",
    fault: "#1e293b",
    impact: "#c2410c",
    magColors: {
      0: { color: "#fde047", textDark: true },
      2: { color: "#fb923c", textDark: true },
      3: { color: "#f97316", textDark: false },
      4: { color: "#dc2626", textDark: false },
      5: { color: "#991b1b", textDark: false },
      6: { color: "#580019", textDark: false }
    },
    depthColors: {
      shallow: "#c2410c",
      intermediate: "#075985",
      deep: "#0f172a",
      unknown: "#475569"
    },
    heatmapGradient: {
      0.15: "#fde047",
      0.38: "#fb923c",
      0.6: "#dc2626",
      0.82: "#991b1b",
      0.96: "#580019"
    }
  },
  dark: {
    label: "Fundo escuro / Satélite",
    previewBg: "#1a2330",
    previewInk: "#f1f5f9",
    stroke: "rgba(255, 255, 255, 0.88)",
    highlight: "#38bdf8",
    plate: "#fbbf24",
    fault: "#38bdf8",
    impact: "#fb923c",
    magColors: {
      0: { color: "#fef08a", textDark: true },
      2: { color: "#fde047", textDark: true },
      3: { color: "#fb923c", textDark: true },
      4: { color: "#f97316", textDark: false },
      5: { color: "#ef4444", textDark: false },
      6: { color: "#ff2a6d", textDark: false }
    },
    depthColors: {
      shallow: "#fb923c",
      intermediate: "#38bdf8",
      deep: "#cbd5e1",
      unknown: "#94a3b8"
    },
    heatmapGradient: {
      0.15: "#38bdf8",
      0.35: "#fde047",
      0.58: "#fb923c",
      0.8: "#ef4444",
      0.96: "#ff2a6d"
    }
  }
};

export const MAG_CLASSES = [
  { id: 0, label: "< 2.0", min: -Infinity, max: 2 },
  { id: 2, label: "2.0–2.9", min: 2, max: 3 },
  { id: 3, label: "3.0–3.9", min: 3, max: 4 },
  { id: 4, label: "4.0–4.9", min: 4, max: 5 },
  { id: 5, label: "5.0–5.9", min: 5, max: 6 },
  { id: 6, label: "6.0+", min: 6, max: Infinity }
];

export const DEPTH_CLASSES = [
  { key: "shallow", label: "Superficial (< 70 km)" },
  { key: "intermediate", label: "Intermédio (70–300 km)" },
  { key: "deep", label: "Profundo (> 300 km)" }
];

export const LAYER_SWATCHES = {
  plates: ["#b45309", "#fbbf24", "#e11d48", "#0284c7", "#16a34a", "#f8fafc"],
  faults: ["#334155", "#38bdf8", "#dc2626", "#f59e0b", "#10b981", "#f8fafc"],
  earthquakes: ["#ea580c", "#dc2626", "#f59e0b", "#0284c7", "#10b981", "#ec4899"]
};

/**
 * Scientific explanations for USGS magnitude type codes (`magType`).
 */
export const MAG_TYPE_INFO = {
  mw: "Magnitude de Momento (energia total da rutura; padrão para sismos moderados/fortes)",
  mww: "Magnitude de Momento (fase W — referência global para grandes sismos)",
  mwb: "Magnitude de Momento de ondas volumétricas",
  mwc: "Magnitude de Momento centróide",
  mwr: "Magnitude de Momento regional",
  ml: "Magnitude Local (escala de Richter adaptada para distâncias regionais)",
  mb: "Magnitude de ondas volumétricas (ondas P em telesismos)",
  md: "Magnitude de duração (usada em microssismos locais)",
  ms: "Magnitude de ondas superficiais",
  mh: "Magnitude manual / regional"
};

/**
 * Scientific metadata for the 5 active fault catalogs included in `falhas.geojson`.
 */
export const FAULT_CATALOG_INFO = {
  UCERF3: {
    fullName: "Uniform California Earthquake Rupture Forecast v3 (USGS/SCEC)",
    region: "Califórnia, EUA",
    note: "Modelo probabilístico de falhas ativas da fronteira Pacífico–Norte-Americana."
  },
  AUS_FSD: {
    fullName: "Australian Neotectonic Features Database (Geoscience Australia)",
    region: "Austrália",
    note: "Falhas neotectónicas intraplaca sob regime predominantemente compressivo."
  },
  "Active Tectonics of the Andes": {
    fullName: "GEM Active Tectonics of the Andes",
    region: "Cordilheira dos Andes, América do Sul",
    note: "Falhas crustais e megafalha de subducção da placa de Nazca sob a Sul-Americana."
  },
  Macgregor_AfricaFaults: {
    fullName: "East African Rift Active Faults (Macgregor / GEM)",
    region: "Rift da África Oriental",
    note: "Sistema extensional continental com falhas normais ligadas à abertura do rift."
  },
  EMME: {
    fullName: "Earthquake Model of the Middle East (GEM)",
    region: "Médio Oriente, Anatólia e Cáucaso",
    note: "Falhas ativas da colisão Arábia–Eurásia e grandes falhas transformantes."
  }
};

/**
 * Kinematic regimes, geological descriptions, and Wells & Coppersmith (1994) regression group.
 */
export const SLIP_TYPE_INFO = {
  Reverse: {
    label: "Inversa",
    regime: "Compressão crustal",
    wcGroup: "reverse",
    description:
      "O bloco superior (teto) sobe sobre o bloco inferior devido a forças de compressão tectónica."
  },
  Subduction_Thrust: {
    label: "Cavalgamento de subducção",
    regime: "Convergência / Subducção",
    wcGroup: "reverse",
    description:
      "Megafalha de interface entre duas placas convergentes; associada aos maiores sismos e tsunamis."
  },
  Normal: {
    label: "Normal",
    regime: "Extensão crustal",
    wcGroup: "normal",
    description:
      "O bloco superior (teto) desce em relação ao muro devido ao estiramento da litosfera."
  },
  Dextral: {
    label: "Desligamento direito (Dextral)",
    regime: "Cisalhamento horizontal",
    wcGroup: "strike-slip",
    description:
      "Movimento lateral onde o bloco oposto se desloca para a direita do observador."
  },
  Sinistral: {
    label: "Desligamento esquerdo (Sinistral)",
    regime: "Cisalhamento horizontal",
    wcGroup: "strike-slip",
    description:
      "Movimento lateral onde o bloco oposto se desloca para a esquerda do observador."
  },
  "Strike-Slip": {
    label: "Desligamento",
    regime: "Cisalhamento horizontal",
    wcGroup: "strike-slip",
    description:
      "Deslocamento predominantemente horizontal paralelo ao plano da falha."
  },
  Sinistral_Transform: {
    label: "Transformante esquerda",
    regime: "Cisalhamento transformante",
    wcGroup: "strike-slip",
    description: "Falha transformante de desligamento esquerdo."
  },
  Dextral_Transform: {
    label: "Transformante direita",
    regime: "Cisalhamento transformante",
    wcGroup: "strike-slip",
    description: "Falha transformante de desligamento direito."
  },
  "Sinistral-Reverse": {
    label: "Oblíqua (Sinistral-Inversa)",
    regime: "Transpressão",
    wcGroup: "all",
    description: "Combina desligamento esquerdo com componente compressiva inversa."
  },
  "Dextral-Reverse": {
    label: "Oblíqua (Dextral-Inversa)",
    regime: "Transpressão",
    wcGroup: "all",
    description: "Combina desligamento direito com componente compressiva inversa."
  },
  "Reverse-Dextral": {
    label: "Oblíqua (Inversa-Dextral)",
    regime: "Transpressão",
    wcGroup: "all",
    description: "Predominantemente inversa com componente lateral direita."
  },
  "Reverse-Sinistral": {
    label: "Oblíqua (Inversa-Sinistral)",
    regime: "Transpressão",
    wcGroup: "all",
    description: "Predominantemente inversa com componente lateral esquerda."
  },
  "Sinistral-Normal": {
    label: "Oblíqua (Sinistral-Normal)",
    regime: "Transtensão",
    wcGroup: "all",
    description: "Combina desligamento esquerdo com extensão normal."
  },
  "Dextral-Normal": {
    label: "Oblíqua (Dextral-Normal)",
    regime: "Transtensão",
    wcGroup: "all",
    description: "Combina desligamento direito com extensão normal."
  },
  "Normal-Dextral": {
    label: "Oblíqua (Normal-Dextral)",
    regime: "Transtensão",
    wcGroup: "all",
    description: "Predominantemente normal com componente lateral direita."
  }
};

/**
 * Enriched geodynamic metadata for all 15 plates present in `placas.geojson`.
 */
export const PLATE_CONTEXT = {
  "Pacific Plate": {
    namePt: "Placa do Pacífico",
    crust: "Predominantemente oceânica",
    summary:
      "Maior placa da Terra; concentra grande parte do Anel de Fogo com subducção intensa a oeste e norte."
  },
  "African Plate": {
    namePt: "Placa Africana",
    crust: "Mista (continental + oceânica)",
    summary:
      "Inclui o continente africano e parte dos oceanos Atlântico e Índico; apresenta rifteamento ativo a leste."
  },
  "Eurasian Plate": {
    namePt: "Placa Euro-Asiática",
    crust: "Predominantemente continental",
    summary:
      "Abrange a Europa e a maior parte da Ásia, com colisão continental nos Alpes, Mediterrâneo e Himalaias."
  },
  "Antarctic Plate": {
    namePt: "Placa Antártica",
    crust: "Mista (continental + oceânica)",
    summary:
      "Rodeada quase integralmente por dorsais oceânicas divergentes que a afastam das placas vizinhas."
  },
  "North American Plate": {
    namePt: "Placa Norte-Americana",
    crust: "Mista (continental + oceânica)",
    summary:
      "Estende-se da Dorsal Meso-Atlântica (Islândia/Açores) até à falha transformante de Santo André e Alasca."
  },
  "Indo-Australian Plate": {
    namePt: "Placa Indo-Australiana",
    crust: "Mista (continental + oceânica)",
    summary:
      "Subduz sob o arco da Sonda/Indonésia e colide a norte com a Eurásia; elevada sismicidade na periferia."
  },
  "South American Plate": {
    namePt: "Placa Sul-Americana",
    crust: "Mista (continental + oceânica)",
    summary:
      "Margem ocidental ativa de subducção nos Andes (Placa de Nazca) e margem oriental passiva no Atlântico."
  },
  "Nazca Plate": {
    namePt: "Placa de Nazca",
    crust: "Oceânica",
    summary:
      "Placa oceânica do Pacífico sudeste em rápida convergência sob a América do Sul (~7 cm/ano)."
  },
  "Indian Plate": {
    namePt: "Placa Indiana",
    crust: "Mista (continental + oceânica)",
    summary:
      "Subcontinente indiano em colisão contínua com a Eurásia, responsável pelo soerguimento dos Himalaias."
  },
  "Philippine Plate": {
    namePt: "Placa das Filipinas",
    crust: "Oceânica",
    summary:
      "Placa oceânica delimitada por fossas de subducção (Marianas, Ryukyu, Filipinas) e intensa atividade sísmica."
  },
  "Arabian Plate": {
    namePt: "Placa Arábica",
    crust: "Predominantemente continental",
    summary:
      "Separa-se de África no Mar Vermelho e colide a norte com a Eurásia (montes Zagros e Anatólia)."
  },
  "Cocos Plate": {
    namePt: "Placa de Cocos",
    crust: "Oceânica",
    summary:
      "Subduz sob o México e a América Central ao longo da Fossa Meso-Americana."
  },
  "Caribbean Plate": {
    namePt: "Placa das Caraíbas",
    crust: "Predominantemente oceânica",
    summary:
      "Delimitada por zonas transformantes a norte/sul e arco vulcânico das Pequenas Antilhas a leste."
  },
  "Scotia Plate": {
    namePt: "Placa de Scotia",
    crust: "Oceânica",
    summary:
      "Microplaca entre a América do Sul e a Antártida, associada à fossa das Ilhas Sandwich do Sul."
  },
  "Juan de Fuca Plate": {
    namePt: "Placa Juan de Fuca",
    crust: "Oceânica",
    summary:
      "Remanescente da antiga placa Farallon; subduz sob o noroeste dos EUA e Canadá (zona de Cascadia)."
  }
};

export const DATA_URLS = {
  plates: "./data/earthquakes/placas.geojson",
  faults: "./data/earthquakes/falhas.geojson"
};
