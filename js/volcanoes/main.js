/**
 * Entry point for the Global Volcano Observatory (volcanoes.html).
 * Mirrors the cartographic design, responsive sheet, dark/light theme,
 * Live vs Historical mode architecture, and tectonic correlation of earthquakes.html.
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
import { initSheetController } from "../earthquakes/ui/sheetController.js";
import { showToast } from "../earthquakes/ui/toast.js";
import { formatCoords, haversineKm } from "../earthquakes/utils/cartography.js";
import { formatInt } from "../earthquakes/utils/format.js";
import { fetchUnifiedSeismicFeed } from "../earthquakes/utils/seismicFeeds.js";

const ALERT_COLOR_MAP = Object.fromEntries(ALERT_TIERS.map((a) => [a.id, a.color]));

const vState = {
  mode: "live", // "live" | "historical"
  basemap: "light",
  items: [],
  filtered: [],
  selected: null,
  activeAlerts: new Set(["RED", "ORANGE", "YELLOW", "GREEN", "HISTORICAL"]),
  histSearch: "",
  histType: "all",
  histMinVei: 0,
  overlays: {
    volcanoes: true,
    plates: true,
    faults: false,
    quakes24h: false
  },
  quakes24h: []
};

function createVolcanoIcon(item, isSelected) {
  const color = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";
  const isPulsing = vState.mode === "live" && (item.colorCode === "RED" || item.colorCode === "ORANGE");
  const size = isSelected ? 26 : item.colorCode === "RED" ? 22 : 18;
  const pulseHtml = isPulsing ? `<span class="volc-pulse-ring" style="border-color:${color}"></span>` : "";

  return window.L.divIcon({
    className: `volc-marker-wrap${isSelected ? " is-selected" : ""}`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;">
        ${pulseHtml}
        <svg class="volc-marker-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
          <polygon points="12,3 22,20 2,20" fill="${color}" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
        </svg>
      </div>
    `
  });
}

function initThemeSync() {
  const btn = document.getElementById("theme-toggle-btn");
  function syncTheme() {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    btn?.setAttribute("aria-pressed", String(isDark));
  }
  btn?.addEventListener("click", () => {
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const next = isDark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("theme", next);
    } catch {
      /* ignore */
    }
    syncTheme();
  });
  syncTheme();
}

