/**
 * Entry point for the Global Cyclone, Hurricane & Atlantic Storm Observatory (cyclones.html).
 * Strict 1:1 visual, cartographic, responsive, and UX parity with earthquakes.html, volcanoes.html & tsunamis.html:
 * - Same 6-basemap gallery (.basemap-card + .basemap-thumb + referenceUrl + .basemap-dark)
 * - Same Layer panel (.toggle-switch, opacity sliders, color swatches + picker + Auto)
 * - Same Basemap-adaptive Cartographic Legend (.legend-card, proportional R64/R50/R34 wind-field SVG, Saffir–Simpson ramp, .carto-meta-box)
 * - Left-aligned .quake-row-btn list & .alerts-history-item traceback rows
 * - Reliable flyToItem() zoom-to-element & track-bounds framing on every click
 * - Non-blocking RAF animated vortex + R34/R50/R64 wind-radii trajectory player synced with clickable Dual Wind–Pressure SVG sparkline
 * - Atkinson–Holliday wind–pressure, Emanuel SST thermodynamic MPI, Storm Surge & clickable island/coastal CPA geodesic ray tracer
 */

import { initCycloneAlerts } from "./alerts.js";
import {
  BASEMAPS,
  CYCLOGENESIS_CORRIDORS,
  CYCLONE_FILTER_TIERS,
  INITIAL_VIEW,
  MACARONESIA_ATLANTIC_BOUNDS,
  OCEAN_BASINS,
  SAFFIR_SIMPSON_SCALE,
  SST_PRESETS,
  SYNOPTIC_STATIONS
} from "./config.js";
import { fetchHistoricalCyclones, fetchLiveCyclones } from "./feeds.js";
import { fetchGlobalAndAtlanticSynoptic } from "./synoptic.js";
import {
  formatTrackDate,
  getStormName,
  getStormNotes,
  initCycloneI18n,
  subscribeLang,
  t
} from "./i18n.js";
import {
  classifyCyclone,
  computeNearestStationsCpa,
  estimateStormSurgeM,
  estimateWindRadiiKm,
  formatEtaHours,
  getCategoryMeta,
  getCycloneMarkerSize,
  getTierForCategory,
  ktToKmh,
  mpiWindKtFromSst,
  windKtFromPressure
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

const CAT_COLOR_MAP = Object.fromEntries(SAFFIR_SIMPSON_SCALE.map((s) => [s.id, s.color]));
const CAT_SHORT_MAP = Object.fromEntries(SAFFIR_SIMPSON_SCALE.map((s) => [s.id, s.short]));
const CAT_RANK_MAP = Object.fromEntries(SAFFIR_SIMPSON_SCALE.map((s) => [s.id, s.rank]));

const LIVE_SOURCE_KEYS = ["eonet", "nhc", "atlantic"];
const HIST_SOURCE_KEYS = ["all", "ibtracs", "eonet"];
const THEME_STORAGE_KEY = "site-theme";
const MOON_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const SUN_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;

const cState = {
  mode: "live",
  uiTheme: "light",
  basemap: "ocean",
  userPickedBasemap: false,
  items: [],
  filtered: [],
  selected: null,
  activeSources: new Set(LIVE_SOURCE_KEYS),
  activeTiers: new Set(CYCLONE_FILTER_TIERS.map((x) => x.id)),
  histSource: "all",
  histBasin: "all",
  histMinWindKt: 0,
  listSort: "wind",
  listSearch: "",
  userLocation: eqState.userLocation || null,
  stationReadings: {},
  synopticData: null,
  synopticError: false,
  simPresHpa: 960,
  simSstC: 26.5,
  simSpeedKmh: 24,
  activeCpaStationId: null,
  overlays: {
    cyclones: { visible: true, opacity: 0.96 },
    synoptic: { visible: true, opacity: 0.92, loading: false },
    isobars: { visible: true, opacity: 0.82, loading: false },
    tracks: { visible: true, opacity: 0.88 },
    windRadii: { visible: true, opacity: 0.72 },
    corridors: { visible: true, opacity: 0.72 },
    stations: { visible: true, opacity: 0.88 }
  },
  layerColors: {
    corridors: null,
    isobars: null
  }
};

function getEffectiveCorridorColor(basemapId, customHex) {
  if (customHex) return customHex;
  const isDark = BASEMAPS[basemapId]?.theme === "dark";
  return isDark ? "#38bdf8" : "#0369a1";
}

function getEffectiveIsobarColor(basemapId, customHex) {
  if (customHex) return customHex;
  const isDark = BASEMAPS[basemapId]?.theme === "dark";
  return isDark ? "#cbd5e1" : "#334155";
}

function getCatColor(catId) {
  return CAT_COLOR_MAP[catId] || "#64748b";
}

function createCycloneIcon(item, isSelected, { forceColor = null, forceCat = null } = {}) {
  const cat = forceCat || item.category || "TS";
  const color = forceColor || getCatColor(cat);
  const isMajor = cat === "CAT5" || cat === "CAT4" || cat === "CAT3";
  const isPulsing = (cState.mode === "live" && isMajor) || isSelected;
  const size = getCycloneMarkerSize(cat, isSelected);
  const op = cState.overlays.cyclones.opacity;
  const pulse = isPulsing
    ? `<span class="cyc-pulse-ring" style="border-color:${color}"></span>`
    : "";

  return window.L.divIcon({
    className: `cyc-marker-wrap${isSelected ? " is-selected" : ""}`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;opacity:${op};">
        ${pulse}
        <svg class="cyc-marker-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.6" fill="${color}" stroke="#ffffff" stroke-width="1.9"/>
          <circle cx="12" cy="12" r="2.7" fill="none" stroke="#ffffff" stroke-width="1.8"/>
          <path d="M12 9.3c1.8-2.2 4.6-2.8 6.4-1.3" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round"/>
          <path d="M12 14.7c-1.8 2.2-4.6 2.8-6.4 1.3" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round"/>
        </svg>
      </div>`
  });
}

function createStationIcon(isSelected = false, hasLiveReading = false) {
  const sz = isSelected ? 17 : 12;
  const fill = isSelected ? "#ea580c" : hasLiveReading ? "#0ea5e9" : "#0284c7";
  return window.L.divIcon({
    className: "cyc-station-wrap",
    iconSize: [sz, sz],
    iconAnchor: [sz / 2, sz / 2],
    html: `<svg class="cyc-station-svg" width="${sz}" height="${sz}" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3" fill="${fill}" stroke="#ffffff" stroke-width="1.7"/>
      <circle cx="8" cy="8" r="2.1" fill="#ffffff"/>
    </svg>`
  });
}

function buildProportionalWindFieldSvg(palette) {
  const rings = [
    { r: 24, label: "R34 · 63+ km/h", col: "#0284c7", op: 0.25 },
    { r: 16, label: "R50 · 93+ km/h", col: "#ea580c", op: 0.36 },
    { r: 9, label: "R64 · 119+ km/h", col: "#be123c", op: 0.7 }
  ];
  const cx = 32;
  const bottomY = 58;
  const elbowX = 64;
  const labelX = 76;
  const labelYs = [12, 28, 44];
  const svgW = 196;
  const svgH = 66;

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

function bootstrap() {
  if (!window.L) return;
  initCycloneI18n();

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

  // Compact expandable attribution pill (exact earthquakes/volcanoes/tsunamis pattern)
  const attrCtrl = window.L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);
  const attrContainer = attrCtrl.getContainer?.();
  if (attrContainer) {
    attrContainer.innerHTML =
      `<span class="attr-toggle">${escapeHtml(t("map_credits"))}</span>` +
      `<span class="attr-body">NOAA IBTrACS · NOAA NHC/NWS · NASA EONET v3 · IPMA · Open-Meteo · WMO</span>`;
    attrContainer.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      attrContainer.classList.toggle("is-expanded");
    });
  }

  const scaleCtrl = window.L.control.scale({ imperial: false, maxWidth: 110 }).addTo(map);
  const scaleSlot = document.getElementById("scale-slot");
  if (scaleSlot && scaleCtrl.getContainer?.()) scaleSlot.appendChild(scaleCtrl.getContainer());

  const paneZ = [
    ["corridorsPane", 315],
    ["isobarsPane", 325],
    ["tracksPane", 340],
    ["windPane", 355],
    ["simPane", 365],
    ["rayPane", 370],
    ["stationsPane", 385],
    ["centersPane", 395],
    ["cyclonesPane", 410]
  ];
  for (const [name, z] of paneZ) {
    const p = map.createPane(name);
    if (p) p.style.zIndex = String(z);
  }
  for (const nonBlockingPane of ["isobarsPane", "windPane", "simPane", "rayPane"]) {
    const el = map.getPane(nonBlockingPane);
    if (el) el.style.pointerEvents = "none";
  }

  const corridorsRenderer = window.L.svg({ pane: "corridorsPane", padding: 0.5 });
  const isobarsRenderer = window.L.svg({ pane: "isobarsPane", padding: 0.5 });
  const tracksRenderer = window.L.svg({ pane: "tracksPane", padding: 0.5 });
  const windRenderer = window.L.svg({ pane: "windPane", padding: 0.5 });
  const simRenderer = window.L.svg({ pane: "simPane", padding: 0.5 });
  const rayRenderer = window.L.svg({ pane: "rayPane", padding: 0.5 });

  // Cached basemap groups (base + optional reference labels)
  const basemapCache = new Map();
  let currentTileLayer = null;

  function getOrCreateBasemap(id) {
    if (basemapCache.has(id)) return basemapCache.get(id);
    const cfg = BASEMAPS[id] || BASEMAPS.ocean || BASEMAPS.light;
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

  const corridorsGroup = window.L.layerGroup().addTo(map);
  const tracksGroup = window.L.layerGroup().addTo(map);
  const selectedTrackNodesGroup = window.L.layerGroup().addTo(map);
  const windGroup = window.L.layerGroup().addTo(map);
  const simGroup = window.L.layerGroup().addTo(map);
  const rayGroup = window.L.layerGroup().addTo(map);
  const stationsGroup = window.L.layerGroup().addTo(map);
  const cyclonesGroup = window.L.layerGroup().addTo(map);
  const isobarsGroup = window.L.layerGroup().addTo(map);
  const centersGroup = window.L.layerGroup().addTo(map);

  const markerById = new Map();
  let lastLiveItems = [];
  let lastFeedStats = null;
  let simRafId = null;
  let simVortexMarker = null;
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

  function renderCorridorsLayer() {
    corridorsGroup.clearLayers();
    if (!cState.overlays.corridors.visible) return;
    const col = getEffectiveCorridorColor(cState.basemap, cState.layerColors.corridors);
    const op = cState.overlays.corridors.opacity;
    for (const cor of CYCLOGENESIS_CORRIDORS) {
      const label = cor.id === "mdr-natl" ? t("corridor_mdr") : t("corridor_recurve");
      if (cor.dashed) {
        window.L.polygon(cor.coords, {
          pane: "corridorsPane",
          renderer: corridorsRenderer,
          color: col,
          weight: 1.8,
          dashArray: "6 5",
          opacity: op * 0.9,
          fillColor: col,
          fillOpacity: op * 0.1
        })
          .bindTooltip(escapeHtml(label), { className: "geo-tooltip", sticky: true })
          .addTo(corridorsGroup);
      } else {
        window.L.polyline(cor.coords, {
          pane: "corridorsPane",
          renderer: corridorsRenderer,
          color: col,
          weight: 2.6,
          dashArray: "10 6",
          opacity: op * 0.92
        })
          .bindTooltip(escapeHtml(label), { className: "geo-tooltip", sticky: true })
          .addTo(corridorsGroup);
      }
    }
  }

  function createBaroCenterIcon(center, isSelected) {
    const letter = center.kind === "high" ? t("baro_high_letter") : t("baro_low_letter");
    const op = cState.overlays.synoptic.opacity;
    return window.L.divIcon({
      className: `cyc-baro-wrap${isSelected ? " is-selected" : ""}`,
      iconSize: [54, 46],
      iconAnchor: [27, 16],
      html: `
        <div class="cyc-baro-pin" style="opacity:${op};">
          <span class="cyc-baro-letter cyc-baro-letter--${center.kind}">${escapeHtml(letter)}</span>
          <span class="cyc-baro-hpa">${center.pressureHpa} hPa</span>
        </div>`
    });
  }

  function renderIsobarsLayer() {
    isobarsGroup.clearLayers();
    if (cState.mode !== "live" || !cState.overlays.isobars.visible || !cState.synopticData) return;

    const op = cState.overlays.isobars.opacity;
    const isoCol = getEffectiveIsobarColor(cState.basemap, cState.layerColors.isobars);

    for (const contour of cState.synopticData.isobars || []) {
      const isNatl = contour.scope === "natl";
      for (const pts of contour.polylines) {
        window.L.polyline(pts, {
          pane: "isobarsPane",
          renderer: isobarsRenderer,
          color: isoCol,
          weight: contour.isMajor ? (isNatl ? 1.55 : 1.3) : isNatl ? 0.95 : 0.78,
          opacity: op * (contour.isMajor ? 0.8 : isNatl ? 0.48 : 0.38),
          interactive: false
        }).addTo(isobarsGroup);
      }
      const anchors = Array.isArray(contour.labelPoints)
        ? contour.labelPoints
        : contour.labelPoint
          ? [contour.labelPoint]
          : [];
      if (contour.isMajor && anchors.length) {
        for (const anchor of anchors) {
          window.L.marker(anchor, {
            pane: "isobarsPane",
            interactive: false,
            icon: window.L.divIcon({
              className: "cyc-isobar-marker",
              iconSize: [34, 14],
              iconAnchor: [17, 7],
              html: `<span class="cyc-isobar-label" style="opacity:${Math.min(1, op + 0.08)};">${contour.level}</span>`
            })
          }).addTo(isobarsGroup);
        }
      }
    }
  }

  function renderBaroCentersLayer() {
    centersGroup.clearLayers();
    if (cState.mode !== "live" || !cState.overlays.synoptic.visible || !cState.synopticData) return;

    for (const center of cState.synopticData.centers || []) {
      const isSel = cState.selected?.type === "baro" && cState.selected.id === center.id;
      const m = window.L.marker([center.lat, center.lon], {
        pane: "centersPane",
        icon: createBaroCenterIcon(center, isSel)
      });
      const title = center.kind === "high" ? t("baro_high_title") : t("baro_low_title");
      m.bindTooltip?.(
        `${escapeHtml(title)} · <strong>${center.pressureExact} hPa</strong> · ${escapeHtml(t(`baro_zone_${center.zone}`))}`,
        { className: "geo-tooltip", direction: "top" }
      );
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = { ...center, type: "baro" };
        renderDetail(sel);
        flyToItem(sel, { minZoom: 4.5 });
      });
      m.addTo(centersGroup);
    }
  }

  function renderSynopticLayer() {
    renderIsobarsLayer();
    renderBaroCentersLayer();
  }

  async function ensureSynoptic({ force = false } = {}) {
    if (cState.mode !== "live") return;
    if (!cState.overlays.synoptic.visible && !cState.overlays.isobars.visible) return;
    if (cState.overlays.synoptic.loading) return;
    if (cState.synopticData && !force) {
      renderSynopticLayer();
      return;
    }
    cState.overlays.synoptic.loading = true;
    cState.overlays.isobars.loading = true;
    cState.synopticError = false;
    renderOverlays();
    try {
      cState.synopticData = await fetchGlobalAndAtlanticSynoptic({ force });
      cState.synopticError = false;
      renderSynopticLayer();
    } catch {
      cState.synopticError = true;
    } finally {
      cState.overlays.synoptic.loading = false;
      cState.overlays.isobars.loading = false;
      renderOverlays();
    }
  }

  function setBasemap(id, { fromUser = false } = {}) {
    if (!BASEMAPS[id]) return;
    if (fromUser) cState.userPickedBasemap = true;
    if (currentTileLayer && map.hasLayer(currentTileLayer)) {
      map.removeLayer(currentTileLayer);
    }
    currentTileLayer = getOrCreateBasemap(id);
    currentTileLayer.addTo(map);
    cState.basemap = id;

    const isDarkBm = BASEMAPS[id]?.theme === "dark";
    map.getContainer()?.classList.toggle("basemap-dark", isDarkBm);

    renderCorridorsLayer();
    renderSynopticLayer();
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
    cState.uiTheme = next;
    if (root.dataset.theme !== next) root.dataset.theme = next;
    syncThemeButton(next);
    if (persist) {
      try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* ignore */ }
    }
    if (
      syncMap &&
      (!cState.userPickedBasemap || cState.basemap === "ocean" || cState.basemap === "dark" || cState.basemap === "light")
    ) {
      setBasemap(next === "dark" ? "dark" : "ocean");
    }
  }

  stageThemeBtn?.addEventListener("click", () => {
    applyTheme(cState.uiTheme === "dark" ? "light" : "dark", { persist: true });
  });

  if (typeof MutationObserver === "function") {
    const mo = new MutationObserver(() => {
      const current = root.dataset.theme === "dark" ? "dark" : "light";
      if (current !== cState.uiTheme) applyTheme(current, { persist: false });
    });
    mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  }

  const initTheme = detectTheme();
  cState.uiTheme = initTheme;
  syncThemeButton(initTheme);
  setBasemap(initTheme === "dark" ? "dark" : "ocean");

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
    cState.userLocation = loc;
    const hint = document.getElementById("cyc-list-gps-hint");
    if (hint) hint.hidden = cState.listSort !== "distance" || !!loc;
    renderList();
    if (cState.selected?.type === "cyclone") renderSimCalc(cState.selected);
  });

  document.getElementById("count-pill-btn")?.addEventListener("click", () => {
    sheetController.setActiveTab("list");
    sheetController.open(window.innerWidth < 768 ? "half" : "full");
  });

  // Basemap Gallery UI (1:1 with Earthquakes / Tsunamis)
  function renderBasemaps() {
    const grid = document.getElementById("basemap-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const bm of Object.values(BASEMAPS)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "basemap-card";
      btn.setAttribute("aria-pressed", String(cState.basemap === bm.id));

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
    picker.value = effectiveColor || "#0369a1";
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

    for (const key of ["cyclones", "synoptic", "isobars", "tracks", "windRadii", "corridors", "stations"]) {
      const cfg = cState.overlays[key];
      const layerName = t(`layer_${key}`);
      const isLiveOnlyKey = key === "synoptic" || key === "isobars";
      const isSynHistLocked = isLiveOnlyKey && cState.mode !== "live";

      const item = document.createElement("div");
      item.className = "layer-item";

      const head = document.createElement("div");
      head.className = "layer-item-head";

      const labelGroup = document.createElement("label");
      labelGroup.className = "layer-label-group";
      const inputId = `cyc-overlay-${key}`;
      labelGroup.htmlFor = inputId;

      const titleStack = document.createElement("div");
      titleStack.className = "layer-title-stack";

      const nameEl = document.createElement("span");
      nameEl.className = "layer-name";
      nameEl.textContent = layerName;

      const metaEl = document.createElement("span");
      metaEl.className = "layer-meta";
      if (isSynHistLocked) metaEl.textContent = t("layer_synoptic_hist_only");
      else if (isLiveOnlyKey && cfg.loading) metaEl.textContent = "…";
      else if (isLiveOnlyKey && cState.synopticError && !cState.synopticData) metaEl.textContent = t("layer_synoptic_offline");
      else metaEl.textContent = t(`layer_${key}_meta`);

      titleStack.append(nameEl, metaEl);
      labelGroup.appendChild(titleStack);

      const switchWrap = document.createElement("span");
      switchWrap.className = "toggle-switch";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = inputId;
      checkbox.checked = isSynHistLocked ? false : cfg.visible;
      checkbox.disabled = isSynHistLocked || Boolean(cfg.loading);
      checkbox.addEventListener("change", () => {
        cfg.visible = checkbox.checked;
        if (key === "cyclones") {
          if (cfg.visible) { cyclonesGroup.addTo(map); renderMarkers(); }
          else map.removeLayer(cyclonesGroup);
        } else if (key === "synoptic") {
          if (cfg.visible) {
            centersGroup.addTo(map);
            ensureSynoptic();
          } else {
            map.removeLayer(centersGroup);
          }
        } else if (key === "isobars") {
          if (cfg.visible) {
            isobarsGroup.addTo(map);
            ensureSynoptic();
          } else {
            map.removeLayer(isobarsGroup);
          }
        } else if (key === "tracks") {
          if (cfg.visible) {
            tracksGroup.addTo(map);
            selectedTrackNodesGroup.addTo(map);
            renderTracksLayer();
          } else {
            map.removeLayer(tracksGroup);
            map.removeLayer(selectedTrackNodesGroup);
          }
        } else if (key === "windRadii") {
          if (cfg.visible) { windGroup.addTo(map); renderStaticWindField(cState.selected); }
          else map.removeLayer(windGroup);
        } else if (key === "corridors") {
          if (cfg.visible) { corridorsGroup.addTo(map); renderCorridorsLayer(); }
          else map.removeLayer(corridorsGroup);
        } else if (key === "stations") {
          if (cfg.visible) { stationsGroup.addTo(map); renderStationsLayer(); }
          else map.removeLayer(stationsGroup);
        }
        renderOverlays();
      });

      const track = document.createElement("span");
      track.className = "toggle-track";
      track.setAttribute("aria-hidden", "true");

      switchWrap.append(checkbox, track);
      head.append(labelGroup, switchWrap);
      item.appendChild(head);

      if (cfg.visible && !isSynHistLocked && !cfg.loading) {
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
          if (key === "cyclones") renderMarkers();
          if (key === "synoptic") renderBaroCentersLayer();
          if (key === "isobars") renderIsobarsLayer();
          if (key === "tracks") renderTracksLayer();
          if (key === "windRadii") renderStaticWindField(cState.selected);
          if (key === "corridors") renderCorridorsLayer();
          if (key === "stations") renderStationsLayer();
        });

        row.append(lbl, range, valEl);
        item.appendChild(row);

        if (key === "synoptic") {
          const dipole = cState.synopticData?.dipole;
          if (dipole) {
            const strip = document.createElement("div");
            strip.className = "cyc-dipole-strip";
            const sign = dipole.deltaHpa >= 0 ? "+" : "";
            strip.innerHTML = `
              <span>${escapeHtml(t("dipole_label"))}: <strong>${dipole.azoresHpa} / ${dipole.icelandHpa} hPa (ΔP ${sign}${dipole.deltaHpa})</strong></span>
              <span class="cyc-dipole-badge">${escapeHtml(t(`dipole_${dipole.phase}`))}</span>`;
            item.appendChild(strip);
          }
        } else if (key === "isobars") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.plates,
              currentCustom: cState.layerColors.isobars,
              effectiveColor: getEffectiveIsobarColor(cState.basemap, cState.layerColors.isobars),
              ariaLabel: layerName,
              onPick: (hex) => {
                cState.layerColors.isobars = hex;
                renderIsobarsLayer();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                cState.layerColors.isobars = null;
                renderIsobarsLayer();
                renderOverlays();
                renderLegend();
              }
            })
          );
        } else if (key === "corridors") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.plates,
              currentCustom: cState.layerColors.corridors,
              effectiveColor: getEffectiveCorridorColor(cState.basemap, cState.layerColors.corridors),
              ariaLabel: layerName,
              onPick: (hex) => {
                cState.layerColors.corridors = hex;
                renderCorridorsLayer();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                cState.layerColors.corridors = null;
                renderCorridorsLayer();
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

  // Synoptic Stations Layer
  function renderStationsLayer() {
    stationsGroup.clearLayers();
    if (!cState.overlays.stations.visible) return;
    const op = cState.overlays.stations.opacity;
    for (const st of SYNOPTIC_STATIONS) {
      const isSel = cState.selected?.type === "station" && cState.selected.id === st.id;
      const reading = cState.stationReadings[st.id];
      const m = window.L.marker([st.lat, st.lon], {
        icon: createStationIcon(isSel, !!reading),
        pane: "stationsPane",
        opacity: op
      });
      const tipExtra = reading?.pressureHpa
        ? ` · ${reading.pressureHpa} hPa · ${reading.windKt ?? "—"} kt`
        : "";
      m.bindTooltip?.(`${escapeHtml(st.name)}${escapeHtml(tipExtra)}`, {
        className: "geo-tooltip",
        direction: "top"
      });
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = {
          type: "station",
          ...st,
          reading,
          url: st.regionId?.startsWith("azores") || st.regionId === "madeira" || st.regionId === "portugal"
            ? "https://www.ipma.pt/pt/otempo/obs.superficie/"
            : "https://www.nhc.noaa.gov/"
        };
        renderDetail(sel);
        flyToItem(sel, { minZoom: 6 });
      });
      m.addTo(stationsGroup);
    }
  }

  // Multi-segment Storm Tracks & Selected Storm Intensity Nodes
  function renderTracksLayer() {
    tracksGroup.clearLayers();
    selectedTrackNodesGroup.clearLayers();
    if (!cState.overlays.tracks.visible) return;
    const op = cState.overlays.tracks.opacity;
    const selId = cState.selected?.type === "cyclone" ? cState.selected.id : null;

    for (const item of cState.filtered) {
      const pts = item.track;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      const isSel = selId === item.id;
      const baseWeight = isSel ? 3.8 : 2.1;
      const segOp = isSel ? Math.min(1, op + 0.12) : op * (selId ? 0.42 : 0.78);

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        // Skip dateline wrap jumps > 180 deg longitude
        if (Math.abs(a[1] - b[1]) > 180) continue;
        const avgWind = ((Number(a[2]) || 40) + (Number(b[2]) || 40)) / 2;
        const segCat = classifyCyclone(avgWind, item.category === "EX" && avgWind < 64);
        const segCol = getCatColor(segCat);

        const poly = window.L.polyline([[a[0], a[1]], [b[0], b[1]]], {
          pane: "tracksPane",
          renderer: tracksRenderer,
          color: segCol,
          weight: baseWeight,
          opacity: segOp,
          dashArray: segCat === "EX" ? "5 5" : null
        });
        poly.on("click", (e) => {
          window.L.DomEvent?.stopPropagation?.(e);
          const sel = { ...item, type: "cyclone" };
          renderDetail(sel);
          flyToItem(sel);
        });
        poly.addTo(tracksGroup);
      }

      if (isSel) {
        pts.forEach((pt, idx) => {
          const v = Number(pt[2]) || 40;
          const p = Number(pt[3]) || 995;
          const ptCat = classifyCyclone(v, item.category === "EX" && v < 64);
          const col = getCatColor(ptCat);
          const dot = window.L.circleMarker([pt[0], pt[1]], {
            pane: "tracksPane",
            renderer: tracksRenderer,
            radius: idx === pts.length - 1 || v === item.maxWindKt ? 5.5 : 4,
            color: "#ffffff",
            weight: 1.5,
            fillColor: col,
            fillOpacity: 1
          });
          dot.bindTooltip(
            `${escapeHtml(formatTrackDate(pt[4]))} · <strong>${v} kt</strong> (${Math.round(ktToKmh(v))} km/h) · ${p} hPa`,
            { className: "geo-tooltip", direction: "top" }
          );
          dot.addTo(selectedTrackNodesGroup);
        });
      }
    }
  }

  // Static Concentric Wind Field (R34 / R50 / R64) around selected storm (non-blocking windPane)
  function renderStaticWindField(item, overrideWindKt = null) {
    windGroup.clearLayers();
    if (!cState.overlays.windRadii.visible) return;
    if (!item || item.type !== "cyclone" || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
    const windKt = overrideWindKt != null ? overrideWindKt : item.maxWindKt || 50;
    const { r34, r50, r64 } = estimateWindRadiiKm(windKt, item.lat);
    const op = cState.overlays.windRadii.opacity;
    const rings = [
      { km: r34, color: "#0284c7", fill: "#38bdf8", fillOp: 0.1 * op, label: `R34 (${r34} km)` },
      { km: r50, color: "#ea580c", fill: "#fb923c", fillOp: 0.14 * op, label: `R50 (${r50} km)` },
      { km: r64, color: "#be123c", fill: "#f43f5e", fillOp: 0.22 * op, label: `R64 (${r64} km)` }
    ];
    for (const rg of rings) {
      if (rg.km <= 0) continue;
      window.L.circle([item.lat, item.lon], {
        pane: "windPane",
        renderer: windRenderer,
        radius: rg.km * 1000,
        color: rg.color,
        weight: 1.4,
        dashArray: rg.km === r34 ? "5 4" : null,
        opacity: op * 0.88,
        fillColor: rg.fill,
        fillOpacity: rg.fillOp,
        interactive: false
      }).addTo(windGroup);
    }
  }

  // Filters UI: Live Sources, Saffir–Simpson Tiers, Historical Source/Basin/Wind
  function renderSourceButtons() {
    const grp = document.getElementById("cyc-source-group");
    if (!grp) return;
    grp.innerHTML = "";

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "period-btn";
    allBtn.setAttribute("aria-pressed", String(cState.activeSources.size === LIVE_SOURCE_KEYS.length));
    allBtn.innerHTML = `<span>${escapeHtml(t("source_combined"))}</span><span class="cyc-source-sub">${escapeHtml(t("source_combined_sub"))}</span>`;
    allBtn.addEventListener("click", () => {
      cState.activeSources = new Set(LIVE_SOURCE_KEYS);
      renderSourceButtons();
      applyFilters();
    });
    grp.appendChild(allBtn);

    for (const k of LIVE_SOURCE_KEYS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "period-btn";
      btn.setAttribute("aria-pressed", String(cState.activeSources.has(k)));
      btn.innerHTML = `<span>${escapeHtml(t(`source_${k}`))}</span><span class="cyc-source-sub">${escapeHtml(t(`source_${k}_sub`))}</span>`;
      btn.addEventListener("click", () => {
        if (cState.activeSources.has(k) && cState.activeSources.size > 1) cState.activeSources.delete(k);
        else cState.activeSources.add(k);
        renderSourceButtons();
        applyFilters();
      });
      grp.appendChild(btn);
    }

    const brk = document.getElementById("cyc-source-breakdown");
    if (brk && lastFeedStats && cState.mode === "live") {
      brk.textContent = t("source_breakdown", {
        eonet: lastFeedStats.eonetCount || 0,
        nhc: lastFeedStats.nhcCount || 0,
        atl: lastFeedStats.atlanticCount || 0
      });
    }
  }

  function renderTierChips() {
    const grid = document.getElementById("cyc-tier-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const tier of CYCLONE_FILTER_TIERS) {
      const count = cState.items.filter((it) => getTierForCategory(it.category) === tier.id).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mag-chip";
      btn.setAttribute("aria-pressed", String(cState.activeTiers.has(tier.id)));
      btn.innerHTML = `
        <span class="mag-chip-left">
          <span class="cyc-swatch" style="background:${tier.color}"></span>
          <span class="mag-chip-label">${escapeHtml(t(`tier_${tier.id}`))}</span>
        </span>
        <span class="mag-chip-count">${count}</span>`;
      btn.addEventListener("click", () => {
        if (cState.activeTiers.has(tier.id) && cState.activeTiers.size > 1) cState.activeTiers.delete(tier.id);
        else cState.activeTiers.add(tier.id);
        renderTierChips();
        applyFilters();
      });
      grid.appendChild(btn);
    }
  }

  function renderHistControls() {
    const srcGrp = document.getElementById("cyc-hist-source-group");
    if (srcGrp) {
      srcGrp.innerHTML = "";
      for (const s of HIST_SOURCE_KEYS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`hist_source_${s}`);
        btn.setAttribute("aria-pressed", String(cState.histSource === s));
        btn.addEventListener("click", () => {
          cState.histSource = s;
          renderHistControls();
          applyFilters();
        });
        srcGrp.appendChild(btn);
      }
    }

    const basinGrp = document.getElementById("cyc-basin-group");
    if (basinGrp) {
      basinGrp.innerHTML = "";
      for (const b of OCEAN_BASINS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`basin_${b.id}`);
        btn.setAttribute("aria-pressed", String(cState.histBasin === b.id));
        btn.addEventListener("click", () => {
          cState.histBasin = b.id;
          renderHistControls();
          applyFilters();
        });
        basinGrp.appendChild(btn);
      }
    }

    const windGrp = document.getElementById("cyc-wind-group");
    if (windGrp) {
      windGrp.innerHTML = "";
      for (const w of [0, 64, 96, 137]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = w === 0 ? t("wind_all") : `≥ ${w} kt`;
        btn.setAttribute("aria-pressed", String(cState.histMinWindKt === w));
        btn.addEventListener("click", () => {
          cState.histMinWindKt = w;
          renderHistControls();
          applyFilters();
        });
        windGrp.appendChild(btn);
      }
    }
  }

  // Basemap-Adaptive Cartographic Legend (1:1 visual parity with Earthquakes & Tsunamis)
  function renderLegend() {
    const container = document.getElementById("carto-legend-container");
    if (!container) return;
    const bm = BASEMAPS[cState.basemap] || BASEMAPS.ocean || BASEMAPS.light;
    const bmLabel = t(`basemap_${bm.id}`);
    const palette = getActivePalette(cState.basemap);
    const corrCol = getEffectiveCorridorColor(cState.basemap, cState.layerColors.corridors);
    const isoCol = getEffectiveIsobarColor(cState.basemap, cState.layerColors.isobars);
    const hLetter = t("baro_high_letter");
    const lLetter = t("baro_low_letter");

    const orderedAsc = [...SAFFIR_SIMPSON_SCALE].reverse();
    const scaleGradient = orderedAsc
      .map((s, idx) => `${s.color} ${Math.round((idx / (orderedAsc.length - 1)) * 100)}%`)
      .join(", ");

    const scaleRows = SAFFIR_SIMPSON_SCALE.map(
      (row) => `
        <div class="legend-depth-row">
          <span class="cyc-swatch" style="background:${row.color}" aria-hidden="true"></span>
          <strong class="mono cyc-scale-label">${escapeHtml(row.short)}</strong>
          <span>${escapeHtml(row.windLabel)}</span>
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
            ${buildProportionalWindFieldSvg(palette)}
          </div>
        </div>
        <div>
          <div class="legend-ramp-bar" style="background:linear-gradient(90deg, ${scaleGradient})" aria-hidden="true"></div>
          <div class="legend-ramp-ticks">
            <span>EX</span><span>TS</span><span>C1</span><span>C2</span><span>C3</span><span>C4</span><span>C5</span>
          </div>
        </div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_scale_title"))}</h3>
          <span class="legend-context-badge">SSHWS</span>
        </div>
        <div class="legend-depth-list">${scaleRows}</div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_layers_title"))}</h3>
          <span class="legend-context-badge">${escapeHtml(
            cState.layerColors.corridors || cState.layerColors.isobars
              ? t("legend_badge_custom")
              : t("legend_badge_auto")
          )}</span>
        </div>
        <div class="legend-line-list">
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="cyc-legend-baro-pair" aria-hidden="true">
                <span class="cyc-legend-baro-dot" style="background:#1d4ed8">${escapeHtml(hLetter)}</span>
                <span class="cyc-legend-baro-dot" style="background:#be123c">${escapeHtml(lLetter)}</span>
              </span>
            </span>
            <span>${escapeHtml(t("legend_baro_centers", { h: hLetter, l: lLetter }))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:1.8px solid ${escapeHtml(isoCol)}"></span>
            </span>
            <span>${escapeHtml(t("legend_isobars"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2.8px solid #ea580c"></span>
            </span>
            <span>${escapeHtml(t("legend_track"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2px dashed #0284c7"></span>
            </span>
            <span>${escapeHtml(t("legend_radii"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="legend-line-swatch" style="border-top:2.5px dashed ${escapeHtml(corrCol)}"></span>
            </span>
            <span>${escapeHtml(t("legend_corridor"))}</span>
          </div>
          <div class="legend-line-row">
            <span class="legend-swatch-chip" style="background:${palette.previewBg}">
              <span class="cyc-swatch--station" style="background:#0284c7"></span>
            </span>
            <span>${escapeHtml(t("legend_station"))}</span>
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
    const q = cState.listSearch.trim().toLowerCase();
    cState.filtered = cState.items.filter((it) => {
      if (cState.mode === "live") {
        if (!cState.activeSources.has(it.source)) return false;
        if (!cState.activeTiers.has(getTierForCategory(it.category))) return false;
      } else {
        if (cState.histSource !== "all" && it.source !== cState.histSource) return false;
        if (cState.histBasin !== "all" && it.basin !== cState.histBasin) return false;
        if (cState.histMinWindKt > 0 && (Number(it.maxWindKt) || 0) < cState.histMinWindKt) return false;
      }
      if (q) {
        const localizedName = getStormName(it);
        const basinText = t(`basin_${it.basin}`);
        const hay = `${localizedName} ${it.name} ${basinText} ${it.year || ""} ${it.sourceLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pill = document.getElementById("count-pill-text");
    if (pill) pill.textContent = `${cState.filtered.length} / ${cState.items.length}`;
    const listBadge = document.getElementById("list-tab-badge");
    if (listBadge) {
      listBadge.hidden = cState.filtered.length === 0;
      listBadge.textContent = String(cState.filtered.length);
    }

    renderTracksLayer();
    renderMarkers();
    renderList();
  }

  function flyToItem(item, { minZoom = 5.5, forceZoom = null } = {}) {
    if (!item) return;
    map.stop?.();

    // If the cyclone has a multi-node track without dateline crossing, frame its full track cleanly
    if (item.type === "cyclone" && Array.isArray(item.track) && item.track.length >= 2 && forceZoom == null) {
      const lons = item.track.map((p) => p[1]);
      const spanLon = Math.max(...lons) - Math.min(...lons);
      if (spanLon < 160) {
        const bounds = window.L.latLngBounds(item.track.map((p) => [p[0], p[1]]));
        if (bounds.isValid()) {
          const padRight = window.innerWidth >= 1024 ? 380 : 50;
          const padBottom = window.innerWidth < 768 ? 220 : 60;
          map.fitBounds(bounds, {
            paddingTopLeft: [70, 85],
            paddingBottomRight: [padRight, padBottom],
            maxZoom: 6.5,
            animate: true
          });
          return;
        }
      }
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
      entry.marker.setIcon?.(createCycloneIcon(entry.item, false));
    }
    if (nextId && markerById.has(nextId)) {
      const entry = markerById.get(nextId);
      entry.marker.setIcon?.(createCycloneIcon(entry.item, true));
    }
  }

  function renderMarkers() {
    cyclonesGroup.clearLayers();
    markerById.clear();
    if (!cState.overlays.cyclones.visible) return;
    for (const item of cState.filtered) {
      const isSel = cState.selected?.type === "cyclone" && cState.selected.id === item.id;
      const m = window.L.marker([item.lat, item.lon], {
        icon: createCycloneIcon(item, isSel),
        pane: "cyclonesPane"
      });
      const kmh = Math.round(ktToKmh(item.maxWindKt));
      m.bindTooltip?.(
        `${escapeHtml(getStormName(item))} · ${escapeHtml(CAT_SHORT_MAP[item.category] || item.category)} · ${kmh} km/h · ${item.minPressureHpa} hPa`,
        { className: "geo-tooltip", direction: "top" }
      );
      m.on("click", (e) => {
        window.L.DomEvent?.stopPropagation?.(e);
        const sel = { ...item, type: "cyclone" };
        renderDetail(sel);
        flyToItem(sel);
      });
      m.addTo(cyclonesGroup);
      markerById.set(item.id, { marker: m, item });
    }
  }

  function renderList() {
    const container = document.getElementById("cyc-list-items");
    if (!container) return;
    const sorted = [...cState.filtered];
    const uLat = cState.userLocation?.lat;
    const uLon = cState.userLocation?.lng ?? cState.userLocation?.lon;

    if (cState.listSort === "pressure") {
      sorted.sort((a, b) => (a.minPressureHpa ?? 1020) - (b.minPressureHpa ?? 1020));
    } else if (cState.listSort === "recent") {
      sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.time ?? 0) - (a.time ?? 0));
    } else if (cState.listSort === "distance" && Number.isFinite(uLat) && Number.isFinite(uLon)) {
      sorted.sort(
        (a, b) => haversineKm(uLat, uLon, a.lat, a.lon) - haversineKm(uLat, uLon, b.lat, b.lon)
      );
    } else {
      sorted.sort(
        (a, b) =>
          (b.maxWindKt ?? 0) - (a.maxWindKt ?? 0) ||
          (CAT_RANK_MAP[b.category] ?? 0) - (CAT_RANK_MAP[a.category] ?? 0)
      );
    }

    if (!sorted.length) {
      if (cState.mode === "live" && cState.items.length === 0) {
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
        const bg = getCatColor(it.category);
        const fg = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
        const shortCat = CAT_SHORT_MAP[it.category] || it.category;
        const windKmh = Math.round(ktToKmh(it.maxWindKt));
        const basinLabel = t(`basin_${it.basin}`);
        const sub = `${basinLabel} · ${windKmh} km/h · ${it.minPressureHpa} hPa`;
        const dist =
          Number.isFinite(uLat) && Number.isFinite(uLon)
            ? ` · ${formatDistanceKm(haversineKm(uLat, uLon, it.lat, it.lon))}`
            : "";

        let tagHtml = "";
        if (it.category === "CAT5" || it.category === "CAT4") {
          tagHtml = `<span class="quake-row-tags"><span class="mini-tag mini-tag--danger">${escapeHtml(shortCat)}</span></span>`;
        } else if (it.basin === "MACARONESIA") {
          tagHtml = `<span class="quake-row-tags"><span class="mini-tag mini-tag--warn">ATL</span></span>`;
        }

        return `
          <button type="button" class="quake-row-btn${cState.selected?.id === it.id ? " is-selected" : ""}" data-id="${escapeHtml(it.id)}">
            <span class="quake-row-mag cyc-row-badge mono" style="background:${bg};color:${fg};">
              <span class="cyc-row-badge-top">${escapeHtml(shortCat)}</span>
              <span class="cyc-row-badge-val">${it.maxWindKt}kt</span>
            </span>
            <span class="quake-row-info">
              <span class="quake-row-place">${escapeHtml(getStormName(it))}</span>
              <span class="quake-row-meta">${escapeHtml(sub + dist)}</span>
            </span>
            ${tagHtml}
          </button>`;
      })
      .join("");

    container.querySelectorAll(".quake-row-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = cState.items.find((x) => x.id === btn.dataset.id);
        if (it) {
          const sel = { ...it, type: "cyclone" };
          renderDetail(sel);
          flyToItem(sel);
        }
      });
    });
  }

  // Dual Wind–Pressure Temporal Profile SVG Sparkline (clickable to scrub vortex position)
  function renderSparkline(item, progressFrac = null) {
    const wrap = document.getElementById("cyc-spark-wrap");
    if (!wrap) return;
    const pts = Array.isArray(item?.track) ? item.track : [];
    if (pts.length < 2) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;

    const W = 280;
    const H = 62;
    const padX = 8;
    const padY = 8;
    const innerW = W - padX * 2;
    const innerH = H - padY * 2;

    const winds = pts.map((p) => Number(p[2]) || 35);
    const pressures = pts.map((p) => Number(p[3]) || 1000);
    const maxW = Math.max(80, ...winds);
    const minW = 20;
    const maxP = Math.max(1012, ...pressures);
    const minP = Math.min(920, ...pressures);

    const xOf = (i) => padX + (i / (pts.length - 1)) * innerW;
    const yWind = (v) => padY + innerH - ((v - minW) / Math.max(1, maxW - minW)) * innerH;
    // Invert pressure slightly so lower pressure peaks upward alongside higher wind
    const yPres = (p) => padY + ((p - minP) / Math.max(1, maxP - minP)) * innerH;

    const windPts = pts.map((p, i) => `${xOf(i).toFixed(1)},${yWind(Number(p[2]) || 35).toFixed(1)}`);
    const presPts = pts.map((p, i) => `${xOf(i).toFixed(1)},${yPres(Number(p[3]) || 1000).toFixed(1)}`);
    const areaPath = `M${xOf(0).toFixed(1)},${(padY + innerH).toFixed(1)} L${windPts.join(" L")} L${xOf(pts.length - 1).toFixed(1)},${(padY + innerH).toFixed(1)} Z`;

    const curFrac = progressFrac != null ? Math.max(0, Math.min(1, progressFrac)) : null;
    const cursorX = curFrac != null ? (padX + curFrac * innerW).toFixed(1) : -10;

    wrap.innerHTML = `
      <div class="cyc-spark-head">
        <span>${escapeHtml(t("spark_title"))}</span>
        <span class="cyc-spark-legend">
          <span><i class="cyc-spark-dot" style="background:#ea580c"></i>${Math.max(...winds)}kt</span>
          <span><i class="cyc-spark-dot" style="background:#0284c7"></i>${Math.min(...pressures)}hPa</span>
        </span>
      </div>
      <svg id="cyc-spark-svg" class="cyc-spark-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(t("spark_title"))}">
        <path d="${areaPath}" fill="rgba(234,88,12,0.14)" />
        <polyline points="${presPts.join(" ")}" fill="none" stroke="#0284c7" stroke-width="1.6" stroke-dasharray="4 3" />
        <polyline points="${windPts.join(" ")}" fill="none" stroke="#ea580c" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
        <line id="cyc-spark-cursor" x1="${cursorX}" y1="3" x2="${cursorX}" y2="${H - 3}" stroke="#be123c" stroke-width="1.6" stroke-dasharray="2 2" style="${curFrac == null ? "display:none" : ""}" />
      </svg>`;

    const svgEl = wrap.querySelector("#cyc-spark-svg");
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

  function updateSparkCursor(frac) {
    const line = document.getElementById("cyc-spark-cursor");
    if (!line) return;
    const x = (8 + Math.max(0, Math.min(1, frac)) * (280 - 16)).toFixed(1);
    line.style.display = "";
    line.setAttribute("x1", x);
    line.setAttribute("x2", x);
  }

  // Closest Point of Approach (CPA) Geodesic Ray Tracer
  function clearCpaRay() {
    rayGroup.clearLayers();
    cState.activeCpaStationId = null;
  }

  function drawCpaRay(station) {
    rayGroup.clearLayers();
    if (!station || !Number.isFinite(station.cpaLat) || !Number.isFinite(station.lat)) return;
    cState.activeCpaStationId = station.id;
    const pts = [
      [station.cpaLat, station.cpaLon],
      [station.lat, station.lon]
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

    window.L.circleMarker([station.lat, station.lon], {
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

  // Non-blocking RAF Trajectory & Wind-Field Player (zero clearLayers per frame!)
  function stopSimulation() {
    if (simRafId) {
      window.cancelAnimationFrame(simRafId);
      simRafId = null;
    }
    simVortexMarker = null;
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
    const line = document.getElementById("cyc-spark-cursor");
    if (line) line.style.display = "none";
  }

  function sampleTrack(track, frac) {
    const clamped = Math.max(0, Math.min(1, frac));
    const maxIdx = track.length - 1;
    const fIdx = clamped * maxIdx;
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(maxIdx, i0 + 1);
    const localT = fIdx - i0;
    const p0 = track[i0];
    const p1 = track[i1];
    const lat = p0[0] + (p1[0] - p0[0]) * localT;
    let dLon = p1[1] - p0[1];
    if (Math.abs(dLon) > 180) dLon = 0; // avoid jumping across dateline
    const lon = p0[1] + dLon * localT;
    const windKt = Math.round((Number(p0[2]) || 40) + ((Number(p1[2]) || 40) - (Number(p0[2]) || 40)) * localT);
    const presHpa = Math.round((Number(p0[3]) || 995) + ((Number(p1[3]) || 995) - (Number(p0[3]) || 995)) * localT);
    const isoDate = localT < 0.5 ? p0[4] : p1[4];
    return { lat, lon, windKt, presHpa, isoDate };
  }

  let lastSimCat = null;

  function updateSimulationAtFraction(item, frac) {
    if (!simVortexMarker || !simRings || !Array.isArray(item?.track) || item.track.length < 2) return;
    const st = sampleTrack(item.track, frac);
    const cat = classifyCyclone(st.windKt, item.category === "EX" && st.windKt < 64);
    const col = getCatColor(cat);
    const ll = [st.lat, st.lon];

    simVortexMarker.setLatLng?.(ll);
    if (cat !== lastSimCat) {
      lastSimCat = cat;
      simVortexMarker.setIcon?.(createCycloneIcon(item, true, { forceColor: col, forceCat: cat }));
    }

    const { r34, r50, r64 } = estimateWindRadiiKm(st.windKt, st.lat);
    simRings.r34.setLatLng?.(ll);
    simRings.r50.setLatLng?.(ll);
    simRings.r64.setLatLng?.(ll);
    if (!isMapZooming) {
      simRings.r34.setRadius?.(Math.max(1000, r34 * 1000));
      simRings.r50.setRadius?.(Math.max(1000, r50 * 1000));
      simRings.r64.setRadius?.(Math.max(1000, r64 * 1000));
    }
    simRings.r34.setStyle?.({ opacity: r34 > 0 ? 0.78 : 0, fillOpacity: r34 > 0 ? 0.12 : 0 });
    simRings.r50.setStyle?.({ opacity: r50 > 0 ? 0.85 : 0, fillOpacity: r50 > 0 ? 0.16 : 0 });
    simRings.r64.setStyle?.({ opacity: r64 > 0 ? 0.92 : 0, fillOpacity: r64 > 0 ? 0.24 : 0 });

    if (simLabelMarker) {
      const offsetLat = Math.min(82, st.lat + Math.max(1.2, (r34 || 90) / 111));
      simLabelMarker.setLatLng?.([offsetLat, st.lon]);
      const el = simLabelMarker.getElement?.()?.querySelector(".cyc-ring-label");
      if (el) el.textContent = `${CAT_SHORT_MAP[cat] || cat} · ${st.windKt}kt · ${st.presHpa}hPa`;
    }

    const clk = document.getElementById("detail-sim-clock");
    if (clk) {
      clk.textContent = `${formatTrackDate(st.isoDate)} · ${st.windKt} kt · ${st.presHpa} hPa`;
    }
    updateSparkCursor(frac);
  }

  function startSimulation(item, { paused = false, initialFrac = 0 } = {}) {
    stopSimulation();
    if (!item || !Array.isArray(item.track) || item.track.length < 2) return;
    simActiveItem = item;
    lastSimCat = null;
    simProgressFrac = initialFrac;

    const btn = document.getElementById("detail-sim-btn");
    if (btn && !paused) {
      btn.classList.add("is-active");
      btn.textContent = t("sim_stop");
    }

    const first = item.track[0];
    const startLL = [first[0], first[1]];

    simRings = {
      r34: window.L.circle(startLL, {
        pane: "simPane",
        renderer: simRenderer,
        radius: 100000,
        color: "#0284c7",
        weight: 1.5,
        dashArray: "5 4",
        opacity: 0.78,
        fillColor: "#38bdf8",
        fillOpacity: 0.12,
        interactive: false
      }).addTo(simGroup),
      r50: window.L.circle(startLL, {
        pane: "simPane",
        renderer: simRenderer,
        radius: 50000,
        color: "#ea580c",
        weight: 1.5,
        opacity: 0.85,
        fillColor: "#fb923c",
        fillOpacity: 0.16,
        interactive: false
      }).addTo(simGroup),
      r64: window.L.circle(startLL, {
        pane: "simPane",
        renderer: simRenderer,
        radius: 25000,
        color: "#be123c",
        weight: 1.8,
        opacity: 0.92,
        fillColor: "#f43f5e",
        fillOpacity: 0.24,
        interactive: false
      }).addTo(simGroup)
    };

    simVortexMarker = window.L.marker(startLL, {
      pane: "simPane",
      interactive: false,
      icon: createCycloneIcon(item, true)
    }).addTo(simGroup);

    simLabelMarker = window.L.marker(startLL, {
      pane: "simPane",
      interactive: false,
      icon: window.L.divIcon({
        className: "cyc-ring-marker",
        iconSize: [148, 20],
        iconAnchor: [74, 10],
        html: `<span class="cyc-ring-label">—</span>`
      })
    }).addTo(simGroup);

    updateSimulationAtFraction(item, initialFrac);
    if (paused) return;

    const durationMs = Math.max(7000, item.track.length * 1400);
    let lastTs = null;

    function frame(ts) {
      if (!simVortexMarker || !simActiveItem) return;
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
    const item = cState.selected;
    if (!item || item.type !== "cyclone") return;
    if (simRafId) {
      stopSimulation();
    } else {
      startSimulation(item);
    }
  }

  // SST, Wind–Pressure, Storm Surge & CPA Simulator inside Detail Card
  function renderSimCalc(item) {
    const presetsEl = document.getElementById("cyc-sst-presets");
    if (presetsEl) {
      presetsEl.innerHTML = SST_PRESETS.map(
        (p) =>
          `<button type="button" class="cyc-sst-btn" data-sst="${p.sstC}" aria-pressed="${Math.abs(cState.simSstC - p.sstC) < 0.05}">${p.label}</button>`
      ).join("");
      presetsEl.querySelectorAll(".cyc-sst-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          cState.simSstC = Number(btn.dataset.sst);
          const sl = document.getElementById("cyc-sst-slider");
          if (sl) sl.value = String(cState.simSstC);
          renderSimCalc(item);
        });
      });
    }

    const pVal = document.getElementById("cyc-pres-val");
    const sVal = document.getElementById("cyc-sst-val");
    const spVal = document.getElementById("cyc-speed-val");
    if (pVal) pVal.textContent = `${cState.simPresHpa} hPa`;
    if (sVal) sVal.textContent = `${cState.simSstC.toFixed(1)} °C`;
    if (spVal) spVal.textContent = `${cState.simSpeedKmh} km/h`;

    const theoWindKt = windKtFromPressure(cState.simPresHpa, cState.simSpeedKmh);
    const theoWindKmh = Math.round(ktToKmh(theoWindKt));
    const { r34, r64 } = estimateWindRadiiKm(theoWindKt, item.lat);
    const surgeM = estimateStormSurgeM(cState.simPresHpa, theoWindKt, cState.simSpeedKmh);
    const mpiKt = mpiWindKtFromSst(cState.simSstC);
    const mpiCat = getCategoryMeta(classifyCyclone(mpiKt, mpiKt < 64));

    const physGrid = document.getElementById("cyc-physics-grid");
    if (physGrid) {
      physGrid.innerHTML = `
        <div class="cyc-physics-stat"><span>${escapeHtml(t("calc_vmax"))}</span><strong>${theoWindKmh} km/h (${theoWindKt} kt)</strong></div>
        <div class="cyc-physics-stat"><span>${escapeHtml(t("calc_radii"))}</span><strong>${r34} / ${r64 || "—"} km</strong></div>
        <div class="cyc-physics-stat"><span>${escapeHtml(t("calc_surge"))}</span><strong>~${surgeM.toFixed(2)} m</strong></div>
        <div class="cyc-physics-stat"><span>${escapeHtml(t("calc_mpi"))}</span><strong>${escapeHtml(mpiCat.short)} · ${mpiKt} kt</strong></div>`;
    }

    // Update static wind field live to reflect simulated pressure/wind when animation is idle
    if (!simRafId) {
      renderStaticWindField(item, theoWindKt);
    }

    // Clickable Island & Coastal Closest Point of Approach (CPA)
    const cpaList = document.getElementById("cyc-cpa-list");
    if (cpaList) {
      const nearest = computeNearestStationsCpa(item, cState.simSpeedKmh, cState.userLocation, 4);
      cpaList.innerHTML = `
        <div class="cyc-cpa-head">${escapeHtml(t("cpa_heading"))}</div>
        ${nearest
          .map(
            (st, idx) => `
          <button type="button" class="cyc-cpa-row${cState.activeCpaStationId === st.id ? " is-active" : ""}" data-cpa-idx="${idx}">
            <span>${st.isUser ? "📍 GPS" : escapeHtml(st.name)} · ${formatInt(Math.round(st.cpaDistKm))} km</span>
            <strong>${formatEtaHours(st.etaHours)}</strong>
          </button>`
          )
          .join("")}`;
      cpaList.querySelectorAll("[data-cpa-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const st = nearest[Number(btn.dataset.cpaIdx)];
          if (!st) return;
          if (cState.activeCpaStationId === st.id) clearCpaRay();
          else drawCpaRay(st);
          renderSimCalc(item);
        });
      });
    }
  }

  document.getElementById("cyc-pres-slider")?.addEventListener("input", (e) => {
    cState.simPresHpa = Number(e.target.value);
    if (cState.selected?.type === "cyclone") renderSimCalc(cState.selected);
  });
  document.getElementById("cyc-sst-slider")?.addEventListener("input", (e) => {
    cState.simSstC = Number(e.target.value);
    if (cState.selected?.type === "cyclone") renderSimCalc(cState.selected);
  });
  document.getElementById("cyc-speed-slider")?.addEventListener("input", (e) => {
    cState.simSpeedKmh = Number(e.target.value);
    if (cState.selected?.type === "cyclone") renderSimCalc(cState.selected);
  });
  document.getElementById("detail-sim-btn")?.addEventListener("click", toggleSimulation);

  // Unified Feature Detail Card (Cyclone or Synoptic Station)
  const detailCard = document.getElementById("detail-card");

  function renderDetail(item) {
    const prevSelId = cState.selected?.type === "cyclone" ? cState.selected.id : null;
    const prevWasStation = cState.selected?.type === "station";
    const prevWasBaro = cState.selected?.type === "baro";
    stopSimulation();
    clearCpaRay();
    cState.selected = item || null;
    const nextSelId = item?.type === "cyclone" ? item.id : null;

    syncSelectedMarkers(prevSelId, nextSelId);
    renderTracksLayer();
    renderStaticWindField(item);
    if (prevWasStation || item?.type === "station") renderStationsLayer();
    if (prevWasBaro || item?.type === "baro") renderSynopticLayer();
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
    const simBtn = document.getElementById("detail-sim-btn");
    const metaList = document.getElementById("detail-meta-list");
    const srcLink = document.getElementById("detail-source-link");
    const altLink = document.getElementById("detail-alt-link");

    if (simBox) simBox.hidden = true;
    if (srcLink) srcLink.hidden = true;
    if (altLink) altLink.hidden = true;

    if (item.type === "baro") {
      const isHigh = item.kind === "high";
      const letter = isHigh ? t("baro_high_letter") : t("baro_low_letter");
      const sign = item.anomalyHpa >= 0 ? "+" : "";
      if (badge) {
        badge.style.backgroundColor = isHigh ? "#1d4ed8" : "#be123c";
        badge.style.color = "#ffffff";
      }
      if (prefix) prefix.textContent = letter;
      if (val) val.textContent = String(item.pressureHpa);
      if (place) place.textContent = isHigh ? t("baro_high_title") : t("baro_low_title");
      if (rel) rel.textContent = t(`baro_zone_${item.zone || "north_atlantic"}`);
      if (statusPill) {
        statusPill.textContent = isHigh ? t("baro_pill_high") : t("baro_pill_low");
        statusPill.className = `status-pill ${isHigh ? "status-pill--info" : "cyc-cat-pill--CAT4"}`;
      }
      if (srcPill) {
        srcPill.hidden = false;
        srcPill.textContent = "Open-Meteo · MSL";
      }
      if (m1L) m1L.textContent = t("detail_metric_pressure");
      if (m1V) m1V.textContent = `${item.pressureExact} hPa`;
      if (m1S) m1S.textContent = `${sign}${item.anomalyHpa} hPa (${t("baro_anomaly_ref")})`;
      if (m2L) m2L.textContent = t("baro_metric_grad");
      if (m2V) m2V.textContent = `${item.gradientHpaPer500Km} hPa`;
      if (m2S) m2S.textContent = "/ 500 km";

      if (metaList) {
        const isSH = item.hemisphere === "SH" || (Number.isFinite(item.lat) && item.lat < 0);
        const circKey = isHigh
          ? isSH ? "baro_circ_high_sh" : "baro_circ_high_nh"
          : isSH ? "baro_circ_low_sh" : "baro_circ_low_nh";
        const rows = [
          [t("detail_coords"), formatCoords(item.lat, item.lon)],
          [t("baro_circ_label"), t(circKey)]
        ];
        const dipole = cState.synopticData?.dipole;
        if (dipole) {
          const dSign = dipole.deltaHpa >= 0 ? "+" : "";
          rows.push([
            t("dipole_label"),
            `${dipole.azoresHpa} / ${dipole.icelandHpa} hPa · ΔP ${dSign}${dipole.deltaHpa} hPa (${t(`dipole_${dipole.phase}`)})`
          ]);
        }
        metaList.innerHTML = rows
          .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
          .join("");
      }
      if (srcLink) {
        srcLink.hidden = false;
        srcLink.href = "https://www.ipma.pt/pt/otempo/prev.numerica/";
        srcLink.textContent = t("detail_link_source");
      }
      return;
    }

    if (item.type === "station") {
      const reading = cState.stationReadings[item.id] || item.reading;
      if (badge) {
        badge.style.backgroundColor = "#0284c7";
        badge.style.color = "#ffffff";
      }
      if (prefix) prefix.textContent = "STN";
      if (val) val.textContent = "◎";
      if (place) place.textContent = item.name;
      if (rel) rel.textContent = t(`region_${item.regionId || "portugal"}`);
      if (statusPill) {
        statusPill.textContent = t("layer_stations");
        statusPill.className = "status-pill status-pill--info";
      }
      if (srcPill) srcPill.hidden = true;
      if (m1L) m1L.textContent = reading ? t("detail_station_live_wind") : t("detail_coords");
      if (m1V) m1V.textContent = reading?.windKt != null ? `${Math.round(ktToKmh(reading.windKt))} km/h` : `${item.lat.toFixed(2)}°`;
      if (m1S) m1S.textContent = reading?.windKt != null ? `${reading.windKt} kt` : `${item.lon.toFixed(2)}°`;
      if (m2L) m2L.textContent = reading ? t("detail_station_live_pres") : t("detail_station_region");
      if (m2V) m2V.textContent = reading?.pressureHpa != null ? `${reading.pressureHpa} hPa` : item.id.toUpperCase();
      if (m2S) m2S.textContent = reading?.gustsKt != null ? `max ${Math.round(ktToKmh(reading.gustsKt))} km/h` : t(`region_${item.regionId || "portugal"}`);
      if (metaList) {
        metaList.innerHTML = [
          [t("detail_coords"), formatCoords(item.lat, item.lon)],
          [t("detail_station_region"), t(`region_${item.regionId || "portugal"}`)]
        ]
          .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
          .join("");
      }
      if (srcLink && item.url) {
        srcLink.hidden = false;
        srcLink.href = item.url;
        srcLink.textContent = t("detail_link_source");
      }
      return;
    }

    // Cyclone Feature
    const bg = getCatColor(item.category);
    const shortCat = CAT_SHORT_MAP[item.category] || item.category;
    const windKmh = Math.round(ktToKmh(item.maxWindKt));

    if (badge) {
      badge.style.backgroundColor = bg;
      badge.style.color = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
    }
    if (prefix) prefix.textContent = shortCat;
    if (val) val.textContent = `${item.maxWindKt}kt`;
    if (place) place.textContent = getStormName(item);
    if (rel) {
      rel.textContent =
        item.season || (item.time ? formatRelativeTime(item.time) : String(item.year || "—"));
    }
    if (statusPill) {
      statusPill.textContent = t(`cat_${item.category || "TS"}`);
      statusPill.className = `status-pill cyc-cat-pill--${item.category || "TS"}`;
    }
    if (srcPill) {
      srcPill.hidden = false;
      srcPill.textContent = item.sourceLabel || "IBTrACS";
    }
    if (m1L) m1L.textContent = t("detail_metric_wind");
    if (m1V) m1V.textContent = `${windKmh} km/h`;
    if (m1S) m1S.textContent = `${item.maxWindKt} kt`;
    if (m2L) m2L.textContent = t("detail_metric_pressure");
    if (m2V) m2V.textContent = `${item.minPressureHpa} hPa`;
    if (m2S) m2S.textContent = `${t("detail_metric_ace")}: ${item.ace ?? "—"}`;

    if (metaList) {
      const rows = [
        [t("detail_basin"), t(`basin_${item.basin || "NATL"}`)],
        [t("detail_coords"), formatCoords(item.lat, item.lon)],
        [t("detail_season"), item.season || String(item.year || "—")],
        [t("detail_track_nodes"), String(item.track?.length || 1)]
      ];
      const uLat = cState.userLocation?.lat;
      const uLon = cState.userLocation?.lng ?? cState.userLocation?.lon;
      if (Number.isFinite(uLat) && Number.isFinite(uLon)) {
        rows.push([t("detail_distance"), formatDistanceKm(haversineKm(uLat, uLon, item.lat, item.lon))]);
      }
      const notes = getStormNotes(item);
      if (notes) {
        rows.push([t("detail_notes"), notes]);
      }
      metaList.innerHTML = rows
        .map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`)
        .join("");
    }

    if (simBox) {
      simBox.hidden = false;
      const hasMultiTrack = Array.isArray(item.track) && item.track.length >= 2;
      if (simBtn) {
        simBtn.disabled = !hasMultiTrack;
        simBtn.textContent = hasMultiTrack ? t("sim_start") : t("sim_single_pt");
      }
      if (Number.isFinite(item.minPressureHpa)) {
        cState.simPresHpa = Math.max(870, Math.min(1010, Math.round(item.minPressureHpa)));
        const pSl = document.getElementById("cyc-pres-slider");
        if (pSl) pSl.value = String(cState.simPresHpa);
      }
      // Preselect a representative SST for the storm's basin (23 °C for Azores/Madeira, 28.5 °C tropical)
      cState.simSstC = item.basin === "MACARONESIA" ? 24.0 : 29.0;
      const sSl = document.getElementById("cyc-sst-slider");
      if (sSl) sSl.value = String(cState.simSstC);

      renderSparkline(item);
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
    if (cState.selected) flyToItem(cState.selected);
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

  // Exports (GeoJSON exports both storm tracks as LineStrings + center Points!)
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  document.getElementById("export-geojson-btn")?.addEventListener("click", () => {
    const features = [];
    for (const it of cState.filtered) {
      const props = {
        id: it.id,
        name: getStormName(it),
        basin: it.basin,
        year: it.year,
        season: it.season,
        category: it.category,
        maxWindKt: it.maxWindKt,
        maxWindKmh: Math.round(ktToKmh(it.maxWindKt)),
        minPressureHpa: it.minPressureHpa,
        ace: it.ace,
        source: it.sourceLabel
      };
      if (Array.isArray(it.track) && it.track.length >= 2) {
        features.push({
          type: "Feature",
          geometry: { type: "LineString", coordinates: it.track.map((p) => [p[1], p[0]]) },
          properties: { ...props, geometryRole: "track" }
        });
      }
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [it.lon, it.lat] },
        properties: { ...props, geometryRole: "center" }
      });
    }
    downloadFile(
      `cyclones-${cState.mode}.geojson`,
      JSON.stringify({ type: "FeatureCollection", features }, null, 2),
      "application/geo+json"
    );
  });

  document.getElementById("export-csv-btn")?.addEventListener("click", () => {
    const header = "id,name,basin,year,season,category,maxWindKt,maxWindKmh,minPressureHpa,ace,lat,lon,source\n";
    const rows = cState.filtered
      .map((it) =>
        [
          it.id,
          `"${String(getStormName(it)).replaceAll('"', '""')}"`,
          it.basin || "",
          it.year ?? "",
          `"${String(it.season || "").replaceAll('"', '""')}"`,
          it.category || "",
          it.maxWindKt ?? "",
          Math.round(ktToKmh(it.maxWindKt)),
          it.minPressureHpa ?? "",
          it.ace ?? "",
          it.lat,
          it.lon,
          `"${String(it.sourceLabel || "").replaceAll('"', '""')}"`
        ].join(",")
      )
      .join("\n");
    downloadFile(`cyclones-${cState.mode}.csv`, header + rows, "text/csv;charset=utf-8");
  });

  // Toolbar controls
  document.getElementById("zoom-in-btn")?.addEventListener("click", () => map.zoomIn());
  document.getElementById("zoom-out-btn")?.addEventListener("click", () => map.zoomOut());
  document.getElementById("reset-view-btn")?.addEventListener("click", () => map.setView(INITIAL_VIEW.center, initialZoom));
  document.getElementById("focus-macaronesia-btn")?.addEventListener("click", () => map.fitBounds(MACARONESIA_ATLANTIC_BOUNDS));
  document.getElementById("focus-macaronesia-hist-btn")?.addEventListener("click", () => map.fitBounds(MACARONESIA_ATLANTIC_BOUNDS));
  document.getElementById("tier-select-all")?.addEventListener("click", () => {
    cState.activeTiers = new Set(CYCLONE_FILTER_TIERS.map((x) => x.id));
    renderTierChips();
    applyFilters();
  });
  document.getElementById("tier-select-major")?.addEventListener("click", () => {
    cState.activeTiers = new Set(["MAJOR_45", "MAJOR_3"]);
    renderTierChips();
    applyFilters();
  });

  document.getElementById("share-view-btn")?.addEventListener("click", () => {
    const c = map.getCenter();
    const url = `${window.location.origin}${window.location.pathname}#lat=${c.lat.toFixed(3)}&lng=${c.lng.toFixed(3)}&z=${map.getZoom()}&mode=${cState.mode}`;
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
  const searchInput = document.getElementById("cyc-list-search");
  const searchClear = document.getElementById("cyc-list-search-clear");
  searchInput?.addEventListener("input", () => {
    cState.listSearch = searchInput.value;
    if (searchClear) searchClear.hidden = !cState.listSearch;
    applyFilters();
  });
  searchClear?.addEventListener("click", () => {
    if (searchInput) searchInput.value = "";
    cState.listSearch = "";
    searchClear.hidden = true;
    applyFilters();
  });
  document.querySelectorAll("#cyc-list-sort .sort-pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      cState.listSort = btn.dataset.sort;
      document.querySelectorAll("#cyc-list-sort .sort-pill-btn").forEach((b) =>
        b.setAttribute("aria-pressed", String(b === btn))
      );
      const hint = document.getElementById("cyc-list-gps-hint");
      if (hint) hint.hidden = cState.listSort !== "distance" || !!cState.userLocation;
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
    const isHist = cState.mode === "historical";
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
        selector: isHist ? "#cyc-basin-group" : "#cyc-tier-grid",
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
      try { window.localStorage.setItem(`cyclones-tutorial-done-v1-${cState.mode}`, "1"); } catch { /* ignore */ }
    }
  }

  function maybeAutoStartTutorial(mode) {
    try { if (window.localStorage.getItem(`cyclones-tutorial-done-v1-${mode}`) === "1") return; } catch { /* ignore */ }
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
    else if (cState.selected) renderDetail(null);
    else if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") sheetController.close();
    else if (document.body.classList.contains("eq-expanded")) setExpanded(false);
  });

  function updateFeedStatusLabel() {
    const el = document.getElementById("feed-status-text");
    if (!el || !lastFeedStats) return;
    if (cState.mode === "live") {
      el.textContent = t("feed_status_live", {
        count: formatInt(cState.items.length),
        eonet: lastFeedStats.eonetCount || 0,
        nhc: lastFeedStats.nhcCount || 0,
        atl: lastFeedStats.atlanticCount || 0
      });
    } else {
      el.textContent = t("feed_status_hist", {
        count: formatInt(cState.items.length),
        ibtracs: lastFeedStats.ibtracsCount || 0,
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
        ensureSynoptic({ force: !silent });
        const res = await fetchLiveCyclones();
        cState.items = res.items;
        cState.stationReadings = res.stationReadings || {};
        lastLiveItems = res.items;
        lastFeedStats = res.stats;
        renderSourceButtons();
        renderTierChips();
        renderStationsLayer();
        updateFeedStatusLabel();
        alertsController?.syncLiveItems(res.items, liveObsMode);
        if (res.partialWarning && !silent) showToast(t("toast_error"), "warn", 3200);
        else if (!silent) {
          showToast(
            res.items.length ? t("toast_loaded", { count: res.items.length }) : t("toast_quiet_basin"),
            res.items.length ? "success" : "info",
            2600
          );
        }
      } else {
        const res = await fetchHistoricalCyclones();
        cState.items = res.items;
        lastFeedStats = res.stats;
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
    cState.mode = next;
    modeLiveBtn?.setAttribute("aria-pressed", String(next === "live"));
    modeHistBtn?.setAttribute("aria-pressed", String(next === "historical"));
    if (liveWrap) liveWrap.hidden = next !== "live";
    if (histWrap) histWrap.hidden = next !== "historical";
    if (liveBtn) liveBtn.hidden = next === "historical";
    if (next === "historical" && liveObsMode) setLiveObsMode(false);
    if (brandSub) brandSub.textContent = t(next === "live" ? "brand_sub_live" : "brand_sub_hist");
    renderSynopticLayer();
    renderOverlays();
  }

  function activateMode(mode, silent = false) {
    const next = mode === "historical" ? "historical" : "live";
    syncModeUI(next);
    if (entryOverlay) entryOverlay.hidden = true;
    loadModeData(next, silent);
    maybeAutoStartTutorial(next);
  }

  alertsController = initCycloneAlerts({
    map,
    getLiveItems: () => (cState.mode === "live" ? cState.items : lastLiveItems),
    onOpenAlertEvent: (payload) => {
      if (entryOverlay) entryOverlay.hidden = true;
      if (cState.mode !== "live") activateMode("live", true);
      const sel = { ...payload, type: "cyclone" };
      renderDetail(sel);
      flyToItem(sel);
    },
    onRequestLiveRefresh: () => loadModeData("live", true, { preserveSelection: true })
  });

  modeLiveBtn?.addEventListener("click", () => { if (cState.mode !== "live") activateMode("live"); });
  modeHistBtn?.addEventListener("click", () => { if (cState.mode !== "historical") activateMode("historical"); });
  document.getElementById("entry-choose-live")?.addEventListener("click", () => activateMode("live", true));
  document.getElementById("entry-choose-hist")?.addEventListener("click", () => {
    activateMode("historical", true);
    if (window.innerWidth >= 768) {
      sheetController.setActiveTab("list");
      sheetController.open("full");
    }
  });
  document.getElementById("refresh-feed-btn")?.addEventListener("click", () => loadModeData(cState.mode));

  renderBasemaps();
  renderOverlays();
  renderSourceButtons();
  renderTierChips();
  renderHistControls();
  renderLegend();
  renderCorridorsLayer();
  renderStationsLayer();

  subscribeLang(() => {
    renderBasemaps();
    renderOverlays();
    renderSourceButtons();
    renderTierChips();
    renderHistControls();
    renderCorridorsLayer();
    renderSynopticLayer();
    renderStationsLayer();
    renderTracksLayer();
    renderMarkers();
    renderList();
    renderLegend();
    updateFeedStatusLabel();
    syncThemeButton(cState.uiTheme);
    const attrToggle = document.querySelector("#eq-stage .leaflet-control-attribution .attr-toggle");
    if (attrToggle) attrToggle.textContent = t("map_credits");
    if (brandSub) brandSub.textContent = t(cState.mode === "live" ? "brand_sub_live" : "brand_sub_hist");
    if (mModal?.classList.contains("is-open") && mBody) mBody.innerHTML = t("method_body");
    if (cState.selected) renderDetail(cState.selected);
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
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
