/**
 * Entry point for the Global Volcanic Atlas (volcanoes.html).
 * Strict 1:1 visual, cartographic, and UX parity with earthquakes.html:
 * - Same 6-basemap gallery (.basemap-card + .basemap-thumb + referenceUrl + .basemap-dark)
 * - Same theme controller synced with portfolio #themeToggle (`site-theme`)
 * - Same i18n controller synced with portfolio #languageSelect (`site-language`)
 * - Same layer cards (.layer-item + .toggle-switch + opacity sliders)
 * - Same cartographic legend cards (.legend-card + .carto-meta-box)
 * - Same detail-header & spotlight tutorial positioned relative to target controls
 */

import {
  ALERT_TIERS,
  BASEMAPS,
  INITIAL_VIEW,
  MACARONESIA_BOUNDS,
  MORPHOLOGY_TYPES,
  VEI_SCALE
} from "./config.js";
import { fetchHistoricalCatalog, fetchLiveVolcanoes } from "./feeds.js";
import { initVolcanoI18n, subscribeLang, t } from "./i18n.js";
import { initGeolocation } from "../earthquakes/map/geolocation.js";
import { initSheetController } from "../earthquakes/ui/sheetController.js";
import { showToast } from "../earthquakes/ui/toast.js";
import {
  formatCoords,
  getActivePalette,
  getEffectiveFaultColor,
  getEffectivePlateColor,
  haversineKm
} from "../earthquakes/utils/cartography.js";
import { escapeHtml, formatInt } from "../earthquakes/utils/format.js";
import { fetchUnifiedSeismicFeed } from "../earthquakes/utils/seismicFeeds.js";

const ALERT_COLOR_MAP = Object.fromEntries(ALERT_TIERS.map((a) => [a.id, a.color]));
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
  selected: null,
  activeAlerts: new Set(["RED", "ORANGE", "YELLOW", "GREEN"]),
  histSearch: "",
  histType: "all",
  histMinVei: 0,
  overlays: {
    volcanoes: { visible: true, opacity: 0.95 },
    plates: { visible: true, opacity: 0.85 },
    faults: { visible: false, opacity: 0.85 },
    quakes24h: { visible: false, opacity: 0.8 }
  },
  quakes24h: []
};