function bootstrap() {
  if (!window.L) return;
  initVolcanoI18n();
  initThemeSync();

  const map = window.L.map("map", {
    center: INITIAL_VIEW.center,
    zoom: INITIAL_VIEW.zoom,
    minZoom: INITIAL_VIEW.minZoom,
    maxZoom: INITIAL_VIEW.maxZoom,
    zoomControl: false,
    worldCopyJump: true
  });

  window.L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
  const attrCtrl = map.attributionControl;
  if (attrCtrl) {
    attrCtrl.setPrefix(
      `<button type="button" class="attr-toggle" aria-expanded="false">${t("map_credits")}</button>`
    );
    const attrEl = attrCtrl.getContainer();
    attrEl?.addEventListener("click", (e) => {
      const toggle = e.target.closest(".attr-toggle");
      if (!toggle) return;
      const expanded = attrEl.classList.toggle("is-expanded");
      toggle.setAttribute("aria-expanded", String(expanded));
    });
  }

  let currentBaseLayer = null;
  function setBasemap(key) {
    const cfg = BASEMAPS[key] || BASEMAPS.light;
    vState.basemap = cfg.id;
    if (currentBaseLayer) map.removeLayer(currentBaseLayer);
    currentBaseLayer = window.L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom
    }).addTo(map);
    currentBaseLayer.bringToBack();
    for (const b of document.querySelectorAll("[data-basemap]")) {
      b.setAttribute("aria-pressed", String(b.dataset.basemap === cfg.id));
    }
  }
  setBasemap(
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
  );

  const volcanoGroup = window.L.layerGroup().addTo(map);
  const platesGroup = window.L.layerGroup().addTo(map);
  const faultsGroup = window.L.layerGroup();
  const quakesGroup = window.L.layerGroup();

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
      window.L.geoJSON(geojson, {
        style: { color: "#0284c7", weight: 1.4, opacity: 0.55, fillOpacity: 0 }
      }).addTo(platesGroup);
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
      window.L.geoJSON(geojson, {
        style: { color: "#f59e0b", weight: 1.2, opacity: 0.65 }
      }).addTo(faultsGroup);
    } catch {
      /* ignore */
    }
  }

  async function ensureQuakes24h() {
    if (quakesLoaded) return;
    quakesLoaded = true;
    try {
      const res = await fetchUnifiedSeismicFeed({ feedKey: "day" });
      const feats = Array.isArray(res?.geojson?.features) ? res.geojson.features : [];
      vState.quakes24h = feats;
      quakesGroup.clearLayers();
      for (const f of feats) {
        const [lng, lat, depth] = f.geometry?.coordinates || [];
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const mag = Number(f.properties?.mag ?? 1);
        window.L.circleMarker([lat, lng], {
          radius: Math.max(2.5, Math.min(8, mag * 1.1)),
          color: "#ffffff",
          weight: 0.8,
          fillColor: "#6366f1",
          fillOpacity: 0.65
        })
          .bindTooltip(`M ${mag.toFixed(1)} · ${Math.round(depth ?? 10)} km`)
          .addTo(quakesGroup);
      }
    } catch {
      /* ignore */
    }
  }

  ensurePlates();

  const sheetController = initSheetController({
    onSnapChange: () => {
      window.setTimeout(() => map.invalidateSize({ pan: false }), 240);
    }
  });

  // Detail card refs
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
  const detailM2Label = document.getElementById("detail-metric2-label");
  const detailM2Val = document.getElementById("detail-metric2-val");
  const detailMetaList = document.getElementById("detail-meta-list");
  const detailRecenter = document.getElementById("detail-recenter-btn");
  const detailNoticeLink = document.getElementById("detail-source-link");
  const detailGvpLink = document.getElementById("detail-alt-link");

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
          : `${item.colorCode} · ${item.alertLevel}`;
    }
    if (detailSourcePill) {
      detailSourcePill.textContent = item.source;
      detailSourcePill.hidden = false;
    }

    if (detailM1Label) detailM1Label.textContent = t("detail_elev");
    if (detailM1Val) detailM1Val.textContent = item.elev != null ? `${formatInt(item.elev)} m` : "—";
    if (detailM2Label) detailM2Label.textContent = t("detail_last_year");
    if (detailM2Val) {
      detailM2Val.textContent =
        item.lastYear != null
          ? item.lastYear < 0
            ? `${Math.abs(item.lastYear)} BCE`
            : String(item.lastYear)
          : "—";
    }

    if (detailMetaList) {
      detailMetaList.innerHTML = "";
      addMetaRow(t("detail_coords"), formatCoords(item.lat, item.lon));
      addMetaRow(t("detail_type"), t(`type_${item.type}`) || item.type);
      addMetaRow(t("detail_setting"), t(`setting_${item.setting}`) || item.setting);
      addMetaRow(t("detail_obs"), item.observatory || item.source);

      if (vState.quakes24h.length > 0) {
        const nearby = vState.quakes24h.filter((q) => {
          const [qlng, qlat] = q.geometry?.coordinates || [];
          return Number.isFinite(qlat) && haversineKm(item.lat, item.lon, qlat, qlng) <= 150;
        }).length;
        addMetaRow(t("detail_nearby_quakes"), String(nearby));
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
    if (!vState.overlays.volcanoes) return;

    for (const item of vState.filtered) {
      const isSelected = vState.selected?.id === item.id;
      const marker = window.L.marker([item.lat, item.lon], {
        icon: createVolcanoIcon(item, isSelected)
      });
      marker.bindTooltip(`${item.name} (${item.country})`, { direction: "top", offset: [0, -8] });
      marker.on("click", () => renderDetail(item));
      marker.addTo(volcanoGroup);
    }
  }

  // Render filter controls
  function renderAlertChips() {
    const grid = document.getElementById("volc-alert-grid");
    if (!grid) return;
    grid.innerHTML = "";
    for (const tier of ALERT_TIERS.filter((a) => a.id !== "HISTORICAL")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "volc-alert-chip";
      btn.setAttribute("aria-pressed", String(vState.activeAlerts.has(tier.id)));
      btn.innerHTML = `<span>${t(`alert_${tier.id}`)}</span><span class="volc-swatch" style="background:${tier.color}"></span>`;
      btn.addEventListener("click", () => {
        if (vState.activeAlerts.has(tier.id)) {
          vState.activeAlerts.delete(tier.id);
        } else {
          vState.activeAlerts.add(tier.id);
        }
        renderAlertChips();
        applyFilters();
      });
      grid.appendChild(btn);
    }
  }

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

  function renderLegend() {
    const alertList = document.getElementById("volc-legend-alerts");
    if (alertList) {
      alertList.innerHTML = "";
      for (const tier of ALERT_TIERS) {
        const li = document.createElement("li");
        li.className = "legend-item";
        li.innerHTML = `<span class="volc-swatch" style="background:${tier.color}"></span><span>${t(`alert_${tier.id}`)}</span>`;
        alertList.appendChild(li);
      }
    }
    const veiList = document.getElementById("volc-legend-vei");
    if (veiList) {
      veiList.innerHTML = "";
      for (const row of VEI_SCALE) {
        const li = document.createElement("li");
        li.className = "legend-item";
        li.innerHTML = `<span class="volc-swatch" style="background:${row.color}"></span><span class="volc-vei-badge">${row.label}</span><span>${t(row.descKey)}</span>`;
        veiList.appendChild(li);
      }
    }
  }

  // Layers & basemap buttons
  document.getElementById("basemap-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-basemap]");
    if (btn) setBasemap(btn.dataset.basemap);
  });

  document.getElementById("overlay-list")?.addEventListener("change", (e) => {
    const input = e.target.closest("[data-overlay]");
    if (!input) return;
    const key = input.dataset.overlay;
    const checked = input.checked;
    vState.overlays[key] = checked;
    if (key === "volcanoes") renderMarkers();
    if (key === "plates") {
      if (checked) {
        ensurePlates();
        platesGroup.addTo(map);
      } else {
        map.removeLayer(platesGroup);
      }
    }
    if (key === "faults") {
      if (checked) {
        ensureFaults();
        faultsGroup.addTo(map);
      } else {
        map.removeLayer(faultsGroup);
      }
    }
    if (key === "quakes24h") {
      if (checked) {
        ensureQuakes24h();
        quakesGroup.addTo(map);
      } else {
        map.removeLayer(quakesGroup);
      }
    }
  });

  // Search input
  document.getElementById("volc-search-input")?.addEventListener("input", (e) => {
    vState.histSearch = e.target.value || "";
    applyFilters();
  });

  // Focus Macaronesia
  document.getElementById("focus-macaronesia-btn")?.addEventListener("click", () => {
    map.fitBounds(MACARONESIA_BOUNDS, { padding: [24, 24] });
  });

  // Map toolbar
  document.getElementById("zoom-in-btn")?.addEventListener("click", () => map.zoomIn());
  document.getElementById("zoom-out-btn")?.addEventListener("click", () => map.zoomOut());
  document.getElementById("reset-view-btn")?.addEventListener("click", () => {
    map.setView(INITIAL_VIEW.center, INITIAL_VIEW.zoom);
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
    window.setTimeout(() => map.invalidateSize({ pan: false }), 120);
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
  document.getElementById("open-methodology-btn")?.addEventListener("click", openMethodology);
  document.getElementById("methodology-close-btn")?.addEventListener("click", closeMethodology);
  mBackdrop?.addEventListener("click", closeMethodology);

  // Tutorial (starts only after user chooses mode!)
  const tutRoot = document.getElementById("tutorial-root");
  const tutTitle = document.getElementById("tutorial-title");
  const tutDesc = document.getElementById("tutorial-desc");
  const tutBadge = document.getElementById("tutorial-step-badge");
  const tutPrev = document.getElementById("tutorial-prev-btn");
  const tutNext = document.getElementById("tutorial-next-btn");
  const tutSkip = document.getElementById("tutorial-skip-btn");
  let tutIdx = -1;

  function getTutSteps() {
    const isHist = vState.mode === "historical";
    return [
      { title: "tut_1_title", body: "tut_1_body", tab: null },
      { title: isHist ? "tut_hist_2_title" : "tut_2_title", body: isHist ? "tut_hist_2_body" : "tut_2_body", tab: "filters" },
      { title: "tut_3_title", body: "tut_3_body", tab: "layers" },
      { title: "tut_4_title", body: "tut_4_body", tab: "legend" }
    ];
  }

  function renderTutStep(idx) {
    const steps = getTutSteps();
    tutIdx = idx;
    const step = steps[idx];
    if (!step) return;
    if (step.tab) {
      sheetController.setActiveTab(step.tab);
      sheetController.open(window.innerWidth < 768 ? "half" : "full");
    }
    if (tutBadge) tutBadge.textContent = `${idx + 1} / ${steps.length}`;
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
        window.localStorage.setItem(`volcanoes-tutorial-done-${vState.mode}`, "1");
      } catch {
        /* ignore */
      }
    }
  }

  function maybeAutoStartTutorial(mode) {
    try {
      if (window.localStorage.getItem(`volcanoes-tutorial-done-${mode}`) === "1") return;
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
  document.getElementById("tutorial-restart-btn")?.addEventListener("click", startTutorial);
  document.getElementById("open-tutorial-btn")?.addEventListener("click", startTutorial);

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

  renderAlertChips();
  renderHistControls();
  renderLegend();

  subscribeLang(() => {
    renderAlertChips();
    renderHistControls();
    renderLegend();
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
