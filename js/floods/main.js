/**
 * Entry point for the Global & Iberian Flood & Hydrological Observatory (floods.html — Atlas de Inundações).
 * Strict 1:1 visual, cartographic, responsive, and UX parity with earthquakes.html, volcanoes.html,
 * tsunamis.html, and cyclones.html:
 * - Same 6-basemap gallery (.basemap-card + .basemap-thumb + referenceUrl + .basemap-dark)
 * - Same Layer panel (.toggle-switch, opacity sliders, color swatches + picker + Auto)
 * - Same Basemap-adaptive Cartographic Legend (.legend-card, proportional inundated-area SVG, Return-Period ramp, .carto-meta-box)
 * - Left-aligned .quake-row-btn list & .alerts-history-item traceback rows
 * - Reliable flyToItem() zoom-to-element on every click
 * - Non-blocking RAF flood-wave expansion player (zero clearLayers per frame!) synced with clickable SVG Hydrograph
 * - Interactive 28-day GloFAS v4 Observed+Forecast River Gauge Hydrographs & Live 72h Precipitation Isohyets
 * - Catchment Runoff (Rational Method), Manning Open-Channel Hydraulics, Kirpich tc & Kinematic Gauge Routing
 * - Fullscreen parity (.eq-expanded + .eq-scope.is-expanded) exposing #lang-select & #theme-toggle-btn
 */

import { initFloodAlerts } from "./alerts.js";
import {
  BASEMAPS,
  CATCHMENT_PRESETS,
  FLOOD_CAUSES,
  FLOOD_SEVERITY_SCALE,
  GLOFAS_GAUGE_STATIONS,
  HYDRO_REGIONS,
  IBERIA_ATLANTIC_BOUNDS,
  INITIAL_VIEW,
  MAJOR_RIVER_CORRIDORS
} from "./config.js";
import { fetchHistoricalFloods, fetchLiveFloods } from "./feeds.js";
import { fetchGlofasLive, fetchPrecip72hIsohyets } from "./glofas.js";
import {
  formatFloodDate,
  getFloodName,
  getFloodNotes,
  initFloodI18n,
  subscribeLang,
  t
} from "./i18n.js";
import {
  computeNearestGaugesRouting,
  estimateReturnPeriodFromSpecificQ,
  floodWaveCelerityKmh,
  formatDischarge,
  formatHydroDuration,
  getFloodMarkerSize,
  getSeverityMeta,
  kirpichConcentrationHours,
  manningVelocityMs,
  rationalPeakDischargeM3s
} from "./physics.js";
import { LAYER_SWATCHES } from "../earthquakes/config.js";
import { initGeolocation } from "../earthquakes/map/geolocation.js";
import { state as eqState, subscribe as subscribeEqState } from "../earthquakes/state.js";
import { initSheetController } from "../earthquakes/ui/sheetController.js";
import { showToast } from "../earthquakes/ui/toast.js";
import {
  formatCoords,
  getActivePalette,
  haversineKm,
  shouldUseDarkText
} from "../earthquakes/utils/cartography.js";
import {
  escapeHtml,
  formatDistanceKm,
  formatInt,
  formatRelativeTime
} from "../earthquakes/utils/format.js";
import { playSeismicChime, unlockSeismicAudio } from "../earthquakes/utils/observatory.js";

const SEV_COLOR_MAP = Object.fromEntries(FLOOD_SEVERITY_SCALE.map((s) => [s.id, s.color]));
const SEV_SHORT_MAP = Object.fromEntries(FLOOD_SEVERITY_SCALE.map((s) => [s.id, s.short]));
const SEV_RANK_MAP = Object.fromEntries(FLOOD_SEVERITY_SCALE.map((s) => [s.id, s.rank]));

const LIVE_SOURCE_KEYS = ["eonet", "copernicus", "glofas"];
const HIST_SOURCE_KEYS = ["all", "copernicus", "glofas", "eonet"];
const THEME_STORAGE_KEY = "site-theme";
const MOON_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const SUN_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;

const fState = {
  mode: "live",
  uiTheme: "light",
  basemap: "topo",
  userPickedBasemap: false,
  items: [],
  filtered: [],
  selected: null,
  activeSources: new Set(LIVE_SOURCE_KEYS),
  activeTiers: new Set(FLOOD_SEVERITY_SCALE.map((s) => s.id)),
  histSource: "all",
  histRegion: "all",
  histCause: "all",
  listSort: "severity",
  listSearch: "",
  userLocation: eqState.userLocation || null,
  glofasData: null,
  precipData: null,
  precipError: false,
  simPresetId: "tagus",
  simRainMmH: 45,
  simAreaKm2: 180,
  simSlopePct: 1.2,
  activeRoutingGaugeId: null,
  overlays: {
    floods: { visible: true, opacity: 0.96 },
    gauges: { visible: true, opacity: 0.92, loading: false },
    precip: { visible: true, opacity: 0.82, loading: false },
    floodZones: { visible: true, opacity: 0.72 },
    rivers: { visible: true, opacity: 0.74 }
  },
  layerColors: {
    precip: null,
    rivers: null
  }
};

function getEffectiveRiverColor(basemapId, customHex) {
  if (customHex) return customHex;
  const isDark = BASEMAPS[basemapId]?.theme === "dark";
  return isDark ? "#38bdf8" : "#0284c7";
}

function getEffectivePrecipColor(basemapId, customHex) {
  if (customHex) return customHex;
  const isDark = BASEMAPS[basemapId]?.theme === "dark";
  return isDark ? "#7dd3fc" : "#0369a1";
}

function getSevColor(sevId) {
  return SEV_COLOR_MAP[sevId] || "#0284c7";
}

function getPresetById(id) {
  return CATCHMENT_PRESETS.find((p) => p.id === id) || CATCHMENT_PRESETS[2];
}