function createVolcanoIcon(item, isSelected) {
  const color = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";
  const isPulsing =
    vState.mode === "live" && (item.colorCode === "RED" || item.colorCode === "ORANGE");
  const size = isSelected ? 26 : item.colorCode === "RED" ? 22 : item.colorCode === "ORANGE" ? 19 : 16;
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

  let platesGeoLayer = null;
  let faultsGeoLayer = null;

  function restyleVectorLayers() {
    const plateCol = getEffectivePlateColor(vState.basemap, null);
    const faultCol = getEffectiveFaultColor(vState.basemap, null);
    if (platesGeoLayer) {
      platesGeoLayer.setStyle({
        color: plateCol,
        weight: 1.8,
        dashArray: "6 4",
        opacity: vState.overlays.plates.opacity,
        fillOpacity: 0
      });
    }
    if (faultsGeoLayer) {
      faultsGeoLayer.setStyle({
        color: faultCol,
        weight: 1.3,
        opacity: vState.overlays.faults.opacity
      });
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

  // Thematic Vector & Seismic Overlays
  let platesLoaded = false;
  let faultsLoaded = false;
  let quakesLoaded = false;

  async function ensurePlates() {
    if (platesLoaded) return;
    platesLoaded = true;
    try {
      const res = await fetch("data/earthquakes/plates.json");
      if (!res.ok) return;
      const geojson = await res.json();
      platesGeoLayer = window.L.geoJSON(geojson, {
        pane: "platesPane",
        interactive: false
      }).addTo(platesGroup);
      restyleVectorLayers();
    } catch {
      /* ignore */
    }
  }

  async function ensureFaults() {
    if (faultsLoaded) return;
    faultsLoaded = true;
    try {
      const res = await fetch("data/earthquakes/faults.json");
      if (!res.ok) return;
      const geojson = await res.json();
      faultsGeoLayer = window.L.geoJSON(geojson, {
        pane: "faultsPane",
        renderer: window.L.canvas({ pane: "faultsPane" }),
        interactive: false
      }).addTo(faultsGroup);
      restyleVectorLayers();
    } catch {
      /* ignore */
    }
  }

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
      if (vState.selected) renderDetail(vState.selected);
    } catch {
      /* ignore */
    }
  }

  ensurePlates();
  // Silently preload 24h quakes in background so volcano detail card always shows nearby seismic count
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

  // Geolocation button
  const locateBtn = document.getElementById("locate-me-button");
  if (locateBtn) initGeolocation(map, locateBtn);

  // Basemap Gallery UI (exact .basemap-card + .basemap-thumb design from layerPanel.js)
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

  // Thematic Overlays UI (exact .layer-item + .toggle-switch + opacity slider design)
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
      metaEl.textContent = t(`layer_${key}_meta`);

      titleStack.append(nameEl, metaEl);
      labelGroup.appendChild(titleStack);

      const switchWrap = document.createElement("span");
      switchWrap.className = "toggle-switch";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.id = inputId;
      checkbox.checked = cfg.visible;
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

      if (cfg.visible) {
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
      }

      overlayList.appendChild(item);
    }
  }

  // Cartographic Legend UI (exact .legend-card + .carto-meta-box design from legend.js)
  function renderLegend() {
    const container = document.getElementById("carto-legend-container");
    if (!container) return;
    const bm = BASEMAPS[vState.basemap] || BASEMAPS.light;
    const bmLabel = t(`basemap_${bm.id}`);
    const palette = getActivePalette(vState.basemap);
    const plateCol = getEffectivePlateColor(vState.basemap, null);
    const faultCol = getEffectiveFaultColor(vState.basemap, null);

    const alertRows = ALERT_TIERS.map(
      (tier) => `
        <div class="legend-depth-row">
          <span class="volc-swatch" style="background:${tier.color}"></span>
          <span>${escapeHtml(t(`alert_${tier.id}`))}</span>
        </div>`
    ).join("");

    const veiGradient = VEI_SCALE.map(
      (v, idx) => `${v.color} ${Math.round((idx / (VEI_SCALE.length - 1)) * 100)}%`
    ).join(", ");

    const veiRows = VEI_SCALE.map(
      (row) => `
        <div class="legend-depth-row">
          <span class="volc-swatch" style="background:${row.color}"></span>
          <strong class="mono" style="min-width:48px;font-size:11px;">${escapeHtml(row.label)}</strong>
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
            <span class="legend-depth-dot" style="background:#6366f1;border-color:#ffffff"></span>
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

  // Detail card refs (exact earthquakes detail-header structure)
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
  const detailMetaList = document.getElementById("detail-meta-list");
  const detailRecenter = document.getElementById("detail-recenter-btn");
  const detailNoticeLink = document.getElementById("detail-source-link");
  const detailGvpLink = document.getElementById("detail-alt-link");
  const detailMethodBtn = document.getElementById("detail-methodology-btn");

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
    renderMarkers();

    if (!item) {
      detailCard?.classList.remove("is-open");
      detailCard?.setAttribute("aria-hidden", "true");
      document.body.classList.remove("detail-open");
      return;
    }

    if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }

    const color = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";
    if (detailBadge) {
      detailBadge.style.backgroundColor = color;
      detailBadge.style.color = item.colorCode === "YELLOW" ? "#141923" : "#ffffff";
    }
    if (detailPrefix) detailPrefix.textContent = "VEI";
    if (detailVal) detailVal.textContent = item.maxVei != null ? String(item.maxVei) : "—";
    if (detailPlace) detailPlace.textContent = item.name;
    if (detailTime) detailTime.textContent = item.country || "Global";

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
    if (detailM1Sub) detailM1Sub.textContent = t(`type_${item.type}`) || item.type;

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
        item.maxVei != null ? `VEI ${item.maxVei} · ${t(`vei_${Math.min(7, item.maxVei)}`)}` : "—";
    }

    if (detailMetaList) {
      detailMetaList.innerHTML = "";
      addMetaRow(t("detail_coords"), formatCoords(item.lat, item.lon));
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

    detailCard?.classList.add("is-open");
    detailCard?.setAttribute("aria-hidden", "false");
    document.body.classList.add("detail-open");
  }

  detailClose?.addEventListener("click", () => renderDetail(null));
  detailRecenter?.addEventListener("click", () => {
    if (vState.selected) {
      map.flyTo([vState.selected.lat, vState.selected.lon], Math.max(map.getZoom(), 7), {
        duration: 0.75
      });
    }
  });

  function renderAlertChips() {
    const grid = document.getElementById("volc-alert-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const counts = { RED: 0, ORANGE: 0, YELLOW: 0, GREEN: 0 };
    for (const it of vState.items) {
      if (counts[it.colorCode] != null) counts[it.colorCode] += 1;
    }

    for (const tier of ALERT_TIERS.filter((a) => a.id !== "HISTORICAL")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mag-chip";
      const active = vState.activeAlerts.has(tier.id);
      btn.setAttribute("aria-pressed", String(active));

      const left = document.createElement("span");
      left.className = "mag-chip-left";

      const dot = document.createElement("span");
      dot.className = "mag-chip-dot";
      dot.style.backgroundColor = tier.color;

      const lbl = document.createElement("span");
      lbl.className = "mag-chip-label";
      lbl.textContent = t(`alert_${tier.id}`);

      left.append(dot, lbl);

      const countSpan = document.createElement("span");
      countSpan.className = "mag-chip-count";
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

  function applyFilters() {
    if (vState.mode === "live") {
      vState.filtered = vState.items.filter((it) => vState.activeAlerts.has(it.colorCode));
    } else {
      const q = vState.histSearch.trim().toLowerCase();
      vState.filtered = vState.items.filter((it) => {
        if (vState.histType !== "all" && it.type !== vState.histType) return false;
        if ((it.maxVei ?? 0) < vState.histMinVei) return false;
        if (q && !`${it.name} ${it.country}`.toLowerCase().includes(q)) return false;
        return true;
      });
    }
    const countEl = document.getElementById("count-pill-text");
    if (countEl) {
      countEl.textContent = `${formatInt(vState.filtered.length)} / ${formatInt(vState.items.length)}`;
    }
    renderMarkers();
  }

  function renderMarkers() {
    volcanoGroup.clearLayers();
    if (!vState.overlays.volcanoes.visible) return;

    for (const item of vState.filtered) {
      const isSelected = vState.selected?.id === item.id;
      const marker = window.L.marker([item.lat, item.lon], {
        pane: "volcanoesPane",
        icon: createVolcanoIcon(item, isSelected)
      });
      marker.bindTooltip(`${escapeHtml(item.name)} (${escapeHtml(item.country)})`, {
        direction: "top",
        offset: [0, -8],
        className: "geo-tooltip"
      });
      marker.on("click", () => renderDetail(item));
      marker.addTo(volcanoGroup);
    }
  }

  // Search & focus controls
  document.getElementById("volc-search-input")?.addEventListener("input", (e) => {
    vState.histSearch = e.target.value || "";
    applyFilters();
  });

  document.getElementById("focus-macaronesia-btn")?.addEventListener("click", () => {
    map.flyToBounds(MACARONESIA_BOUNDS, { padding: [24, 24], duration: 0.85 });
    if (window.innerWidth < 768 && sheetController.getSnap() === "full") {
      sheetController.close();
    }
  });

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

  // Fullscreen toggle
  const fsBtn = document.getElementById("eq-fullscreen-btn");
  fsBtn?.addEventListener("click", () => {
    const exp = !document.body.classList.contains("eq-expanded");
    document.body.classList.toggle("eq-expanded", exp);
    document.querySelector(".eq-scope")?.classList.toggle("is-expanded", exp);
    fsBtn.setAttribute("aria-pressed", String(exp));
    window.setTimeout(() => map.invalidateSize({ pan: false }), 80);
    window.setTimeout(() => map.invalidateSize({ pan: false }), 280);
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

  // Spotlight Guided Tutorial (exact earthquakes tutorial positioning & dots)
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
        title: "tut_1_title",
        body: "tut_1_body",
        selector: ".mode-switcher",
        prepare: () => {
          if (window.innerWidth < 1024) sheetController.close();
        }
      },
      {
        title: isHist ? "tut_hist_2_title" : "tut_2_title",
        body: isHist ? "tut_hist_2_body" : "tut_2_body",
        selector: isHist ? "#volc-search-input" : "#volc-alert-grid",
        prepare: () => {
          sheetController.setActiveTab("filters");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        title: "tut_3_title",
        body: "tut_3_body",
        selector: "#basemap-grid",
        prepare: () => {
          sheetController.setActiveTab("layers");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        title: "tut_4_title",
        body: "tut_4_body",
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
    const cw = Math.min(340, vw - 24);
    tutCard.style.width = `${cw}px`;
    const ch = tutCard.offsetHeight || 190;
    const margin = 12;

    if (!target || target.offsetParent === null) {
      tutSpotlight.hidden = true;
      tutCard.style.left = `${Math.round((vw - cw) / 2)}px`;
      tutCard.style.top = `${Math.round((vh - ch) / 2)}px`;
      return;
    }

    const rect = target.getBoundingClientRect();
    const pad = 6;
    tutSpotlight.hidden = false;
    tutSpotlight.style.left = `${Math.max(4, rect.left - pad)}px`;
    tutSpotlight.style.top = `${Math.max(4, rect.top - pad)}px`;
    tutSpotlight.style.width = `${Math.min(vw - 8, rect.width + pad * 2)}px`;
    tutSpotlight.style.height = `${Math.min(vh - 8, rect.height + pad * 2)}px`;

    let left;
    let top;
    if (vw < 768) {
      top = rect.top > vh * 0.45 ? Math.max(margin + 12, rect.top - ch - 16) : Math.min(vh - ch - margin, rect.bottom + 16);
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

  // Data loading per mode
  async function loadModeData(mode, silent = false) {
    const statusEl = document.getElementById("feed-status-text");
    if (statusEl) statusEl.textContent = t("feed_loading");
    renderDetail(null);

    try {
      if (mode === "live") {
        const res = await fetchLiveVolcanoes();
        vState.items = res.items;
        if (statusEl) {
          statusEl.textContent = t("feed_status_live", {
            count: formatInt(res.items.length),
            usgs: res.stats.usgsCount,
            eonet: res.stats.eonetCount
          });
        }
        renderAlertChips();
        if (res.partialWarning) showToast(t("toast_error"), "warn", 3500);
        else if (!silent) showToast(t("toast_loaded", { count: res.items.length }), "success", 2200);
      } else {
        const res = await fetchHistoricalCatalog();
        vState.items = res.items;
        if (statusEl) {
          statusEl.textContent = t("feed_status_hist", { count: formatInt(res.items.length) });
        }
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

  function activateMode(mode, silent = false) {
    const next = mode === "historical" ? "historical" : "live";
    vState.mode = next;
    modeLiveBtn?.setAttribute("aria-pressed", String(next === "live"));
    modeHistBtn?.setAttribute("aria-pressed", String(next === "historical"));
    if (liveFiltersWrap) liveFiltersWrap.hidden = next !== "live";
    if (histFiltersWrap) histFiltersWrap.hidden = next !== "historical";
    if (brandSub) brandSub.textContent = t(next === "live" ? "brand_sub_live" : "brand_sub_hist");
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
  renderAlertChips();
  renderHistControls();
  renderLegend();

  subscribeLang(() => {
    renderBasemaps();
    renderOverlays();
    renderAlertChips();
    renderHistControls();
    renderLegend();
    syncThemeButton(vState.uiTheme);
    const attrToggle = document.querySelector("#eq-stage .leaflet-control-attribution .attr-toggle");
    if (attrToggle) attrToggle.textContent = t("map_credits");
    if (brandSub) brandSub.textContent = t(vState.mode === "live" ? "brand_sub_live" : "brand_sub_hist");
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
    loadModeData("live", true);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
