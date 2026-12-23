/**
 * Entry point for the Global Volcanic Atlas (volcanoes.html).
 * Strict 1:1 visual, cartographic, and UX parity with earthquakes.html:
 * - Same 6-basemap gallery (.basemap-card + .basemap-thumb + referenceUrl + .basemap-dark)
 * - Interactive PB2002 tectonic plates & GEM active faults (`./data/earthquakes/placas.geojson` & `falhas.geojson`)
 *   with hover/click selection, color swatches, plate dropdown, fault catalog/regime filters & spatial filter
 * - Live Observatory 60s auto-refresh + ticker, 24h seismic correlation, and spotlight tutorial
 */

import { initVolcanoAlerts } from "./alerts.js";
import {
  ALERT_TIERS,
  BASEMAPS,
  INITIAL_VIEW,
  MACARONESIA_BOUNDS,
  MORPHOLOGY_TYPES,
  VEI_SCALE
} from "./config.js";
import { fetchHistoricalCatalog, fetchLiveVolcanoes } from "./feeds.js";
import { initVolcanoI18n, subscribeLang, t, translateCountry } from "./i18n.js";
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

const ALERT_COLOR_MAP = Object.fromEntries(ALERT_TIERS.map((a) => [a.id, a.color]));
const ALERT_RANK_MAP = Object.fromEntries(ALERT_TIERS.map((a) => [a.id, a.rank]));
const LIVE_SOURCE_KEYS = ["usgs", "eonet", "macaronesia"];
const HIST_SOURCE_KEYS = ["all", "gvp", "eonet"];
const SETTING_KEYS = ["all", "subduction", "rift", "hotspot"];
const LIST_PAGE_SIZE = 80;
const THEME_STORAGE_KEY = "site-theme";
const MOON_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const SUN_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;

const vState = {
  mode: "live", // "live" | "historical"
  uiTheme: "light",
  basemap: "light",
  userPickedBasemap: false,
  items: [],
  filtered: [],
  selected: null, // null | { type: "volcano" | "plate" | "fault", id, ... }
  activeSources: new Set(LIVE_SOURCE_KEYS),
  activeAlerts: new Set(["RED", "ORANGE", "YELLOW", "GREEN"]),
  histSource: "all",
  histSetting: "all",
  histType: "all",
  histMinVei: 0,
  listSort: "alert", // "alert" | "vei" | "distance"
  listSearch: "",
  userLocation: eqState.userLocation || null,
  overlays: {
    volcanoes: { visible: true, opacity: 0.95 },
    plates: { visible: true, opacity: 0.85, loaded: false, loading: false },
    faults: { visible: false, opacity: 0.85, loaded: false, loading: false },
    quakes24h: { visible: false, opacity: 0.8 }
  },
  layerColors: {
    plates: null,
    faults: null
  },
  faultFilters: {
    catalog: "all",
    regime: "all"
  },
  spatialFilter: null, // null | { type: "plate" | "fault", id, label, features?, coords?, radiusKm? }
  quakes24h: []
};