function createFloodIcon(item, isSelected) {
  const sev = item.severity || "WATCH";
  const color = getSevColor(sev);
  const isCritical = sev === "EXTREME" || sev === "WARNING";
  const isPulsing = (fState.mode === "live" && isCritical) || isSelected;
  const size = getFloodMarkerSize(sev, isSelected);
  const op = fState.overlays.floods.opacity;
  const pulse = isPulsing
    ? `<span class="fld-pulse-ring" style="border-color:${color}"></span>`
    : "";

  return window.L.divIcon({
    className: `fld-marker-wrap${isSelected ? " is-selected" : ""}`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;opacity:${op};">
        ${pulse}
        <svg class="fld-marker-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.6" fill="${color}" stroke="#ffffff" stroke-width="1.9"/>
          <path d="M12 5.7c-2.2 3.1-3.9 5.1-3.9 7.2a3.9 3.9 0 0 0 7.8 0c0-2.1-1.7-4.1-3.9-7.2z" fill="#ffffff" fill-opacity="0.95"/>
          <path d="M6.8 17.6c1.5-.8 3-.8 4.4 0s2.9.8 4.4 0" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round"/>
        </svg>
      </div>`
  });
}

function createGaugeIcon(reading, isSelected = false) {
  const sev = reading?.severity || "NORMAL";
  const fill = isSelected ? "#ea580c" : getSevColor(sev);
  const sz = isSelected ? 18 : sev !== "NORMAL" ? 15 : 12;
  return window.L.divIcon({
    className: `fld-gauge-wrap${isSelected ? " is-selected" : ""}`,
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
    html: `<svg class="fld-gauge-svg" width="${sz}" height="${sz}" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3" fill="${fill}" stroke="#ffffff" stroke-width="1.7"/>
      <path d="M4.5 9.2c1.2-.9 2.3-.9 3.5 0s2.3.9 3.5 0" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`
  });
}

function buildProportionalAreaSvg(palette) {
  const rings = [
    { r: 24, label: "10 000 km²", col: "#7e22ce", op: 0.22 },
    { r: 17, label: "1 000 km²", col: "#dc2626", op: 0.3 },
    { r: 11, label: "100 km²", col: "#ea580c", op: 0.45 },
    { r: 6, label: "10 km²", col: "#0284c7", op: 0.72 }
  ];
  const cx = 32;
  const bottomY = 60;
  const elbowX = 64;
  const labelX = 76;
  const labelYs = [10, 24, 38, 52];
  const svgW = 196;
  const svgH = 68;

  const shapes = rings
    .map((rg, idx) => {
      const cy = bottomY - rg.r;
      const topY = bottomY - rg.r * 2;
      const targetY = labelYs[idx];
      return `
        <circle cx="${cx}" cy="${cy}" r="${rg.r}"
          fill="${rg.col}" fill-opacity="${rg.op}"
          stroke="${rg.col}" stroke-width="1.4" />
        <polyline points="${cx},${topY} ${elbowX - 4},${topY} ${elbowX + 4},${targetY} ${labelX - 4},${targetY}"
          fill="none" stroke="${palette.previewInk}" stroke-opacity="0.45" stroke-width="1" />
        <text x="${labelX}" y="${targetY + 3.5}"
          font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600"
          fill="${palette.previewInk}">${rg.label}</text>`;
    })
    .join("");

  return `
    <svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}"
      role="img" aria-label="${escapeHtml(t("legend_prop_title"))}">
      ${shapes}
    </svg>`;
}

/** Synthesize an 8-point SCS-style unit hydrograph when a live EONET/GDACS event lacks gauge data. */
function getEventHydrograph(item, fallbackPeakQ) {
  if (Array.isArray(item?.hydrograph) && item.hydrograph.length >= 3) {
    return item.hydrograph;
  }
  const qPeak = Math.max(25, Number(item?.peakDischargeM3s) || Number(fallbackPeakQ) || 280);
  const shape = [0.08, 0.24, 0.68, 1.0, 0.78, 0.48, 0.25, 0.12];
  return shape.map((f, idx) => [idx, +(qPeak * f).toFixed(1)]);
}

/** Estimate representative inundation footprint radius (km) for floodZonePane circle. */
function estimateFloodZoneRadiusKm(item, simQp = null) {
  if (Number.isFinite(item?.inundatedAreaKm2) && item.inundatedAreaKm2 > 0) {
    return Math.max(8, Math.min(180, Math.sqrt(item.inundatedAreaKm2 / Math.PI) * 1.4));
  }
  const q = Number(item?.peakDischargeM3s) || Number(simQp) || 400;
  return Math.max(12, Math.min(120, 6 + Math.pow(q, 0.32) * 2.2));
}

function bootstrap() {
  if (!window.L) return;
  initFloodI18n();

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

  // Compact expandable attribution pill
  const attrCtrl = window.L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);
  const attrContainer = attrCtrl.getContainer?.();
  if (attrContainer) {
    attrContainer.innerHTML =
      `<span class="attr-toggle">${escapeHtml(t("map_credits"))}</span>` +
      `<span class="attr-body">NASA EONET v3 · Copernicus EMS / GDACS · GloFAS v4 · Open-Meteo · APA / IPMA</span>`;
    attrContainer.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      attrContainer.classList.toggle("is-expanded");
    });
  }

  const scaleCtrl = window.L.control.scale({ imperial: false, maxWidth: 110 }).addTo(map);
  const scaleSlot = document.getElementById("scale-slot");
  if (scaleSlot && scaleCtrl.getContainer?.()) scaleSlot.appendChild(scaleCtrl.getContainer());

  const paneZ = [
    ["riversPane", 315],
    ["precipPane", 325],
    ["floodZonePane", 345],
    ["simPane", 365],
    ["rayPane", 370],
    ["gaugesPane", 385],
    ["floodsPane", 410]
  ];
  for (const [name, z] of paneZ) {
    const p = map.createPane(name);
    if (p) p.style.zIndex = String(z);
  }
  for (const nonBlockingPane of ["precipPane", "floodZonePane", "simPane", "rayPane"]) {
    const el = map.getPane(nonBlockingPane);
    if (el) el.style.pointerEvents = "none";
  }

  const riversRenderer = window.L.svg({ pane: "riversPane", padding: 0.5 });
  const precipRenderer = window.L.svg({ pane: "precipPane", padding: 0.5 });
  const floodZoneRenderer = window.L.svg({ pane: "floodZonePane", padding: 0.5 });
  const simRenderer = window.L.svg({ pane: "simPane", padding: 0.5 });
  const rayRenderer = window.L.svg({ pane: "rayPane", padding: 0.5 });

  // Cached basemap groups (base + optional reference labels)
  const basemapCache = new Map();
  let currentTileLayer = null;

  function getOrCreateBasemap(id) {
    if (basemapCache.has(id)) return basemapCache.get(id);
    const cfg = BASEMAPS[id] || BASEMAPS.topo || BASEMAPS.light;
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

  const riversGroup = window.L.layerGroup().addTo(map);
  const precipGroup = window.L.layerGroup().addTo(map);
  const floodZoneGroup = window.L.layerGroup().addTo(map);
  const simGroup = window.L.layerGroup().addTo(map);
  const rayGroup = window.L.layerGroup().addTo(map);
  const gaugesGroup = window.L.layerGroup().addTo(map);
  const floodsGroup = window.L.layerGroup().addTo(map);

  const markerById = new Map();
  let lastLiveItems = [];
  let lastFeedStats = null;
  let simRafId = null;
  let simRings = null;
  let simLabelMarker = null;
  let simActiveItem = null;
  let simProgressFrac = 0;
  let liveObsMode = false;
  let liveObsTimer = null;
  let obsSoundEnabled = false;
  let alertsController = null;
  let isMapZooming = false;

  map.on("zoomstart", () => { isMapZooming = true; });
  map.on("zoomend", () => { isMapZooming = false; });

  // Major River Corridors Overlay
  function renderRiversLayer() {
    riversGroup.clearLayers();
    if (!fState.overlays.rivers.visible) return;
    const col = getEffectiveRiverColor(fState.basemap, fState.layerColors.rivers);
    const op = fState.overlays.rivers.opacity;
    for (const rv of MAJOR_RIVER_CORRIDORS) {
      window.L.polyline(rv.coords, {
        pane: "riversPane",
        renderer: riversRenderer,
        color: col,
        weight: 2.6,
        opacity: op * 0.88
      })
        .bindTooltip?.(escapeHtml(rv.name), { className: "geo-tooltip", sticky: true })
        .addTo(riversGroup);
    }
  }

  // Live 72h Precipitation Isohyets Overlay (strictly Live-only, non-blocking precipPane)
  function renderPrecipLayer() {
    precipGroup.clearLayers();
    if (fState.mode !== "live" || !fState.overlays.precip.visible || !fState.precipData) return;

    const op = fState.overlays.precip.opacity;
    const baseCol = getEffectivePrecipColor(fState.basemap, fState.layerColors.precip);
    const custom = Boolean(fState.layerColors.precip);
    const levelColor = (lv) => {
      if (custom) return baseCol;
      if (lv >= 150) return "#7e22ce";
      if (lv >= 100) return "#dc2626";
      if (lv >= 60) return "#ea580c";
      if (lv >= 30) return "#0284c7";
      return baseCol;
    };

    for (const contour of fState.precipData.contours || []) {
      const col = levelColor(contour.level);
      const isHeavy = contour.level >= 60;
      for (const pts of contour.polylines) {
        window.L.polyline(pts, {
          pane: "precipPane",
          renderer: precipRenderer,
          color: col,
          weight: isHeavy ? 2.1 : 1.35,
          dashArray: contour.level <= 15 ? "5 4" : null,
          opacity: op * (isHeavy ? 0.9 : 0.68),
          interactive: false
        }).addTo(precipGroup);
      }
      if (contour.labelPoint) {
        window.L.marker(contour.labelPoint, {
          pane: "precipPane",
          interactive: false,
          icon: window.L.divIcon({
            className: "fld-isohyet-marker",
            iconSize: [44, 16],
            iconAnchor: [22, 8],
            html: `<span class="fld-isohyet-label" style="opacity:${Math.min(1, op + 0.08)};">${contour.level} mm</span>`
          })
        }).addTo(precipGroup);
      }
    }
  }

  async function ensurePrecip72h({ force = false } = {}) {
    if (fState.mode !== "live") return;
    if (!fState.overlays.precip.visible) return;
    if (fState.overlays.precip.loading) return;
    if (fState.precipData && !force) {
      renderPrecipLayer();
      return;
    }
    fState.overlays.precip.loading = true;
    fState.precipError = false;
    renderOverlays();
    try {
      fState.precipData = await fetchPrecip72hIsohyets({ force });
      fState.precipError = false;
      renderPrecipLayer();
    } catch {
      fState.precipError = true;
    } finally {
      fState.overlays.precip.loading = false;
      renderOverlays();
    }
  }

  // GloFAS v4 River Gauges Layer
  function renderGaugesLayer() {
    gaugesGroup.clearLayers();
    if (!fState.overlays.gauges.visible) return;
    const op = fState.overlays.gauges.opacity;
    const readings = fState.mode === "live" ? fState.glofasData?.readingsById || {} : {};

    for (const st of GLOFAS_GAUGE_STATIONS) {
      const reading = readings[st.id] || null;
      const isSel = fState.selected?.type === "gauge" && fState.selected.id === st.id;
      const m = window.L.marker([st.lat, st.lon], {
        icon: createGaugeIcon(reading, isSel),
        pane: "gaugesPane",
        opacity: op
      });
      const tipExtra = reading
        ? ` · ${formatDischarge(reading.currentQ)} (${reading.ratio.toFixed(1)}×)`
        : ` · ${st.basin}`;
      m.bindTooltip?.(`${escapeHtml(st.name)}${escapeHtml(tipExtra)}`, {
        className: "geo-tooltip",
        direction: "top"
      });
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = {
          type: "gauge",
          ...st,
          reading,
          url: "https://www.globalfloods.eu/",
          altUrl: "https://mapping.emergency.copernicus.eu/"
        };
        renderDetail(sel);
        flyToItem(sel, { minZoom: 6.5 });
      });
      m.addTo(gaugesGroup);
    }
  }

  // Selected Flood Inundation Zone Halo (non-blocking floodZonePane)
  function renderStaticFloodZone(item, simQp = null) {
    floodZoneGroup.clearLayers();
    if (!fState.overlays.floodZones.visible) return;
    if (!item || item.type !== "flood" || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
    const rKm = estimateFloodZoneRadiusKm(item, simQp);
    const op = fState.overlays.floodZones.opacity;
    const col = getSevColor(item.severity);

    window.L.circle([item.lat, item.lon], {
      pane: "floodZonePane",
      renderer: floodZoneRenderer,
      radius: rKm * 1000,
      color: col,
      weight: 1.6,
      dashArray: "6 4",
      opacity: op * 0.9,
      fillColor: col,
      fillOpacity: 0.14 * op,
      interactive: false
    }).addTo(floodZoneGroup);

    window.L.circle([item.lat, item.lon], {
      pane: "floodZonePane",
      renderer: floodZoneRenderer,
      radius: Math.max(4000, rKm * 450),
      color: col,
      weight: 1.2,
      opacity: op * 0.85,
      fillColor: col,
      fillOpacity: 0.22 * op,
      interactive: false
    }).addTo(floodZoneGroup);
  }

  function setBasemap(id, { fromUser = false } = {}) {
    if (!BASEMAPS[id]) return;
    if (fromUser) fState.userPickedBasemap = true;
    if (currentTileLayer && map.hasLayer(currentTileLayer)) {
      map.removeLayer(currentTileLayer);
    }
    currentTileLayer = getOrCreateBasemap(id);
    currentTileLayer.addTo(map);
    fState.basemap = id;

    const isDarkBm = BASEMAPS[id]?.theme === "dark";
    map.getContainer()?.classList.toggle("basemap-dark", isDarkBm);

    renderRiversLayer();
    renderPrecipLayer();
    renderBasemaps();
    renderOverlays();
    renderLegend();
  }

  // Theme controller synced with portfolio #themeToggle (`site-theme` & `data-theme`)
  const root = document.documentElement;
  const stageThemeBtn = document.getElementById("theme-toggle-btn");

  function detectTheme() {
    if (root.dataset.theme === "dark" || root.dataset.theme === "light") return root.dataset.theme;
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
    fState.uiTheme = next;
    if (root.dataset.theme !== next) root.dataset.theme = next;
    syncThemeButton(next);
    if (persist) {
      try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* ignore */ }
    }
    if (
      syncMap &&
      (!fState.userPickedBasemap || fState.basemap === "topo" || fState.basemap === "dark" || fState.basemap === "light")
    ) {
      setBasemap(next === "dark" ? "dark" : "topo");
    }
  }

  stageThemeBtn?.addEventListener("click", () => {
    applyTheme(fState.uiTheme === "dark" ? "light" : "dark", { persist: true });
  });

  if (typeof MutationObserver === "function") {
    const mo = new MutationObserver(() => {
      const current = root.dataset.theme === "dark" ? "dark" : "light";
      if (current !== fState.uiTheme) applyTheme(current, { persist: false });
    });
    mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  }

  const initTheme = detectTheme();
  fState.uiTheme = initTheme;
  syncThemeButton(initTheme);
  setBasemap(initTheme === "dark" ? "dark" : "topo");

  const coordsEl = document.getElementById("coords-readout");
  map.on("mousemove", (e) => {
    if (coordsEl && e.latlng) coordsEl.textContent = formatCoords(e.latlng.lat, e.latlng.lng);
  });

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
    fState.userLocation = loc;
    const hint = document.getElementById("fld-list-gps-hint");
    if (hint) hint.hidden = fState.listSort !== "distance" || !!loc;
    renderList();
    if (fState.selected?.type === "flood") renderSimCalc(fState.selected);
  });

  document.getElementById("count-pill-btn")?.addEventListener("click", () => {
    sheetController.setActiveTab("list");
    sheetController.open(window.innerWidth < 768 ? "half" : "full");
  });

  // Basemap Gallery UI (1:1 with Earthquakes / Cyclones)
  function renderBasemaps() {
    const grid = document.getElementById("basemap-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const bm of Object.values(BASEMAPS)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "basemap-card";
      btn.setAttribute("aria-pressed", String(fState.basemap === bm.id));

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
    picker.value = effectiveColor || "#0284c7";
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

  function renderOverlays() {
    const overlayList = document.getElementById("overlay-list");
    if (!overlayList) return;
    overlayList.innerHTML = "";

    for (const key of ["floods", "gauges", "precip", "floodZones", "rivers"]) {
      const cfg = fState.overlays[key];
      const layerName = t(`layer_${key}`);
      const isLiveOnly = key === "precip";
      const isHistLocked = isLiveOnly && fState.mode !== "live";

      const item = document.createElement("div");
      item.className = "layer-item";

      const head = document.createElement("div");
      head.className = "layer-item-head";

      const labelGroup = document.createElement("label");
      labelGroup.className = "layer-label-group";
      const inputId = `fld-overlay-${key}`;
      labelGroup.htmlFor = inputId;

      const titleStack = document.createElement("div");
      titleStack.className = "layer-title-stack";

      const nameEl = document.createElement("span");
      nameEl.className = "layer-name";
      nameEl.textContent = layerName;

      const metaEl = document.createElement("span");
      metaEl.className = "layer-meta";
      if (isHistLocked) metaEl.textContent = t("layer_precip_hist_only");
      else if (isLiveOnly && cfg.loading) metaEl.textContent = "…";
      else if (isLiveOnly && fState.precipError && !fState.precipData) metaEl.textContent = t("layer_precip_offline");
      else metaEl.textContent = t(`layer_${key}_meta`);

      titleStack.append(nameEl, metaEl);
      labelGroup.appendChild(titleStack);

      const switchWrap = document.createElement("span");
      switchWrap.className = "toggle-switch";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = inputId;
      checkbox.checked = isHistLocked ? false : cfg.visible;
      checkbox.disabled = isHistLocked || Boolean(cfg.loading);
      checkbox.addEventListener("change", () => {
        cfg.visible = checkbox.checked;
        if (key === "floods") {
          if (cfg.visible) { floodsGroup.addTo(map); renderMarkers(); }
          else map.removeLayer(floodsGroup);
        } else if (key === "gauges") {
          if (cfg.visible) { gaugesGroup.addTo(map); renderGaugesLayer(); }
          else map.removeLayer(gaugesGroup);
        } else if (key === "precip") {
          if (cfg.visible) {
            precipGroup.addTo(map);
            ensurePrecip72h();
          } else {
            map.removeLayer(precipGroup);
          }
        } else if (key === "floodZones") {
          if (cfg.visible) { floodZoneGroup.addTo(map); renderStaticFloodZone(fState.selected); }
          else map.removeLayer(floodZoneGroup);
        } else if (key === "rivers") {
          if (cfg.visible) { riversGroup.addTo(map); renderRiversLayer(); }
          else map.removeLayer(riversGroup);
        }
        renderOverlays();
      });

      const track = document.createElement("span");
      track.className = "toggle-track";
      track.setAttribute("aria-hidden", "true");

      switchWrap.append(checkbox, track);
      head.append(labelGroup, switchWrap);
      item.appendChild(head);

      if (cfg.visible && !isHistLocked && !cfg.loading) {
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
          if (key === "floods") renderMarkers();
          if (key === "gauges") renderGaugesLayer();
          if (key === "precip") renderPrecipLayer();
          if (key === "floodZones") renderStaticFloodZone(fState.selected);
          if (key === "rivers") renderRiversLayer();
        });

        row.append(lbl, range, valEl);
        item.appendChild(row);

        if (key === "gauges" && fState.mode === "live" && fState.glofasData) {
          const strip = document.createElement("div");
          strip.className = "fld-status-strip";
          const elev = fState.glofasData.elevatedCount || 0;
          const tot = fState.glofasData.totalGauges || GLOFAS_GAUGE_STATIONS.length;
          strip.innerHTML = `
            <span>${escapeHtml(t("glofas_strip_label"))}: <strong>${elev} / ${tot}</strong></span>
            <span class="fld-status-badge">${escapeHtml(elev > 0 ? t("glofas_strip_elevated", { count: elev }) : t("glofas_strip_normal"))}</span>`;
          item.appendChild(strip);
        } else if (key === "precip") {
          if (fState.precipData) {
            const strip = document.createElement("div");
            strip.className = "fld-status-strip";
            const maxMm = fState.precipData.maxMm || 0;
            strip.innerHTML = `
              <span>${escapeHtml(t("precip_strip_label"))}: <strong>${maxMm} mm</strong></span>
              <span class="fld-status-badge">${maxMm >= 15 ? `${(fState.precipData.contours || []).length} iso` : escapeHtml(t("precip_strip_dry"))}</span>`;
            item.appendChild(strip);
          }
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.plates,
              currentCustom: fState.layerColors.precip,
              effectiveColor: getEffectivePrecipColor(fState.basemap, fState.layerColors.precip),
              ariaLabel: layerName,
              onPick: (hex) => {
                fState.layerColors.precip = hex;
                renderPrecipLayer();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                fState.layerColors.precip = null;
                renderPrecipLayer();
                renderOverlays();
                renderLegend();
              }
            })
          );
        } else if (key === "rivers") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.plates,
              currentCustom: fState.layerColors.rivers,
              effectiveColor: getEffectiveRiverColor(fState.basemap, fState.layerColors.rivers),
              ariaLabel: layerName,
              onPick: (hex) => {
                fState.layerColors.rivers = hex;
                renderRiversLayer();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                fState.layerColors.rivers = null;
                renderRiversLayer();
                renderOverlays();
                renderLegend();
              }
            })
          );
        }
      }

      overlayList.appendChild(item);
    }
  }

  // Filters UI: Live Sources, Return-Period Severity Tiers, Historical Source / Region / Cause
  function renderSourceButtons() {
    const grp = document.getElementById("fld-source-group");
    if (!grp) return;
    grp.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "period-btn";
    allBtn.setAttribute("aria-pressed", String(fState.activeSources.size === LIVE_SOURCE_KEYS.length));
    allBtn.innerHTML = `<span>${escapeHtml(t("source_combined"))}</span><span class="fld-source-sub">${escapeHtml(t("source_combined_sub"))}</span>`;
    allBtn.addEventListener("click", () => {
      fState.activeSources = new Set(LIVE_SOURCE_KEYS);
      renderSourceButtons();
      applyFilters();
    });
    grp.appendChild(allBtn);

    for (const k of LIVE_SOURCE_KEYS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "period-btn";
      btn.setAttribute("aria-pressed", String(fState.activeSources.has(k)));
      btn.innerHTML = `<span>${escapeHtml(t(`source_${k}`))}</span><span class="fld-source-sub">${escapeHtml(t(`source_${k}_sub`))}</span>`;
      btn.addEventListener("click", () => {
        if (fState.activeSources.has(k) && fState.activeSources.size > 1) fState.activeSources.delete(k);
        else fState.activeSources.add(k);
        renderSourceButtons();
        applyFilters();
      });
      grp.appendChild(btn);
    }

    const brk = document.getElementById("fld-source-breakdown");
    if (brk && lastFeedStats && fState.mode === "live") {
      brk.textContent = t("source_breakdown", {
        eonet: lastFeedStats.eonetCount || 0,
        cop: lastFeedStats.copernicusCount || 0,
        glofas: lastFeedStats.glofasCount || 0
      });
    }
  }

  function renderTierChips() {
    const grid = document.getElementById("fld-tier-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const tier of FLOOD_SEVERITY_SCALE) {
      const count = fState.items.filter((it) => (it.severity || "WATCH") === tier.id).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mag-chip";
      btn.setAttribute("aria-pressed", String(fState.activeTiers.has(tier.id)));
      btn.innerHTML = `
        <span class="mag-chip-left">
          <span class="fld-swatch" style="background:${tier.color}"></span>
          <span class="mag-chip-label">${escapeHtml(t(`tier_${tier.id}`))}</span>
        </span>
        <span class="mag-chip-count">${count}</span>`;
      btn.addEventListener("click", () => {
        if (fState.activeTiers.has(tier.id) && fState.activeTiers.size > 1) fState.activeTiers.delete(tier.id);
        else fState.activeTiers.add(tier.id);
        renderTierChips();
        applyFilters();
      });
      grid.appendChild(btn);
    }
  }

  function renderHistControls() {
    const srcGrp = document.getElementById("fld-hist-source-group");
    if (srcGrp) {
      srcGrp.innerHTML = "";
      for (const s of HIST_SOURCE_KEYS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`hist_source_${s}`);
        btn.setAttribute("aria-pressed", String(fState.histSource === s));
        btn.addEventListener("click", () => {
          fState.histSource = s;
          renderHistControls();
          applyFilters();
        });
        srcGrp.appendChild(btn);
      }
    }

    const regGrp = document.getElementById("fld-region-group");
    if (regGrp) {
      regGrp.innerHTML = "";
      for (const r of HYDRO_REGIONS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`region_${r.id}`);
        btn.setAttribute("aria-pressed", String(fState.histRegion === r.id));
        btn.addEventListener("click", () => {
          fState.histRegion = r.id;
          renderHistControls();
          applyFilters();
        });
        regGrp.appendChild(btn);
      }
    }

    const causeGrp = document.getElementById("fld-cause-group");
    if (causeGrp) {
      causeGrp.innerHTML = "";
      for (const c of FLOOD_CAUSES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`cause_${c.id}`);
        btn.setAttribute("aria-pressed", String(fState.histCause === c.id));
        btn.addEventListener("click", () => {
          fState.histCause = c.id;
          renderHistControls();
          applyFilters();
        });
        causeGrp.appendChild(btn);
      }
    }
  }

  // Basemap-Adaptive Cartographic Legend
  function renderLegend() {
    const container = document.getElementById("carto-legend-container");
    if (!container) return;
    const bm = BASEMAPS[fState.basemap] || BASEMAPS.topo || BASEMAPS.light;
    const bmLabel = t(`basemap_${bm.id}`);
    const palette = getActivePalette(fState.basemap);
    const riverCol = getEffectiveRiverColor(fState.basemap, fState.layerColors.rivers);
    const precipCol = getEffectivePrecipColor(fState.basemap, fState.layerColors.precip);

    const orderedAsc = [...FLOOD_SEVERITY_SCALE].reverse();
    const scaleGradient = orderedAsc
      .map((s, idx) => `${s.color} ${Math.round((idx / (orderedAsc.length - 1)) * 100)}%`)
      .join(", ");

    const scaleRows = FLOOD_SEVERITY_SCALE.map(
      (row) => `
        <div class="legend-depth-row">
          <span class="fld-swatch" style="background:${row.color}" aria-hidden="true"></span>
          <strong class="mono fld-scale-label">${escapeHtml(row.short)}</strong>
          <span>${escapeHtml(t(`sev_${row.id}`))} · ${escapeHtml(row.returnLabel)}</span>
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
            ${buildProportionalAreaSvg(palette)}
          </div>
        </div>
        <div>
          <div class="legend-ramp-bar" style="background:linear-gradient(90deg, ${scaleGradient})" aria-hidden="true"></div>
          <div class="legend-ramp-ticks">
            <span>Base</span><span>2y</span><span>5y</span><span>20y</span><span>50y+</span>
          </div>
        </div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_scale_title"))}</h3>
          <span class="legend-context-badge">GloFAS</span>
        </div>
        <div class="legend-depth-list">${scaleRows}</div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_layers_title"))}</h3>
          <span class="legend-context-badge">${escapeHtml(
            fState.layerColors.rivers || fState.layerColors.precip
              ? t("legend_badge_custom")
              : t("legend_badge_auto")
          )}</span>
        </div>
        <div class="legend-line-list">
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2px dashed #dc2626"></span>
            </span>
            <span>${escapeHtml(t("legend_flood_zone"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2px solid ${escapeHtml(precipCol)}"></span>
            </span>
            <span>${escapeHtml(t("legend_precip"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2.6px solid ${escapeHtml(riverCol)}"></span>
            </span>
            <span>${escapeHtml(t("legend_rivers"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="fld-swatch--gauge" style="background:#0284c7"></span>
            </span>
            <span>${escapeHtml(t("legend_gauge"))}</span>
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
    const q = fState.listSearch.trim().toLowerCase();
    fState.filtered = fState.items.filter((it) => {
      if (fState.mode === "live") {
        if (!fState.activeSources.has(it.source)) return false;
        if (!fState.activeTiers.has(it.severity || "WATCH")) return false;
      } else {
        if (fState.histSource !== "all" && it.source !== fState.histSource) return false;
        if (fState.histRegion !== "all" && it.region !== fState.histRegion) return false;
        if (fState.histCause !== "all" && it.cause !== fState.histCause) return false;
      }
      if (q) {
        const locName = getFloodName(it);
        const regLabel = t(`region_${it.region || "EUROPE"}`);
        const causeLabel = t(`cause_${it.cause || "fluvial"}`);
        const hay = `${locName} ${it.name} ${it.basin || ""} ${regLabel} ${causeLabel} ${it.year || ""} ${it.emsrCode || ""} ${it.sourceLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pill = document.getElementById("count-pill-text");
    if (pill) pill.textContent = `${fState.filtered.length} / ${fState.items.length}`;
    const listBadge = document.getElementById("list-tab-badge");
    if (listBadge) {
      listBadge.hidden = fState.filtered.length === 0;
      listBadge.textContent = String(fState.filtered.length);
    }

    renderMarkers();
    renderList();
  }

  function flyToItem(item, { minZoom = 6, forceZoom = null } = {}) {
    if (!item) return;
    map.stop?.();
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
      entry.marker.setIcon?.(createFloodIcon(entry.item, false));
    }
    if (nextId && markerById.has(nextId)) {
      const entry = markerById.get(nextId);
      entry.marker.setIcon?.(createFloodIcon(entry.item, true));
    }
  }

  function renderMarkers() {
    floodsGroup.clearLayers();
    markerById.clear();
    if (!fState.overlays.floods.visible) return;
    for (const item of fState.filtered) {
      const isSel = fState.selected?.type === "flood" && fState.selected.id === item.id;
      const m = window.L.marker([item.lat, item.lon], {
        icon: createFloodIcon(item, isSel),
        pane: "floodsPane"
      });
      const qStr = item.peakDischargeM3s ? ` · ${formatDischarge(item.peakDischargeM3s)}` : "";
      m.bindTooltip?.(
        `${escapeHtml(getFloodName(item))} · ${escapeHtml(SEV_SHORT_MAP[item.severity] || "RP 5y")}${escapeHtml(qStr)}`,
        { className: "geo-tooltip", direction: "top" }
      );
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = { ...item, type: "flood" };
        renderDetail(sel);
        flyToItem(sel);
      });
      m.addTo(floodsGroup);
      markerById.set(item.id, { marker: m, item });
    }
  }

  function renderList() {
    const container = document.getElementById("fld-list-items");
    if (!container) return;
    const sorted = [...fState.filtered];
    const uLat = fState.userLocation?.lat;
    const uLon = fState.userLocation?.lng ?? fState.userLocation?.lon;

    if (fState.listSort === "discharge") {
      sorted.sort((a, b) => (b.peakDischargeM3s ?? -1) - (a.peakDischargeM3s ?? -1));
    } else if (fState.listSort === "recent") {
      sorted.sort((a, b) => (b.time ?? 0) - (a.time ?? 0) || (b.year ?? 0) - (a.year ?? 0));
    } else if (fState.listSort === "distance" && Number.isFinite(uLat) && Number.isFinite(uLon)) {
      sorted.sort(
        (a, b) => haversineKm(uLat, uLon, a.lat, a.lon) - haversineKm(uLat, uLon, b.lat, b.lon)
      );
    } else {
      sorted.sort(
        (a, b) =>
          (SEV_RANK_MAP[b.severity] ?? 0) - (SEV_RANK_MAP[a.severity] ?? 0) ||
          (b.peakDischargeM3s ?? 0) - (a.peakDischargeM3s ?? 0) ||
          (b.year ?? 0) - (a.year ?? 0)
      );
    }

    if (!sorted.length) {
      if (fState.mode === "live" && fState.items.length === 0) {
        container.innerHTML = `
          <div class="alerts-history-empty">
            <p>${escapeHtml(t("list_empty_live"))}</p>
            <button id="empty-switch-hist-btn" type="button" class="btn-secondary" style="margin-top:8px;">
              ${escapeHtml(t("switch_to_hist_btn"))}
            </button>
          </div>`;
        container.querySelector("#empty-switch-hist-btn")?.addEventListener("click", () => {
          activateMode("historical");
        });
      } else {
        container.innerHTML = `<p class="list-empty">${escapeHtml(t("list_empty"))}</p>`;
      }
      return;
    }

    container.innerHTML = sorted
      .slice(0, 100)
      .map((it) => {
        const bg = getSevColor(it.severity);
        const fg = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
        const shortSev = SEV_SHORT_MAP[it.severity] || "RP 5y";
        const topCode = it.emsrCode ? "EMS" : shortSev.startsWith("RP") ? "RP" : "Q";
        const valCode = it.returnPeriodYr ? `${it.returnPeriodYr}y` : shortSev.replace("RP ", "");
        const regLabel = t(`region_${it.region || "EUROPE"}`);
        const metricBit = it.peakDischargeM3s
          ? formatDischarge(it.peakDischargeM3s)
          : it.rainfallMm
            ? `${it.rainfallMm} mm`
            : formatFloodDate(it.dateIso);
        const dist =
          Number.isFinite(uLat) && Number.isFinite(uLon)
            ? ` · ${formatDistanceKm(haversineKm(uLat, uLon, it.lat, it.lon))}`
            : "";

        let tagHtml = "";
        if (it.emsrCode) {
          tagHtml = `<span class="quake-row-tags"><span class="mini-tag mini-tag--danger">${escapeHtml(it.emsrCode)}</span></span>`;
        } else if (it.region === "IBERIA_PT") {
          tagHtml = `<span class="quake-row-tags"><span class="mini-tag mini-tag--warn">PT/IB</span></span>`;
        }

        return `
          <button type="button" class="quake-row-btn${fState.selected?.id === it.id ? " is-selected" : ""}" data-id="${escapeHtml(it.id)}">
            <span class="quake-row-mag fld-row-badge mono" style="background:${bg};color:${fg};">
              <span class="fld-row-badge-top">${escapeHtml(topCode)}</span>
              <span class="fld-row-badge-val">${escapeHtml(valCode)}</span>
            </span>
            <span class="quake-row-info">
              <span class="quake-row-place">${escapeHtml(getFloodName(it))}</span>
              <span class="quake-row-meta">${escapeHtml(`${regLabel} · ${metricBit}${dist}`)}</span>
            </span>
            ${tagHtml}
          </button>`;
      })
      .join("");

    container.querySelectorAll(".quake-row-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = fState.items.find((x) => x.id === btn.dataset.id);
        if (it) {
          const sel = { ...it, type: "flood" };
          renderDetail(sel);
          flyToItem(sel);
        }
      });
    });
  }

  // Interactive SVG Flood Hydrograph Q(t) (works for both Flood Events & 28-day GloFAS Gauges)
  function renderEventHydrograph(item, fallbackPeakQ, progressFrac = null) {
    const wrap = document.getElementById("fld-hydro-wrap");
    if (!wrap) return;
    const pts = getEventHydrograph(item, fallbackPeakQ);
    if (pts.length < 2) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;

    const W = 280;
    const H = 66;
    const padX = 8;
    const padY = 8;
    const innerW = W - padX * 2;
    const innerH = H - padY * 2;

    const qs = pts.map((p) => Number(p[1]) || 0);
    const maxQ = Math.max(10, ...qs);
    const xOf = (i) => padX + (i / (pts.length - 1)) * innerW;
    const yOf = (q) => padY + innerH - (q / maxQ) * innerH;

    const polyPts = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(Number(p[1]) || 0).toFixed(1)}`);
    const areaPath = `M${xOf(0).toFixed(1)},${(padY + innerH).toFixed(1)} L${polyPts.join(" L")} L${xOf(pts.length - 1).toFixed(1)},${(padY + innerH).toFixed(1)} Z`;

    const curFrac = progressFrac != null ? Math.max(0, Math.min(1, progressFrac)) : null;
    const cursorX = curFrac != null ? (padX + curFrac * innerW).toFixed(1) : -10;
    const col = getSevColor(item.severity);

    wrap.innerHTML = `
      <div class="fld-hydro-head">
        <span>${escapeHtml(t("hydro_title_event"))}</span>
        <span class="fld-hydro-legend">
          <span><i class="fld-hydro-dot" style="background:${col}"></i>${escapeHtml(t("hydro_peak_label"))}: ${escapeHtml(formatDischarge(maxQ))}</span>
        </span>
      </div>
      <svg id="fld-hydro-svg" class="fld-hydro-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(t("hydro_title_event"))}">
        <path d="${areaPath}" fill="${col}" fill-opacity="0.16" />
        <polyline points="${polyPts.join(" ")}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        <line id="fld-hydro-cursor" x1="${cursorX}" y1="3" x2="${cursorX}" y2="${H - 3}" stroke="#ea580c" stroke-width="1.8" stroke-dasharray="2 2" style="${curFrac == null ? "display:none" : ""}" />
      </svg>`;

    const svgEl = wrap.querySelector("#fld-hydro-svg");
    svgEl?.addEventListener("click", (ev) => {
      const rect = svgEl.getBoundingClientRect();
      if (!rect.width) return;
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      if (!simRafId) startSimulation(item, { paused: true, initialFrac: frac });
      else {
        simProgressFrac = frac;
        updateSimulationAtFraction(item, frac);
      }
    });
  }

  function renderGaugeHydrograph(reading) {
    const wrap = document.getElementById("detail-gauge-hydro");
    if (!wrap) return;
    const pts = reading?.hydrograph || [];
    if (pts.length < 3) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;

    const W = 280;
    const H = 68;
    const padX = 8;
    const padY = 8;
    const innerW = W - padX * 2;
    const innerH = H - padY * 2;

    const qs = pts.map((p) => Number(p[1]) || 0);
    const maxQ = Math.max(10, ...qs, (reading.baselineQ || 0) * 1.2);
    const xOf = (i) => padX + (i / (pts.length - 1)) * innerW;
    const yOf = (q) => padY + innerH - (q / maxQ) * innerH;

    const splitIdx = Math.max(1, Math.min(pts.length - 2, reading.todayIdx ?? Math.floor(pts.length / 2)));
    const obsPts = pts.slice(0, splitIdx + 1).map((p, i) => `${xOf(i).toFixed(1)},${yOf(p[1]).toFixed(1)}`);
    const fcstPts = pts.slice(splitIdx).map((p, i) => `${xOf(splitIdx + i).toFixed(1)},${yOf(p[1]).toFixed(1)}`);
    const allPts = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p[1]).toFixed(1)}`);
    const areaPath = `M${xOf(0).toFixed(1)},${(padY + innerH).toFixed(1)} L${allPts.join(" L")} L${xOf(pts.length - 1).toFixed(1)},${(padY + innerH).toFixed(1)} Z`;
    const baseY = yOf(reading.baselineQ || 0).toFixed(1);
    const todayX = xOf(splitIdx).toFixed(1);
    const col = getSevColor(reading.severity);

    wrap.innerHTML = `
      <div class="fld-hydro-head">
        <span>${escapeHtml(t("hydro_title_gauge"))}</span>
        <span class="fld-hydro-legend">
          <span><i class="fld-hydro-dot" style="background:#0284c7"></i>${escapeHtml(t("hydro_obs_label"))}</span>
          <span><i class="fld-hydro-dot" style="background:${col}"></i>${escapeHtml(t("hydro_fcst_label"))}</span>
        </span>
      </div>
      <svg class="fld-hydro-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(t("hydro_title_gauge"))}">
        <path d="${areaPath}" fill="${col}" fill-opacity="0.14" />
        <line x1="${padX}" y1="${baseY}" x2="${W - padX}" y2="${baseY}" stroke="#64748b" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />
        <line x1="${todayX}" y1="4" x2="${todayX}" y2="${H - 4}" stroke="#ea580c" stroke-width="1.2" stroke-dasharray="2 2" />
        <polyline points="${obsPts.join(" ")}" fill="none" stroke="#0284c7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <polyline points="${fcstPts.join(" ")}" fill="none" stroke="${col}" stroke-width="2.1" stroke-dasharray="4 2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>`;
  }

  function updateHydroCursor(frac) {
    const line = document.getElementById("fld-hydro-cursor");
    if (!line) return;
    const x = (8 + Math.max(0, Math.min(1, frac)) * (280 - 16)).toFixed(1);
    line.style.display = "";
    line.setAttribute("x1", x);
    line.setAttribute("x2", x);
  }

  // Kinematic Flood-Wave Routing Ray Tracer to Nearest GloFAS River Gauges
  function clearRoutingRay() {
    rayGroup.clearLayers();
    fState.activeRoutingGaugeId = null;
  }

  function drawRoutingRay(item, gauge) {
    rayGroup.clearLayers();
    if (!item || !gauge || !Number.isFinite(item.lat) || !Number.isFinite(gauge.lat)) return;
    fState.activeRoutingGaugeId = gauge.id;
    const pts = [
      [item.lat, item.lon],
      [gauge.lat, gauge.lon]
    ];
    window.L.polyline(pts, {
      pane: "rayPane",
      renderer: rayRenderer,
      color: "#ea580c",
      weight: 2.5,
      dashArray: "7 5",
      opacity: 0.94,
      interactive: false
    }).addTo(rayGroup);

    window.L.circleMarker([gauge.lat, gauge.lon], {
      pane: "rayPane",
      renderer: rayRenderer,
      radius: 6,
      color: "#ffffff",
      weight: 2,
      fillColor: "#ea580c",
      fillOpacity: 1,
      interactive: false
    }).addTo(rayGroup);

    map.stop?.();
    map.fitBounds(window.L.latLngBounds(pts), { padding: [80, 80], maxZoom: 7 });
  }

  // Non-blocking RAF Flood-Wave Pulse Player (ZERO clearLayers per frame!)
  function stopSimulation() {
    if (simRafId) {
      window.cancelAnimationFrame(simRafId);
      simRafId = null;
    }
    simRings = null;
    simLabelMarker = null;
    simActiveItem = null;
    simGroup.clearLayers();
    const btn = document.getElementById("detail-sim-btn");
    const clk = document.getElementById("detail-sim-clock");
    if (btn) {
      btn.classList.remove("is-active");
      btn.textContent = t("sim_start");
    }
    if (clk) clk.textContent = "";
    const line = document.getElementById("fld-hydro-cursor");
    if (line) line.style.display = "none";
  }

  function sampleHydrograph(pts, frac) {
    const clamped = Math.max(0, Math.min(1, frac));
    const maxIdx = pts.length - 1;
    const fIdx = clamped * maxIdx;
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(maxIdx, i0 + 1);
    const localT = fIdx - i0;
    const q0 = Number(pts[i0][1]) || 0;
    const q1 = Number(pts[i1][1]) || 0;
    const q = q0 + (q1 - q0) * localT;
    const maxQ = Math.max(10, ...pts.map((p) => Number(p[1]) || 0));
    return { q, norm: Math.max(0.08, Math.min(1, q / maxQ)), stepLabel: `t+${Math.round(clamped * 72)}h` };
  }

  function updateSimulationAtFraction(item, frac) {
    if (!simRings || !item) return;
    const preset = getPresetById(fState.simPresetId);
    const simQp = rationalPeakDischargeM3s(preset.C, fState.simRainMmH, fState.simAreaKm2);
    const pts = getEventHydrograph(item, simQp);
    const st = sampleHydrograph(pts, frac);
    const baseKm = estimateFloodZoneRadiusKm(item, simQp);
    const curOuterM = Math.max(5000, baseKm * 1000 * (0.35 + 1.15 * st.norm));
    const curMidM = curOuterM * 0.65;
    const curCoreM = curOuterM * 0.34;

    if (!isMapZooming) {
      simRings.outer.setRadius?.(curOuterM);
      simRings.mid.setRadius?.(curMidM);
      simRings.core.setRadius?.(curCoreM);
    }
    simRings.outer.setStyle?.({ opacity: 0.35 + 0.5 * st.norm, fillOpacity: 0.08 + 0.14 * st.norm });
    simRings.mid.setStyle?.({ opacity: 0.45 + 0.45 * st.norm, fillOpacity: 0.12 + 0.16 * st.norm });

    if (simLabelMarker) {
      const offsetLat = Math.min(82, item.lat + Math.max(0.45, (curOuterM / 1000) / 111));
      simLabelMarker.setLatLng?.([offsetLat, item.lon]);
      const el = simLabelMarker.getElement?.()?.querySelector(".fld-ring-label");
      if (el) el.textContent = `${st.stepLabel} · ${formatDischarge(st.q)}`;
    }

    const clk = document.getElementById("detail-sim-clock");
    if (clk) clk.textContent = `${st.stepLabel} · ${formatDischarge(st.q)}`;
    updateHydroCursor(frac);
  }

  function startSimulation(item, { paused = false, initialFrac = 0 } = {}) {
    stopSimulation();
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
    simActiveItem = item;
    simProgressFrac = initialFrac;
    const col = getSevColor(item.severity);
    const centerLL = [item.lat, item.lon];

    const btn = document.getElementById("detail-sim-btn");
    if (btn && !paused) {
      btn.classList.add("is-active");
      btn.textContent = t("sim_stop");
    }

    simRings = {
      outer: window.L.circle(centerLL, {
        pane: "simPane",
        renderer: simRenderer,
        radius: 25000,
        color: col,
        weight: 1.6,
        dashArray: "5 4",
        opacity: 0.72,
        fillColor: col,
        fillOpacity: 0.14,
        interactive: false
      }).addTo(simGroup),
      mid: window.L.circle(centerLL, {
        pane: "simPane",
        renderer: simRenderer,
        radius: 15000,
        color: "#0284c7",
        weight: 1.5,
        opacity: 0.8,
        fillColor: "#38bdf8",
        fillOpacity: 0.16,
        interactive: false
      }).addTo(simGroup),
      core: window.L.circle(centerLL, {
        pane: "simPane",
        renderer: simRenderer,
        radius: 8000,
        color: "#ffffff",
        weight: 1.4,
        opacity: 0.9,
        fillColor: col,
        fillOpacity: 0.28,
        interactive: false
      }).addTo(simGroup)
    };

    simLabelMarker = window.L.marker(centerLL, {
      pane: "simPane",
      interactive: false,
      icon: window.L.divIcon({
        className: "fld-ring-marker",
        iconSize: [148, 20],
        iconAnchor: [74, 10],
        html: `<span class="fld-ring-label">—</span>`
      })
    }).addTo(simGroup);

    updateSimulationAtFraction(item, initialFrac);
    if (paused) return;

    const durationMs = 7200;
    let lastTs = null;
    function frame(ts) {
      if (!simRings || !simActiveItem) return;
      if (lastTs == null) lastTs = ts;
      const dt = ts - lastTs;
      lastTs = ts;
      simProgressFrac = (simProgressFrac + dt / durationMs) % 1;
      updateSimulationAtFraction(simActiveItem, simProgressFrac);
      simRafId = window.requestAnimationFrame(frame);
    }
    simRafId = window.requestAnimationFrame(frame);
  }

  function toggleSimulation() {
    const item = fState.selected;
    if (!item || item.type !== "flood") return;
    if (simRafId) stopSimulation();
    else startSimulation(item);
  }

  // Catchment Runoff (Rational Method) + Manning Open-Channel Hydraulics Simulator
  function renderSimCalc(item) {
    const presetsEl = document.getElementById("fld-presets");
    if (presetsEl) {
      presetsEl.innerHTML = CATCHMENT_PRESETS.map(
        (p) =>
          `<button type="button" class="fld-preset-btn" data-preset="${p.id}" aria-pressed="${fState.simPresetId === p.id}">${escapeHtml(t(`preset_${p.id}`))}</button>`
      ).join("");
      presetsEl.querySelectorAll(".fld-preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const p = getPresetById(btn.dataset.preset);
          fState.simPresetId = p.id;
          fState.simAreaKm2 = p.areaKm2;
          fState.simSlopePct = p.slopePct;
          const aSl = document.getElementById("fld-area-slider");
          const sSl = document.getElementById("fld-slope-slider");
          if (aSl) aSl.value = String(fState.simAreaKm2);
          if (sSl) sSl.value = String(fState.simSlopePct);
          renderSimCalc(item);
        });
      });
    }

    const rVal = document.getElementById("fld-rain-val");
    const aVal = document.getElementById("fld-area-val");
    const sVal = document.getElementById("fld-slope-val");
    if (rVal) rVal.textContent = `${fState.simRainMmH} mm/h`;
    if (aVal) aVal.textContent = `${formatInt(fState.simAreaKm2)} km²`;
    if (sVal) sVal.textContent = `${fState.simSlopePct.toFixed(1)} %`;

    const preset = getPresetById(fState.simPresetId);
    const qp = rationalPeakDischargeM3s(preset.C, fState.simRainMmH, fState.simAreaKm2);
    const vel = manningVelocityMs(fState.simSlopePct, preset.n, fState.simAreaKm2);
    const tcHr = kirpichConcentrationHours(fState.simAreaKm2, fState.simSlopePct);
    const celerityKmh = floodWaveCelerityKmh(vel);
    const rpEst = estimateReturnPeriodFromSpecificQ(qp / Math.max(1, fState.simAreaKm2));
    const rpMeta = getSeverityMeta(rpEst.sev);

    const physGrid = document.getElementById("fld-physics-grid");
    if (physGrid) {
      physGrid.innerHTML = `
        <div class="fld-physics-stat"><span>${escapeHtml(t("calc_qp"))}</span><strong>${escapeHtml(formatDischarge(qp))}</strong></div>
        <div class="fld-physics-stat"><span>${escapeHtml(t("calc_velocity"))}</span><strong>${vel.toFixed(2)} m/s (${celerityKmh} km/h)</strong></div>
        <div class="fld-physics-stat"><span>${escapeHtml(t("calc_tc"))}</span><strong>${escapeHtml(formatHydroDuration(tcHr))}</strong></div>
        <div class="fld-physics-stat"><span>${escapeHtml(t("calc_return"))}</span><strong>${escapeHtml(rpMeta.short)} (~${rpEst.yr}y)</strong></div>`;
    }

    if (!simRafId) {
      renderEventHydrograph(item, qp);
      renderStaticFloodZone(item, qp);
    }

    const gaugeList = document.getElementById("fld-gauge-list");
    if (gaugeList) {
      const nearest = computeNearestGaugesRouting(item, celerityKmh, fState.userLocation, 4);
      gaugeList.innerHTML = `
        <div class="fld-gauge-head">${escapeHtml(t("gauges_routing_heading"))}</div>
        ${nearest
          .map(
            (st, idx) => `
          <button type="button" class="fld-gauge-row${fState.activeRoutingGaugeId === st.id ? " is-active" : ""}" data-gauge-idx="${idx}">
            <span>${st.isUser ? "📍 GPS" : escapeHtml(st.name)} · ${formatInt(Math.round(st.distKm))} km</span>
            <strong>${escapeHtml(formatHydroDuration(st.etaHours))}</strong>
          </button>`
          )
          .join("")}`;
      gaugeList.querySelectorAll("[data-gauge-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const st = nearest[Number(btn.dataset.gaugeIdx)];
          if (!st) return;
          if (fState.activeRoutingGaugeId === st.id) clearRoutingRay();
          else drawRoutingRay(item, st);
          renderSimCalc(item);
        });
      });
    }
  }

  document.getElementById("fld-rain-slider")?.addEventListener("input", (e) => {
    fState.simRainMmH = Number(e.target.value);
    if (fState.selected?.type === "flood") renderSimCalc(fState.selected);
  });
  document.getElementById("fld-area-slider")?.addEventListener("input", (e) => {
    fState.simAreaKm2 = Number(e.target.value);
    if (fState.selected?.type === "flood") renderSimCalc(fState.selected);
  });
  document.getElementById("fld-slope-slider")?.addEventListener("input", (e) => {
    fState.simSlopePct = Number(e.target.value);
    if (fState.selected?.type === "flood") renderSimCalc(fState.selected);
  });
  document.getElementById("detail-sim-btn")?.addEventListener("click", toggleSimulation);

  // Unified Feature Detail Card (Flood Event or GloFAS River Gauge)
  const detailCard = document.getElementById("detail-card");

  function renderDetail(item) {
    const prevSelId = fState.selected?.type === "flood" ? fState.selected.id : null;
    const prevWasGauge = fState.selected?.type === "gauge";
    stopSimulation();
    clearRoutingRay();
    fState.selected = item || null;
    const nextSelId = item?.type === "flood" ? item.id : null;

    syncSelectedMarkers(prevSelId, nextSelId);
    renderStaticFloodZone(item);
    if (prevWasGauge || item?.type === "gauge") renderGaugesLayer();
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
    const gaugeHydro = document.getElementById("detail-gauge-hydro");
    const simBox = document.getElementById("detail-sim-box");
    const metaList = document.getElementById("detail-meta-list");
    const srcLink = document.getElementById("detail-source-link");
    const altLink = document.getElementById("detail-alt-link");

    if (gaugeHydro) gaugeHydro.hidden = true;
    if (simBox) simBox.hidden = true;
    if (srcLink) srcLink.hidden = true;
    if (altLink) altLink.hidden = true;

    if (item.type === "gauge") {
      const reading = (fState.mode === "live" ? fState.glofasData?.readingsById?.[item.id] : null) || item.reading;
      const sev = reading?.severity || "NORMAL";
      const bg = getSevColor(sev);
      if (badge) {
        badge.style.backgroundColor = bg;
        badge.style.color = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
      }
      if (prefix) prefix.textContent = "GLOFAS";
      if (val) val.textContent = reading ? `${reading.ratio.toFixed(1)}×` : "◎";
      if (place) place.textContent = item.name;
      if (rel) rel.textContent = `${item.basin} · ${t(`region_${item.region || "EUROPE"}`)}`;
      if (statusPill) {
        statusPill.textContent = t(`sev_${sev}`);
        statusPill.className = `status-pill fld-sev-pill--${sev}`;
      }
      if (srcPill) {
        srcPill.hidden = false;
        srcPill.textContent = "GloFAS v4";
      }
      if (m1L) m1L.textContent = t("detail_gauge_live_q");
      if (m1V) m1V.textContent = reading ? formatDischarge(reading.currentQ) : "—";
      if (m1S) m1S.textContent = reading ? `${t("detail_gauge_baseline")}: ${formatDischarge(reading.baselineQ)}` : item.basin;
      if (m2L) m2L.textContent = t("detail_gauge_peak_q");
      if (m2V) m2V.textContent = reading ? formatDischarge(reading.forecastPeakQ) : "—";
      if (m2S) m2S.textContent = reading?.forecastPeakDate ? formatFloodDate(reading.forecastPeakDate) : t(`region_${item.region || "EUROPE"}`);

      if (reading) renderGaugeHydrograph(reading);

      if (metaList) {
        const rows = [
          [t("detail_basin"), item.basin],
          [t("detail_region"), t(`region_${item.region || "EUROPE"}`)],
          [t("detail_coords"), formatCoords(item.lat, item.lon)]
        ];
        const uLat = fState.userLocation?.lat;
        const uLon = fState.userLocation?.lng ?? fState.userLocation?.lon;
        if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
          rows.push([t("detail_distance"), formatDistanceKm(haversineKm(uLat, uLon, item.lat, item.lon))]);
        }
        metaList.innerHTML = rows
          .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
          .join("");
      }
      if (srcLink) {
        srcLink.hidden = false;
        srcLink.href = item.url || "https://www.globalfloods.eu/";
        srcLink.textContent = t("detail_link_source");
      }
      if (altLink) {
        altLink.hidden = false;
        altLink.href = item.altUrl || "https://mapping.emergency.copernicus.eu/";
        altLink.textContent = t("detail_link_alt");
      }
      return;
    }

    // Flood Event Detail
    const sev = item.severity || "WATCH";
    const bg = getSevColor(sev);
    const shortSev = SEV_SHORT_MAP[sev] || "RP 5y";

    if (badge) {
      badge.style.backgroundColor = bg;
      badge.style.color = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
    }
    if (prefix) prefix.textContent = item.emsrCode ? "EMS" : "RP";
    if (val) val.textContent = item.returnPeriodYr ? `${item.returnPeriodYr}y` : shortSev.replace("RP ", "");
    if (place) place.textContent = getFloodName(item);
    if (rel) {
      rel.textContent = item.dateIso
        ? formatFloodDate(item.dateIso)
        : item.time
          ? formatRelativeTime(item.time)
          : String(item.year || "—");
    }
    if (statusPill) {
      statusPill.textContent = `${t(`sev_${sev}`)} · ${shortSev}`;
      statusPill.className = `status-pill fld-sev-pill--${sev}`;
    }
    if (srcPill) {
      srcPill.hidden = false;
      srcPill.textContent = item.sourceLabel || "Copernicus EMS";
    }

    if (m1L) m1L.textContent = item.peakDischargeM3s ? t("detail_metric_discharge") : t("detail_metric_return");
    if (m1V) m1V.textContent = item.peakDischargeM3s ? formatDischarge(item.peakDischargeM3s) : shortSev;
    if (m1S) m1S.textContent = t(`cause_${item.cause || "fluvial"}`);

    if (item.rainfallMm) {
      if (m2L) m2L.textContent = t("detail_metric_rain");
      if (m2V) m2V.textContent = `${formatInt(item.rainfallMm)} mm`;
      if (m2S) m2S.textContent = item.inundatedAreaKm2 ? `${formatInt(item.inundatedAreaKm2)} km²` : formatFloodDate(item.dateIso);
    } else if (item.inundatedAreaKm2) {
      if (m2L) m2L.textContent = t("detail_metric_area");
      if (m2V) m2V.textContent = `${formatInt(item.inundatedAreaKm2)} km²`;
      if (m2S) m2S.textContent = formatFloodDate(item.dateIso);
    } else if (item.dischargeRatio) {
      if (m2L) m2L.textContent = t("detail_metric_ratio");
      if (m2V) m2V.textContent = `${item.dischargeRatio.toFixed(1)}×`;
      if (m2S) m2S.textContent = item.baselineDischargeM3s ? `${t("detail_gauge_baseline")}: ${formatDischarge(item.baselineDischargeM3s)}` : formatFloodDate(item.dateIso);
    } else {
      if (m2L) m2L.textContent = t("detail_date");
      if (m2V) m2V.textContent = formatFloodDate(item.dateIso);
      if (m2S) m2S.textContent = t(`region_${item.region || "EUROPE"}`);
    }

    if (metaList) {
      const rows = [
        [t("detail_basin"), item.basin || "—"],
        [t("detail_region"), t(`region_${item.region || "EUROPE"}`)],
        [t("detail_cause"), t(`cause_${item.cause || "fluvial"}`)],
        [t("detail_coords"), formatCoords(item.lat, item.lon)]
      ];
      if (item.emsrCode) rows.push([t("detail_emsr"), item.emsrCode]);
      if (Number.isFinite(item.deaths) && item.deaths > 0) {
        rows.push([t("detail_fatalities"), formatInt(item.deaths)]);
      }
      const uLat = fState.userLocation?.lat;
      const uLon = fState.userLocation?.lng ?? fState.userLocation?.lon;
      if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
        rows.push([t("detail_distance"), formatDistanceKm(haversineKm(uLat, uLon, item.lat, item.lon))]);
      }
      const notes = getFloodNotes(item);
      if (notes) rows.push([t("detail_notes"), notes]);

      metaList.innerHTML = rows
        .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
        .join("");
    }

    if (simBox) {
      simBox.hidden = false;
      // Contextualize catchment preset cleanly based on flood cause / region
      fState.simPresetId =
        item.id === "hist-madeira-2010" || item.id === "hist-ribeira-quente-1997"
          ? "madeira"
          : item.cause === "flash"
            ? "urban"
            : "tagus";
      const preset = getPresetById(fState.simPresetId);
      fState.simAreaKm2 = preset.areaKm2;
      fState.simSlopePct = preset.slopePct;
      fState.simRainMmH = item.rainfallMm
        ? Math.max(15, Math.min(145, Math.round(item.rainfallMm / 4)))
        : 45;
      const rSl = document.getElementById("fld-rain-slider");
      const aSl = document.getElementById("fld-area-slider");
      const sSl = document.getElementById("fld-slope-slider");
      if (rSl) rSl.value = String(fState.simRainMmH);
      if (aSl) aSl.value = String(fState.simAreaKm2);
      if (sSl) sSl.value = String(fState.simSlopePct);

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
    if (fState.selected) flyToItem(fState.selected);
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

  // GeoJSON & CSV Exports
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  document.getElementById("export-geojson-btn")?.addEventListener("click", () => {
    const features = fState.filtered.map((it) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [it.lon, it.lat] },
      properties: {
        id: it.id,
        name: getFloodName(it),
        region: it.region,
        basin: it.basin,
        dateIso: it.dateIso,
        cause: it.cause,
        severity: it.severity,
        returnPeriodYr: it.returnPeriodYr,
        peakDischargeM3s: it.peakDischargeM3s,
        rainfallMm: it.rainfallMm,
        inundatedAreaKm2: it.inundatedAreaKm2,
        emsrCode: it.emsrCode,
        source: it.sourceLabel
      }
    }));
    downloadFile(
      `floods-${fState.mode}.geojson`,
      JSON.stringify({ type: "FeatureCollection", features }, null, 2),
      "application/geo+json"
    );
  });

  document.getElementById("export-csv-btn")?.addEventListener("click", () => {
    const header = "id,name,region,basin,dateIso,cause,severity,returnPeriodYr,peakDischargeM3s,rainfallMm,inundatedAreaKm2,emsrCode,lat,lon,source\n";
    const rows = fState.filtered
      .map((it) =>
        [
          it.id,
          `"${String(getFloodName(it)).replaceAll('"', '""')}"`,
          it.region || "",
          `"${String(it.basin || "").replaceAll('"', '""')}"`,
          it.dateIso || "",
          it.cause || "",
          it.severity || "",
          it.returnPeriodYr ?? "",
          it.peakDischargeM3s ?? "",
          it.rainfallMm ?? "",
          it.inundatedAreaKm2 ?? "",
          it.emsrCode || "",
          it.lat,
          it.lon,
          `"${String(it.sourceLabel || "").replaceAll('"', '""')}"`
        ].join(",")
      )
      .join("\n");
    downloadFile(`floods-${fState.mode}.csv`, header + rows, "text/csv;charset=utf-8");
  });

  // Toolbar controls
  document.getElementById("zoom-in-btn")?.addEventListener("click", () => map.zoomIn());
  document.getElementById("zoom-out-btn")?.addEventListener("click", () => map.zoomOut());
  document.getElementById("reset-view-btn")?.addEventListener("click", () => map.setView(INITIAL_VIEW.center, initialZoom));
  document.getElementById("focus-iberia-btn")?.addEventListener("click", () => map.fitBounds(IBERIA_ATLANTIC_BOUNDS));
  document.getElementById("focus-iberia-hist-btn")?.addEventListener("click", () => map.fitBounds(IBERIA_ATLANTIC_BOUNDS));
  document.getElementById("tier-select-all")?.addEventListener("click", () => {
    fState.activeTiers = new Set(FLOOD_SEVERITY_SCALE.map((s) => s.id));
    renderTierChips();
    applyFilters();
  });
  document.getElementById("tier-select-severe")?.addEventListener("click", () => {
    fState.activeTiers = new Set(["EXTREME", "WARNING"]);
    renderTierChips();
    applyFilters();
  });

  document.getElementById("share-view-btn")?.addEventListener("click", () => {
    const c = map.getCenter();
    const url = `${window.location.origin}${window.location.pathname}#lat=${c.lat.toFixed(3)}&lng=${c.lng.toFixed(3)}&z=${map.getZoom()}&mode=${fState.mode}`;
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
      liveObsTimer = window.setInterval(
        () => loadModeData("live", true, { preserveSelection: true }),
        60000
      );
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
    if (obsSoundEnabled) playSeismicChime(6.2, 10);
  });

  // Fullscreen parity: MUST toggle BOTH body.eq-expanded AND .eq-scope.is-expanded so #lang-select & #theme-toggle-btn display!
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
  const searchInput = document.getElementById("fld-list-search");
  const searchClear = document.getElementById("fld-list-search-clear");
  searchInput?.addEventListener("input", () => {
    fState.listSearch = searchInput.value;
    if (searchClear) searchClear.hidden = !fState.listSearch;
    applyFilters();
  });
  searchClear?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    fState.listSearch = "";
    searchClear.hidden = true;
    applyFilters();
  });
  document.querySelectorAll("#fld-list-sort .sort-pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      fState.listSort = btn.dataset.sort;
      document.querySelectorAll("#fld-list-sort .sort-pill-btn").forEach((b) =>
        b.setAttribute("aria-pressed", String(b === btn))
      );
      const hint = document.getElementById("fld-list-gps-hint");
      if (hint) hint.hidden = fState.listSort !== "distance" || !!fState.userLocation;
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
    const isHist = fState.mode === "historical";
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
        selector: isHist ? "#fld-region-group" : "#fld-tier-grid",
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
      if (vw < 768) {
        top = rect.top > vh * 0.45
          ? Math.max(margin + 60, rect.top - ch - 14)
          : Math.min(vh - ch - margin, rect.bottom + 14);
      } else if (rect.left > cw + margin * 2 + 12) { left = rect.left - cw - 16; top = rect.top; }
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
      try { window.localStorage.setItem(`floods-tutorial-done-v1-${fState.mode}`, "1"); } catch { /* ignore */ }
    }
  }

  function maybeAutoStartTutorial(mode) {
    try { if (window.localStorage.getItem(`floods-tutorial-done-v1-${mode}`) === "1") return; } catch { /* ignore */ }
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
    else if (fState.selected) renderDetail(null);
    else if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") sheetController.close();
    else if (document.body.classList.contains("eq-expanded")) setExpanded(false);
  });

  function updateFeedStatusLabel() {
    const el = document.getElementById("feed-status-text");
    if (!el || !lastFeedStats) return;
    if (fState.mode === "live") {
      el.textContent = t("feed_status_live", {
        count: formatInt(fState.items.length),
        eonet: lastFeedStats.eonetCount || 0,
        cop: lastFeedStats.copernicusCount || 0,
        glofas: lastFeedStats.glofasCount || 0
      });
    } else {
      el.textContent = t("feed_status_hist", {
        count: formatInt(fState.items.length),
        catalog: lastFeedStats.catalogCount || 0,
        eonet: lastFeedStats.eonetClosedCount || 0
      });
    }
  }

  async function loadModeData(mode, silent = false, { preserveSelection = false } = {}) {
    const el = document.getElementById("feed-status-text");
    if (el) el.textContent = t("feed_loading");
    if (!preserveSelection) renderDetail(null);

    try {
      if (mode === "live") {
        ensurePrecip72h({ force: !silent });
        const res = await fetchLiveFloods({ forceGlofas: !silent });
        fState.items = res.items;
        if (res.glofasData) fState.glofasData = res.glofasData;
        lastLiveItems = res.items;
        lastFeedStats = res.stats;
        renderSourceButtons();
        renderTierChips();
        renderGaugesLayer();
        renderOverlays();
        updateFeedStatusLabel();
        alertsController?.syncLiveItems(res.items, liveObsMode);
        if (res.partialWarning && !silent) showToast(t("toast_error"), "warn", 3200);
        else if (!silent) {
          showToast(
            res.items.length ? t("toast_loaded", { count: res.items.length }) : t("toast_quiet_basins"),
            res.items.length ? "success" : "info",
            2600
          );
        }
      } else {
        const res = await fetchHistoricalFloods();
        fState.items = res.items;
        lastFeedStats = res.stats;
        renderGaugesLayer();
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
    fState.mode = next;
    modeLiveBtn?.setAttribute("aria-pressed", String(next === "live"));
    modeHistBtn?.setAttribute("aria-pressed", String(next === "historical"));
    if (liveWrap) liveWrap.hidden = next !== "live";
    if (histWrap) histWrap.hidden = next !== "historical";
    if (liveBtn) liveBtn.hidden = next === "historical";
    if (next === "historical" && liveObsMode) setLiveObsMode(false);
    if (brandSub) brandSub.textContent = t(next === "live" ? "brand_sub_live" : "brand_sub_hist");
    renderPrecipLayer();
    renderGaugesLayer();
    renderOverlays();
  }

  function activateMode(mode, silent = false) {
    const next = mode === "historical" ? "historical" : "live";
    syncModeUI(next);
    if (entryOverlay) entryOverlay.hidden = true;
    loadModeData(next, silent);
    maybeAutoStartTutorial(next);
  }

  alertsController = initFloodAlerts({
    map,
    getLiveItems: () => (fState.mode === "live" ? fState.items : lastLiveItems),
    onOpenAlertEvent: (payload) => {
      if (entryOverlay) entryOverlay.hidden = true;
      if (fState.mode !== "live") activateMode("live", true);
      const sel = { ...payload, type: "flood" };
      renderDetail(sel);
      flyToItem(sel);
    },
    onRequestLiveRefresh: () => loadModeData("live", true, { preserveSelection: true })
  });

  modeLiveBtn?.addEventListener("click", () => { if (fState.mode !== "live") activateMode("live"); });
  modeHistBtn?.addEventListener("click", () => { if (fState.mode !== "historical") activateMode("historical"); });
  document.getElementById("entry-choose-live")?.addEventListener("click", () => activateMode("live", true));
  document.getElementById("entry-choose-hist")?.addEventListener("click", () => {
    activateMode("historical", true);
    if (window.innerWidth >= 768) {
      sheetController.setActiveTab("list");
      sheetController.open("full");
    }
  });
  document.getElementById("refresh-feed-btn")?.addEventListener("click", () => loadModeData(fState.mode));

  renderBasemaps();
  renderOverlays();
  renderSourceButtons();
  renderTierChips();
  renderHistControls();
  renderLegend();
  renderRiversLayer();
  renderGaugesLayer();

  subscribeLang(() => {
    renderBasemaps();
    renderOverlays();
    renderSourceButtons();
    renderTierChips();
    renderHistControls();
    renderRiversLayer();
    renderPrecipLayer();
    renderGaugesLayer();
    renderMarkers();
    renderList();
    renderLegend();
    updateFeedStatusLabel();
    syncThemeButton(fState.uiTheme);
    const attrToggle = document.querySelector("#eq-stage .leaflet-control-attribution .attr-toggle");
    if (attrToggle) attrToggle.textContent = t("map_credits");
    if (brandSub) brandSub.textContent = t(fState.mode === "live" ? "brand_sub_live" : "brand_sub_hist");
    if (mModal?.classList.contains("is-open") && mBody) mBody.innerHTML = t("method_body");
    if (fState.selected) renderDetail(fState.selected);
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
    syncModeUI("historical");
    loadModeData("historical", true);
  }

  // Warm GloFAS readings silently if user picks live later
  fetchGlofasLive({ force: false })
    .then((g) => {
      if (g && !fState.glofasData) {
        fState.glofasData = g;
        if (fState.mode === "live") {
          renderGaugesLayer();
          renderOverlays();
        }
      }
    })
    .catch(() => {});
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
