/**
 * Entry point for the Global Tsunami Atlas (tsunamis.html).
 * Strict 1:1 visual, cartographic, and UX parity with earthquakes.html & volcanoes.html:
 * - Same 6-basemap gallery, orange active chips, 4-tab Lista panel, alerts traceback & tutorial
 * - Interactive PB2002 tectonic plates, GEM active faults & NOAA DART® deep-ocean buoys
 * - Tsunami Travel-Time (TTT) isochrone wave simulator, Green's Law shoaling calculator & coastal ETA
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
  formatEta,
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
  haversineKm,
  pointInGeoJsonPolygon,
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
const SUN_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l1.41-1.41M19.07 4.93l1.41-1.41"/></svg>`;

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
  overlays: {
    tsunamis: { visible: true, opacity: 0.95 },
    dart: { visible: false, opacity: 0.9 },
    plates: { visible: true, opacity: 0.85, loaded: false, loading: false },
    faults: { visible: false, opacity: 0.85, loaded: false, loading: false },
    quakes24h: { visible: false, opacity: 0.8 }
  },
  layerColors: { plates: null, faults: null },
  spatialFilter: null,
  quakes24h: []
};

function createTsunamiIcon(item, isSelected) {
  const color =
    tState.mode === "historical"
      ? heightColor(item.maxHeightM)
      : ALERT_COLOR_MAP[item.colorCode] || "#0284c7";
  const isPulsing =
    tState.mode === "live" && (item.colorCode === "WARNING" || item.colorCode === "WATCH");
  const size = isSelected
    ? 26
    : item.colorCode === "WARNING" || (item.maxHeightM && item.maxHeightM >= 15)
      ? 22
      : item.colorCode === "WATCH" || (item.maxHeightM && item.maxHeightM >= 5)
        ? 19
        : 16;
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

function createDartIcon() {
  return window.L.divIcon({
    className: "tsu-dart-wrap",
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<svg class="tsu-dart-svg" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <polygon points="8,1 15,8 8,15 1,8" fill="#0284c7" stroke="#ffffff" stroke-width="1.6"/>
    </svg>`
  });
}

function heightColor(h) {
  if (!Number.isFinite(h)) return "#0284c7";
  if (h >= 12) return "#dc2626";
  if (h >= 6) return "#ea580c";
  if (h >= 3) return "#eab308";
  if (h >= 1.5) return "#22c55e";
  if (h >= 0.5) return "#0284c7";
  return "#0ea5e9";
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
    preferCanvas: true,
    maxBounds: [[-85, -220], [85, 220]],
    maxBoundsViscosity: 0.65
  });

  const attrCtrl = window.L.control.attribution({ position: "bottomright", prefix: false }).addTo(map);
  const attrContainer = attrCtrl.getContainer();
  if (attrContainer) {
    attrContainer.innerHTML = `<span class="attr-toggle">${escapeHtml(t("map_credits"))}</span><span class="attr-body">NOAA · USGS · EMSC · NCEI · DART® · PB2002 · GEM</span>`;
    attrContainer.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      attrContainer.classList.toggle("is-expanded");
    });
  }

  const scaleCtrl = window.L.control.scale({ imperial: false, maxWidth: 110 }).addTo(map);
  const scaleSlot = document.getElementById("scale-slot");
  if (scaleSlot && scaleCtrl.getContainer?.()) scaleSlot.appendChild(scaleCtrl.getContainer());

  map.createPane("platesPane");
  map.getPane("platesPane").style.zIndex = 310;
  map.createPane("faultsPane");
  map.getPane("faultsPane").style.zIndex = 330;
  map.createPane("quakesPane");
  map.getPane("quakesPane").style.zIndex = 350;
  map.createPane("simPane");
  map.getPane("simPane").style.zIndex = 365;
  map.createPane("dartPane");
  map.getPane("dartPane").style.zIndex = 380;
  map.createPane("tsunamiPane");
  map.getPane("tsunamiPane").style.zIndex = 410;

  let baseLayer = null;
  let refLayer = null;
  const tsunamiLayer = window.L.layerGroup().addTo(map);
  const dartLayer = window.L.layerGroup();
  const platesLayer = window.L.layerGroup().addTo(map);
  const faultsLayer = window.L.layerGroup();
  const quakesLayer = window.L.layerGroup();
  const simLayer = window.L.layerGroup().addTo(map);

  const plateGroupsByName = new Map();
  let lastLiveItems = [];
  let lastFeedStats = null;
  let simTimer = null;
  let simElapsedH = 0;
  let liveObsMode = false;
  let liveObsTimer = null;
  let obsSoundEnabled = false;
  let alertsController = null;

  function applyBasemap(id) {
    const bm = BASEMAPS[id] || BASEMAPS.light;
    tState.basemap = bm.id;
    if (baseLayer) map.removeLayer(baseLayer);
    if (refLayer) {
      map.removeLayer(refLayer);
      refLayer = null;
    }
    baseLayer = window.L.tileLayer(bm.url, {
      attribution: bm.attribution || "",
      maxZoom: bm.maxZoom || 18,
      subdomains: bm.subdomains || "abc"
    }).addTo(map);
    if (bm.referenceUrl) {
      refLayer = window.L.tileLayer(bm.referenceUrl, {
        maxZoom: bm.maxZoom || 18,
        subdomains: bm.subdomains || "abc",
        pane: "overlayPane"
      }).addTo(map);
    }
    document.getElementById("map")?.classList.toggle("basemap-dark", bm.theme === "dark");
    renderBasemaps();
    renderLegend();
  }

  function syncThemeButton(theme) {
    const btn = document.getElementById("theme-toggle-btn");
    const isDark = theme === "dark";
    if (btn) {
      btn.innerHTML = isDark ? SUN_ICON : MOON_ICON;
      btn.title = isDark ? t("theme_to_light") : t("theme_to_dark");
      btn.setAttribute("aria-label", btn.title);
      btn.setAttribute("aria-pressed", String(isDark));
    }
  }

  function applyUiTheme(theme) {
    tState.uiTheme = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", tState.uiTheme);
    syncThemeButton(tState.uiTheme);
    if (!tState.userPickedBasemap) {
      applyBasemap(tState.uiTheme === "dark" ? "dark" : "ocean");
    }
  }

  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === "dark" || savedTheme === "light") tState.uiTheme = savedTheme;
  } catch {
    /* ignore */
  }
  applyUiTheme(tState.uiTheme);

  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    const next = tState.uiTheme === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    applyUiTheme(next);
  });

  const coordsEl = document.getElementById("coords-readout");
  map.on("mousemove", (e) => {
    if (coordsEl && e.latlng) coordsEl.textContent = formatCoords(e.latlng.lat, e.latlng.lng);
  });

  const sheetController = initSheetController({ onSnapChange: () => { window.setTimeout(() => map.invalidateSize({ pan: false }), 240); } });
  initGeolocation(map, document.getElementById("locate-me-button"));
  subscribeEqState("userLocation:changed", (loc) => {
    tState.userLocation = loc;
    const hint = document.getElementById("tsu-list-gps-hint");
    if (hint) hint.hidden = !!loc;
    renderList();
    if (tState.selected?.type === "tsunami") renderSimCalc(tState.selected);
  });

  // Plates & Faults loaders (exact same pattern as earthquakes & volcanoes)
  async function loadPlates() {
    if (tState.overlays.plates.loaded || tState.overlays.plates.loading) return;
    tState.overlays.plates.loading = true;
    renderOverlays();
    try {
      const res = await fetch(DATA_URLS.plates);
      const data = await res.json();
      platesLayer.clearLayers();
      plateGroupsByName.clear();
      const color = getEffectivePlateColor(tState.layerColors.plates, tState.basemap);
      window.L.geoJSON(data, {
        pane: "platesPane",
        style: () => ({
          color,
          weight: 1.5,
          opacity: tState.overlays.plates.opacity,
          fillOpacity: 0.01,
          fillColor: color
        }),
        onEachFeature: (feature, layer) => {
          const rawName = feature.properties?.PlateName || feature.properties?.Name || feature.properties?.CODE || "Plate";
          if (!plateGroupsByName.has(rawName)) plateGroupsByName.set(rawName, { features: [], layers: [] });
          const entry = plateGroupsByName.get(rawName);
          entry.features.push(feature);
          entry.layers.push(layer);
          layer.on("click", () => {
            const areaKm2 = entry.features.reduce((s, f) => s + (computeGeometryAreaKm2(f.geometry) || 0), 0);
            renderDetail({ type: "plate", id: rawName, name: translatePlateName(rawName), areaKm2, features: entry.features });
          });
        }
      }).addTo(platesLayer);
      tState.overlays.plates.loaded = true;
    } catch {
      /* ignore offline */
    } finally {
      tState.overlays.plates.loading = false;
      renderOverlays();
    }
  }

  async function loadFaults() {
    if (tState.overlays.faults.loaded || tState.overlays.faults.loading) return;
    tState.overlays.faults.loading = true;
    renderOverlays();
    try {
      const res = await fetch(DATA_URLS.faults);
      const data = await res.json();
      faultsLayer.clearLayers();
      const color = getEffectiveFaultColor(tState.layerColors.faults, tState.basemap);
      window.L.geoJSON(data, {
        pane: "faultsPane",
        style: () => ({ color, weight: 1.6, opacity: tState.overlays.faults.opacity }),
        onEachFeature: (feature, layer) => {
          layer.on("click", () => {
            const p = feature.properties || {};
            const len = computeLineLengthKm(feature.geometry) || 0;
            const est = estimateFaultMaxMagnitude(len);
            renderDetail({
              type: "fault",
              id: p.name || "fault",
              name: p.name || p.catalog_name || "Active Fault",
              lengthKm: len,
              maxMag: est?.mw ?? null
            });
          });
        }
      }).addTo(faultsLayer);
      tState.overlays.faults.loaded = true;
    } catch {
      /* ignore offline */
    } finally {
      tState.overlays.faults.loading = false;
      renderOverlays();
    }
  }

  function renderDartLayer() {
    dartLayer.clearLayers();
    if (!tState.overlays.dart.visible) return;
    for (const buoy of DART_BUOYS) {
      const m = window.L.marker([buoy.lat, buoy.lon], {
        icon: createDartIcon(),
        pane: "dartPane",
        opacity: tState.overlays.dart.opacity
      });
      m.on("click", () => {
        renderDetail({
          type: "dart",
          id: buoy.id,
          name: buoy.name,
          basin: buoy.basin,
          lat: buoy.lat,
          lon: buoy.lon,
          url: `https://www.ndbc.noaa.gov/station_page.php?station=${buoy.id}`
        });
      });
      m.addTo(dartLayer);
    }
    if (!map.hasLayer(dartLayer)) dartLayer.addTo(map);
  }

  async function loadQuakes24h() {
    try {
      const fc = await fetchUnifiedSeismicFeed("day");
      tState.quakes24h = fc?.features || [];
      quakesLayer.clearLayers();
      for (const f of tState.quakes24h.slice(0, 600)) {
        const coords = f.geometry?.coordinates;
        if (!coords) continue;
        const mag = Number(f.properties?.mag) || 2;
        window.L.circleMarker([coords[1], coords[0]], {
          pane: "quakesPane",
          radius: Math.max(2.5, Math.min(10, mag * 1.35)),
          color: "#ffffff",
          weight: 0.7,
          fillColor: "#f97316",
          fillOpacity: tState.overlays.quakes24h.opacity * 0.75
        }).addTo(quakesLayer);
      }
    } catch {
      /* ignore */
    }
  }

  // Rendering helpers
  function renderBasemaps() {
    const grid = document.getElementById("basemap-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const bm of Object.values(BASEMAPS)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "basemap-card";
      btn.setAttribute("aria-pressed", String(tState.basemap === bm.id));
      btn.innerHTML = `
        <span class="basemap-thumb basemap-thumb--${bm.id}" aria-hidden="true"></span>
        <span class="basemap-label">${escapeHtml(t(`basemap_${bm.id}`))}</span>`;
      btn.addEventListener("click", () => {
        tState.userPickedBasemap = true;
        applyBasemap(bm.id);
      });
      grid.appendChild(btn);
    }
  }

  function renderOverlays() {
    const list = document.getElementById("overlay-list");
    if (!list) return;
    list.innerHTML = "";
    const defs = [
      { key: "tsunamis", swatch: "#0284c7" },
      { key: "dart", swatch: "#0ea5e9" },
      { key: "plates", swatch: getEffectivePlateColor(tState.layerColors.plates, tState.basemap) },
      { key: "faults", swatch: getEffectiveFaultColor(tState.layerColors.faults, tState.basemap) },
      { key: "quakes24h", swatch: "#f97316" }
    ];
    for (const d of defs) {
      const cfg = tState.overlays[d.key];
      const item = document.createElement("div");
      item.className = "layer-item";
      item.innerHTML = `
        <div class="layer-head">
          <label class="layer-label-group">
            <span class="layer-swatch" style="background:${d.swatch}"></span>
            <span class="layer-title-stack">
              <span class="layer-name">${escapeHtml(t(`layer_${d.key}`))}</span>
              <span class="layer-meta">${cfg.loading ? "…" : escapeHtml(t(`layer_${d.key}_meta`))}</span>
            </span>
          </label>
          <span class="switch-wrap">
            <input type="checkbox" class="switch-input" ${cfg.visible ? "checked" : ""} />
            <span class="switch-track"></span>
          </span>
        </div>`;
      const cb = item.querySelector("input");
      cb?.addEventListener("change", () => {
        cfg.visible = cb.checked;
        if (d.key === "tsunamis") {
          cfg.visible ? tsunamiLayer.addTo(map) : map.removeLayer(tsunamiLayer);
        } else if (d.key === "dart") {
          if (cfg.visible) renderDartLayer();
          else map.removeLayer(dartLayer);
        } else if (d.key === "plates") {
          if (cfg.visible) {
            platesLayer.addTo(map);
            loadPlates();
          } else map.removeLayer(platesLayer);
        } else if (d.key === "faults") {
          if (cfg.visible) {
            faultsLayer.addTo(map);
            loadFaults();
          } else map.removeLayer(faultsLayer);
        } else if (d.key === "quakes24h") {
          if (cfg.visible) {
            quakesLayer.addTo(map);
            loadQuakes24h();
          } else map.removeLayer(quakesLayer);
        }
      });
      list.appendChild(item);
    }
  }

  function renderSourceButtons() {
    const grp = document.getElementById("tsu-source-group");
    if (!grp) return;
    grp.innerHTML = "";
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "period-btn";
    allBtn.textContent = t("source_combined");
    allBtn.setAttribute("aria-pressed", String(tState.activeSources.size === LIVE_SOURCE_KEYS.length));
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
      btn.textContent = t(`source_${k}`);
      btn.setAttribute("aria-pressed", String(tState.activeSources.has(k)));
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

  function renderLegend() {
    const container = document.getElementById("carto-legend-container");
    if (!container) return;
    const bm = BASEMAPS[tState.basemap] || BASEMAPS.light;
    const alertRows = TSUNAMI_ALERT_TIERS.map(
      (tier) => `<div class="legend-row"><span class="tsu-swatch" style="background:${tier.color}"></span><span>${escapeHtml(t(`alert_${tier.id}`))}</span></div>`
    ).join("");
    const scaleRows = SOLOVIEV_SCALE.map(
      (s) => `<div class="legend-row"><span class="tsu-swatch" style="background:${s.color}"></span><span class="tsu-scale-label"><strong>I = ${s.intensity}</strong></span><span>${escapeHtml(s.heightLabel)}</span></div>`
    ).join("");
    container.innerHTML = `
      <div class="legend-group">
        <h3 class="legend-subtitle">${escapeHtml(t("legend_alert_title"))}</h3>
        ${alertRows}
      </div>
      <div class="legend-group">
        <h3 class="legend-subtitle">${escapeHtml(t("legend_scale_title"))}</h3>
        ${scaleRows}
      </div>
      <div class="legend-group">
        <h3 class="legend-subtitle">${escapeHtml(t("legend_tectonic_title"))}</h3>
        <div class="legend-row"><span class="tsu-swatch--diamond" style="background:#0284c7"></span><span>${escapeHtml(t("legend_dart"))}</span></div>
        <div class="legend-row"><span class="legend-line" style="background:${getEffectivePlateColor(tState.layerColors.plates, tState.basemap)}"></span><span>${escapeHtml(t("legend_plates"))}</span></div>
        <div class="legend-row"><span class="legend-line" style="background:${getEffectiveFaultColor(tState.layerColors.faults, tState.basemap)}"></span><span>${escapeHtml(t("legend_faults"))}</span></div>
        <div class="legend-row"><span class="tsu-swatch" style="background:#f97316"></span><span>${escapeHtml(t("legend_quakes"))}</span></div>
      </div>
      <div class="legend-ref-card">
        <strong>${escapeHtml(t("legend_ref_title"))}</strong><br>
        ${escapeHtml(t("legend_ref_crs"))}<br>
        ${escapeHtml(t("legend_ref_body", { basemap: t(`basemap_${bm.id}`) }))}
        <div class="legend-ref-actions">
          <button id="open-methodology-btn" type="button" class="btn-secondary">${escapeHtml(t("btn_equations"))}</button>
          <button id="legend-restart-tutorial-btn" type="button" class="btn-secondary">${escapeHtml(t("btn_restart_tutorial"))}</button>
        </div>
      </div>`;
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
      if (tState.spatialFilter?.features?.length) {
        const inside = tState.spatialFilter.features.some((f) => pointInGeoJsonPolygon([it.lon, it.lat], f.geometry));
        if (!inside) return false;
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

  function renderMarkers() {
    tsunamiLayer.clearLayers();
    if (!tState.overlays.tsunamis.visible) return;
    for (const item of tState.filtered) {
      const isSel = tState.selected?.id === item.id;
      const m = window.L.marker([item.lat, item.lon], {
        icon: createTsunamiIcon(item, isSel),
        pane: "tsunamiPane"
      });
      m.on("click", () => {
        renderDetail({ ...item, type: "tsunami" });
      });
      m.addTo(tsunamiLayer);
    }
  }

  function renderList() {
    const container = document.getElementById("tsu-list-items");
    if (!container) return;
    const sorted = [...tState.filtered];
    if (tState.listSort === "height") {
      sorted.sort((a, b) => (b.maxHeightM ?? -1) - (a.maxHeightM ?? -1));
    } else if (tState.listSort === "mag") {
      sorted.sort((a, b) => (b.magnitude ?? -1) - (a.magnitude ?? -1));
    } else if (tState.listSort === "distance" && tState.userLocation) {
      sorted.sort(
        (a, b) =>
          haversineKm(tState.userLocation.lat, tState.userLocation.lon, a.lat, a.lon) -
          haversineKm(tState.userLocation.lat, tState.userLocation.lon, b.lat, b.lon)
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
        const badgeTop = tState.mode === "historical" ? "H max" : (it.sourceLabel || "NOAA").slice(0, 5);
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
            ? `${it.dateStr || it.year || "—"} · ${t(`cause_${it.cause || "earthquake"}`)}`
            : `${it.region || it.sourceLabel || ""} · ${it.time ? formatRelativeTime(it.time) : ""}`;
        const dist = tState.userLocation
          ? ` · ${formatDistanceKm(haversineKm(tState.userLocation.lat, tState.userLocation.lon, it.lat, it.lon))}`
          : "";
        return `
          <button type="button" class="quake-row${tState.selected?.id === it.id ? " is-selected" : ""}" data-id="${escapeHtml(it.id)}">
            <span class="quake-row-mag tsu-row-badge" style="background:${bg};color:#fff;">
              <span class="tsu-row-badge-top">${escapeHtml(badgeTop)}</span>
              <span class="tsu-row-badge-val">${escapeHtml(badgeVal)}</span>
            </span>
            <span class="quake-row-copy">
              <span class="quake-row-place">${escapeHtml(it.name)}</span>
              <span class="quake-row-meta">${escapeHtml(sub + dist)}</span>
            </span>
          </button>`;
      })
      .join("");

    container.querySelectorAll(".quake-row").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = tState.items.find((x) => x.id === btn.dataset.id);
        if (it) {
          map.flyTo([it.lat, it.lon], Math.max(map.getZoom(), 5.5), { duration: 0.65 });
          renderDetail({ ...it, type: "tsunami" });
        }
      });
    });
  }

  // Tsunami Travel-Time Simulator & Green's Law Calculator
  function stopSimulation() {
    if (simTimer) window.clearInterval(simTimer);
    simTimer = null;
    simElapsedH = 0;
    simLayer.clearLayers();
    const btn = document.getElementById("detail-sim-btn");
    const clk = document.getElementById("detail-sim-clock");
    if (btn) btn.textContent = t("sim_start");
    if (clk) clk.textContent = "";
  }

  function drawIsochrones(item, activeH = 0) {
    simLayer.clearLayers();
    const rings = [1, 2, 4, 6];
    for (const hr of rings) {
      const r = waveFrontRadiusMeters(hr, tState.simDepthM);
      window.L.circle([item.lat, item.lon], {
        pane: "simPane",
        radius: r,
        color: "#0284c7",
        weight: 1.1,
        dashArray: "4 6",
        opacity: 0.55,
        fill: false,
        interactive: false
      }).addTo(simLayer);
    }
    if (activeH > 0) {
      const rNow = waveFrontRadiusMeters(activeH, tState.simDepthM);
      window.L.circle([item.lat, item.lon], {
        pane: "simPane",
        radius: rNow,
        color: "#0ea5e9",
        weight: 2.5,
        opacity: 0.92,
        fillColor: "#0ea5e9",
        fillOpacity: 0.1,
        interactive: false
      }).addTo(simLayer);
    }
  }

  function toggleSimulation() {
    const item = tState.selected;
    if (!item || item.type !== "tsunami") return;
    if (simTimer) {
      stopSimulation();
      return;
    }
    const btn = document.getElementById("detail-sim-btn");
    const clk = document.getElementById("detail-sim-clock");
    if (btn) btn.textContent = t("sim_stop");
    simElapsedH = 0.05;
    drawIsochrones(item, simElapsedH);
    simTimer = window.setInterval(() => {
      simElapsedH += 0.12;
      if (simElapsedH > 12) simElapsedH = 0.12;
      drawIsochrones(item, simElapsedH);
      const rKm = Math.round(waveFrontRadiusMeters(simElapsedH, tState.simDepthM) / 1000);
      if (clk) clk.textContent = `T+${formatEta(simElapsedH)} · ${formatInt(rKm)} km`;
    }, 110);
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
          if (simTimer) drawIsochrones(item, simElapsedH);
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

    const etaList = document.getElementById("tsu-eta-list");
    if (etaList) {
      const etas = computeNearestEtas(item.lat, item.lon, tState.simDepthM, tState.userLocation, 4);
      etaList.innerHTML = `
        <div class="tsu-eta-head">${escapeHtml(t("eta_heading"))}</div>
        ${etas
          .map(
            (st) => `
          <div class="tsu-eta-row">
            <span>${st.isUser ? "📍 GPS" : escapeHtml(st.name)} · ${formatInt(Math.round(st.distKm))} km</span>
            <strong>${formatEta(st.etaHours)}</strong>
          </div>`
          )
          .join("")}`;
    }
  }

  document.getElementById("tsu-depth-slider")?.addEventListener("input", (e) => {
    tState.simDepthM = Number(e.target.value);
    if (tState.selected?.type === "tsunami") {
      renderSimCalc(tState.selected);
      if (simTimer) drawIsochrones(tState.selected, simElapsedH);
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

  // Detail card
  const detailCard = document.getElementById("detail-card");
  function renderDetail(item) {
    stopSimulation();
    tState.selected = item;
    if (!detailCard) return;
    if (!item) {
      detailCard.classList.remove("is-open");
      detailCard.setAttribute("aria-hidden", "true");
      renderMarkers();
      return;
    }

    detailCard.classList.add("is-open");
    detailCard.setAttribute("aria-hidden", "false");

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
    const spBtn = document.getElementById("detail-spatial-filter-btn");

    if (spBtn) spBtn.hidden = true;
    if (simBox) simBox.hidden = true;
    if (srcLink) srcLink.hidden = true;

    if (item.type === "plate") {
      const count = tState.items.filter((x) => item.features.some((f) => pointInGeoJsonPolygon([x.lon, x.lat], f.geometry))).length;
      if (badge) badge.style.background = "#0284c7";
      if (prefix) prefix.textContent = "PB";
      if (val) val.textContent = "2002";
      if (place) place.textContent = item.name;
      if (rel) rel.textContent = t("layer_plates_meta");
      if (statusPill) {
        statusPill.textContent = `${t("detail_plate_volcs")}: ${count}`;
        statusPill.className = "status-pill status-pill--info";
      }
      if (srcPill) srcPill.hidden = true;
      if (m1L) m1L.textContent = t("detail_plate_area");
      if (m1V) m1V.textContent = `${((item.areaKm2 || 0) / 1e6).toFixed(1)} M km²`;
      if (m1S) m1S.textContent = "WGS 84";
      if (m2L) m2L.textContent = t("detail_plate_volcs");
      if (m2V) m2V.textContent = String(count);
      if (m2S) m2S.textContent = tState.mode === "live" ? "Live" : "Historical";
      if (metaList) metaList.innerHTML = "";
      if (spBtn) {
        spBtn.hidden = false;
        spBtn.textContent = t("detail_spatial_filter");
        spBtn.onclick = () => {
          tState.spatialFilter = { type: "plate", id: item.id, label: item.name, features: item.features };
          const chip = document.getElementById("spatial-filter-chip");
          if (chip) {
            chip.hidden = false;
            chip.textContent = `${item.name} ×`;
          }
          applyFilters();
        };
      }
      return;
    }

    if (item.type === "dart") {
      if (badge) badge.style.background = "#0284c7";
      if (prefix) prefix.textContent = "DART";
      if (val) val.textContent = item.id.slice(-3);
      if (place) place.textContent = item.name;
      if (rel) rel.textContent = item.basin;
      if (statusPill) {
        statusPill.textContent = "NOAA NDBC";
        statusPill.className = "status-pill status-pill--info";
      }
      if (srcPill) srcPill.hidden = true;
      if (m1L) m1L.textContent = t("detail_coords");
      if (m1V) m1V.textContent = `${item.lat.toFixed(2)}°`;
      if (m1S) m1S.textContent = `${item.lon.toFixed(2)}°`;
      if (m2L) m2L.textContent = t("detail_basin");
      if (m2V) m2V.textContent = "DART®";
      if (m2S) m2S.textContent = item.basin;
      if (metaList) metaList.innerHTML = "";
      if (srcLink && item.url) {
        srcLink.hidden = false;
        srcLink.href = item.url;
        srcLink.textContent = t("detail_link_source");
      }
      return;
    }

    if (item.type === "fault") {
      if (badge) badge.style.background = "#dc2626";
      if (prefix) prefix.textContent = "GEM";
      if (val) val.textContent = item.maxMag ? item.maxMag.toFixed(1) : "—";
      if (place) place.textContent = item.name;
      if (rel) rel.textContent = t("layer_faults_meta");
      if (statusPill) {
        statusPill.textContent = "GEM Active Fault";
        statusPill.className = "status-pill status-pill--warn";
      }
      if (m1L) m1L.textContent = "Length";
      if (m1V) m1V.textContent = `${Math.round(item.lengthKm || 0)} km`;
      if (m1S) m1S.textContent = "Surface trace";
      if (m2L) m2L.textContent = "Mw max (est.)";
      if (m2V) m2V.textContent = item.maxMag ? item.maxMag.toFixed(1) : "—";
      if (m2S) m2S.textContent = "Wells & Coppersmith";
      if (metaList) metaList.innerHTML = "";
      return;
    }

    // Tsunami event
    const bg = tState.mode === "historical" ? heightColor(item.maxHeightM) : ALERT_COLOR_MAP[item.colorCode] || "#0284c7";
    if (badge) badge.style.background = bg;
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
    if (m1S) m1S.textContent = item.depthKm != null ? `${t("detail_metric_depth")}: ${Math.round(item.depthKm)} km` : t(`cause_${item.cause || "earthquake"}`);
    if (m2L) m2L.textContent = t("detail_metric_height");
    if (m2V) m2V.textContent = item.maxHeightM != null ? `${item.maxHeightM} m` : "—";
    if (m2S) m2S.textContent = item.soloviev != null ? `Soloviev I = ${item.soloviev.toFixed(1)}` : item.region || "—";

    if (metaList) {
      const rows = [
        [t("detail_coords"), formatCoords(item.lat, item.lon)],
        [t("detail_cause"), t(`cause_${item.cause || "earthquake"}`)],
        [t("detail_basin"), item.region || item.country || "—"]
      ];
      if (Number.isFinite(item.deaths) && item.deaths > 0) rows.push([t("detail_deaths"), formatInt(item.deaths)]);
      metaList.innerHTML = rows.map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></li>`).join("");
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

    renderMarkers();
  }

  document.getElementById("detail-close-btn")?.addEventListener("click", () => renderDetail(null));
  document.getElementById("detail-recenter-btn")?.addEventListener("click", () => {
    if (tState.selected && Number.isFinite(tState.selected.lat)) {
      map.flyTo([tState.selected.lat, tState.selected.lon], Math.max(map.getZoom(), 6), { duration: 0.6 });
    }
  });
  document.getElementById("spatial-filter-chip")?.addEventListener("click", () => {
    tState.spatialFilter = null;
    document.getElementById("spatial-filter-chip").hidden = true;
    applyFilters();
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
      .map((it) => [it.id, `"${String(it.name).replaceAll('"', '""')}"`, it.dateStr || "", it.lat, it.lon, it.magnitude ?? "", it.maxHeightM ?? "", it.cause || "", it.sourceLabel || "", it.colorCode].join(","))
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
      { title: isHist ? "tut_hist_1_title" : "tut_live_1_title", body: isHist ? "tut_hist_1_body" : "tut_live_1_body", selector: ".mode-switcher", prepare: () => { if (window.innerWidth < 1024) sheetController.close(); } },
      { title: isHist ? "tut_hist_2_title" : "tut_live_2_title", body: isHist ? "tut_hist_2_body" : "tut_live_2_body", selector: isHist ? "#tsu-cause-group" : "#tsu-alert-grid", prepare: () => { sheetController.setActiveTab("filters"); sheetController.open(window.innerWidth < 768 ? "half" : "full"); } },
      { title: isHist ? "tut_hist_3_title" : "tut_live_3_title", body: isHist ? "tut_hist_3_body" : "tut_live_3_body", selector: "#basemap-grid", prepare: () => { sheetController.setActiveTab("layers"); sheetController.open(window.innerWidth < 768 ? "half" : "full"); } },
      { title: isHist ? "tut_hist_4_title" : "tut_live_4_title", body: isHist ? "tut_hist_4_body" : "tut_live_4_body", selector: "#open-methodology-btn", prepare: () => { sheetController.setActiveTab("legend"); sheetController.open(window.innerWidth < 768 ? "half" : "full"); } }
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
      if (Number.isFinite(payload.lat) && Number.isFinite(payload.lon)) {
        map.flyTo([payload.lat, payload.lon], Math.max(map.getZoom(), 6), { duration: 0.7 });
      }
      renderDetail({ ...payload, type: "tsunami" });
    },
    onRequestLiveRefresh: () => loadModeData("live", true, { preserveSelection: true })
  });

  modeLiveBtn?.addEventListener("click", () => { if (tState.mode !== "live") activateMode("live"); });
  modeHistBtn?.addEventListener("click", () => { if (tState.mode !== "historical") activateMode("historical"); });
  document.getElementById("entry-choose-live")?.addEventListener("click", () => activateMode("live", true));
  document.getElementById("entry-choose-hist")?.addEventListener("click", () => {
    activateMode("historical", false);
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
  loadPlates();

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