function createVolcanoIcon(item, isSelected) {
  const color = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";
  const isPulsing =
    vState.mode === "live" && (item.colorCode === "RED" || item.colorCode === "ORANGE");
  const size = isSelected
    ? 26
    : item.colorCode === "RED"
      ? 22
      : item.colorCode === "ORANGE"
        ? 19
        : 16;
  const op = vState.overlays.volcanoes.opacity;
  const pulseHtml = isPulsing
    ? `<span class="volc-pulse-ring" style="border-color:${color}"></span>`
    : "";

  return window.L.divIcon({
    className: `volc-marker-wrap${isSelected ? " is-selected" : ""}`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;opacity:${op};">
        ${pulseHtml}
        <svg class="volc-marker-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
          <polygon points="12,3 22,20 2,20" fill="${color}" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
        </svg>
      </div>
    `
  });
}

function bootstrap() {
  if (!window.L) return;
  initVolcanoI18n();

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
    preferCanvas: true,
    maxBounds: [
      [-85, -540],
      [85, 540]
    ],
    maxBoundsViscosity: 0.75,
    tapTolerance: 18
  });

  // Collapsible bottom-left attribution matching earthquakes.html
  const attrCtrl = window.L.control
    .attribution({
      position: "bottomleft",
      prefix:
        `<span class="attr-toggle">${escapeHtml(t("map_credits"))}</span>` +
        '<span class="attr-extra"> · <a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>' +
        ' · <a href="https://volcanoes.usgs.gov/" target="_blank" rel="noopener noreferrer">USGS HANS</a>' +
        ' · <a href="https://eonet.gsfc.nasa.gov/" target="_blank" rel="noopener noreferrer">NASA EONET</a>' +
        ' · <a href="https://volcano.si.edu/" target="_blank" rel="noopener noreferrer">Smithsonian GVP</a>' +
        ' · <a href="https://www.ipma.pt/pt/geofisica/sismicidade/" target="_blank" rel="noopener noreferrer">IPMA</a>' +
        ' · <a href="https://www.seismicportal.eu/" target="_blank" rel="noopener noreferrer">EMSC (CC BY 4.0)</a>' +
        ' · <a href="https://www.geonet.org.nz/" target="_blank" rel="noopener noreferrer">GeoNet</a>' +
        ' · <a href="https://github.com/GEMScienceTools/gem-global-active-faults" target="_blank" rel="noopener noreferrer">GEM Faults</a></span>'
    })
    .addTo(map);

  const attrEl = attrCtrl.getContainer();
  if (attrEl) {
    attrEl.setAttribute("role", "button");
    attrEl.setAttribute("aria-expanded", "false");
    attrEl.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      const expanded = attrEl.classList.toggle("is-expanded");
      attrEl.setAttribute("aria-expanded", String(expanded));
    });
  }

  // Mount metric scale bar into #scale-slot inside Cartographic HUD
  const scaleCtrl = window.L.control.scale({
    metric: true,
    imperial: false,
    maxWidth: 110,
    position: "bottomleft"
  });
  scaleCtrl.addTo(map);
  const scaleSlot = document.getElementById("scale-slot");
  if (scaleSlot && scaleCtrl.getContainer()) {
    scaleSlot.appendChild(scaleCtrl.getContainer());
  }

  // Z-order panes matching earthquakes
  for (const [name, z] of [
    ["faultsPane", 415],
    ["platesPane", 425],
    ["quakesPane", 440],
    ["volcanoesPane", 455]
  ]) {
    const p = map.createPane(name);
    p.style.zIndex = String(z);
  }

  const platesRenderer = window.L.svg({ pane: "platesPane", padding: 0.5 });
  const faultsRenderer = window.L.canvas({ pane: "faultsPane", padding: 0.5, tolerance: 12 });

  // Basemap manager (exact 6 Esri/OpenTopoMap/OSM basemaps + reference labels)
  const tileLayers = {};
  let currentTileLayer = null;

  function getOrCreateBasemap(id) {
    if (!tileLayers[id]) {
      const cfg = BASEMAPS[id] || BASEMAPS.light;
      const base = window.L.tileLayer(cfg.url, cfg.options);
      if (cfg.referenceUrl) {
        const ref = window.L.tileLayer(cfg.referenceUrl, {
          ...cfg.options,
          attribution: "",
          opacity: 0.85
        });
        tileLayers[id] = window.L.layerGroup([base, ref]);
      } else {
        tileLayers[id] = base;
      }
    }
    return tileLayers[id];
  }

  const platesGroup = window.L.layerGroup().addTo(map);
  const faultsGroup = window.L.layerGroup();
  const quakesGroup = window.L.layerGroup();
  const volcanoGroup = window.L.layerGroup().addTo(map);

  const plateGroupsByName = new Map();
  const faultLayersById = new Map();
  const faultCatalogs = new Set();
  let hoveredPlateName = null;
  let hoveredFaultId = null;

  function getPlateStyle(plateName) {
    const op = vState.overlays.plates.opacity;
    const isSelected = vState.selected?.type === "plate" && vState.selected.id === plateName;
    const isHovered = plateName && plateName === hoveredPlateName;
    if (isSelected) {
      return { color: "#1dd5e2", weight: 3.8, opacity: 1, dashArray: null, fillOpacity: 0 };
    }
    if (isHovered) {
      return {
        color: getEffectivePlateColor(vState.basemap, vState.layerColors.plates),
        weight: 3.0,
        opacity: 1,
        dashArray: "8 4",
        fillOpacity: 0
      };
    }
    return {
      color: getEffectivePlateColor(vState.basemap, vState.layerColors.plates),
      weight: 1.7,
      dashArray: "6 5",
      opacity: op * 0.86,
      fillOpacity: 0
    };
  }

  function getFaultStyle(faultId) {
    const op = vState.overlays.faults.opacity;
    const isSelected = vState.selected?.type === "fault" && vState.selected.id === faultId;
    const isHovered = faultId && faultId === hoveredFaultId;
    if (isSelected) return { color: "#1dd5e2", weight: 4.5, opacity: 1 };
    if (isHovered) {
      return {
        color: getEffectiveFaultColor(vState.basemap, vState.layerColors.faults),
        weight: 3.2,
        opacity: 1
      };
    }
    return {
      color: getEffectiveFaultColor(vState.basemap, vState.layerColors.faults),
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
    if (fromUser) vState.userPickedBasemap = true;
    if (currentTileLayer && map.hasLayer(currentTileLayer)) {
      map.removeLayer(currentTileLayer);
    }
    currentTileLayer = getOrCreateBasemap(id);
    currentTileLayer.addTo(map);
    vState.basemap = id;

    const isDarkBm = BASEMAPS[id]?.theme === "dark";
    map.getContainer().classList.toggle("basemap-dark", isDarkBm);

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
    vState.uiTheme = next;
    if (root.dataset.theme !== next) root.dataset.theme = next;
    syncThemeButton(next);
    if (persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
    }
    if (syncMap && (!vState.userPickedBasemap || vState.basemap === "light" || vState.basemap === "dark")) {
      setBasemap(next === "dark" ? "dark" : "light");
    }
  }

  stageThemeBtn?.addEventListener("click", () => {
    applyTheme(vState.uiTheme === "dark" ? "light" : "dark", { persist: true });
  });

  if (typeof MutationObserver === "function") {
    const mo = new MutationObserver(() => {
      const current = root.dataset.theme === "dark" ? "dark" : "light";
      if (current !== vState.uiTheme) applyTheme(current, { persist: false });
    });
    mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  }

  const initTheme = detectTheme();
  vState.uiTheme = initTheme;
  syncThemeButton(initTheme);
  setBasemap(initTheme === "dark" ? "dark" : "light");

  // Interactive Tectonic Plates (PB2002: ./data/earthquakes/placas.geojson)
  function selectPlateByName(plateName) {
    const entry = plateGroupsByName.get(plateName);
    if (!entry) return;
    const areaKm2 = entry.features.reduce(
      (sum, f) => sum + computeGeometryAreaKm2(f.geometry),
      0
    );
    const bounds = window.L.featureGroup(entry.layers).getBounds();
    renderDetail({
      type: "plate",
      id: plateName,
      features: entry.features,
      bounds,
      areaKm2
    });
  }

  function extractBoundaryLatLngs(geometry) {
    if (!geometry) return [];
    const lines = [];
    const convertRing = (ring) =>
      ring
        .filter((pt) => Array.isArray(pt) && pt.length >= 2)
        .map(([lng, lat]) => [lat, lng]);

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
    if (vState.overlays.plates.loaded || vState.overlays.plates.loading) return;
    vState.overlays.plates.loading = true;
    renderOverlays();
    try {
      const res = await fetch(DATA_URLS.plates);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const geojson = await res.json();
      platesGroup.clearLayers();
      plateGroupsByName.clear();

      for (const feature of geojson.features || []) {
        const plateName =
          feature.properties?.PLATE || `Placa ${feature.properties?.FID || ""}`;
        const rings = extractBoundaryLatLngs(feature.geometry);
        if (!rings.length) continue;

        if (!plateGroupsByName.has(plateName)) {
          plateGroupsByName.set(plateName, { features: [], layers: [] });
        }
        const entry = plateGroupsByName.get(plateName);
        entry.features.push(feature);

        // Render boundaries as interactive polylines (no polygon interior fill/capture)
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
          window.L.DomEvent.stopPropagation(e);
          selectPlateByName(plateName);
        });

        polyline.addTo(platesGroup);
        entry.layers.push(polyline);
      }

      vState.overlays.plates.loaded = true;
    } catch (err) {
      console.error("Plates fetch error:", err);
    } finally {
      vState.overlays.plates.loading = false;
      renderOverlays();
    }
  }

  // Interactive Geological Faults (GEM: ./data/earthquakes/falhas.geojson)
  let faultsGeoJson = null;

  function renderFaultsLayer() {
    if (!faultsGeoJson) return;
    faultsGroup.clearLayers();
    faultLayersById.clear();

    const catFilter = vState.faultFilters.catalog;
    const regFilter = vState.faultFilters.regime;

    const filteredFeatures = (faultsGeoJson.features || []).filter((f) => {
      const p = f.properties || {};
      if (catFilter !== "all" && String(p.catalog_na || "").trim() !== catFilter) {
        return false;
      }
      if (regFilter !== "all" && getFaultRegimeGroup(p.slip_type) !== regFilter) {
        return false;
      }
      return true;
    });

    window.L.geoJSON(
      { type: "FeatureCollection", features: filteredFeatures },
      {
        pane: "faultsPane",
        renderer: faultsRenderer,
        style: (feat) => {
          const fid = String(
            feat?.properties?.catalog_id || feat?.properties?.name || Math.random()
          );
          return getFaultStyle(fid);
        },
        onEachFeature: (feat, lyr) => {
          const p = feat.properties || {};
          const fid = String(p.catalog_id || p.name || Math.random());
          const faultName = String(p.name || "").trim() || fid;
          faultLayersById.set(fid, lyr);

          lyr.bindTooltip(escapeHtml(faultName), {
            sticky: true,
            className: "geo-tooltip"
          });
          lyr.on("mouseover", () => {
            hoveredFaultId = fid;
            restyleVectorLayers();
          });
          lyr.on("mouseout", () => {
            if (hoveredFaultId === fid) hoveredFaultId = null;
            restyleVectorLayers();
          });
          lyr.on("click", (e) => {
            window.L.DomEvent.stopPropagation(e);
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
    if (vState.overlays.faults.loaded || vState.overlays.faults.loading) return;
    vState.overlays.faults.loading = true;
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
      vState.overlays.faults.loaded = true;
    } catch (err) {
      console.error("Faults fetch error:", err);
    } finally {
      vState.overlays.faults.loading = false;
      renderOverlays();
    }
  }

  // 24h Seismic Correlation Overlay
  let quakesLoaded = false;

  function renderQuakes24hLayer() {
    quakesGroup.clearLayers();
    const op = vState.overlays.quakes24h.opacity;
    for (const f of vState.quakes24h) {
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
        .bindTooltip(`M ${mag.toFixed(1)} · ${Math.round(depth ?? 10)} km`)
        .addTo(quakesGroup);
    }
  }

  async function ensureQuakes24h() {
    if (quakesLoaded) return;
    quakesLoaded = true;
    try {
      const res = await fetchUnifiedSeismicFeed({ feedKey: "day" });
      vState.quakes24h = Array.isArray(res?.geojson?.features) ? res.geojson.features : [];
      renderQuakes24hLayer();
      if (vState.selected?.type === "volcano") renderDetail(vState.selected);
    } catch {
      /* ignore */
    }
  }

  ensurePlates();
  ensureQuakes24h();

  const sheetController = initSheetController({
    onSnapChange: () => {
      window.setTimeout(() => map.invalidateSize({ pan: false }), 240);
    }
  });

  // ResizeObserver for #eq-stage
  const stageEl = document.getElementById("eq-stage");
  if (typeof ResizeObserver === "function" && stageEl) {
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    ro.observe(stageEl);
  }

  // Geolocation button & live GPS sharing with Lista tab
  const locateBtn = document.getElementById("locate-me-button");
  const geoController = locateBtn ? initGeolocation(map, locateBtn) : null;

  document.getElementById("count-pill-btn")?.addEventListener("click", () => {
    sheetController.setActiveTab("list");
    sheetController.open(window.innerWidth < 768 ? "half" : "full");
  });

  // Basemap Gallery UI (exact .basemap-card + .basemap-thumb design)
  function renderBasemaps() {
    const basemapGrid = document.getElementById("basemap-grid");
    if (!basemapGrid) return;
    basemapGrid.innerHTML = "";
    for (const bm of Object.values(BASEMAPS)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "basemap-card";
      btn.setAttribute("aria-pressed", String(vState.basemap === bm.id));

      const thumb = document.createElement("span");
      thumb.className = `basemap-thumb ${bm.thumbClass}`;
      thumb.setAttribute("aria-hidden", "true");

      const name = document.createElement("span");
      name.className = "basemap-name";
      name.textContent = t(`basemap_${bm.id}`);

      btn.append(thumb, name);
      btn.addEventListener("click", () => setBasemap(bm.id, { fromUser: true }));
      basemapGrid.appendChild(btn);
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

  // Thematic Overlays UI (exact .layer-item + swatches + plate dropdown + fault filters)
  function renderOverlays() {
    const overlayList = document.getElementById("overlay-list");
    if (!overlayList) return;
    overlayList.innerHTML = "";

    for (const key of ["volcanoes", "quakes24h", "plates", "faults"]) {
      const cfg = vState.overlays[key];
      const layerName = t(`layer_${key}`);

      const item = document.createElement("div");
      item.className = "layer-item";

      const head = document.createElement("div");
      head.className = "layer-item-head";

      const labelGroup = document.createElement("label");
      labelGroup.className = "layer-label-group";
      const inputId = `volc-overlay-${key}`;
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
        if (key === "volcanoes") renderMarkers();
        if (key === "plates") {
          if (cfg.visible) {
            ensurePlates();
            platesGroup.addTo(map);
          } else map.removeLayer(platesGroup);
        }
        if (key === "faults") {
          if (cfg.visible) {
            ensureFaults();
            faultsGroup.addTo(map);
          } else map.removeLayer(faultsGroup);
        }
        if (key === "quakes24h") {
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
          if (key === "volcanoes") renderMarkers();
          if (key === "plates" || key === "faults") restyleVectorLayers();
          if (key === "quakes24h") renderQuakes24hLayer();
        });

        row.append(lbl, range, valEl);
        item.appendChild(row);

        if (key === "plates") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.plates,
              currentCustom: vState.layerColors.plates,
              effectiveColor: getEffectivePlateColor(vState.basemap, vState.layerColors.plates),
              ariaLabel: layerName,
              onPick: (hex) => {
                vState.layerColors.plates = hex;
                restyleVectorLayers();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                vState.layerColors.plates = null;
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
            const activePlateId = vState.selected?.type === "plate" ? vState.selected.id : "";
            for (const opt of sortedPlates) {
              const o = document.createElement("option");
              o.value = opt.id;
              o.textContent = opt.label;
              if (opt.id === activePlateId) o.selected = true;
              plateSel.appendChild(o);
            }
            plateSel.addEventListener("change", (e) => {
              if (e.target.value) selectPlateByName(e.target.value);
            });
            plateRow.appendChild(plateSel);
            item.appendChild(plateRow);
          }
        } else if (key === "faults") {
          item.appendChild(
            buildLineColorControl({
              swatches: LAYER_SWATCHES.faults,
              currentCustom: vState.layerColors.faults,
              effectiveColor: getEffectiveFaultColor(vState.basemap, vState.layerColors.faults),
              ariaLabel: layerName,
              onPick: (hex) => {
                vState.layerColors.faults = hex;
                restyleVectorLayers();
                renderOverlays();
                renderLegend();
              },
              onReset: () => {
                vState.layerColors.faults = null;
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
              if (vState.faultFilters.catalog === c) o.selected = true;
              catSel.appendChild(o);
            }
            catSel.addEventListener("change", (e) => {
              vState.faultFilters.catalog = e.target.value;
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
              if (vState.faultFilters.regime === r.id) o.selected = true;
              regSel.appendChild(o);
            }
            regSel.addEventListener("change", (e) => {
              vState.faultFilters.regime = e.target.value;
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

  // Cartographic Legend UI
  function renderLegend() {
    const container = document.getElementById("carto-legend-container");
    if (!container) return;
    const bm = BASEMAPS[vState.basemap] || BASEMAPS.light;
    const bmLabel = t(`basemap_${bm.id}`);
    const palette = getActivePalette(vState.basemap);
    const plateCol = getEffectivePlateColor(vState.basemap, vState.layerColors.plates);
    const faultCol = getEffectiveFaultColor(vState.basemap, vState.layerColors.faults);

    const alertRows = ALERT_TIERS.map(
      (tier) => `
        <div class="legend-depth-row">
          <span class="volc-swatch volc-swatch--tri" style="background:${tier.color}" aria-hidden="true"></span>
          <span>${escapeHtml(t(`alert_${tier.id}`))}</span>
        </div>`
    ).join("");

    const veiGradient = VEI_SCALE.map(
      (v, idx) => `${v.color} ${Math.round((idx / (VEI_SCALE.length - 1)) * 100)}%`
    ).join(", ");

    const veiRows = VEI_SCALE.map(
      (row) => `
        <div class="legend-depth-row">
          <span class="volc-swatch" style="background:${row.color}" aria-hidden="true"></span>
          <strong class="mono volc-vei-label">${escapeHtml(row.label)}</strong>
          <span>${escapeHtml(t(row.descKey))}</span>
        </div>`
    ).join("");

    container.innerHTML = `
      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_alert_title"))}</h3>
          <span class="legend-context-badge">${escapeHtml(bmLabel)}</span>
        </div>
        <div class="legend-depth-list">${alertRows}</div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_vei_title"))}</h3>
          <span class="legend-context-badge">0 – 8</span>
        </div>
        <div>
          <div class="legend-ramp-bar" style="background:linear-gradient(90deg, ${veiGradient})" aria-hidden="true"></div>
          <div class="legend-ramp-ticks">
            <span>0</span><span>2</span><span>4</span><span>6</span><span>8</span>
          </div>
        </div>
        <div class="legend-depth-list" style="margin-top:8px;">${veiRows}</div>
      </div>

      <div class="legend-card">
        <div class="legend-head-row">
          <h3 class="legend-subtitle">${escapeHtml(t("legend_tectonic_title"))}</h3>
        </div>
        <div class="legend-line-list">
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

  // Detail card refs & Volcanic Plume Simulation
  const detailCard = document.getElementById("detail-card");
  const detailClose = document.getElementById("detail-close-btn");
  const detailBadge = document.getElementById("detail-mag-badge");
  const detailPrefix = document.getElementById("detail-mag-prefix");
  const detailVal = document.getElementById("detail-mag-value");
  const detailPlace = document.getElementById("detail-place");
  const detailTime = document.getElementById("detail-time-rel");
  const detailAlertPill = document.getElementById("detail-status-pill");
  const detailSourcePill = document.getElementById("detail-source-pill");
  const detailM1Label = document.getElementById("detail-metric1-label");
  const detailM1Val = document.getElementById("detail-metric1-val");
  const detailM1Sub = document.getElementById("detail-metric1-sub");
  const detailM2Label = document.getElementById("detail-metric2-label");
  const detailM2Val = document.getElementById("detail-metric2-val");
  const detailM2Sub = document.getElementById("detail-metric2-sub");
  const detailPlumeBox = document.getElementById("detail-plume-box");
  const detailPlumeBadge = document.getElementById("detail-plume-badge");
  const detailPlumeBtn = document.getElementById("detail-plume-btn");
  const detailPlumeClock = document.getElementById("detail-plume-clock");
  const detailMetaList = document.getElementById("detail-meta-list");
  const detailRecenter = document.getElementById("detail-recenter-btn");
  const detailSpatialBtn = document.getElementById("detail-spatial-filter-btn");
  const detailNoticeLink = document.getElementById("detail-source-link");
  const detailGvpLink = document.getElementById("detail-alt-link");
  const detailMethodBtn = document.getElementById("detail-methodology-btn");

  const plumeGroup = window.L.layerGroup().addTo(map);
  let plumeTimer = null;

  function stopPlumeSimulation() {
    if (plumeTimer) {
      clearInterval(plumeTimer);
      plumeTimer = null;
    }
    plumeGroup.clearLayers();
    if (detailPlumeBtn) {
      detailPlumeBtn.dataset.simulating = "false";
      detailPlumeBtn.classList.remove("is-active");
      detailPlumeBtn.textContent = t("plume_sim_start");
    }
    if (detailPlumeClock) detailPlumeClock.textContent = "";
  }

  function startPlumeSimulation(item) {
    stopPlumeSimulation();
    if (!item || item.lat == null) return;
    const vei = Math.max(1, Number(item.maxVei ?? (item.colorCode === "RED" ? 4 : 3)));
    const colHeightKm = Math.round((2.0 * Math.pow(vei, 0.75) + 3) * 10) / 10;
    const maxRadiusKm = Math.min(1800, 25 * Math.pow(2.05, vei - 1));
    const hasShockwave = vei >= 5;
    let mins = 0;

    if (detailPlumeBtn) {
      detailPlumeBtn.dataset.simulating = "true";
      detailPlumeBtn.classList.add("is-active");
      detailPlumeBtn.textContent = t("plume_sim_stop");
    }

    const tick = () => {
      mins = (mins + 15) % 480;
      const frac = Math.min(1, mins / 360);
      const rKm = Math.max(8, maxRadiusKm * frac);
      plumeGroup.clearLayers();

      // Inner proximal tephra / pyroclastic zone
      window.L.circle([item.lat, item.lon], {
        radius: Math.max(5000, rKm * 0.25 * 1000),
        color: "#dc2626",
        weight: 1.5,
        fillColor: "#ea580c",
        fillOpacity: 0.22,
        interactive: false
      }).addTo(plumeGroup);

      // Expanding umbrella ash cloud
      window.L.circle([item.lat, item.lon], {
        radius: rKm * 1000,
        color: "#ea580c",
        weight: 2,
        dashArray: "6 4",
        fillColor: "#f59e0b",
        fillOpacity: 0.12,
        interactive: false
      }).addTo(plumeGroup);

      // Atmospheric Lamb/pressure shockwave for paroxysmal VEI >= 5
      if (hasShockwave) {
        const waveKm = Math.min(4000, (1100 * mins) / 60);
        window.L.circle([item.lat, item.lon], {
          radius: waveKm * 1000,
          color: "#0284c7",
          weight: 1.4,
          dashArray: "3 5",
          fillOpacity: 0,
          interactive: false
        }).addTo(plumeGroup);
      }

      if (detailPlumeClock) {
        const hh = String(Math.floor(mins / 60)).padStart(2, "0");
        const mm = String(mins % 60).padStart(2, "0");
        detailPlumeClock.textContent = `T+${hh}:${mm} · ~${formatInt(Math.round(rKm))} km`;
      }
    };

    tick();
    plumeTimer = setInterval(tick, 450);
  }

  function addMetaRow(label, value) {
    const li = document.createElement("li");
    const s = document.createElement("span");
    s.textContent = label;
    const st = document.createElement("strong");
    st.className = "mono";
    st.textContent = value;
    li.append(s, st);
    detailMetaList.appendChild(li);
  }

  function renderDetail(item) {
    vState.selected = item || null;
    stopPlumeSimulation();
    restyleVectorLayers();
    renderMarkers();
    renderVolcanoList();

    if (!item) {
      if (detailPlumeBox) detailPlumeBox.hidden = true;
      detailCard?.classList.remove("is-open");
      detailCard?.setAttribute("aria-hidden", "true");
      document.body.classList.remove("detail-open");
      return;
    }

    if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }

    if (item.type === "plate") {
      const pCol = getEffectivePlateColor(vState.basemap, vState.layerColors.plates);
      if (detailBadge) {
        detailBadge.style.backgroundColor = pCol;
        detailBadge.style.color = "#ffffff";
      }
      if (detailPrefix) detailPrefix.textContent = "PB2002";
      if (detailVal) detailVal.textContent = "◈";
      if (detailPlace) detailPlace.textContent = translatePlateName(item.id);
      if (detailTime) detailTime.textContent = item.id;

      const volcsOnPlate = vState.items.filter((v) =>
        item.features.some((pf) => pointInGeoJsonPolygon(v.lon, v.lat, pf.geometry))
      ).length;

      if (detailAlertPill) {
        detailAlertPill.className = "status-pill status-pill--info";
        detailAlertPill.textContent = `${t("detail_plate_volcs")}: ${formatInt(volcsOnPlate)}`;
      }
      if (detailSourcePill) detailSourcePill.hidden = true;
      if (detailM1Label) detailM1Label.textContent = t("detail_plate_area");
      if (detailM1Val) detailM1Val.textContent = `${formatInt(Math.round(item.areaKm2 / 1e6 * 10) / 10)} M km²`;
      if (detailM1Sub) detailM1Sub.textContent = "WGS 84";
      if (detailM2Label) detailM2Label.textContent = t("detail_plate_volcs");
      if (detailM2Val) detailM2Val.textContent = formatInt(volcsOnPlate);
      if (detailM2Sub) detailM2Sub.textContent = vState.mode === "live" ? t("mode_live_short") : t("mode_hist_short");
      if (detailMetaList) detailMetaList.innerHTML = "";
      if (detailNoticeLink) detailNoticeLink.hidden = true;
      if (detailGvpLink) detailGvpLink.hidden = true;
      if (detailSpatialBtn) {
        const isFiltered =
          vState.spatialFilter?.type === "plate" && vState.spatialFilter.id === item.id;
        detailSpatialBtn.hidden = false;
        detailSpatialBtn.classList.toggle("is-active", isFiltered);
        detailSpatialBtn.textContent = isFiltered ? t("detail_plate_clear") : t("detail_plate_filter");
      }
    } else if (item.type === "fault") {
      const fCol = getEffectiveFaultColor(vState.basemap, vState.layerColors.faults);
      const p = item.feature?.properties || {};
      const slipInfo = getSlipTypeInfo(String(p.slip_type || "").trim());
      const wc = estimateFaultMaxMagnitude(item.lengthKm, p.slip_type);
      const coords = item.feature?.geometry?.coordinates || [];
      const nearbyVolcs = vState.items.filter((v) => isPointNearLine(v.lon, v.lat, coords, 150)).length;

      if (detailBadge) {
        detailBadge.style.backgroundColor = fCol;
        detailBadge.style.color = "#ffffff";
      }
      if (detailPrefix) detailPrefix.textContent = "GEM";
      if (detailVal) detailVal.textContent = "╱";
      if (detailPlace) detailPlace.textContent = String(p.name || "").trim() || item.id;
      if (detailTime) detailTime.textContent = String(p.catalog_na || "GEM Faults");
      if (detailAlertPill) {
        detailAlertPill.className = "status-pill status-pill--info";
        detailAlertPill.textContent = slipInfo.label;
      }
      if (detailSourcePill) detailSourcePill.hidden = true;
      if (detailM1Label) detailM1Label.textContent = t("detail_fault_len");
      if (detailM1Val) detailM1Val.textContent = `${formatInt(Math.round(item.lengthKm))} km`;
      if (detailM1Sub) detailM1Sub.textContent = wc ? `Mmax ~${wc.mMax.toFixed(1)}` : "—";
      if (detailM2Label) detailM2Label.textContent = t("detail_fault_volcs");
      if (detailM2Val) detailM2Val.textContent = formatInt(nearbyVolcs);
      if (detailM2Sub) detailM2Sub.textContent = "< 150 km";
      if (detailMetaList) detailMetaList.innerHTML = "";
      if (detailNoticeLink) detailNoticeLink.hidden = true;
      if (detailGvpLink) detailGvpLink.hidden = true;
      if (detailSpatialBtn) {
        const isFiltered =
          vState.spatialFilter?.type === "fault" && vState.spatialFilter.id === item.id;
        detailSpatialBtn.hidden = false;
        detailSpatialBtn.classList.toggle("is-active", isFiltered);
        detailSpatialBtn.textContent = isFiltered ? t("detail_fault_clear") : t("detail_fault_filter");
      }
    } else {
      if (detailSpatialBtn) detailSpatialBtn.hidden = true;
      const color = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";
      if (detailBadge) {
        detailBadge.style.backgroundColor = color;
        detailBadge.style.color = item.colorCode === "YELLOW" ? "#141923" : "#ffffff";
      }
      if (detailPrefix) detailPrefix.textContent = "VEI";
      if (detailVal) detailVal.textContent = item.maxVei != null ? String(item.maxVei) : "—";
      if (detailPlace) detailPlace.textContent = item.name;
      if (detailTime) detailTime.textContent = translateCountry(item.country || "Global");

      if (detailAlertPill) {
        detailAlertPill.className = `status-pill volc-alert-pill--${item.colorCode}`;
        detailAlertPill.textContent =
          vState.mode === "historical"
            ? t("alert_HISTORICAL")
            : t(`alert_${item.colorCode}`) || `${item.colorCode} · ${item.alertLevel}`;
      }
      if (detailSourcePill) {
        detailSourcePill.textContent = item.source;
        detailSourcePill.hidden = false;
      }

      if (detailM1Label) detailM1Label.textContent = t("detail_elev");
      if (detailM1Val) detailM1Val.textContent = item.elev != null ? `${formatInt(item.elev)} m` : "—";
      if (detailM1Sub) detailM1Sub.textContent = t(`type_${item.rawType || item.type}`) || item.rawType || item.type;

      if (detailM2Label) detailM2Label.textContent = t("detail_last_year");
      if (detailM2Val) {
        detailM2Val.textContent =
          item.lastYear != null
            ? item.lastYear < 0
              ? `${Math.abs(item.lastYear)} BCE`
              : String(item.lastYear)
            : "—";
      }
      if (detailM2Sub) {
        detailM2Sub.textContent =
          item.maxVei != null
            ? `VEI ${item.maxVei} · ${t(`vei_${Math.min(7, item.maxVei)}`)}`
            : "—";
      }

      if (detailPlumeBox) {
        const vei = Math.max(1, Number(item.maxVei ?? (item.colorCode === "RED" ? 4 : 3)));
        const colKm = Math.round((2.0 * Math.pow(vei, 0.75) + 3) * 10) / 10;
        detailPlumeBox.hidden = false;
        if (detailPlumeBadge) detailPlumeBadge.textContent = t("plume_badge_height", { km: colKm });
      }

      if (detailMetaList) {
        detailMetaList.innerHTML = "";
        addMetaRow(t("detail_coords"), formatCoords(item.lat, item.lon));
        if (vState.userLocation && Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
          const dKm = haversineKm(vState.userLocation.lat, vState.userLocation.lng, item.lat, item.lon);
          addMetaRow(t("detail_distance"), formatDistanceKm(dKm));
        }
        addMetaRow(t("detail_setting"), t(`setting_${item.setting}`) || item.setting);
        addMetaRow(t("detail_obs"), item.observatory || item.source);

        if (vState.quakes24h.length > 0) {
          const nearby = vState.quakes24h.filter((q) => {
            const [qlng, qlat] = q.geometry?.coordinates || [];
            return Number.isFinite(qlat) && haversineKm(item.lat, item.lon, qlat, qlng) <= 150;
          }).length;
          addMetaRow(t("detail_nearby_quakes"), formatInt(nearby));
        }
      }

      if (detailNoticeLink) {
        const primaryUrl = item.noticeUrl || item.eonetUrl || item.gvpUrl;
        if (primaryUrl) {
          detailNoticeLink.href = primaryUrl;
          detailNoticeLink.textContent = item.noticeUrl
            ? t("detail_link_notice")
            : item.eonetUrl
              ? t("detail_link_eonet")
              : t("detail_link_gvp");
          detailNoticeLink.hidden = false;
        } else {
          detailNoticeLink.hidden = true;
        }
      }
      if (detailGvpLink) {
        if (item.gvpUrl && (item.noticeUrl || item.eonetUrl)) {
          detailGvpLink.href = item.gvpUrl;
          detailGvpLink.textContent = t("detail_link_gvp");
          detailGvpLink.hidden = false;
        } else {
          detailGvpLink.hidden = true;
        }
      }
    }

    if (item.type !== "volcano" && detailPlumeBox) {
      detailPlumeBox.hidden = true;
    }

    detailCard?.classList.add("is-open");
    detailCard?.setAttribute("aria-hidden", "false");
    document.body.classList.add("detail-open");
  }

  detailClose?.addEventListener("click", () => renderDetail(null));
  detailPlumeBtn?.addEventListener("click", () => {
    if (!vState.selected || vState.selected.type !== "volcano") return;
    if (detailPlumeBtn.dataset.simulating === "true") {
      stopPlumeSimulation();
    } else {
      startPlumeSimulation(vState.selected);
    }
  });
  detailRecenter?.addEventListener("click", () => {
    if (!vState.selected) return;
    if (vState.selected.bounds) {
      map.flyToBounds(vState.selected.bounds, { padding: [36, 36], duration: 0.75 });
    } else if (vState.selected.lat != null) {
      map.flyTo([vState.selected.lat, vState.selected.lon], Math.max(map.getZoom(), 7), {
        duration: 0.75
      });
    }
  });

  const spatialChip = document.getElementById("spatial-filter-chip");
  function syncSpatialChip() {
    if (!spatialChip) return;
    if (!vState.spatialFilter) {
      spatialChip.hidden = true;
      spatialChip.textContent = "";
      return;
    }
    spatialChip.textContent = `${vState.spatialFilter.label} ×`;
    spatialChip.hidden = false;
  }
  spatialChip?.addEventListener("click", () => {
    vState.spatialFilter = null;
    syncSpatialChip();
    applyFilters();
    if (vState.selected) renderDetail(vState.selected);
  });

  detailSpatialBtn?.addEventListener("click", () => {
    const item = vState.selected;
    if (!item || (item.type !== "plate" && item.type !== "fault")) return;
    const isSame = vState.spatialFilter?.type === item.type && vState.spatialFilter.id === item.id;
    if (isSame) {
      vState.spatialFilter = null;
    } else if (item.type === "plate") {
      vState.spatialFilter = {
        type: "plate",
        id: item.id,
        label: translatePlateName(item.id),
        features: item.features
      };
    } else {
      vState.spatialFilter = {
        type: "fault",
        id: item.id,
        label: String(item.feature?.properties?.name || item.id),
        coords: item.feature?.geometry?.coordinates || []
      };
    }
    syncSpatialChip();
    applyFilters();
    renderDetail(item);
  });

  function matchesLiveSource(item, activeSources = vState.activeSources) {
    if (!activeSources || activeSources.size >= LIVE_SOURCE_KEYS.length) return true;
    const src = String(item?.source || "").toUpperCase();
    const vnum = String(item?.vnum || "");
    const isMac = src.includes("CIVISA") || src.includes("IGN") || /^38[234]/.test(vnum);
    const isUsgs = src.includes("USGS");
    const isEonet = src.includes("EONET");
    return (
      (activeSources.has("usgs") && isUsgs) ||
      (activeSources.has("eonet") && isEonet) ||
      (activeSources.has("macaronesia") && isMac)
    );
  }

  function matchesHistSource(item, histSource = vState.histSource) {
    if (histSource === "all") return true;
    const src = String(item?.source || "").toUpperCase();
    if (histSource === "gvp") return src.includes("GVP");
    if (histSource === "eonet") return src.includes("EONET") || Boolean(item?.eonetUrl);
    return true;
  }

  function renderSourceButtons() {
    const group = document.getElementById("volc-source-group");
    if (!group) return;
    group.innerHTML = "";
    const active = vState.activeSources;
    const isCombined = active.size >= LIVE_SOURCE_KEYS.length;

    for (const key of ["combined", ...LIVE_SOURCE_KEYS]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "period-btn";
      btn.dataset.source = key;
      const isPressed = key === "combined" ? isCombined : !isCombined && active.has(key);
      btn.setAttribute("aria-pressed", String(isPressed));

      const title = document.createElement("span");
      title.textContent = t(`source_${key}`);

      const sub = document.createElement("span");
      sub.className = "period-btn-sub";
      sub.textContent = t(`source_${key}_sub`);

      btn.append(title, sub);
      btn.addEventListener("click", () => {
        if (key === "combined") {
          if (!isCombined) vState.activeSources = new Set(LIVE_SOURCE_KEYS);
        } else if (isCombined) {
          vState.activeSources = new Set([key]);
        } else if (vState.activeSources.has(key)) {
          if (vState.activeSources.size > 1) vState.activeSources.delete(key);
        } else {
          vState.activeSources.add(key);
        }
        renderSourceButtons();
        renderSourceBreakdown();
        renderAlertChips();
        applyFilters();
      });
      group.appendChild(btn);
    }
  }

  function renderSourceBreakdown() {
    const el = document.getElementById("volc-source-breakdown");
    if (!el) return;
    if (vState.mode !== "live" || !vState.items.length) {
      el.textContent = "";
      return;
    }
    const usgsN = vState.items.filter((i) => String(i.source || "").toUpperCase().includes("USGS")).length;
    const eonetN = vState.items.filter((i) => String(i.source || "").toUpperCase().includes("EONET")).length;
    const macN = vState.items.filter((i) => {
      const s = String(i.source || "").toUpperCase();
      return s.includes("CIVISA") || s.includes("IGN") || /^38[234]/.test(String(i.vnum || ""));
    }).length;

    const parts = [];
    if (vState.activeSources.has("usgs")) parts.push(`USGS HANS: ${formatInt(usgsN)}`);
    if (vState.activeSources.has("eonet")) parts.push(`NASA EONET: ${formatInt(eonetN)}`);
    if (vState.activeSources.has("macaronesia")) {
      parts.push(`${t("source_macaronesia")}: ${formatInt(macN)}`);
    }
    el.textContent = parts.join(" · ");
  }

  function renderAlertChips() {
    const grid = document.getElementById("volc-alert-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const counts = { RED: 0, ORANGE: 0, YELLOW: 0, GREEN: 0 };
    const sourceScoped =
      vState.mode === "live"
        ? vState.items.filter((it) => matchesLiveSource(it, vState.activeSources))
        : vState.items;
    for (const it of sourceScoped) {
      if (counts[it.colorCode] != null) counts[it.colorCode] += 1;
    }

    for (const tier of ALERT_TIERS.filter((a) => a.id !== "HISTORICAL")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mag-chip";
      btn.setAttribute("aria-pressed", String(vState.activeAlerts.has(tier.id)));

      const left = document.createElement("span");
      left.className = "mag-chip-left";

      const swatch = document.createElement("span");
      swatch.className = "mag-swatch";
      swatch.style.backgroundColor = tier.color;

      const lbl = document.createElement("span");
      lbl.className = "mag-label";
      lbl.textContent = t(`alert_${tier.id}`);

      left.append(swatch, lbl);

      const countSpan = document.createElement("span");
      countSpan.className = "mag-count";
      countSpan.textContent = formatInt(counts[tier.id] || 0);

      btn.append(left, countSpan);
      btn.addEventListener("click", () => {
        if (vState.activeAlerts.has(tier.id)) {
          if (vState.activeAlerts.size > 1) vState.activeAlerts.delete(tier.id);
        } else {
          vState.activeAlerts.add(tier.id);
        }
        renderAlertChips();
        applyFilters();
      });
      grid.appendChild(btn);
    }
  }

  document.getElementById("alert-select-all")?.addEventListener("click", () => {
    vState.activeAlerts = new Set(["RED", "ORANGE", "YELLOW", "GREEN"]);
    renderAlertChips();
    applyFilters();
  });
  document.getElementById("alert-select-elevated")?.addEventListener("click", () => {
    vState.activeAlerts = new Set(["RED", "ORANGE", "YELLOW"]);
    renderAlertChips();
    applyFilters();
  });

  function renderHistControls() {
    const srcWrap = document.getElementById("volc-hist-source-group");
    if (srcWrap) {
      srcWrap.innerHTML = "";
      for (const sk of HIST_SOURCE_KEYS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`hist_source_${sk}`);
        btn.setAttribute("aria-pressed", String(vState.histSource === sk));
        btn.addEventListener("click", () => {
          vState.histSource = sk;
          renderHistControls();
          applyFilters();
        });
        srcWrap.appendChild(btn);
      }
    }

    const setWrap = document.getElementById("volc-setting-group");
    if (setWrap) {
      setWrap.innerHTML = "";
      for (const st of SETTING_KEYS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`setting_${st}`);
        btn.setAttribute("aria-pressed", String(vState.histSetting === st));
        btn.addEventListener("click", () => {
          vState.histSetting = st;
          renderHistControls();
          applyFilters();
        });
        setWrap.appendChild(btn);
      }
    }

    const typeWrap = document.getElementById("volc-type-group");
    if (typeWrap) {
      typeWrap.innerHTML = "";
      for (const tp of MORPHOLOGY_TYPES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = t(`type_${tp}`);
        btn.setAttribute("aria-pressed", String(vState.histType === tp));
        btn.addEventListener("click", () => {
          vState.histType = tp;
          renderHistControls();
          applyFilters();
        });
        typeWrap.appendChild(btn);
      }
    }

    const veiWrap = document.getElementById("volc-vei-group");
    if (veiWrap) {
      veiWrap.innerHTML = "";
      for (const m of [0, 3, 5, 6]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "period-btn";
        btn.textContent = m === 0 ? t("type_all") : `VEI ≥ ${m}`;
        btn.setAttribute("aria-pressed", String(vState.histMinVei === m));
        btn.addEventListener("click", () => {
          vState.histMinVei = m;
          renderHistControls();
          applyFilters();
        });
        veiWrap.appendChild(btn);
      }
    }
  }

  // Searchable & Sortable Volcano List (1:1 parity with earthquakes quakeList.js)
  const listSearchInput = document.getElementById("volc-list-search");
  const listSearchClear = document.getElementById("volc-list-search-clear");
  const listSortGroup = document.getElementById("volc-list-sort");
  const listGpsHint = document.getElementById("volc-list-gps-hint");
  const listContainer = document.getElementById("volc-list-items");
  const listTabBadge = document.getElementById("list-tab-badge");
  let listVisibleLimit = LIST_PAGE_SIZE;

  function getVolcanoDistanceKm(item) {
    if (!vState.userLocation || !Number.isFinite(item?.lat) || !Number.isFinite(item?.lon)) {
      return Infinity;
    }
    return haversineKm(vState.userLocation.lat, vState.userLocation.lng, item.lat, item.lon);
  }

  function getSortedVolcanoList() {
    const q = (vState.listSearch || "").trim().toLowerCase();
    let list = vState.filtered;
    if (q) {
      list = list.filter((it) => {
        const haystack = [
          it.name,
          it.country,
          translateCountry(it.country),
          it.observatory,
          it.source,
          t(`alert_${it.colorCode}`)
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    const sorted = [...list];
    if (vState.listSort === "vei") {
      sorted.sort(
        (a, b) =>
          Number(b.maxVei ?? -1) - Number(a.maxVei ?? -1) ||
          (ALERT_RANK_MAP[b.colorCode] ?? 0) - (ALERT_RANK_MAP[a.colorCode] ?? 0) ||
          Number(b.lastYear ?? -99999) - Number(a.lastYear ?? -99999) ||
          String(a.name || "").localeCompare(String(b.name || ""))
      );
    } else if (vState.listSort === "distance" && vState.userLocation) {
      sorted.sort((a, b) => getVolcanoDistanceKm(a) - getVolcanoDistanceKm(b));
    } else {
      sorted.sort(
        (a, b) =>
          (ALERT_RANK_MAP[b.colorCode] ?? 0) - (ALERT_RANK_MAP[a.colorCode] ?? 0) ||
          Number(b.maxVei ?? -1) - Number(a.maxVei ?? -1) ||
          Number(b.lastYear ?? -99999) - Number(a.lastYear ?? -99999) ||
          String(a.name || "").localeCompare(String(b.name || ""))
      );
    }
    return sorted;
  }

  function syncListSortButtons() {
    if (listSortGroup) {
      for (const btn of listSortGroup.querySelectorAll("[data-sort]")) {
        btn.setAttribute("aria-pressed", String(btn.dataset.sort === vState.listSort));
      }
    }
    if (listGpsHint) {
      listGpsHint.hidden = !(vState.listSort === "distance" && !vState.userLocation);
    }
  }

  function renderVolcanoList() {
    if (listTabBadge) {
      const n = vState.filtered.length;
      listTabBadge.textContent = n > 999 ? "999+" : String(n);
      listTabBadge.hidden = n === 0;
    }
    if (!listContainer) return;

    syncListSortButtons();
    const list = getSortedVolcanoList();
    listContainer.innerHTML = "";

    if (list.length === 0) {
      const empty = document.createElement("p");
      empty.className = "list-empty-state";
      empty.textContent = t("list_empty");
      listContainer.appendChild(empty);
      return;
    }

    const selectedId = vState.selected?.type === "volcano" ? vState.selected.id : null;
    const slice = list.slice(0, listVisibleLimit);
    const frag = document.createDocumentFragment();

    for (const item of slice) {
      const hex = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quake-row-btn";
      if (selectedId && item.id === selectedId) {
        btn.classList.add("is-selected");
      }

      const badge = document.createElement("span");
      badge.className = "quake-row-mag volc-row-badge mono";
      badge.style.backgroundColor = hex;
      badge.style.color = shouldUseDarkText(hex) ? "#141923" : "#ffffff";
      badge.innerHTML = `<span class="volc-row-badge-top">VEI</span><span class="volc-row-badge-val">${
        item.maxVei != null ? escapeHtml(String(item.maxVei)) : "▲"
      }</span>`;

      const info = document.createElement("span");
      info.className = "quake-row-info";

      const place = document.createElement("span");
      place.className = "quake-row-place";
      place.textContent = item.name;

      const metaParts = [translateCountry(item.country || "Global")];
      if (item.elev != null && Number.isFinite(item.elev)) {
        metaParts.push(`${formatInt(item.elev)} m`);
      } else if (item.lastYear != null) {
        metaParts.push(item.lastYear < 0 ? `${Math.abs(item.lastYear)} BCE` : String(item.lastYear));
      }
      if (vState.userLocation && Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
        metaParts.push(formatDistanceKm(getVolcanoDistanceKm(item)));
      } else if (vState.mode === "live" && item.updatedMs && item.colorCode !== "GREEN") {
        metaParts.push(formatRelativeTime(item.updatedMs));
      }
      metaParts.push(item.source || "USGS");

      const meta = document.createElement("span");
      meta.className = "quake-row-meta";
      meta.textContent = metaParts.filter(Boolean).join(" · ");

      info.append(place, meta);

      const tags = document.createElement("span");
      tags.className = "quake-row-tags";
      if (vState.mode === "live" && item.colorCode === "RED") {
        const tag = document.createElement("span");
        tag.className = "mini-tag mini-tag--danger";
        tag.textContent = "RED";
        tags.appendChild(tag);
      } else if (vState.mode === "live" && item.colorCode === "ORANGE") {
        const tag = document.createElement("span");
        tag.className = "mini-tag mini-tag--accent";
        tag.textContent = "ORANGE";
        tags.appendChild(tag);
      } else if (vState.mode === "live" && item.colorCode === "YELLOW") {
        const tag = document.createElement("span");
        tag.className = "mini-tag mini-tag--warn";
        tag.textContent = "YELLOW";
        tags.appendChild(tag);
      } else if (vState.mode === "historical" && item.maxVei != null && item.maxVei >= 5) {
        const tag = document.createElement("span");
        tag.className = "mini-tag mini-tag--warn";
        tag.textContent = `VEI ${item.maxVei}`;
        tags.appendChild(tag);
      }

      btn.append(badge, info);
      if (tags.children.length) btn.appendChild(tags);

      btn.addEventListener("click", () => {
        map.flyTo([item.lat, item.lon], Math.max(map.getZoom(), 7), { duration: 0.75 });
        renderDetail({ ...item, type: "volcano", rawType: item.type });
        if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
          sheetController.close();
        }
      });

      frag.appendChild(btn);
    }

    if (list.length > listVisibleLimit) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "btn-secondary list-more-btn";
      moreBtn.textContent = t("list_show_more", {
        remaining: formatInt(list.length - listVisibleLimit)
      });
      moreBtn.addEventListener("click", () => {
        listVisibleLimit += LIST_PAGE_SIZE;
        renderVolcanoList();
      });
      frag.appendChild(moreBtn);
    }

    listContainer.appendChild(frag);
  }

  listSearchInput?.addEventListener("input", (e) => {
    vState.listSearch = e.target.value || "";
    listVisibleLimit = LIST_PAGE_SIZE;
    if (listSearchClear) listSearchClear.hidden = !vState.listSearch;
    renderVolcanoList();
  });

  listSearchClear?.addEventListener("click", () => {
    if (listSearchInput) listSearchInput.value = "";
    vState.listSearch = "";
    listSearchClear.hidden = true;
    listVisibleLimit = LIST_PAGE_SIZE;
    renderVolcanoList();
  });

  listSortGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sort]");
    if (!btn) return;
    const nextSort = btn.dataset.sort;
    vState.listSort = nextSort;
    listVisibleLimit = LIST_PAGE_SIZE;
    if (nextSort === "distance" && !vState.userLocation) {
      geoController?.start();
    }
    renderVolcanoList();
  });

  subscribeEqState("location:changed", (loc) => {
    vState.userLocation = loc || null;
    renderVolcanoList();
    if (vState.selected?.type === "volcano") renderDetail(vState.selected);
  });

  function applyFilters() {
    let base;
    if (vState.mode === "live") {
      base = vState.items.filter(
        (it) => matchesLiveSource(it, vState.activeSources) && vState.activeAlerts.has(it.colorCode)
      );
    } else {
      base = vState.items.filter((it) => {
        if (!matchesHistSource(it, vState.histSource)) return false;
        if (vState.histSetting !== "all" && it.setting !== vState.histSetting) return false;
        if (vState.histType !== "all" && it.type !== vState.histType) return false;
        if ((it.maxVei ?? 0) < vState.histMinVei) return false;
        return true;
      });
    }

    if (vState.spatialFilter) {
      const sf = vState.spatialFilter;
      base = base.filter((it) =>
        sf.type === "plate"
          ? sf.features.some((pf) => pointInGeoJsonPolygon(it.lon, it.lat, pf.geometry))
          : isPointNearLine(it.lon, it.lat, sf.coords, 150)
      );
    }

    vState.filtered = base;
    listVisibleLimit = LIST_PAGE_SIZE;
    const countEl = document.getElementById("count-pill-text");
    if (countEl) {
      countEl.textContent =
        vState.filtered.length === vState.items.length
          ? formatInt(vState.items.length)
          : `${formatInt(vState.filtered.length)}/${formatInt(vState.items.length)}`;
    }
    renderMarkers();
    renderVolcanoList();
    syncObservatoryTicker();
  }

  function renderMarkers() {
    volcanoGroup.clearLayers();
    if (!vState.overlays.volcanoes.visible) return;

    for (const item of vState.filtered) {
      const isSelected = vState.selected?.type === "volcano" && vState.selected.id === item.id;
      const marker = window.L.marker([item.lat, item.lon], {
        pane: "volcanoesPane",
        icon: createVolcanoIcon(item, isSelected)
      });
      marker.bindTooltip(
        `${escapeHtml(item.name)} (${escapeHtml(translateCountry(item.country || "Global"))})`,
        {
          direction: "top",
          offset: [0, -8],
          className: "geo-tooltip"
        }
      );
      marker.on("click", () => renderDetail({ ...item, type: "volcano", rawType: item.type }));
      marker.addTo(volcanoGroup);
    }
  }

  // Live Observatory Mode (60s auto-refresh + ticker + optional 3x chime + traceback)
  const liveBtn = document.getElementById("observatory-live-btn");
  const obsSoundBtn = document.getElementById("observatory-sound-btn");
  const tickerEl = document.getElementById("observatory-ticker");
  let liveObsMode = false;
  let obsSoundEnabled = false;
  let liveTimer = null;
  let knownLiveRankById = new Map();
  let lastLiveItems = [];
  let lastFeedStats = null;
  let alertsController = null;

  function syncObservatoryTicker() {
    if (!tickerEl) return;
    if (!liveObsMode || vState.mode !== "live") {
      tickerEl.hidden = true;
      tickerEl.textContent = "";
      return;
    }
    const elevated = vState.filtered.filter((i) => i.colorCode !== "GREEN").length;
    tickerEl.textContent = t("obs_ticker_text", {
      count: formatInt(vState.filtered.length),
      elevated: formatInt(elevated)
    });
    tickerEl.hidden = false;
  }

  function setLiveObsMode(enabled) {
    liveObsMode = enabled;
    liveBtn?.setAttribute("aria-pressed", String(enabled));
    liveBtn?.classList.toggle("is-live-active", enabled);
    if (obsSoundBtn) obsSoundBtn.hidden = !enabled;
    if (liveTimer) {
      clearInterval(liveTimer);
      liveTimer = null;
    }
    if (enabled) {
      knownLiveRankById = new Map(
        lastLiveItems.map((it) => [String(it.id), ALERT_RANK_MAP[it.colorCode] ?? 0])
      );
      syncObservatoryTicker();
      showToast(t("obs_live_on"), "success", 2400);
      liveTimer = setInterval(() => {
        if (vState.mode === "live") loadModeData("live", true);
      }, 60000);
    } else {
      syncObservatoryTicker();
    }
  }

  liveBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    setLiveObsMode(!liveObsMode);
  });

  obsSoundBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    obsSoundEnabled = !obsSoundEnabled;
    obsSoundBtn.setAttribute("aria-pressed", String(obsSoundEnabled));
    obsSoundBtn.classList.toggle("is-live-active", obsSoundEnabled);
    if (obsSoundEnabled) playSeismicChime(4.2, 15);
  });

  // Focus Macaronesia (Live & Historical)
  function flyToMacaronesia() {
    map.flyToBounds(MACARONESIA_BOUNDS, { padding: [24, 24], duration: 0.85 });
    if (window.innerWidth < 768 && sheetController.getSnap() === "full") {
      sheetController.close();
    }
  }
  document.getElementById("focus-macaronesia-btn")?.addEventListener("click", flyToMacaronesia);
  document.getElementById("focus-macaronesia-hist-btn")?.addEventListener("click", flyToMacaronesia);

  // Map toolbar
  document.getElementById("zoom-in-btn")?.addEventListener("click", () => map.zoomIn());
  document.getElementById("zoom-out-btn")?.addEventListener("click", () => map.zoomOut());
  document.getElementById("reset-view-btn")?.addEventListener("click", () => {
    const z = window.innerWidth < 768 ? INITIAL_VIEW.mobileZoom : INITIAL_VIEW.desktopZoom;
    map.flyTo(INITIAL_VIEW.center, z, { duration: 0.7 });
  });

  const coordsEl = document.getElementById("coords-readout");
  map.on("mousemove", (e) => {
    if (coordsEl) coordsEl.textContent = formatCoords(e.latlng.lat, e.latlng.lng);
  });
  map.on("click", () => {
    if (window.innerWidth < 768 && sheetController.getSnap() === "full") {
      sheetController.close();
    }
  });

  // Fullscreen toggle
  const fsBtn = document.getElementById("eq-fullscreen-btn");
  function setExpanded(exp) {
    document.body.classList.toggle("eq-expanded", exp);
    document.querySelector(".eq-scope")?.classList.toggle("is-expanded", exp);
    fsBtn?.setAttribute("aria-pressed", String(exp));
    window.setTimeout(() => map.invalidateSize({ pan: false }), 80);
    window.setTimeout(() => map.invalidateSize({ pan: false }), 280);
  }
  fsBtn?.addEventListener("click", () => {
    setExpanded(!document.body.classList.contains("eq-expanded"));
  });

  // Share view
  document.getElementById("share-view-btn")?.addEventListener("click", async () => {
    const c = map.getCenter();
    const url = `${window.location.origin}${window.location.pathname}#lat=${c.lat.toFixed(3)}&lng=${c.lng.toFixed(3)}&z=${map.getZoom().toFixed(1)}&mode=${vState.mode}`;
    window.history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* ignore */
    }
    showToast(t("toast_copied"), "success", 2200);
  });

  // Export GeoJSON / CSV
  function downloadBlob(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  document.getElementById("export-geojson-btn")?.addEventListener("click", () => {
    const fc = {
      type: "FeatureCollection",
      features: vState.filtered.map((it) => ({
        type: "Feature",
        id: it.id,
        geometry: { type: "Point", coordinates: [it.lon, it.lat, it.elev ?? 0] },
        properties: {
          name: it.name,
          country: it.country,
          colorCode: it.colorCode,
          alertLevel: it.alertLevel,
          maxVei: it.maxVei,
          type: it.type,
          setting: it.setting,
          lastYear: it.lastYear,
          source: it.source
        }
      }))
    };
    downloadBlob(`volcanoes-${vState.mode}.geojson`, JSON.stringify(fc, null, 2), "application/geo+json");
  });
  document.getElementById("export-csv-btn")?.addEventListener("click", () => {
    const header = "id,name,country,lat,lon,elev_m,color_code,alert_level,max_vei,type,setting,last_year,source\n";
    const rows = vState.filtered
      .map((it) =>
        [
          it.id,
          `"${String(it.name).replaceAll('"', '""')}"`,
          `"${String(it.country).replaceAll('"', '""')}"`,
          it.lat,
          it.lon,
          it.elev ?? "",
          it.colorCode,
          it.alertLevel,
          it.maxVei ?? "",
          it.type,
          it.setting,
          it.lastYear ?? "",
          it.source
        ].join(",")
      )
      .join("\n");
    downloadBlob(`volcanoes-${vState.mode}.csv`, header + rows, "text/csv;charset=utf-8");
  });

  // Methodology Modal
  const mBackdrop = document.getElementById("methodology-backdrop");
  const mModal = document.getElementById("methodology-modal");
  const mBody = document.getElementById("methodology-body");
  function openMethodology() {
    if (mBody) mBody.innerHTML = t("method_body");
    mBackdrop?.classList.add("is-open");
    mModal?.classList.add("is-open");
    mModal?.setAttribute("aria-hidden", "false");
  }
  function closeMethodology() {
    mBackdrop?.classList.remove("is-open");
    mModal?.classList.remove("is-open");
    mModal?.setAttribute("aria-hidden", "true");
  }
  detailMethodBtn?.addEventListener("click", openMethodology);
  document.getElementById("methodology-close-btn")?.addEventListener("click", closeMethodology);
  mBackdrop?.addEventListener("click", closeMethodology);

  // Spotlight Guided Tutorial (contextualized Live vs Historical + viewport-safe Step 4)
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
    const isHist = vState.mode === "historical";
    return [
      {
        title: isHist ? "tut_hist_1_title" : "tut_live_1_title",
        body: isHist ? "tut_hist_1_body" : "tut_live_1_body",
        selector: ".mode-switcher",
        prepare: () => {
          if (window.innerWidth < 1024) sheetController.close();
        }
      },
      {
        title: isHist ? "tut_hist_2_title" : "tut_live_2_title",
        body: isHist ? "tut_hist_2_body" : "tut_live_2_body",
        selector: isHist ? "#volc-type-group" : "#volc-alert-grid",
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

    if (target) {
      target.scrollIntoView({ behavior: "instant", block: "nearest" });
    }

    const rect = target && target.offsetParent !== null ? target.getBoundingClientRect() : null;
    const validRect =
      rect &&
      rect.width > 4 &&
      rect.height > 4 &&
      rect.bottom > 0 &&
      rect.top < vh &&
      rect.right > 0 &&
      rect.left < vw;

    const pad = 6;
    if (validRect) {
      tutSpotlight.hidden = false;
      tutSpotlight.style.left = `${Math.max(4, rect.left - pad)}px`;
      tutSpotlight.style.top = `${Math.max(4, rect.top - pad)}px`;
      tutSpotlight.style.width = `${Math.min(vw - 8, rect.width + pad * 2)}px`;
      tutSpotlight.style.height = `${Math.min(vh - 8, rect.height + pad * 2)}px`;
    } else {
      tutSpotlight.hidden = true;
    }

    tutCard.style.left = "0px";
    tutCard.style.top = "0px";
    const cardRect = tutCard.getBoundingClientRect();
    const cw = cardRect.width || Math.min(340, vw - 24);
    const ch = cardRect.height || 200;
    const margin = 14;

    let left = Math.round((vw - cw) / 2);
    let top = Math.round((vh - ch) / 2);

    if (validRect) {
      if (vw < 768) {
        top =
          rect.top > vh * 0.45
            ? Math.max(margin + 60, rect.top - ch - 14)
            : Math.min(vh - ch - margin, rect.bottom + 14);
        left = Math.round((vw - cw) / 2);
      } else if (rect.left > cw + margin * 2 + 12) {
        left = rect.left - cw - 16;
        top = rect.top;
      } else if (vw - rect.right > cw + margin * 2 + 12) {
        left = rect.right + 16;
        top = rect.top;
      } else if (rect.top > ch + margin * 2 + 12) {
        left = rect.left + (rect.width - cw) / 2;
        top = rect.top - ch - 16;
      } else {
        left = rect.left + (rect.width - cw) / 2;
        top = rect.bottom + 16;
      }
    }

    left = Math.max(margin, Math.min(vw - cw - margin, Math.round(left)));
    top = Math.max(margin, Math.min(vh - ch - margin, Math.round(top)));
    tutCard.style.left = `${left}px`;
    tutCard.style.top = `${top}px`;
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
    if (tutNext) {
      tutNext.textContent = idx === steps.length - 1 ? t("tut_finish") : t("tut_next");
    }
    if (tutSkip) tutSkip.textContent = t("tut_skip");

    if (tutDots) {
      tutDots.innerHTML = "";
      for (let i = 0; i < steps.length; i++) {
        const dot = document.createElement("span");
        dot.className = `tutorial-dot${i === idx ? " is-active" : ""}`;
        tutDots.appendChild(dot);
      }
    }

    window.requestAnimationFrame(() => {
      positionTutSpotlight(step.selector);
      window.setTimeout(() => {
        if (tutIdx === idx) positionTutSpotlight(step.selector);
      }, 280);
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
      try {
        window.localStorage.setItem(`volcanoes-tutorial-done-v2-${vState.mode}`, "1");
      } catch {
        /* ignore */
      }
    }
  }

  function maybeAutoStartTutorial(mode) {
    try {
      if (window.localStorage.getItem(`volcanoes-tutorial-done-v2-${mode}`) === "1") return;
    } catch {
      /* ignore */
    }
    window.setTimeout(() => {
      if (tutIdx < 0) startTutorial();
    }, 450);
  }

  tutPrev?.addEventListener("click", () => {
    if (tutIdx > 0) renderTutStep(tutIdx - 1);
  });
  tutNext?.addEventListener("click", () => {
    const steps = getTutSteps();
    if (tutIdx < steps.length - 1) renderTutStep(tutIdx + 1);
    else closeTutorial(true);
  });
  tutSkip?.addEventListener("click", () => closeTutorial(true));
  window.addEventListener("resize", () => {
    if (tutIdx >= 0) positionTutSpotlight(getTutSteps()[tutIdx]?.selector);
  });
  document.getElementById("tutorial-restart-btn")?.addEventListener("click", startTutorial);

  // Global Escape handler (matches earthquakes priority)
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (tutIdx >= 0) {
      closeTutorial(true);
    } else if (alertsController?.isOpen()) {
      alertsController.close();
    } else if (mModal?.classList.contains("is-open")) {
      closeMethodology();
    } else if (vState.selected) {
      renderDetail(null);
    } else if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    } else if (document.body.classList.contains("eq-expanded")) {
      setExpanded(false);
    }
  });

  function updateFeedStatusLabel() {
    const statusEl = document.getElementById("feed-status-text");
    if (!statusEl) return;
    if (vState.mode === "live" && lastFeedStats) {
      statusEl.textContent = t("feed_status_live", {
        count: formatInt(vState.items.length),
        usgs: lastFeedStats.usgsCount,
        eonet: lastFeedStats.eonetCount
      });
    } else if (vState.mode === "historical" && vState.items.length) {
      statusEl.textContent = t("feed_status_hist", { count: formatInt(vState.items.length) });
    }
  }

  // Data loading per mode
  async function loadModeData(mode, silent = false, { preserveSelection = false } = {}) {
    const statusEl = document.getElementById("feed-status-text");
    if (statusEl) statusEl.textContent = t("feed_loading");
    if (!preserveSelection) renderDetail(null);

    try {
      if (mode === "live") {
        const res = await fetchLiveVolcanoes();
        vState.items = res.items;
        lastLiveItems = res.items;
        lastFeedStats = res.stats;
        updateFeedStatusLabel();
        renderSourceButtons();
        renderSourceBreakdown();
        renderAlertChips();

        if (liveObsMode) {
          const fresh = res.items.filter((it) => {
            const rank = ALERT_RANK_MAP[it.colorCode] ?? 0;
            if (rank < 2) return false; // YELLOW, ORANGE, RED only
            const prevRank = knownLiveRankById.get(String(it.id));
            return prevRank == null || rank > prevRank;
          });
          knownLiveRankById = new Map(
            res.items.map((it) => [String(it.id), ALERT_RANK_MAP[it.colorCode] ?? 0])
          );
          if (fresh.length > 0 && !alertsController?.isEnabled()) {
            alertsController?.recordExternalAlerts(fresh);
            const top = fresh[0];
            showToast(
              t("obs_new_alert", {
                level: t(`alert_${top.colorCode}`),
                name: top.name
              }),
              "warn",
              10000,
              {
                actionLabel: t("alerts_toast_view_btn"),
                onClick: () => openAlertVolcano(top)
              }
            );
            if (obsSoundEnabled) {
              const pseudoMag = top.colorCode === "RED" ? 6.5 : top.colorCode === "ORANGE" ? 5.2 : 4.2;
              playSeismicChime(pseudoMag, 12);
            }
          }
        }

        alertsController?.syncLiveItems(res.items);

        if (res.partialWarning) showToast(t("toast_error"), "warn", 3500);
        else if (!silent) showToast(t("toast_loaded", { count: res.items.length }), "success", 2200);
      } else {
        const res = await fetchHistoricalCatalog();
        vState.items = res.items;
        updateFeedStatusLabel();
        if (!silent) showToast(t("toast_loaded", { count: res.items.length }), "success", 2200);
      }
      applyFilters();
    } catch (err) {
      console.error("Volcano feed error:", err);
      if (statusEl) statusEl.textContent = t("toast_error");
      showToast(t("toast_error"), "error", 4000);
    }
  }

  // Mode Switcher & Entry Overlay
  const modeLiveBtn = document.getElementById("mode-live-btn");
  const modeHistBtn = document.getElementById("mode-hist-btn");
  const liveFiltersWrap = document.getElementById("live-filters-wrap");
  const histFiltersWrap = document.getElementById("historical-filters-wrap");
  const entryOverlay = document.getElementById("mode-entry-overlay");
  const brandSub = document.getElementById("brand-subtitle");

  function syncModeUI(next) {
    vState.mode = next;
    modeLiveBtn?.setAttribute("aria-pressed", String(next === "live"));
    modeHistBtn?.setAttribute("aria-pressed", String(next === "historical"));
    if (liveFiltersWrap) liveFiltersWrap.hidden = next !== "live";
    if (histFiltersWrap) histFiltersWrap.hidden = next !== "historical";
    if (liveBtn) liveBtn.hidden = next === "historical";
    if (next === "historical" && liveObsMode) setLiveObsMode(false);
    if (brandSub) brandSub.textContent = t(next === "live" ? "brand_sub_live" : "brand_sub_hist");
  }

  async function openAlertVolcano(payload) {
    if (!payload) return;
    if (entryOverlay) entryOverlay.hidden = true;
    alertsController?.close();
    closeMethodology();
    if (tutIdx >= 0) closeTutorial(false);
    if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }

    const wasHistorical = vState.mode !== "live";
    if (wasHistorical) {
      syncModeUI("live");
      vState.items = lastLiveItems.length ? lastLiveItems : vState.items;
    }

    if (payload.colorCode && vState.activeAlerts.size && !vState.activeAlerts.has(payload.colorCode)) {
      vState.activeAlerts.add(payload.colorCode);
      renderAlertChips();
    }
    if (!matchesLiveSource(payload, vState.activeSources)) {
      vState.activeSources = new Set(LIVE_SOURCE_KEYS);
      renderSourceButtons();
      renderSourceBreakdown();
      renderAlertChips();
    }
    applyFilters();

    const findMatch = () =>
      vState.items.find(
        (it) =>
          it.id === payload.id ||
          (payload.vnum && it.vnum === payload.vnum) ||
          (Number.isFinite(payload.lat) &&
            Number.isFinite(payload.lon) &&
            haversineKm(payload.lat, payload.lon, it.lat, it.lon) <= 15)
      ) || null;

    const target = findMatch() || payload;
    if (Number.isFinite(Number(target.lat)) && Number.isFinite(Number(target.lon))) {
      map.flyTo([Number(target.lat), Number(target.lon)], Math.max(map.getZoom(), 7), {
        duration: 0.75
      });
    }
    renderDetail({ ...target, type: "volcano", rawType: target.rawType || target.type || "stratovolcano" });

    if (!payload.isTest && (wasHistorical || !findMatch())) {
      await loadModeData("live", true, { preserveSelection: true });
      const hydrated = findMatch() || target;
      renderDetail({ ...hydrated, type: "volcano", rawType: hydrated.rawType || hydrated.type || "stratovolcano" });
    }
  }

  alertsController = initVolcanoAlerts({
    map,
    getLiveItems: () => (vState.mode === "live" ? vState.items : lastLiveItems),
    getMode: () => vState.mode,
    onOpenAlertVolcano: openAlertVolcano,
    onRequestLiveRefresh: () => loadModeData("live", true, { preserveSelection: true })
  });

  function activateMode(mode, silent = false) {
    const next = mode === "historical" ? "historical" : "live";
    syncModeUI(next);
    if (entryOverlay) entryOverlay.hidden = true;
    loadModeData(next, silent);
    maybeAutoStartTutorial(next);
  }

  modeLiveBtn?.addEventListener("click", () => {
    if (vState.mode !== "live") activateMode("live");
  });
  modeHistBtn?.addEventListener("click", () => {
    if (vState.mode !== "historical") activateMode("historical");
  });
  document.getElementById("entry-choose-live")?.addEventListener("click", () => activateMode("live", true));
  document.getElementById("entry-choose-hist")?.addEventListener("click", () => {
    activateMode("historical", false);
    if (window.innerWidth >= 768) {
      sheetController.setActiveTab("filters");
      sheetController.open("full");
    }
  });
  document.getElementById("refresh-feed-btn")?.addEventListener("click", () => loadModeData(vState.mode));

  renderBasemaps();
  renderOverlays();
  renderSourceButtons();
  renderSourceBreakdown();
  renderAlertChips();
  renderHistControls();
  renderVolcanoList();
  renderLegend();

  subscribeLang(() => {
    renderBasemaps();
    renderOverlays();
    renderSourceButtons();
    renderSourceBreakdown();
    renderAlertChips();
    renderHistControls();
    renderVolcanoList();
    renderLegend();
    updateFeedStatusLabel();
    syncThemeButton(vState.uiTheme);
    const attrToggle = document.querySelector("#eq-stage .leaflet-control-attribution .attr-toggle");
    if (attrToggle) attrToggle.textContent = t("map_credits");
    if (brandSub) brandSub.textContent = t(vState.mode === "live" ? "brand_sub_live" : "brand_sub_hist");
    if (mModal?.classList.contains("is-open") && mBody) mBody.innerHTML = t("method_body");
    if (vState.selected) renderDetail(vState.selected);
    if (tutIdx >= 0) renderTutStep(tutIdx);
  });

  // Restore URL hash if present
  let initialMode = null;
  if (window.location.hash && window.location.hash.includes("=")) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const lat = parseFloat(params.get("lat"));
    const lng = parseFloat(params.get("lng"));
    const z = parseFloat(params.get("z"));
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(z)) {
      map.setView([lat, lng], z);
    }
    const m = params.get("mode");
    if (m === "live" || m === "historical") initialMode = m;
  }

  if (initialMode) {
    activateMode(initialMode, true);
  } else {
    syncModeUI("live");
    loadModeData("live", true);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
