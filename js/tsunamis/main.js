/**
 * Entry point for the Global Tsunami Atlas (tsunamis.html).
 * Strict 1:1 visual, cartographic, and UX parity with earthquakes.html & volcanoes.html:
 * - Same 6-basemap gallery (.basemap-card + .basemap-thumb + referenceUrl + .basemap-dark)
 * - Same Layer panel (.toggle-switch, opacity sliders, color swatches + picker + Auto, plate dropdown, fault catalog/regime filters)
 * - Same Basemap-adaptive Cartographic Legend (.legend-card, proportional run-up SVG, Soloviev–Imamura ramp, tectonic chips, .carto-meta-box)
 * - Interactive PB2002 tectonic plate polylines (zero blue polygon fill), GEM active faults with spatial filter, NOAA DART® deep-ocean buoys & 24h quakes
 * - Tsunami Travel-Time (TTT) isochrone simulator, clickable coastal ETA geodesic ray tracer, nearest DART® buoy telemetry & Green's Law calculator
 */

import { initTsunamiAlerts } from "./alerts.js";
import {
  BASEMAPS,
  BATHYMETRY_PRESETS,
  CAUSE_TYPES,
  DART_BUOYS,
  INITIAL_VIEW,
  NORTH_ATLANTIC_BOUNDS,
  SOLOVIEV_SCALE,
  TSUNAMI_ALERT_TIERS
} from "./config.js";
import { fetchHistoricalTsunamis, fetchLiveTsunamis } from "./feeds.js";
import { initTsunamiI18n, subscribeLang, t } from "./i18n.js";
import {
  computeNearestEtas,
  findNearestDartBuoy,
  formatEta,
  getRunupRadius,
  greensLawHeightM,
  solovievIntensity,
  waveCelerityKmh,
  waveFrontRadiusMeters,
  wavelengthKm
} from "./physics.js";
import { DATA_URLS, LAYER_SWATCHES } from "../earthquakes/config.js";
import { initGeolocation } from "../earthquakes/map/geolocation.js";
import { state as eqState, subscribe as subscribeEqState } from "../earthquakes/state.js";
import { initSheetController } from "../earthquakes/ui/sheetController.js";
import { showToast } from "../earthquakes/ui/toast.js";
import {
  computeGeometryAreaKm2,
  computeLineLengthKm,
  estimateFaultMaxMagnitude,
  formatCoords,
  getActivePalette,
  getEffectiveFaultColor,
  getEffectivePlateColor,
  getFaultRegimeGroup,
  getSlipTypeInfo,
  haversineKm,
  isPointNearLine,
  pointInGeoJsonPolygon,
  shouldUseDarkText,
  translatePlateName
} from "../earthquakes/utils/cartography.js";
import {
  escapeHtml,
  formatDistanceKm,
  formatInt,
  formatRelativeTime
} from "../earthquakes/utils/format.js";
import { playSeismicChime, unlockSeismicAudio } from "../earthquakes/utils/observatory.js";
import { fetchUnifiedSeismicFeed } from "../earthquakes/utils/seismicFeeds.js";

const ALERT_COLOR_MAP = Object.fromEntries(TSUNAMI_ALERT_TIERS.map((a) => [a.id, a.color]));
const ALERT_RANK_MAP = Object.fromEntries(TSUNAMI_ALERT_TIERS.map((a) => [a.id, a.rank]));
const LIVE_SOURCE_KEYS = ["noaa", "usgs", "regional"];
const HIST_SOURCE_KEYS = ["all", "ncei", "catalog"];
const THEME_STORAGE_KEY = "site-theme";
const MOON_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const SUN_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;

const tState = {
  mode: "live",
  uiTheme: "light",
  basemap: "ocean",
  userPickedBasemap: false,
  items: [],
  filtered: [],
  selected: null,
  activeSources: new Set(LIVE_SOURCE_KEYS),
  activeAlerts: new Set(["WARNING", "WATCH", "ADVISORY", "STATEMENT"]),
  histSource: "all",
  histCause: "all",
  histMinHeight: 0,
  listSort: "alert",
  listSearch: "",
  userLocation: eqState.userLocation || null,
  simDepthM: 4000,
  simDeepWaveM: 0.8,
  simPeriodMin: 15,
  activeEtaStationId: null,
  overlays: {
    tsunamis: { visible: true, opacity: 0.95 },
    dart: { visible: true, opacity: 0.9 },
    quakes24h: { visible: false, opacity: 0.8 },
    plates: { visible: true, opacity: 0.85, loaded: false, loading: false },
    faults: { visible: false, opacity: 0.85, loaded: false, loading: false }
  },
  layerColors: { plates: null, faults: null },
  faultFilters: { catalog: "all", regime: "all" },
  spatialFilter: null,
  quakes24h: []
};

function heightColor(h) {
  if (!Number.isFinite(h)) return "#0284c7";
  if (h >= 12) return "#dc2626";
  if (h >= 6) return "#ea580c";
  if (h >= 3) return "#eab308";
  if (h >= 1.5) return "#22c55e";
  if (h >= 0.5) return "#0284c7";
  return "#0ea5e9";
}

function createTsunamiIcon(item, isSelected) {
  const color =
    tState.mode === "historical"
      ? heightColor(item.maxHeightM)
      : ALERT_COLOR_MAP[item.colorCode] || "#0284c7";
  const isPulsing =
    tState.mode === "live" && (item.colorCode === "WARNING" || item.colorCode === "WATCH");
  const baseSize =
    tState.mode === "historical"
      ? Math.max(15, Math.min(26, getRunupRadius(item.maxHeightM) * 1.45))
      : item.colorCode === "WARNING"
        ? 22
        : item.colorCode === "WATCH"
          ? 19
          : 16;
  const size = isSelected ? Math.max(26, baseSize + 4) : Math.round(baseSize);
  const op = tState.overlays.tsunamis.opacity;
  const pulse = isPulsing
    ? `<span class="tsu-pulse-ring" style="border-color:${color}"></span>`
    : "";

  return window.L.divIcon({
    className: `tsu-marker-wrap${isSelected ? " is-selected" : ""}`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;opacity:${op};">
        ${pulse}
        <svg class="tsu-marker-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="${color}" stroke="#ffffff" stroke-width="2"/>
          <path d="M6.5 13.5c1.5-2 3.5-2 5 0s3.5 2 5 0" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>
        </svg>
      </div>`
  });
}

function createDartIcon(isSelected = false) {
  const sz = isSelected ? 18 : 13;
  return window.L.divIcon({
    className: "tsu-dart-wrap",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
    html: `<svg class="tsu-dart-svg" width="${sz}" height="${sz}" viewBox="0 0 16 16" aria-hidden="true">
      <polygon points="8,1 15,8 8,15 1,8" fill="${isSelected ? "#0ea5e9" : "#0284c7"}" stroke="#ffffff" stroke-width="1.7"/>
    </svg>`
  });
}

function buildProportionalRunupSvg(palette) {
  const samples = [
    { h: 15, label: "15m+", col: "#dc2626" },
    { h: 6, label: "6m", col: "#ea580c" },
    { h: 2, label: "2m", col: "#22c55e" },
    { h: 0.5, label: "0.5m", col: "#0284c7" }
  ];
  const maxR = getRunupRadius(15);
  const cx = maxR + 6;
  const bottomY = maxR * 2 + 14;
  const elbowX = maxR * 2 + 16;
  const labelX = elbowX + 14;
  const svgW = labelX + 48;
  const labelYs = [11, 24, 37, 50];
  const svgH = Math.max(bottomY + 10, labelYs[labelYs.length - 1] + 11);

  const shapes = samples
    .map((s, idx) => {
      const r = getRunupRadius(s.h);
      const cy = bottomY - r;
      const topY = bottomY - r * 2;
      const targetY = labelYs[idx];
      return `
        <circle cx="${cx}" cy="${cy}" r="${r}"
          fill="${s.col}" fill-opacity="0.82"
          stroke="${palette.stroke}" stroke-width="1.1" />
        <polyline points="${cx},${topY} ${elbowX - 4},${topY} ${elbowX + 4},${targetY} ${labelX - 4},${targetY}"
          fill="none" stroke="${palette.previewInk}" stroke-opacity="0.45" stroke-width="1" />
        <text x="${labelX}" y="${targetY + 3.5}"
          font-family="JetBrains Mono, monospace" font-size="11" font-weight="600"
          fill="${palette.previewInk}">${s.label}</text>`;
    })
    .join("");

  return `
    <svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}"
      role="img" aria-label="${escapeHtml(t("legend_prop_title"))}">
      ${shapes}
    </svg>`;
}

function bootstrap() {
  if (!window.L) return;
  initTsunamiI18n();

  const initialZoom =
    window.innerWidth < 768 ? INITIAL_VIEW.mobileZoom : INITIAL_VIEW.desktopZoom;

  const map = window.L.map("map", {
    center: INITIAL_VIEW.center,
    zoom: initialZoom,
    minZoom: INITIAL_VIEW.minZoom,
    maxZoom: INITIAL_VIEW.maxZoom,
    zoomSnap: 0.5,
    zoomDelta: 0.5,
    zoomControl: false,
    attributionControl: false,
    worldCopyJump: true,
    maxBounds: [[-85, -220], [85, 220]],
    maxBoundsViscosity: 0.65
  });

  // Compact expandable attribution pill (exact earthquakes/volcanoes behavior)
  const attrCtrl = window.L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);
  const attrContainer = attrCtrl.getContainer?.();
  if (attrContainer) {
    attrContainer.innerHTML =
      `<span class="attr-toggle">${escapeHtml(t("map_credits"))}</span>` +
      `<span class="attr-body">NOAA NWS/PTWC · USGS · EMSC · IPMA · GeoNet · NOAA NCEI · DART® · PB2002 · GEM</span>`;
    attrContainer.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      attrContainer.classList.toggle("is-expanded");
    });
  }

  const scaleCtrl = window.L.control.scale({ imperial: false, maxWidth: 110 }).addTo(map);
  const scaleSlot = document.getElementById("scale-slot");
  if (scaleSlot && scaleCtrl.getContainer?.()) scaleSlot.appendChild(scaleCtrl.getContainer());

  const paneZ = [
    ["platesPane", 310],
    ["faultsPane", 330],
    ["quakesPane", 350],
    ["simPane", 365],
    ["rayPane", 370],
    ["dartPane", 385],
    ["tsunamiPane", 410]
  ];
  for (const [name, z] of paneZ) {
    const p = map.createPane(name);
    if (p) p.style.zIndex = String(z);
  }
  const simPaneEl = map.getPane("simPane");
  if (simPaneEl) simPaneEl.style.pointerEvents = "none";
  const rayPaneEl = map.getPane("rayPane");
  if (rayPaneEl) rayPaneEl.style.pointerEvents = "none";

  const platesRenderer = window.L.svg({ pane: "platesPane", padding: 0.5 });
  const faultsRenderer = window.L.canvas({ pane: "faultsPane", padding: 0.5, tolerance: 12 });
  const simRenderer = window.L.svg({ pane: "simPane", padding: 0.5 });

  // Cached basemap groups (base + optional reference labels)
  const basemapCache = new Map();
  let currentTileLayer = null;

  function getOrCreateBasemap(id) {
    if (basemapCache.has(id)) return basemapCache.get(id);
    const cfg = BASEMAPS[id] || BASEMAPS.light;
    const opts = {
      attribution: cfg.attribution || "",
      maxZoom: cfg.maxZoom || 18,
      subdomains: cfg.subdomains || "abc"
    };
    const base = window.L.tileLayer(cfg.url, opts);
    let layer = base;
    if (cfg.referenceUrl) {
      const ref = window.L.tileLayer(cfg.referenceUrl, { ...opts, pane: "overlayPane" });
      layer = window.L.layerGroup([base, ref]);
    }
    basemapCache.set(id, layer);
    return layer;
  }

  const platesGroup = window.L.layerGroup().addTo(map);
  const faultsGroup = window.L.layerGroup();
  const quakesGroup = window.L.layerGroup();
  const dartGroup = window.L.layerGroup().addTo(map);
  const simGroup = window.L.layerGroup().addTo(map);
  const rayGroup = window.L.layerGroup().addTo(map);
  const tsunamiGroup = window.L.layerGroup().addTo(map);

  const markerById = new Map();
  const plateGroupsByName = new Map();
  const faultLayersById = new Map();
  const faultCatalogs = new Set();
  let faultsGeoJson = null;
  let quakesLoaded = false;
  let hoveredPlateName = null;
  let hoveredFaultId = null;
  let lastLiveItems = [];
  let lastFeedStats = null;
  let simRafId = null;
  let simWaveCircle = null;
  let simIsoRings = [];
  let simActiveItem = null;
  let liveObsMode = false;
  let liveObsTimer = null;
  let obsSoundEnabled = false;
  let alertsController = null;

  function getPlateStyle(plateName) {
    const op = tState.overlays.plates.opacity;
    const isSelected = tState.selected?.type === "plate" && tState.selected.id === plateName;
    const isHovered = plateName && plateName === hoveredPlateName;
    if (isSelected) {
      return { color: "#1dd5e2", weight: 3.8, opacity: 1, dashArray: null, fillOpacity: 0 };
    }
    if (isHovered) {
      return {
        color: getEffectivePlateColor(tState.basemap, tState.layerColors.plates),
        weight: 3.0,
        opacity: 1,
        dashArray: "8 4",
        fillOpacity: 0
      };
    }
    return {
      color: getEffectivePlateColor(tState.basemap, tState.layerColors.plates),
      weight: 1.7,
      dashArray: "6 5",
      opacity: op * 0.86,
      fillOpacity: 0
    };
  }

  function getFaultStyle(faultId) {
    const op = tState.overlays.faults.opacity;
    const isSelected = tState.selected?.type === "fault" && tState.selected.id === faultId;
    const isHovered = faultId && faultId === hoveredFaultId;
    if (isSelected) return { color: "#1dd5e2", weight: 4.5, opacity: 1 };
    if (isHovered) {
      return {
        color: getEffectiveFaultColor(tState.basemap, tState.layerColors.faults),
        weight: 3.2,
        opacity: 1
      };
    }
    return {
      color: getEffectiveFaultColor(tState.basemap, tState.layerColors.faults),
      weight: 1.5,
      opacity: op
    };
  }

  function restyleVectorLayers() {
    for (const [name, entry] of plateGroupsByName.entries()) {
      const style = getPlateStyle(name);
      for (const lyr of entry.layers) lyr.setStyle(style);
    }
    for (const [fid, lyr] of faultLayersById.entries()) {
      lyr.setStyle(getFaultStyle(fid));
    }
  }

  function setBasemap(id, { fromUser = false } = {}) {
    if (!BASEMAPS[id]) return;
    if (fromUser) tState.userPickedBasemap = true;
    if (currentTileLayer && map.hasLayer(currentTileLayer)) {
      map.removeLayer(currentTileLayer);
    }
    currentTileLayer = getOrCreateBasemap(id);
    currentTileLayer.addTo(map);
    tState.basemap = id;

    const isDarkBm = BASEMAPS[id]?.theme === "dark";
    map.getContainer()?.classList.toggle("basemap-dark", isDarkBm);

    restyleVectorLayers();
    renderBasemaps();
    renderOverlays();
    renderLegend();
  }

  // Theme controller synced with portfolio #themeToggle (`site-theme` & `data-theme`)
  const root = document.documentElement;
  const stageThemeBtn = document.getElementById("theme-toggle-btn");

  function detectTheme() {
    if (root.dataset.theme === "dark" || root.dataset.theme === "light") {
      return root.dataset.theme;
    }
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      /* ignore */
    }
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function syncThemeButton(theme) {
    if (!stageThemeBtn) return;
    const isDark = theme === "dark";
    const label = isDark ? t("theme_to_light") : t("theme_to_dark");
    stageThemeBtn.innerHTML = isDark ? SUN_ICON : MOON_ICON;
    stageThemeBtn.setAttribute("aria-label", label);
    stageThemeBtn.setAttribute("title", label);
    stageThemeBtn.setAttribute("aria-pressed", String(isDark));
  }

  function applyTheme(theme, { persist = false, syncMap = true } = {}) {
    const next = theme === "dark" ? "dark" : "light";
    tState.uiTheme = next;
    if (root.dataset.theme !== next) root.dataset.theme = next;
    syncThemeButton(next);
    if (persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
    }
    if (syncMap && (!tState.userPickedBasemap || tState.basemap === "ocean" || tState.basemap === "dark" || tState.basemap === "light")) {
      setBasemap(next === "dark" ? "dark" : "ocean");
    }
  }

  stageThemeBtn?.addEventListener("click", () => {
    applyTheme(tState.uiTheme === "dark" ? "light" : "dark", { persist: true });
  });

  if (typeof MutationObserver === "function") {
    const mo = new MutationObserver(() => {
      const current = root.dataset.theme === "dark" ? "dark" : "light";
      if (current !== tState.uiTheme) applyTheme(current, { persist: false });
    });
    mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  }

  const initTheme = detectTheme();
  tState.uiTheme = initTheme;
  syncThemeButton(initTheme);
  setBasemap(initTheme === "dark" ? "dark" : "ocean");

  const coordsEl = document.getElementById("coords-readout");
  map.on("mousemove", (e) => {
    if (coordsEl && e.latlng) coordsEl.textContent = formatCoords(e.latlng.lat, e.latlng.lng);
  });

  // Interactive Tectonic Plates (exact polyline architecture from earthquakes & volcanoes)
  function selectPlateByName(plateName, { fly = false } = {}) {
    const entry = plateGroupsByName.get(plateName);
    if (!entry) return;
    const areaKm2 = entry.features.reduce((sum, f) => sum + computeGeometryAreaKm2(f.geometry), 0);
    const bounds = window.L.featureGroup(entry.layers).getBounds();
    const sel = {
      type: "plate",
      id: plateName,
      features: entry.features,
      bounds,
      areaKm2
    };
    renderDetail(sel);
    if (fly) flyToItem(sel);
  }

  function extractBoundaryLatLngs(geometry) {
    if (!geometry) return [];
    const lines = [];
    const convertRing = (ring) =>
      ring.filter((pt) => Array.isArray(pt) && pt.length >= 2).map(([lng, lat]) => [lat, lng]);
    if (geometry.type === "Polygon") {
      for (const ring of geometry.coordinates || []) {
        const ll = convertRing(ring);
        if (ll.length >= 2) lines.push(ll);
      }
    } else if (geometry.type === "MultiPolygon") {
      for (const poly of geometry.coordinates || []) {
        for (const ring of poly || []) {
          const ll = convertRing(ring);
          if (ll.length >= 2) lines.push(ll);
        }
      }
    }
    return lines;
  }

  async function ensurePlates() {
    if (tState.overlays.plates.loaded || tState.overlays.plates.loading) return;
    tState.overlays.plates.loading = true;
    renderOverlays();
    try {
      const res = await fetch(DATA_URLS.plates);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const geojson = await res.json();
      platesGroup.clearLayers();
      plateGroupsByName.clear();

      for (const feature of geojson.features || []) {
        const plateName = feature.properties?.PLATE || `Placa ${feature.properties?.FID || ""}`;
        const rings = extractBoundaryLatLngs(feature.geometry);
        if (!rings.length) continue;

        if (!plateGroupsByName.has(plateName)) {
          plateGroupsByName.set(plateName, { features: [], layers: [] });
        }
        const entry = plateGroupsByName.get(plateName);
        entry.features.push(feature);

        const polyline = window.L.polyline(rings, {
          renderer: platesRenderer,
          pane: "platesPane",
          ...getPlateStyle(plateName)
        });
        polyline.bindTooltip(escapeHtml(translatePlateName(plateName)), {
          className: "geo-tooltip",
          sticky: true,
          opacity: 0.96
        });
        polyline.on("mouseover", () => {
          hoveredPlateName = plateName;
          restyleVectorLayers();
          map.getContainer().style.cursor = "pointer";
        });
        polyline.on("mouseout", () => {
          if (hoveredPlateName === plateName) hoveredPlateName = null;
          restyleVectorLayers();
          map.getContainer().style.cursor = "";
        });
        polyline.on("click", (e) => {
          window.L.DomEvent?.stopPropagation?.(e);
          selectPlateByName(plateName);
        });
        polyline.addTo(platesGroup);
        entry.layers.push(polyline);
      }
      tState.overlays.plates.loaded = true;
    } catch {
      /* offline fallback */
    } finally {
      tState.overlays.plates.loading = false;
      renderOverlays();
    }
  }

  // Interactive Geological Faults (GEM)
  function renderFaultsLayer() {
    if (!faultsGeoJson) return;
    faultsGroup.clearLayers();
    faultLayersById.clear();

    const catFilter = tState.faultFilters.catalog;
    const regFilter = tState.faultFilters.regime;
    const filteredFeatures = (faultsGeoJson.features || []).filter((f) => {
      const p = f.properties || {};
      if (catFilter !== "all" && String(p.catalog_na || "").trim() !== catFilter) return false;
      if (regFilter !== "all" && getFaultRegimeGroup(p.slip_type) !== regFilter) return false;
      return true;
    });

    window.L.geoJSON(
      { type: "FeatureCollection", features: filteredFeatures },
      {
        pane: "faultsPane",
        renderer: faultsRenderer,
        style: (feat) => {
          const fid = String(feat?.properties?.catalog_id || feat?.properties?.name || Math.random());
          return getFaultStyle(fid);
        },
        onEachFeature: (feat, lyr) => {
          const p = feat.properties || {};
          const fid = String(p.catalog_id || p.name || Math.random());
          const faultName = String(p.name || "").trim() || fid;
          faultLayersById.set(fid, lyr);
          lyr.bindTooltip(escapeHtml(faultName), { sticky: true, className: "geo-tooltip" });
          lyr.on("mouseover", () => {
            hoveredFaultId = fid;
            restyleVectorLayers();
          });
          lyr.on("mouseout", () => {
            if (hoveredFaultId === fid) hoveredFaultId = null;
            restyleVectorLayers();
          });
          lyr.on("click", (e) => {
            window.L.DomEvent?.stopPropagation?.(e);
            const lengthKm = computeLineLengthKm(feat.geometry?.coordinates || []);
            renderDetail({
              type: "fault",
              id: fid,
              feature: feat,
              lengthKm,
              bounds: lyr.getBounds()
            });
          });
        }
      }
    ).addTo(faultsGroup);
  }

  async function ensureFaults() {
    if (tState.overlays.faults.loaded || tState.overlays.faults.loading) return;
    tState.overlays.faults.loading = true;
    renderOverlays();
    try {
      const res = await fetch(DATA_URLS.faults);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      faultsGeoJson = await res.json();
      faultCatalogs.clear();
      for (const f of faultsGeoJson.features || []) {
        const c = String(f?.properties?.catalog_na || "").trim();
        if (c) faultCatalogs.add(c);
      }
      renderFaultsLayer();
      tState.overlays.faults.loaded = true;
    } catch {
      /* offline */
    } finally {
      tState.overlays.faults.loading = false;
      renderOverlays();
    }
  }

  // DART® Buoys Layer
  function renderDartLayer() {
    dartGroup.clearLayers();
    if (!tState.overlays.dart.visible) return;
    const op = tState.overlays.dart.opacity;
    for (const buoy of DART_BUOYS) {
      const isSel = tState.selected?.type === "dart" && tState.selected.id === buoy.id;
      const m = window.L.marker([buoy.lat, buoy.lon], {
        icon: createDartIcon(isSel),
        pane: "dartPane",
        opacity: op
      });
      m.bindTooltip?.(`${escapeHtml(buoy.name)} · ${escapeHtml(buoy.basin)}`, {
        className: "geo-tooltip",
        direction: "top"
      });
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = {
          type: "dart",
          id: buoy.id,
          name: buoy.name,
          basin: buoy.basin,
          lat: buoy.lat,
          lon: buoy.lon,
          url: `https://www.ndbc.noaa.gov/station_page.php?station=${buoy.id}`,
          altUrl: "https://www.ndbc.noaa.gov/dart.shtml"
        };
        renderDetail(sel);
        flyToItem(sel, { minZoom: 5.5 });
      });
      m.addTo(dartGroup);
    }
  }

  // 24h Seismic Correlation Layer (exact signature from earthquakes/volcanoes)
  function renderQuakes24hLayer() {
    quakesGroup.clearLayers();
    const op = tState.overlays.quakes24h.opacity;
    for (const f of tState.quakes24h) {
      const [lng, lat, depth] = f.geometry?.coordinates || [];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const mag = Number(f.properties?.mag ?? 1);
      window.L.circleMarker([lat, lng], {
        pane: "quakesPane",
        radius: Math.max(2.6, Math.min(8.5, mag * 1.15)),
        color: "#ffffff",
        weight: 0.8,
        opacity: op,
        fillColor: "#6366f1",
        fillOpacity: op * 0.78
      })
        .bindTooltip?.(`M ${mag.toFixed(1)} · ${Math.round(depth ?? 10)} km`)
        ?.addTo(quakesGroup);
    }
  }

  async function ensureQuakes24h() {
    if (quakesLoaded) return;
    quakesLoaded = true;
    try {
      const res = await fetchUnifiedSeismicFeed({ feedKey: "day" });
      tState.quakes24h = Array.isArray(res?.geojson?.features) ? res.geojson.features : [];
      renderQuakes24hLayer();
      if (tState.selected?.type === "tsunami") renderDetail(tState.selected);
    } catch {
      /* offline */
    }
  }

  const sheetController = initSheetController({
    onSnapChange: () => {
      window.setTimeout(() => map.invalidateSize({ pan: false }), 240);
    }
  });

  const stageEl = document.getElementById("eq-stage");
  if (typeof ResizeObserver === "function" && stageEl) {
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    ro.observe(stageEl);
  }

  const locateBtn = document.getElementById("locate-me-button");
  if (locateBtn) initGeolocation(map, locateBtn);

  subscribeEqState("userLocation:changed", (loc) => {
    tState.userLocation = loc;
    const hint = document.getElementById("tsu-list-gps-hint");
    if (hint) hint.hidden = tState.listSort !== "distance" || !!loc;
    renderList();
    if (tState.selected?.type === "tsunami") renderSimCalc(tState.selected);
  });

  document.getElementById("count-pill-btn")?.addEventListener("click", () => {
    sheetController.setActiveTab("list");
    sheetController.open(window.innerWidth < 768 ? "half" : "full");
  });

  // Basemap Gallery UI (exact .basemap-card + .basemap-thumb + .basemap-name design)
  function renderBasemaps() {
    const grid = document.getElementById("basemap-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const bm of Object.values(BASEMAPS)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "basemap-card";
      btn.setAttribute("aria-pressed", String(tState.basemap === bm.id));

      const thumb = document.createElement("span");
      thumb.className = `basemap-thumb ${bm.thumbClass}`;
      thumb.setAttribute("aria-hidden", "true");

      const name = document.createElement("span");
      name.className = "basemap-name";
      name.textContent = t(`basemap_${bm.id}`);

      btn.append(thumb, name);
      btn.addEventListener("click", () => setBasemap(bm.id, { fromUser: true }));
      grid.appendChild(btn);
    }
  }

  function buildLineColorControl({ swatches, currentCustom, effectiveColor, ariaLabel, onPick, onReset }) {
    const row = document.createElement("div");
    row.className = "layer-color-row";

    const swatchWrap = document.createElement("div");
    swatchWrap.className = "color-swatches";
    for (const hex of swatches) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "color-swatch-btn";
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.setAttribute("aria-label", `${ariaLabel}: ${hex}`);
      if (currentCustom && currentCustom.toLowerCase() === hex.toLowerCase()) {
        btn.classList.add("is-selected");
      }
      btn.addEventListener("click", () => onPick(hex));
      swatchWrap.appendChild(btn);
    }

    const pickerWrap = document.createElement("label");
    pickerWrap.className = "color-picker-wrap";
    const picker = document.createElement("input");
    picker.type = "color";
    picker.className = "color-picker-input";
    picker.value = effectiveColor || "#ea580c";
    picker.setAttribute("aria-label", ariaLabel);
    picker.addEventListener("input", (e) => onPick(e.target.value));
    pickerWrap.appendChild(picker);
    swatchWrap.appendChild(pickerWrap);
    row.appendChild(swatchWrap);

    const autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.className = `btn-auto-color${!currentCustom ? " is-active" : ""}`;
    autoBtn.textContent = t("layer_color_auto");
    autoBtn.addEventListener("click", onReset);
    row.appendChild(autoBtn);

    return row;
  }

  // Thematic Overlays UI (exact 1:1 with Earthquakes & Volcanoes)
  function renderOverlays() {
    const overlayList = document.getElementById("overlay-list");
    if (!overlayList) return;
    overlayList.innerHTML = "";

    for (const key of ["tsunamis", "dart", "quakes24h", "plates", "faults"]) {
      const cfg = tState.overlays[key];
      const layerName = t(`layer_${key}`);

      const item = document.createElement("div");
      item.className = "layer-item";

      const head = document.createElement("div");
      head.className = "layer-item-head";

      const labelGroup = document.createElement("label");
      labelGroup.className = "layer-label-group";
      const inputId = `tsu-overlay-${key}`;
      labelGroup.htmlFor = inputId;

      const titleStack = document.createElement("div");
      titleStack.className = "layer-title-stack";

      const nameEl = document.createElement("span");
      nameEl.className = "layer-name";
      nameEl.textContent = layerName;

      const metaEl = document.createElement("span");
      metaEl.className = "layer-meta";
      metaEl.textContent = cfg.loading ? "…" : t(`layer_${key}_meta`);

      titleStack.append(nameEl, metaEl);
      labelGroup.appendChild(titleStack);

      const switchWrap = document.createElement("span");
      switchWrap.className = "toggle-switch";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = inputId;
      checkbox.checked = cfg.visible;
      checkbox.disabled = Boolean(cfg.loading);
      checkbox.addEventListener("change", () => {
        cfg.visible = checkbox.checked;
        if (key === "tsunamis") {
          if (cfg.visible) {
            tsunamiGroup.addTo(map);
            renderMarkers();
          } else map.removeLayer(tsunamiGroup);
        } else if (key === "dart") {
          if (cfg.visible) {
            dartGroup.addTo(map);
            renderDartLayer();
          } else map.removeLayer(dartGroup);
        } else if (key === "plates") {
          if (cfg.visible) {
            ensurePlates();
            platesGroup.addTo(map);
          } else map.removeLayer(platesGroup);
        } else if (key === "faults") {
          if (cfg.visible) {
            ensureFaults();
            faultsGroup.addTo(map);
          } else map.removeLayer(faultsGroup);
        } else if (key === "quakes24h") {
          if (cfg.visible) {
            ensureQuakes24h();
            quakesGroup.addTo(map);
          } else map.removeLayer(quakesGroup);
        }
        renderOverlays();
      });

      const track = document.createElement("span");
      track.className = "toggle-track";
      track.setAttribute("aria-hidden", "true");

      switchWrap.append(checkbox, track);
      head.append(labelGroup, switchWrap);
      item.appendChild(head);

      if (cfg.visible && !cfg.loading) {
        const row = document.createElement("div");
        row.className = "layer-opacity-row";

        const lbl = document.createElement("span");
        lbl.className = "layer-opacity-label";
        lbl.textContent = t("layer_opacity");

        const range = document.createElement("input");
        range.type = "range";
        range.className = "touch-range";
        range.min = "0.15";
        range.max = "1";
        range.step = "0.05";
        range.value = String(cfg.opacity);
        range.setAttribute("aria-label", `${t("layer_opacity")} — ${layerName}`);

        const valEl = document.createElement("span");
        valEl.className = "layer-opacity-val";
        valEl.textContent = `${Math.round(cfg.opacity * 100)}%`;

        range.addEventListener("input", (e) => {
          cfg.opacity = parseFloat(e.target.value);
          valEl.textContent = `${Math.round(cfg.opacity * 100)}%`;
          if (key === "tsunamis") renderMarkers();
          if (key === "dart") renderDartLayer();
          if (key === "plates" || key === "faults") restyleVectorLayers();
          if (key === "quakes24h") renderQuakes24hLayer();
        });

        row.append(lbl, range, valEl);
        item.appendChild(row);

        if (key === "plates") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.plates,
              currentCustom: tState.layerColors.plates,
              effectiveColor: getEffectivePlateColor(tState.basemap, tState.layerColors.plates),
              ariaLabel: layerName,
              onPick: (hex) => {
                tState.layerColors.plates = hex;
                restyleVectorLayers();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                tState.layerColors.plates = null;
                restyleVectorLayers();
                renderOverlays();
                renderLegend();
              }
            })
          );

          if (cfg.loaded && plateGroupsByName.size > 0) {
            const plateRow = document.createElement("div");
            plateRow.className = "layer-select-row";
            const plateSel = document.createElement("select");
            plateSel.className = "layer-select";
            plateSel.setAttribute("aria-label", t("plate_select_placeholder"));

            const defOpt = document.createElement("option");
            defOpt.value = "";
            defOpt.textContent = t("plate_select_placeholder");
            plateSel.appendChild(defOpt);

            const sortedPlates = Array.from(plateGroupsByName.keys())
              .map((id) => ({ id, label: translatePlateName(id) }))
              .sort((a, b) => a.label.localeCompare(b.label));
            const activePlateId = tState.selected?.type === "plate" ? tState.selected.id : "";
            for (const opt of sortedPlates) {
              const o = document.createElement("option");
              o.value = opt.id;
              o.textContent = opt.label;
              if (opt.id === activePlateId) o.selected = true;
              plateSel.appendChild(o);
            }
            plateSel.addEventListener("change", (e) => {
              if (e.target.value) selectPlateByName(e.target.value, { fly: true });
            });
            plateRow.appendChild(plateSel);
            item.appendChild(plateRow);
          }
        } else if (key === "faults") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.faults,
              currentCustom: tState.layerColors.faults,
              effectiveColor: getEffectiveFaultColor(tState.basemap, tState.layerColors.faults),
              ariaLabel: layerName,
              onPick: (hex) => {
                tState.layerColors.faults = hex;
                restyleVectorLayers();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                tState.layerColors.faults = null;
                restyleVectorLayers();
                renderOverlays();
                renderLegend();
              }
            })
          );

          if (cfg.loaded) {
            const filterRow = document.createElement("div");
            filterRow.className = "layer-select-row layer-select-row--split";

            const catSel = document.createElement("select");
            catSel.className = "layer-select";
            const catAll = document.createElement("option");
            catAll.value = "all";
            catAll.textContent = `${t("fault_filter_catalog")}: ${t("fault_filter_all")}`;
            catSel.appendChild(catAll);
            for (const c of Array.from(faultCatalogs).sort()) {
              const o = document.createElement("option");
              o.value = c;
              o.textContent = c;
              if (tState.faultFilters.catalog === c) o.selected = true;
              catSel.appendChild(o);
            }
            catSel.addEventListener("change", (e) => {
              tState.faultFilters.catalog = e.target.value;
              renderFaultsLayer();
            });

            const regSel = document.createElement("select");
            regSel.className = "layer-select";
            for (const r of [
              { id: "all", label: `${t("fault_filter_regime")}: ${t("fault_filter_all")}` },
              { id: "reverse", label: t("fault_regime_reverse") },
              { id: "normal", label: t("fault_regime_normal") },
              { id: "strike-slip", label: t("fault_regime_strike") },
              { id: "oblique", label: t("fault_regime_oblique") }
            ]) {
              const o = document.createElement("option");
              o.value = r.id;
              o.textContent = r.label;
              if (tState.faultFilters.regime === r.id) o.selected = true;
              regSel.appendChild(o);
            }
            regSel.addEventListener("change", (e) => {
              tState.faultFilters.regime = e.target.value;
              renderFaultsLayer();
            });

            filterRow.append(catSel, regSel);
            item.appendChild(filterRow);
          }
        }
      }

      overlayList.appendChild(item);
    }
  }

  // Filters: Sources & Alert chips
  function renderSourceButtons() {
    const grp = document.getElementById("tsu-source-group");
    if (!grp) return;
    grp.innerHTML = "";
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "period-btn";
    allBtn.setAttribute("aria-pressed", String(tState.activeSources.size === LIVE_SOURCE_KEYS.length));
    allBtn.innerHTML = `<span>${escapeHtml(t("source_combined"))}</span><span class="tsu-source-sub">${escapeHtml(t("source_combined_sub"))}</span>`;
    allBtn.addEventListener("click", () => {
      tState.activeSources = new Set(LIVE_SOURCE_KEYS);
      renderSourceButtons();
      applyFilters();
    });
    grp.appendChild(allBtn);

    for (const k of LIVE_SOURCE_KEYS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "period-btn";
      btn.setAttribute("aria-pressed", String(tState.activeSources.has(k)));
      btn.innerHTML = `<span>${escapeHtml(t(`source_${k}`))}</span><span class="tsu-source-sub">${escapeHtml(t(`source_${k}_sub`))}</span>`;
      btn.addEventListener("click", () => {
        if (tState.activeSources.has(k) && tState.activeSources.size > 1) tState.activeSources.delete(k);
        else tState.activeSources.add(k);
        renderSourceButtons();
        applyFilters();
      });
      grp.appendChild(btn);
    }

    const brk = document.getElementById("tsu-source-breakdown");
    if (brk && lastFeedStats) {
      brk.textContent = t("source_breakdown", {
        noaa: lastFeedStats.noaaCount || 0,
        usgs: lastFeedStats.usgsCount || 0,
        reg: lastFeedStats.regionalCount || 0
      });
    }
  }

  function renderAlertChips() {
    const grid = document.getElementById("tsu-alert-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const tier of TSUNAMI_ALERT_TIERS.filter((x) => x.id !== "HISTORICAL")) {
      const count = tState.items.filter((it) => it.colorCode === tier.id).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mag-chip";
      btn.setAttribute("aria-pressed", String(tState.activeAlerts.has(tier.id)));
      btn.innerHTML = `
        <span class="mag-chip-left">
          <span class="tsu-swatch" style="background:${tier.color}"></span>
          <span class="mag-chip-label">${escapeHtml(t(`alert_${tier.id}`))}</span>
        </span>
        <span class="mag-chip-count">${count}</span>`;
      btn.addEventListener("click", () => {
        if (tState.activeAlerts.has(tier.id) && tState.activeAlerts.size > 1) tState.activeAlerts.delete(tier.id);
        else tState.activeAlerts.add(tier.id);
        renderAlertChips();
        applyFilters();
      });
      grid.appendChild(btn);
    }
  }

  function renderHistControls() {
    const srcGrp = document.getElementById("tsu-hist-source-group");
    if (srcGrp) {
      srcGrp.innerHTML = "";
      for (const s of HIST_SOURCE_KEYS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = s === "all" ? t("hist_source_all") : s === "ncei" ? t("hist_source_ncei") : t("hist_source_catalog");
        btn.setAttribute("aria-pressed", String(tState.histSource === s));
        btn.addEventListener("click", () => {
          tState.histSource = s;
          renderHistControls();
          applyFilters();
        });
        srcGrp.appendChild(btn);
      }
    }
    const causeGrp = document.getElementById("tsu-cause-group");
    if (causeGrp) {
      causeGrp.innerHTML = "";
      for (const c of CAUSE_TYPES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`cause_${c.id}`);
        btn.setAttribute("aria-pressed", String(tState.histCause === c.id));
        btn.addEventListener("click", () => {
          tState.histCause = c.id;
          renderHistControls();
          applyFilters();
        });
        causeGrp.appendChild(btn);
      }
    }
    const hGrp = document.getElementById("tsu-height-group");
    if (hGrp) {
      hGrp.innerHTML = "";
      for (const h of [0, 1, 5, 15]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = h === 0 ? t("height_all") : `≥ ${h} m`;
        btn.setAttribute("aria-pressed", String(tState.histMinHeight === h));
        btn.addEventListener("click", () => {
          tState.histMinHeight = h;
          renderHistControls();
          applyFilters();
        });
        hGrp.appendChild(btn);
      }
    }
  }

  // Basemap-Adaptive Cartographic Legend (1:1 visual parity with Earthquakes & Volcanoes!)
  function renderLegend() {
    const container = document.getElementById("carto-legend-container");
    if (!container) return;
    const bm = BASEMAPS[tState.basemap] || BASEMAPS.light;
    const bmLabel = t(`basemap_${bm.id}`);
    const palette = getActivePalette(tState.basemap);
    const plateCol = getEffectivePlateColor(tState.basemap, tState.layerColors.plates);
    const faultCol = getEffectiveFaultColor(tState.basemap, tState.layerColors.faults);

    const alertRows = TSUNAMI_ALERT_TIERS.map(
      (tier) => `
        <div class="legend-depth-row">
          <span class="tsu-swatch" style="background:${tier.color}" aria-hidden="true"></span>
          <span>${escapeHtml(t(`alert_${tier.id}`))}</span>
        </div>`
    ).join("");

    const scaleGradient = SOLOVIEV_SCALE.map(
      (s, idx) => `${s.color} ${Math.round((idx / (SOLOVIEV_SCALE.length - 1)) * 100)}%`
    ).join(", ");

    const scaleRows = SOLOVIEV_SCALE.map(
      (row) => `
        <div class="legend-depth-row">
          <span class="tsu-swatch" style="background:${row.color}" aria-hidden="true"></span>
          <strong class="mono tsu-scale-label">I = ${row.intensity}</strong>
          <span>${escapeHtml(row.heightLabel)}</span>
        </div>`
    ).join("");

    container.innerHTML = `
      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_prop_title"))}</h3>
          <span class="legend-context-badge">${escapeHtml(bmLabel)}</span>
        </div>
        <div class="legend-map-preview" style="background:${palette.previewBg}">
          <div class="legend-prop-wrap">
            ${buildProportionalRunupSvg(palette)}
          </div>
        </div>
        <div>
          <div class="legend-ramp-bar" style="background:linear-gradient(90deg, ${scaleGradient})" aria-hidden="true"></div>
          <div class="legend-ramp-ticks">
            <span>I -1</span><span>I 0</span><span>I 1</span><span>I 2</span><span>I 3</span><span>I 4+</span>
          </div>
        </div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_alert_title"))}</h3>
          <span class="legend-context-badge">NOAA / PTWC</span>
        </div>
        <div class="legend-depth-list">${alertRows}</div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_scale_title"))}</h3>
          <span class="legend-context-badge">-1 – 4+</span>
        </div>
        <div class="legend-depth-list">${scaleRows}</div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_tectonic_title"))}</h3>
          <span class="legend-context-badge">${escapeHtml(
            tState.layerColors.plates || tState.layerColors.faults
              ? t("legend_badge_custom")
              : t("legend_badge_auto")
          )}</span>
        </div>
        <div class="legend-line-list">
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="tsu-swatch--diamond" style="background:#0284c7"></span>
            </span>
            <span>${escapeHtml(t("legend_dart"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2px dashed #0284c7"></span>
            </span>
            <span>${escapeHtml(t("legend_iso"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2.5px dashed ${escapeHtml(plateCol)}"></span>
            </span>
            <span>${escapeHtml(t("legend_plates"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2px solid ${escapeHtml(faultCol)}"></span>
            </span>
            <span>${escapeHtml(t("legend_faults"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-depth-dot" style="background:#6366f1;border-color:#ffffff"></span>
            </span>
            <span>${escapeHtml(t("legend_quakes"))}</span>
          </div>
        </div>
      </div>

      <div class="carto-meta-box">
        <strong>${escapeHtml(t("legend_ref_title"))}</strong><br>
        ${escapeHtml(t("legend_ref_crs"))}<br>
        ${escapeHtml(t("legend_ref_body", { basemap: bmLabel }))}
        <div class="meta-action-row">
          <button id="open-methodology-btn" type="button" class="btn-secondary">
            ${escapeHtml(t("btn_equations"))}
          </button>
          <button id="legend-restart-tutorial-btn" type="button" class="btn-secondary">
            ${escapeHtml(t("btn_restart_tutorial"))}
          </button>
        </div>
      </div>
    `;

    container.querySelector("#open-methodology-btn")?.addEventListener("click", openMethodology);
    container.querySelector("#legend-restart-tutorial-btn")?.addEventListener("click", startTutorial);
  }

  function applyFilters() {
    const q = tState.listSearch.trim().toLowerCase();
    tState.filtered = tState.items.filter((it) => {
      if (tState.mode === "live") {
        if (!tState.activeSources.has(it.source)) return false;
        if (!tState.activeAlerts.has(it.colorCode)) return false;
      } else {
        if (tState.histSource !== "all" && it.source !== tState.histSource) return false;
        if (tState.histCause !== "all" && it.cause !== tState.histCause) return false;
        if (tState.histMinHeight > 0 && (!Number.isFinite(it.maxHeightM) || it.maxHeightM < tState.histMinHeight)) return false;
      }
      if (tState.spatialFilter?.type === "plate" && tState.spatialFilter.features?.length) {
        const inside = tState.spatialFilter.features.some((f) => pointInGeoJsonPolygon(it.lon, it.lat, f.geometry));
        if (!inside) return false;
      } else if (tState.spatialFilter?.type === "fault" && tState.spatialFilter.coords?.length) {
        if (!isPointNearLine(it.lon, it.lat, tState.spatialFilter.coords, tState.spatialFilter.radiusKm || 150)) {
          return false;
        }
      }
      if (q) {
        const hay = `${it.name} ${it.country || ""} ${it.region || ""} ${it.sourceLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pill = document.getElementById("count-pill-text");
    if (pill) pill.textContent = `${tState.filtered.length} / ${tState.items.length}`;
    const listBadge = document.getElementById("list-tab-badge");
    if (listBadge) {
      listBadge.hidden = tState.filtered.length === 0;
      listBadge.textContent = String(tState.filtered.length);
    }

    renderMarkers();
    renderList();
  }

  function flyToItem(item, { minZoom = 6, forceZoom = null } = {}) {
    if (!item) return;
    map.stop?.();
    if (item.bounds?.isValid?.()) {
      map.fitBounds(item.bounds, { padding: [60, 60], maxZoom: 6 });
      return;
    }
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const currentZoom = typeof map.getZoom === "function" ? map.getZoom() : initialZoom;
    const targetZoom = Math.min(
      INITIAL_VIEW.maxZoom,
      forceZoom != null ? forceZoom : Math.max(currentZoom, minZoom)
    );

    if (typeof map.project === "function" && typeof map.unproject === "function" && window.L.latLng) {
      const ll = window.L.latLng(lat, lon);
      const pt = map.project(ll, targetZoom);
      if (window.innerWidth < 768) {
        pt.y += Math.round(window.innerHeight * 0.16);
      } else if (document.body.classList.contains("detail-open") && !document.body.classList.contains("panel-open")) {
        pt.x -= 64;
      }
      map.flyTo(map.unproject(pt, targetZoom), targetZoom, { duration: 0.65, easeLinearity: 0.25 });
    } else {
      map.flyTo([lat, lon], targetZoom, { duration: 0.65 });
    }
  }

  function syncSelectedMarkers(prevId, nextId) {
    if (prevId && markerById.has(prevId)) {
      const entry = markerById.get(prevId);
      entry.marker.setIcon?.(createTsunamiIcon(entry.item, false));
    }
    if (nextId && markerById.has(nextId)) {
      const entry = markerById.get(nextId);
      entry.marker.setIcon?.(createTsunamiIcon(entry.item, true));
    }
  }

  function renderMarkers() {
    tsunamiGroup.clearLayers();
    markerById.clear();
    if (!tState.overlays.tsunamis.visible) return;
    for (const item of tState.filtered) {
      const isSel = tState.selected?.type === "tsunami" && tState.selected.id === item.id;
      const m = window.L.marker([item.lat, item.lon], {
        icon: createTsunamiIcon(item, isSel),
        pane: "tsunamiPane"
      });
      m.bindTooltip?.(
        `${escapeHtml(item.name)}${item.maxHeightM ? ` · ${item.maxHeightM} m` : item.magnitude ? ` · M ${item.magnitude.toFixed(1)}` : ""}`,
        { className: "geo-tooltip", direction: "top" }
      );
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = { ...item, type: "tsunami" };
        renderDetail(sel);
        flyToItem(sel, { minZoom: 5.5 });
      });
      m.addTo(tsunamiGroup);
      markerById.set(item.id, { marker: m, item });
    }
  }

  function renderList() {
    const container = document.getElementById("tsu-list-items");
    if (!container) return;
    const sorted = [...tState.filtered];
    const uLat = tState.userLocation?.lat;
    const uLon = tState.userLocation?.lng ?? tState.userLocation?.lon;

    if (tState.listSort === "height") {
      sorted.sort((a, b) => (b.maxHeightM ?? -1) - (a.maxHeightM ?? -1));
    } else if (tState.listSort === "mag") {
      sorted.sort((a, b) => (b.magnitude ?? -1) - (a.magnitude ?? -1));
    } else if (tState.listSort === "distance" && Number.isFinite(uLat) && Number.isFinite(uLon)) {
      sorted.sort(
        (a, b) => haversineKm(uLat, uLon, a.lat, a.lon) - haversineKm(uLat, uLon, b.lat, b.lon)
      );
    } else {
      sorted.sort(
        (a, b) =>
          (ALERT_RANK_MAP[b.colorCode] ?? 0) - (ALERT_RANK_MAP[a.colorCode] ?? 0) ||
          (b.maxHeightM ?? -1) - (a.maxHeightM ?? -1) ||
          (b.magnitude ?? -1) - (a.magnitude ?? -1)
      );
    }

    if (!sorted.length) {
      container.innerHTML = `<p class="list-empty">${escapeHtml(t("list_empty"))}</p>`;
      return;
    }

    container.innerHTML = sorted
      .slice(0, 100)
      .map((it) => {
        const bg =
          tState.mode === "historical"
            ? heightColor(it.maxHeightM)
            : ALERT_COLOR_MAP[it.colorCode] || "#0284c7";
        const fg = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
        const badgeTop = tState.mode === "historical" ? "Hmax" : (it.sourceLabel || "NOAA").slice(0, 5);
        const badgeVal =
          tState.mode === "historical"
            ? it.maxHeightM != null
              ? `${it.maxHeightM}m`
              : "—"
            : it.magnitude != null
              ? `M${it.magnitude.toFixed(1)}`
              : it.colorCode.slice(0, 4);
        const sub =
          tState.mode === "historical"
            ? `${it.dateStr || it.year || "—"} · ${t(`cause_${it.cause || "earthquake"}`)}${it.magnitude != null ? ` · Mw ${it.magnitude.toFixed(1)}` : ""}`
            : `${it.region || it.sourceLabel || ""} · ${it.time ? formatRelativeTime(it.time) : ""}`;
        const dist =
          Number.isFinite(uLat) && Number.isFinite(uLon)
            ? ` · ${formatDistanceKm(haversineKm(uLat, uLon, it.lat, it.lon))}`
            : "";

        let tagHtml = "";
        if (tState.mode === "live" && (it.colorCode === "WARNING" || it.colorCode === "WATCH")) {
          const cls = it.colorCode === "WARNING" ? "mini-tag--danger" : "mini-tag--warn";
          tagHtml = `<span class="quake-row-tags"><span class="mini-tag ${cls}">${escapeHtml(it.colorCode)}</span></span>`;
        } else if (tState.mode === "historical" && Number.isFinite(it.soloviev) && it.soloviev >= 4) {
          tagHtml = `<span class="quake-row-tags"><span class="mini-tag mini-tag--danger">I ${it.soloviev.toFixed(1)}</span></span>`;
        }

        return `
          <button type="button" class="quake-row-btn${tState.selected?.id === it.id ? " is-selected" : ""}" data-id="${escapeHtml(it.id)}">
            <span class="quake-row-mag tsu-row-badge mono" style="background:${bg};color:${fg};">
              <span class="tsu-row-badge-top">${escapeHtml(badgeTop)}</span>
              <span class="tsu-row-badge-val">${escapeHtml(badgeVal)}</span>
            </span>
            <span class="quake-row-info">
              <span class="quake-row-place">${escapeHtml(it.name)}</span>
              <span class="quake-row-meta">${escapeHtml(sub + dist)}</span>
            </span>
            ${tagHtml}
          </button>`;
      })
      .join("");

    container.querySelectorAll(".quake-row-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = tState.items.find((x) => x.id === btn.dataset.id);
        if (it) {
          const sel = { ...it, type: "tsunami" };
          renderDetail(sel);
          flyToItem(sel, { minZoom: 6 });
        }
      });
    });
  }

  // Tsunami Travel-Time (TTT) Simulator + Coastal Geodesic Wave Ray Tracer
  function clearEtaRay() {
    rayGroup.clearLayers();
    tState.activeEtaStationId = null;
  }

  function drawEtaRay(item, station) {
    rayGroup.clearLayers();
    if (!item || !station) return;
    tState.activeEtaStationId = station.id;
    const pts = [
      [item.lat, item.lon],
      [station.lat, station.lon]
    ];
    window.L.polyline(pts, {
      pane: "rayPane",
      renderer: simRenderer,
      color: "#ea580c",
      weight: 2.5,
      dashArray: "7 5",
      opacity: 0.92,
      interactive: false
    }).addTo(rayGroup);

    window.L.circleMarker([station.lat, station.lon], {
      pane: "rayPane",
      renderer: simRenderer,
      radius: 6,
      color: "#ffffff",
      weight: 2,
      fillColor: "#ea580c",
      fillOpacity: 1,
      interactive: false
    }).addTo(rayGroup);

    map.stop?.();
    map.fitBounds(window.L.latLngBounds(pts), { padding: [70, 70], maxZoom: 7 });
  }

  function stopSimulation() {
    if (simRafId) {
      window.cancelAnimationFrame(simRafId);
      simRafId = null;
    }
    simWaveCircle = null;
    simIsoRings = [];
    simActiveItem = null;
    simGroup.clearLayers();
    const btn = document.getElementById("detail-sim-btn");
    const clk = document.getElementById("detail-sim-clock");
    if (btn) {
      btn.classList.remove("is-active");
      btn.textContent = t("sim_start");
    }
    if (clk) clk.textContent = "";
  }

  let isMapZooming = false;
  map.on("zoomstart", () => { isMapZooming = true; });
  map.on("zoomend", () => { isMapZooming = false; });

  const MAX_SIM_RADIUS_M = 3200000;
  const ISO_HOURS = [0.5, 1, 2, 4];

  function updateStaticIsochrones() {
    if (!simActiveItem || !simIsoRings.length) return;
    for (const entry of simIsoRings) {
      const r = Math.min(MAX_SIM_RADIUS_M, waveFrontRadiusMeters(entry.hr, tState.simDepthM));
      entry.circle.setRadius?.(r);
      const labelLat = Math.min(80, simActiveItem.lat + r / 111320);
      entry.label.setLatLng?.([labelLat, simActiveItem.lon]);
    }
  }

  function startSimulation(item) {
    stopSimulation();
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
    simActiveItem = item;
    const btn = document.getElementById("detail-sim-btn");
    const clk = document.getElementById("detail-sim-clock");
    if (btn) {
      btn.classList.add("is-active");
      btn.textContent = t("sim_stop");
    }

    const ll = [item.lat, item.lon];
    simIsoRings = [];
    for (const hr of ISO_HOURS) {
      const r = Math.min(MAX_SIM_RADIUS_M, waveFrontRadiusMeters(hr, tState.simDepthM));
      const circle = window.L.circle(ll, {
        pane: "simPane",
        renderer: simRenderer,
        radius: r,
        color: "#0284c7",
        weight: hr === 1 || hr === 4 ? 1.5 : 1.1,
        dashArray: "5 5",
        opacity: 0.65,
        fill: false,
        interactive: false
      }).addTo(simGroup);

      const labelLat = Math.min(80, item.lat + r / 111320);
      const labelTxt = hr < 1 ? `+${Math.round(hr * 60)}m` : `+${hr}h`;
      const label = window.L.marker([labelLat, item.lon], {
        pane: "simPane",
        interactive: false,
        icon: window.L.divIcon({
          className: "tsu-iso-marker",
          iconSize: [34, 16],
          iconAnchor: [17, 8],
          html: `<span class="tsu-iso-label">${labelTxt}</span>`
        })
      }).addTo(simGroup);
      simIsoRings.push({ hr, circle, label });
    }

    // Single persistent expanding wave front updated smoothly via setRadius()
    simWaveCircle = window.L.circle(ll, {
      pane: "simPane",
      renderer: simRenderer,
      radius: 1000,
      color: "#0ea5e9",
      weight: 2.5,
      opacity: 0.94,
      fillColor: "#38bdf8",
      fillOpacity: 0.14,
      interactive: false
    }).addTo(simGroup);

    const maxHours = 4;
    const durationMs = 9500;
    let startTs = null;
    let lastClockTs = 0;

    function frame(ts) {
      if (!simWaveCircle) return;
      if (!startTs) startTs = ts;
      const progress = ((ts - startTs) % durationMs) / durationMs;
      const elapsedH = Math.max(0.02, progress * maxHours);
      const rMeters = Math.min(MAX_SIM_RADIUS_M, Math.max(1000, waveFrontRadiusMeters(elapsedH, tState.simDepthM)));
      if (!isMapZooming) {
        simWaveCircle.setRadius?.(rMeters);
      }
      if (clk && ts - lastClockTs > 120) {
        lastClockTs = ts;
        clk.textContent = `T+${formatEta(elapsedH)} · ${formatInt(Math.round(rMeters / 1000))} km`;
      }
      simRafId = window.requestAnimationFrame(frame);
    }

    simRafId = window.requestAnimationFrame(frame);
  }

  function toggleSimulation() {
    const item = tState.selected;
    if (!item || item.type !== "tsunami") return;
    if (simRafId) {
      stopSimulation();
    } else {
      startSimulation(item);
    }
  }

  function renderSimCalc(item) {
    const depthPresets = document.getElementById("tsu-depth-presets");
    if (depthPresets) {
      depthPresets.innerHTML = BATHYMETRY_PRESETS.map(
        (p) => `<button type="button" class="tsu-depth-btn" data-depth="${p.depthM}" aria-pressed="${tState.simDepthM === p.depthM}">${p.label}</button>`
      ).join("");
      depthPresets.querySelectorAll(".tsu-depth-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          tState.simDepthM = Number(btn.dataset.depth);
          const sl = document.getElementById("tsu-depth-slider");
          if (sl) sl.value = String(tState.simDepthM);
          renderSimCalc(item);
          updateStaticIsochrones();
        });
      });
    }

    const dVal = document.getElementById("tsu-depth-val");
    const wVal = document.getElementById("tsu-wave-val");
    const pVal = document.getElementById("tsu-period-val");
    if (dVal) dVal.textContent = `${formatInt(tState.simDepthM)} m`;
    if (wVal) wVal.textContent = `${tState.simDeepWaveM.toFixed(1)} m`;
    if (pVal) pVal.textContent = `${tState.simPeriodMin} min`;

    const cKmh = waveCelerityKmh(tState.simDepthM);
    const lamKm = wavelengthKm(tState.simDepthM, tState.simPeriodMin);
    const hCoast = greensLawHeightM(tState.simDeepWaveM, tState.simDepthM, 10);
    const intensity = solovievIntensity(hCoast);

    const physGrid = document.getElementById("tsu-physics-grid");
    if (physGrid) {
      physGrid.innerHTML = `
        <div class="tsu-physics-stat"><span>${escapeHtml(t("calc_celerity"))}</span><strong>${Math.round(cKmh)} km/h</strong></div>
        <div class="tsu-physics-stat"><span>${escapeHtml(t("calc_wavelength"))}</span><strong>${lamKm.toFixed(0)} km</strong></div>
        <div class="tsu-physics-stat"><span>${escapeHtml(t("calc_runup"))}</span><strong>~${hCoast.toFixed(2)} m</strong></div>
        <div class="tsu-physics-stat"><span>${escapeHtml(t("calc_intensity"))}</span><strong>${intensity != null ? `I = ${intensity.toFixed(1)}` : "—"}</strong></div>`;
    }

    // Nearest DART® Buoy Telemetry Button
    const dartWrap = document.getElementById("tsu-dart-nearest-wrap");
    if (dartWrap) {
      const nearestDart = findNearestDartBuoy(item.lat, item.lon, tState.simDepthM);
      if (nearestDart) {
        dartWrap.innerHTML = `
          <button type="button" class="tsu-dart-nearest" id="tsu-nearest-dart-btn">
            <span>◆ ${escapeHtml(t("dart_nearest_label"))}: ${escapeHtml(nearestDart.id)} · ${formatInt(Math.round(nearestDart.distKm))} km</span>
            <strong>ETA ${formatEta(nearestDart.etaHours)}</strong>
          </button>`;
        dartWrap.querySelector("#tsu-nearest-dart-btn")?.addEventListener("click", () => {
          if (!tState.overlays.dart.visible) {
            tState.overlays.dart.visible = true;
            dartGroup.addTo(map);
            renderDartLayer();
            renderOverlays();
          }
          drawEtaRay(item, nearestDart);
        });
      }
    }

    // Clickable Coastal ETA stations (click to draw geodesic propagation ray)
    const etaList = document.getElementById("tsu-eta-list");
    if (etaList) {
      const etas = computeNearestEtas(item.lat, item.lon, tState.simDepthM, tState.userLocation, 4);
      etaList.innerHTML = `
        <div class="tsu-eta-head">${escapeHtml(t("eta_heading"))}</div>
        ${etas
          .map(
            (st, idx) => `
          <button type="button" class="tsu-eta-row${tState.activeEtaStationId === st.id ? " is-active" : ""}" data-eta-idx="${idx}">
            <span>${st.isUser ? "📍 GPS" : escapeHtml(st.name)} · ${formatInt(Math.round(st.distKm))} km</span>
            <strong>${formatEta(st.etaHours)}</strong>
          </button>`
          )
          .join("")}`;
      etaList.querySelectorAll("[data-eta-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const st = etas[Number(btn.dataset.etaIdx)];
          if (!st) return;
          if (tState.activeEtaStationId === st.id) {
            clearEtaRay();
          } else {
            drawEtaRay(item, st);
          }
          renderSimCalc(item);
        });
      });
    }
  }

  document.getElementById("tsu-depth-slider")?.addEventListener("input", (e) => {
    tState.simDepthM = Number(e.target.value);
    if (tState.selected?.type === "tsunami") {
      renderSimCalc(tState.selected);
      updateStaticIsochrones();
    }
  });
  document.getElementById("tsu-wave-slider")?.addEventListener("input", (e) => {
    tState.simDeepWaveM = Number(e.target.value);
    if (tState.selected?.type === "tsunami") renderSimCalc(tState.selected);
  });
  document.getElementById("tsu-period-slider")?.addEventListener("input", (e) => {
    tState.simPeriodMin = Number(e.target.value);
    if (tState.selected?.type === "tsunami") renderSimCalc(tState.selected);
  });
  document.getElementById("detail-sim-btn")?.addEventListener("click", toggleSimulation);

  // Unified Feature Detail Card (Tsunami, Plate, Fault, DART® Buoy)
  const detailCard = document.getElementById("detail-card");
  const spatialChip = document.getElementById("spatial-filter-chip");

  function setSpatialFilter(filterObj) {
    tState.spatialFilter = filterObj;
    if (spatialChip) {
      if (filterObj) {
        spatialChip.hidden = false;
        spatialChip.textContent = `${filterObj.label} ×`;
      } else {
        spatialChip.hidden = true;
      }
    }
    applyFilters();
    if (tState.selected) renderDetail(tState.selected);
  }

  spatialChip?.addEventListener("click", () => setSpatialFilter(null));

  function renderDetail(item) {
    const prevSelId = tState.selected?.type === "tsunami" ? tState.selected.id : null;
    const prevWasDart = tState.selected?.type === "dart";
    stopSimulation();
    clearEtaRay();
    tState.selected = item || null;
    const nextSelId = item?.type === "tsunami" ? item.id : null;
    restyleVectorLayers();
    syncSelectedMarkers(prevSelId, nextSelId);
    if (prevWasDart || item?.type === "dart") renderDartLayer();
    renderList();

    if (!detailCard) return;
    if (!item) {
      detailCard.classList.remove("is-open");
      detailCard.setAttribute("aria-hidden", "true");
      document.body.classList.remove("detail-open");
      return;
    }

    if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }

    detailCard.classList.add("is-open");
    detailCard.setAttribute("aria-hidden", "false");
    document.body.classList.add("detail-open");

    const badge = document.getElementById("detail-mag-badge");
    const prefix = document.getElementById("detail-mag-prefix");
    const val = document.getElementById("detail-mag-value");
    const place = document.getElementById("detail-place");
    const rel = document.getElementById("detail-time-rel");
    const statusPill = document.getElementById("detail-status-pill");
    const srcPill = document.getElementById("detail-source-pill");
    const m1L = document.getElementById("detail-metric1-label");
    const m1V = document.getElementById("detail-metric1-val");
    const m1S = document.getElementById("detail-metric1-sub");
    const m2L = document.getElementById("detail-metric2-label");
    const m2V = document.getElementById("detail-metric2-val");
    const m2S = document.getElementById("detail-metric2-sub");
    const simBox = document.getElementById("detail-sim-box");
    const metaList = document.getElementById("detail-meta-list");
    const srcLink = document.getElementById("detail-source-link");
    const altLink = document.getElementById("detail-alt-link");
    const spBtn = document.getElementById("detail-spatial-filter-btn");

    if (spBtn) spBtn.hidden = true;
    if (simBox) simBox.hidden = true;
    if (srcLink) srcLink.hidden = true;
    if (altLink) altLink.hidden = true;

    if (item.type === "plate") {
      const pCol = getEffectivePlateColor(tState.basemap, tState.layerColors.plates);
      const count = tState.items.filter((x) =>
        item.features.some((f) => pointInGeoJsonPolygon(x.lon, x.lat, f.geometry))
      ).length;
      if (badge) {
        badge.style.backgroundColor = pCol;
        badge.style.color = "#ffffff";
      }
      if (prefix) prefix.textContent = "PB2002";
      if (val) val.textContent = "◈";
      if (place) place.textContent = translatePlateName(item.id);
      if (rel) rel.textContent = item.id;
      if (statusPill) {
        statusPill.textContent = `${t("detail_plate_volcs")}: ${formatInt(count)}`;
        statusPill.className = "status-pill status-pill--info";
      }
      if (srcPill) srcPill.hidden = true;
      if (m1L) m1L.textContent = t("detail_plate_area");
      if (m1V) m1V.textContent = `${((item.areaKm2 || 0) / 1e6).toFixed(1)} M km²`;
      if (m1S) m1S.textContent = "WGS 84";
      if (m2L) m2L.textContent = t("detail_plate_volcs");
      if (m2V) m2V.textContent = formatInt(count);
      if (m2S) m2S.textContent = tState.mode === "live" ? t("mode_live_short") : t("mode_hist_short");
      if (metaList) metaList.innerHTML = "";
      if (spBtn) {
        const isFiltered = tState.spatialFilter?.type === "plate" && tState.spatialFilter.id === item.id;
        spBtn.hidden = false;
        spBtn.classList.toggle("is-active", isFiltered);
        spBtn.textContent = isFiltered ? t("detail_plate_clear") : t("detail_plate_filter");
        spBtn.onclick = () =>
          setSpatialFilter(
            isFiltered
              ? null
              : { type: "plate", id: item.id, label: translatePlateName(item.id), features: item.features }
          );
      }
      return;
    }

    if (item.type === "fault") {
      const fCol = getEffectiveFaultColor(tState.basemap, tState.layerColors.faults);
      const p = item.feature?.properties || {};
      const slipInfo = getSlipTypeInfo(String(p.slip_type || "").trim());
      const wc = estimateFaultMaxMagnitude(item.lengthKm, p.slip_type);
      const coords = item.feature?.geometry?.coordinates || [];
      const nearby = tState.items.filter((x) => isPointNearLine(x.lon, x.lat, coords, 150)).length;

      if (badge) {
        badge.style.backgroundColor = fCol;
        badge.style.color = "#ffffff";
      }
      if (prefix) prefix.textContent = "GEM";
      if (val) val.textContent = "╱";
      if (place) place.textContent = String(p.name || "").trim() || item.id;
      if (rel) rel.textContent = String(p.catalog_na || "GEM Faults");
      if (statusPill) {
        statusPill.textContent = slipInfo.label;
        statusPill.className = "status-pill status-pill--info";
      }
      if (srcPill) srcPill.hidden = true;
      if (m1L) m1L.textContent = t("detail_fault_len");
      if (m1V) m1V.textContent = `${formatInt(Math.round(item.lengthKm || 0))} km`;
      if (m1S) m1S.textContent = wc ? `Mmax ~${wc.mMax.toFixed(1)}` : "—";
      if (m2L) m2L.textContent = t("detail_fault_events");
      if (m2V) m2V.textContent = formatInt(nearby);
      if (m2S) m2S.textContent = "< 150 km";
      if (metaList) metaList.innerHTML = "";
      if (spBtn) {
        const isFiltered = tState.spatialFilter?.type === "fault" && tState.spatialFilter.id === item.id;
        spBtn.hidden = false;
        spBtn.classList.toggle("is-active", isFiltered);
        spBtn.textContent = isFiltered ? t("detail_fault_clear") : t("detail_fault_filter");
        spBtn.onclick = () =>
          setSpatialFilter(
            isFiltered
              ? null
              : {
                  type: "fault",
                  id: item.id,
                  label: String(p.name || "").trim() || item.id,
                  coords,
                  radiusKm: 150
                }
          );
      }
      return;
    }

    if (item.type === "dart") {
      if (badge) {
        badge.style.backgroundColor = "#0284c7";
        badge.style.color = "#ffffff";
      }
      if (prefix) prefix.textContent = "DART";
      if (val) val.textContent = item.id.slice(-3);
      if (place) place.textContent = item.name;
      if (rel) rel.textContent = item.basin;
      if (statusPill) {
        statusPill.textContent = "NOAA NDBC DART®";
        statusPill.className = "status-pill status-pill--info";
      }
      if (srcPill) srcPill.hidden = true;
      if (m1L) m1L.textContent = t("detail_coords");
      if (m1V) m1V.textContent = `${item.lat.toFixed(2)}°`;
      if (m1S) m1S.textContent = `${item.lon.toFixed(2)}°`;
      if (m2L) m2L.textContent = t("detail_basin");
      if (m2V) m2V.textContent = item.id;
      if (m2S) m2S.textContent = item.basin;
      if (metaList) metaList.innerHTML = "";
      if (srcLink && item.url) {
        srcLink.hidden = false;
        srcLink.href = item.url;
        srcLink.textContent = t("detail_link_source");
      }
      if (altLink && item.altUrl) {
        altLink.hidden = false;
        altLink.href = item.altUrl;
        altLink.textContent = "NDBC DART® ↗";
      }
      return;
    }

    // Tsunami Event
    const bg =
      tState.mode === "historical"
        ? heightColor(item.maxHeightM)
        : ALERT_COLOR_MAP[item.colorCode] || "#0284c7";
    if (badge) {
      badge.style.backgroundColor = bg;
      badge.style.color = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
    }
    if (prefix) prefix.textContent = tState.mode === "historical" ? "Hmax" : "TSU";
    if (val) {
      val.textContent =
        tState.mode === "historical"
          ? item.maxHeightM != null
            ? `${item.maxHeightM}m`
            : "—"
          : item.magnitude != null
            ? `M${item.magnitude.toFixed(1)}`
            : "!";
    }
    if (place) place.textContent = item.name;
    if (rel) rel.textContent = item.dateStr || (item.time ? formatRelativeTime(item.time) : item.region || "—");
    if (statusPill) {
      statusPill.textContent = t(`alert_${item.colorCode || "HISTORICAL"}`);
      statusPill.className = `status-pill tsu-alert-pill--${item.colorCode || "HISTORICAL"}`;
    }
    if (srcPill) {
      srcPill.hidden = false;
      srcPill.textContent = item.sourceLabel || "NOAA";
    }
    if (m1L) m1L.textContent = t("detail_metric_mag");
    if (m1V) m1V.textContent = item.magnitude != null ? `Mw ${item.magnitude.toFixed(1)}` : "—";
    if (m1S) {
      m1S.textContent =
        item.depthKm != null
          ? `${t("detail_metric_depth")}: ${Math.round(item.depthKm)} km`
          : t(`cause_${item.cause || "earthquake"}`);
    }
    if (m2L) m2L.textContent = t("detail_metric_height");
    if (m2V) m2V.textContent = item.maxHeightM != null ? `${item.maxHeightM} m` : "—";
    if (m2S) m2S.textContent = item.soloviev != null ? `Soloviev I = ${item.soloviev.toFixed(1)}` : item.region || "—";

    if (metaList) {
      const rows = [
        [t("detail_coords"), formatCoords(item.lat, item.lon)],
        [t("detail_cause"), t(`cause_${item.cause || "earthquake"}`)],
        [t("detail_basin"), item.region || item.country || "—"]
      ];
      const uLat = tState.userLocation?.lat;
      const uLon = tState.userLocation?.lng ?? tState.userLocation?.lon;
      if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
        rows.push([t("detail_distance"), formatDistanceKm(haversineKm(uLat, uLon, item.lat, item.lon))]);
      }
      if (Number.isFinite(item.deaths) && item.deaths > 0) {
        rows.push([t("detail_deaths"), formatInt(item.deaths)]);
      }
      if (tState.quakes24h.length > 0) {
        const nearQ = tState.quakes24h.filter((q) => {
          const [qlng, qlat] = q.geometry?.coordinates || [];
          return Number.isFinite(qlat) && haversineKm(item.lat, item.lon, qlat, qlng) <= 250;
        }).length;
        rows.push([t("detail_nearby_quakes"), formatInt(nearQ)]);
      }
      metaList.innerHTML = rows
        .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
        .join("");
    }

    if (simBox) {
      simBox.hidden = false;
      if (Number.isFinite(item.depthM)) {
        tState.simDepthM = item.depthM;
        const sl = document.getElementById("tsu-depth-slider");
        if (sl) sl.value = String(tState.simDepthM);
      }
      renderSimCalc(item);
    }

    if (srcLink && item.url) {
      srcLink.hidden = false;
      srcLink.href = item.url;
      srcLink.textContent = t("detail_link_source");
    }
    if (altLink && item.altUrl) {
      altLink.hidden = false;
      altLink.href = item.altUrl;
      altLink.textContent = t("detail_link_alt");
    }
  }

  document.getElementById("detail-close-btn")?.addEventListener("click", () => renderDetail(null));
  document.getElementById("detail-recenter-btn")?.addEventListener("click", () => {
    const sel = tState.selected;
    if (!sel) return;
    flyToItem(sel, { minZoom: 7 });
  });

  // Methodology Modal
  const mModal = document.getElementById("methodology-modal");
  const mBackdrop = document.getElementById("methodology-backdrop");
  const mBody = document.getElementById("methodology-body");
  function openMethodology() {
    if (!mModal || !mBackdrop) return;
    if (mBody) mBody.innerHTML = t("method_body");
    mBackdrop.classList.add("is-open");
    mModal.classList.add("is-open");
    mModal.setAttribute("aria-hidden", "false");
    mBackdrop.setAttribute("aria-hidden", "false");
  }
  function closeMethodology() {
    if (!mModal || !mBackdrop) return;
    mBackdrop.classList.remove("is-open");
    mModal.classList.remove("is-open");
    mModal.setAttribute("aria-hidden", "true");
    mBackdrop.setAttribute("aria-hidden", "true");
  }
  document.getElementById("methodology-close-btn")?.addEventListener("click", closeMethodology);
  document.getElementById("detail-methodology-btn")?.addEventListener("click", openMethodology);
  mBackdrop?.addEventListener("click", closeMethodology);

  // Exports
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  document.getElementById("export-geojson-btn")?.addEventListener("click", () => {
    const fc = {
      type: "FeatureCollection",
      features: tState.filtered.map((it) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [it.lon, it.lat] },
        properties: { ...it }
      }))
    };
    downloadFile(`tsunamis-${tState.mode}.geojson`, JSON.stringify(fc, null, 2), "application/geo+json");
  });
  document.getElementById("export-csv-btn")?.addEventListener("click", () => {
    const header = "id,name,date,lat,lon,magnitude,maxHeightM,cause,source,level\n";
    const rows = tState.filtered
      .map((it) =>
        [
          it.id,
          `"${String(it.name).replaceAll('"', '""')}"`,
          it.dateStr || "",
          it.lat,
          it.lon,
          it.magnitude ?? "",
          it.maxHeightM ?? "",
          it.cause || "",
          it.sourceLabel || "",
          it.colorCode
        ].join(",")
      )
      .join("\n");
    downloadFile(`tsunamis-${tState.mode}.csv`, header + rows, "text/csv;charset=utf-8");
  });

  // Toolbar controls
  document.getElementById("zoom-in-btn")?.addEventListener("click", () => map.zoomIn());
  document.getElementById("zoom-out-btn")?.addEventListener("click", () => map.zoomOut());
  document.getElementById("reset-view-btn")?.addEventListener("click", () => map.setView(INITIAL_VIEW.center, initialZoom));
  document.getElementById("focus-atlantic-btn")?.addEventListener("click", () => map.fitBounds(NORTH_ATLANTIC_BOUNDS));
  document.getElementById("focus-atlantic-hist-btn")?.addEventListener("click", () => map.fitBounds(NORTH_ATLANTIC_BOUNDS));
  document.getElementById("alert-select-all")?.addEventListener("click", () => {
    tState.activeAlerts = new Set(["WARNING", "WATCH", "ADVISORY", "STATEMENT"]);
    renderAlertChips();
    applyFilters();
  });
  document.getElementById("alert-select-elevated")?.addEventListener("click", () => {
    tState.activeAlerts = new Set(["WARNING", "WATCH"]);
    renderAlertChips();
    applyFilters();
  });

  document.getElementById("share-view-btn")?.addEventListener("click", () => {
    const c = map.getCenter();
    const url = `${window.location.origin}${window.location.pathname}#lat=${c.lat.toFixed(3)}&lng=${c.lng.toFixed(3)}&z=${map.getZoom()}&mode=${tState.mode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    showToast(t("toast_share_copied"), "success", 2200);
  });

  const liveBtn = document.getElementById("observatory-live-btn");
  const soundBtn = document.getElementById("observatory-sound-btn");
  const ticker = document.getElementById("observatory-ticker");
  function setLiveObsMode(on) {
    liveObsMode = !!on;
    liveBtn?.setAttribute("aria-pressed", String(liveObsMode));
    if (soundBtn) soundBtn.hidden = !liveObsMode;
    if (ticker) {
      ticker.hidden = !liveObsMode;
      ticker.textContent = t("obs_ticker_prefix");
    }
    if (liveObsTimer) window.clearInterval(liveObsTimer);
    liveObsTimer = null;
    if (liveObsMode) {
      liveObsTimer = window.setInterval(() => loadModeData("live", true, { preserveSelection: true }), 60000);
    }
  }
  liveBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    setLiveObsMode(!liveObsMode);
  });
  soundBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    obsSoundEnabled = !obsSoundEnabled;
    soundBtn.setAttribute("aria-pressed", String(obsSoundEnabled));
    if (obsSoundEnabled) playSeismicChime(5.5, 10);
  });

  function setExpanded(expanded) {
    document.body.classList.toggle("eq-expanded", expanded);
    document.querySelector(".eq-scope")?.classList.toggle("is-expanded", expanded);
    document.getElementById("eq-fullscreen-btn")?.setAttribute("aria-pressed", String(expanded));
    window.setTimeout(() => map.invalidateSize({ pan: false }), 220);
  }
  document.getElementById("eq-fullscreen-btn")?.addEventListener("click", () => {
    setExpanded(!document.body.classList.contains("eq-expanded"));
  });

  // Search & Sort
  const searchInput = document.getElementById("tsu-list-search");
  const searchClear = document.getElementById("tsu-list-search-clear");
  searchInput?.addEventListener("input", () => {
    tState.listSearch = searchInput.value;
    if (searchClear) searchClear.hidden = !tState.listSearch;
    applyFilters();
  });
  searchClear?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    tState.listSearch = "";
    searchClear.hidden = true;
    applyFilters();
  });
  document.querySelectorAll("#tsu-list-sort .sort-pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      tState.listSort = btn.dataset.sort;
      document.querySelectorAll("#tsu-list-sort .sort-pill-btn").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      const hint = document.getElementById("tsu-list-gps-hint");
      if (hint) hint.hidden = tState.listSort !== "distance" || !!tState.userLocation;
      renderList();
    });
  });

  // Spotlight Guided Tutorial (contextualized Live vs Historical)
  const tutRoot = document.getElementById("tutorial-root");
  const tutSpotlight = document.getElementById("tutorial-spotlight");
  const tutCard = document.getElementById("tutorial-card");
  const tutTitle = document.getElementById("tutorial-title");
  const tutDesc = document.getElementById("tutorial-desc");
  const tutBadge = document.getElementById("tutorial-step-badge");
  const tutDots = document.getElementById("tutorial-dots");
  const tutPrev = document.getElementById("tutorial-prev-btn");
  const tutNext = document.getElementById("tutorial-next-btn");
  const tutSkip = document.getElementById("tutorial-skip-btn");
  let tutIdx = -1;

  function getTutSteps() {
    const isHist = tState.mode === "historical";
    return [
      {
        title: isHist ? "tut_hist_1_title" : "tut_live_1_title",
        body: isHist ? "tut_hist_1_body" : "tut_live_1_body",
        selector: ".mode-switcher",
        prepare: () => { if (window.innerWidth < 1024) sheetController.close(); }
      },
      {
        title: isHist ? "tut_hist_2_title" : "tut_live_2_title",
        body: isHist ? "tut_hist_2_body" : "tut_live_2_body",
        selector: isHist ? "#tsu-cause-group" : "#tsu-alert-grid",
        prepare: () => {
          sheetController.setActiveTab("filters");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        title: isHist ? "tut_hist_3_title" : "tut_live_3_title",
        body: isHist ? "tut_hist_3_body" : "tut_live_3_body",
        selector: "#basemap-grid",
        prepare: () => {
          sheetController.setActiveTab("layers");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        title: isHist ? "tut_hist_4_title" : "tut_live_4_title",
        body: isHist ? "tut_hist_4_body" : "tut_live_4_body",
        selector: "#open-methodology-btn",
        prepare: () => {
          sheetController.setActiveTab("legend");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      }
    ];
  }

  function positionTutSpotlight(selector) {
    if (!tutSpotlight || !tutCard) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const target = selector ? document.querySelector(selector) : null;
    if (target) target.scrollIntoView({ behavior: "instant", block: "nearest" });
    const rect = target && target.offsetParent !== null ? target.getBoundingClientRect() : null;
    const valid = rect && rect.width > 4 && rect.height > 4 && rect.bottom > 0 && rect.top < vh;
    if (valid) {
      tutSpotlight.hidden = false;
      tutSpotlight.style.left = `${Math.max(4, rect.left - 6)}px`;
      tutSpotlight.style.top = `${Math.max(4, rect.top - 6)}px`;
      tutSpotlight.style.width = `${Math.min(vw - 8, rect.width + 12)}px`;
      tutSpotlight.style.height = `${Math.min(vh - 8, rect.height + 12)}px`;
    } else tutSpotlight.hidden = true;
    const cw = tutCard.getBoundingClientRect().width || Math.min(340, vw - 24);
    const ch = tutCard.getBoundingClientRect().height || 200;
    const margin = 14;
    let left = Math.round((vw - cw) / 2);
    let top = Math.round((vh - ch) / 2);
    if (valid) {
      if (vw < 768) top = rect.top > vh * 0.45 ? Math.max(margin + 60, rect.top - ch - 14) : Math.min(vh - ch - margin, rect.bottom + 14);
      else if (rect.left > cw + margin * 2 + 12) { left = rect.left - cw - 16; top = rect.top; }
      else if (vw - rect.right > cw + margin * 2 + 12) { left = rect.right + 16; top = rect.top; }
      else if (rect.top > ch + margin * 2 + 12) { left = rect.left + (rect.width - cw) / 2; top = rect.top - ch - 16; }
      else { left = rect.left + (rect.width - cw) / 2; top = rect.bottom + 16; }
    }
    tutCard.style.left = `${Math.max(margin, Math.min(vw - cw - margin, Math.round(left)))}px`;
    tutCard.style.top = `${Math.max(margin, Math.min(vh - ch - margin, Math.round(top)))}px`;
  }

  function renderTutStep(idx) {
    const steps = getTutSteps();
    tutIdx = idx;
    const step = steps[idx];
    if (!step) return;
    step.prepare?.();
    if (tutBadge) tutBadge.textContent = t("tut_step_badge", { current: idx + 1, total: steps.length });
    if (tutTitle) tutTitle.textContent = t(step.title);
    if (tutDesc) tutDesc.textContent = t(step.body);
    if (tutPrev) {
      tutPrev.textContent = t("tut_prev");
      tutPrev.disabled = idx === 0;
    }
    if (tutNext) tutNext.textContent = idx === steps.length - 1 ? t("tut_finish") : t("tut_next");
    if (tutSkip) tutSkip.textContent = t("tut_skip");
    if (tutDots) {
      tutDots.innerHTML = steps.map((_, i) => `<span class="tutorial-dot${i === idx ? " is-active" : ""}"></span>`).join("");
    }
    window.requestAnimationFrame(() => {
      positionTutSpotlight(step.selector);
      window.setTimeout(() => { if (tutIdx === idx) positionTutSpotlight(step.selector); }, 280);
    });
  }

  function startTutorial() {
    if (!tutRoot) return;
    tutRoot.hidden = false;
    tutRoot.classList.add("is-active");
    tutRoot.setAttribute("aria-hidden", "false");
    renderTutStep(0);
  }
  function closeTutorial(persist = true) {
    if (!tutRoot) return;
    if (document.activeElement && tutRoot.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    tutIdx = -1;
    tutRoot.classList.remove("is-active");
    tutRoot.setAttribute("aria-hidden", "true");
    tutRoot.hidden = true;
    if (persist) {
      try { window.localStorage.setItem(`tsunamis-tutorial-done-v1-${tState.mode}`, "1"); } catch { /* ignore */ }
    }
  }
  function maybeAutoStartTutorial(mode) {
    try { if (window.localStorage.getItem(`tsunamis-tutorial-done-v1-${mode}`) === "1") return; } catch { /* ignore */ }
    window.setTimeout(() => { if (tutIdx < 0) startTutorial(); }, 450);
  }
  tutPrev?.addEventListener("click", () => { if (tutIdx > 0) renderTutStep(tutIdx - 1); });
  tutNext?.addEventListener("click", () => {
    const steps = getTutSteps();
    if (tutIdx < steps.length - 1) renderTutStep(tutIdx + 1);
    else closeTutorial(true);
  });
  tutSkip?.addEventListener("click", () => closeTutorial(true));
  document.getElementById("tutorial-restart-btn")?.addEventListener("click", startTutorial);
  window.addEventListener("resize", () => { if (tutIdx >= 0) positionTutSpotlight(getTutSteps()[tutIdx]?.selector); });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (tutIdx >= 0) closeTutorial(true);
    else if (alertsController?.isOpen()) alertsController.close();
    else if (mModal?.classList.contains("is-open")) closeMethodology();
    else if (tState.selected) renderDetail(null);
    else if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") sheetController.close();
    else if (document.body.classList.contains("eq-expanded")) setExpanded(false);
  });

  function updateFeedStatusLabel() {
    const el = document.getElementById("feed-status-text");
    if (!el) return;
    if (tState.mode === "live" && lastFeedStats) {
      el.textContent = t("feed_status_live", {
        count: formatInt(tState.items.length),
        noaa: lastFeedStats.noaaCount,
        usgs: lastFeedStats.usgsCount,
        reg: lastFeedStats.regionalCount
      });
    } else if (tState.mode === "historical") {
      el.textContent = t("feed_status_hist", { count: formatInt(tState.items.length) });
    }
  }

  async function loadModeData(mode, silent = false, { preserveSelection = false } = {}) {
    const el = document.getElementById("feed-status-text");
    if (el) el.textContent = t("feed_loading");
    if (!preserveSelection) renderDetail(null);

    try {
      if (mode === "live") {
        const res = await fetchLiveTsunamis();
        tState.items = res.items;
        lastLiveItems = res.items;
        lastFeedStats = res.stats;
        renderSourceButtons();
        renderAlertChips();
        updateFeedStatusLabel();
        alertsController?.syncLiveItems(res.items, liveObsMode);
        if (res.partialWarning && !silent) showToast(t("toast_error"), "warn", 3200);
        else if (!silent) showToast(t("toast_loaded", { count: res.items.length }), "success", 2200);
      } else {
        const res = await fetchHistoricalTsunamis();
        tState.items = res.items;
        updateFeedStatusLabel();
        if (!silent) showToast(t("toast_loaded", { count: res.items.length }), "success", 2200);
      }
      applyFilters();
    } catch {
      if (el) el.textContent = t("toast_error");
      showToast(t("toast_error"), "warn", 3500);
    }
  }

  const modeLiveBtn = document.getElementById("mode-live-btn");
  const modeHistBtn = document.getElementById("mode-hist-btn");
  const liveWrap = document.getElementById("live-filters-wrap");
  const histWrap = document.getElementById("historical-filters-wrap");
  const entryOverlay = document.getElementById("mode-entry-overlay");
  const brandSub = document.getElementById("brand-subtitle");

  function syncModeUI(next) {
    tState.mode = next;
    modeLiveBtn?.setAttribute("aria-pressed", String(next === "live"));
    modeHistBtn?.setAttribute("aria-pressed", String(next === "historical"));
    if (liveWrap) liveWrap.hidden = next !== "live";
    if (histWrap) histWrap.hidden = next !== "historical";
    if (liveBtn) liveBtn.hidden = next === "historical";
    if (next === "historical" && liveObsMode) setLiveObsMode(false);
    if (brandSub) brandSub.textContent = t(next === "live" ? "brand_sub_live" : "brand_sub_hist");
  }

  function activateMode(mode, silent = false) {
    const next = mode === "historical" ? "historical" : "live";
    syncModeUI(next);
    if (entryOverlay) entryOverlay.hidden = true;
    loadModeData(next, silent);
    maybeAutoStartTutorial(next);
  }

  alertsController = initTsunamiAlerts({
    map,
    getLiveItems: () => (tState.mode === "live" ? tState.items : lastLiveItems),
    onOpenAlertEvent: (payload) => {
      if (entryOverlay) entryOverlay.hidden = true;
      if (tState.mode !== "live") activateMode("live", true);
      const sel = { ...payload, type: "tsunami" };
      renderDetail(sel);
      flyToItem(sel, { minZoom: 6.5 });
    },
    onRequestLiveRefresh: () => loadModeData("live", true, { preserveSelection: true })
  });

  modeLiveBtn?.addEventListener("click", () => { if (tState.mode !== "live") activateMode("live"); });
  modeHistBtn?.addEventListener("click", () => { if (tState.mode !== "historical") activateMode("historical"); });
  document.getElementById("entry-choose-live")?.addEventListener("click", () => activateMode("live", true));
  document.getElementById("entry-choose-hist")?.addEventListener("click", () => {
    activateMode("historical", true);
    if (window.innerWidth >= 768) {
      sheetController.setActiveTab("filters");
      sheetController.open("full");
    }
  });
  document.getElementById("refresh-feed-btn")?.addEventListener("click", () => loadModeData(tState.mode));

  renderBasemaps();
  renderOverlays();
  renderSourceButtons();
  renderAlertChips();
  renderHistControls();
  renderLegend();
  renderDartLayer();
  ensurePlates();
  ensureQuakes24h();

  subscribeLang(() => {
    renderBasemaps();
    renderOverlays();
    renderSourceButtons();
    renderAlertChips();
    renderHistControls();
    renderList();
    renderLegend();
    updateFeedStatusLabel();
    syncThemeButton(tState.uiTheme);
    const attrToggle = document.querySelector("#eq-stage .leaflet-control-attribution .attr-toggle");
    if (attrToggle) attrToggle.textContent = t("map_credits");
    if (brandSub) brandSub.textContent = t(tState.mode === "live" ? "brand_sub_live" : "brand_sub_hist");
    if (mModal?.classList.contains("is-open") && mBody) mBody.innerHTML = t("method_body");
    if (tState.selected) renderDetail(tState.selected);
    if (tutIdx >= 0) renderTutStep(tutIdx);
  });

  // Restore URL hash
  let initialMode = null;
  if (window.location.hash && window.location.hash.includes("=")) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const lat = parseFloat(params.get("lat"));
    const lng = parseFloat(params.get("lng"));
    const z = parseFloat(params.get("z"));
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(z)) map.setView([lat, lng], z);
    const m = params.get("mode");
    if (m === "live" || m === "historical") initialMode = m;
  }

  if (initialMode) activateMode(initialMode, true);
  else {
    syncModeUI("live");
    loadModeData("live", true);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
