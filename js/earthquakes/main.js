/**
 * Native portfolio entry point for Earthquakes Atlas (portfolio/earthquakes.html):
 * Wires i18n, theme sync, Leaflet map, tectonic/fault overlays, right-sidebar/bottom-sheet
 * controls, scientific methodology modal, guided tutorial, fullscreen stage toggle,
 * and unified USGS + IPMA real-time seismic feeds.
 */

import { DATA_SOURCES, PORTUGAL_SEISMIC_BOUNDS } from "./config.js";
import { initI18nController, t } from "./i18n/index.js";
import {
  emit,
  setAppMode,
  setFeedData,
  setHistoricalData,
  setSelectedItem,
  setSpatialFilter,
  state,
  subscribe
} from "./state.js";
import { createMap, resetGlobalView } from "./map/mapInit.js";
import { createEarthquakeLayer } from "./map/earthquakeLayer.js";
import { createOverlayManager } from "./map/overlayLayers.js";
import { initGeolocation } from "./map/geolocation.js";
import { initThemeController } from "./ui/theme.js";
import { initSheetController } from "./ui/sheetController.js";
import { initFiltersUI } from "./ui/filters.js";
import { initTimelineUI } from "./ui/timeline.js";
import { initLayerPanelUI } from "./ui/layerPanel.js";
import { initLegendUI } from "./ui/legend.js";
import { initQuakeList } from "./ui/quakeList.js";
import { initDetailPanel } from "./ui/detailPanel.js";
import { initCrossSection } from "./ui/crossSection.js";
import { initAlertsModal } from "./ui/alertsModal.js";
import { initMethodologyModal } from "./ui/methodology.js";
import { initTutorial } from "./ui/tutorial.js";
import { initFileIO } from "./ui/fileIO.js";
import { showToast } from "./ui/toast.js";
import { formatCoords, haversineKm, translatePlateName } from "./utils/cartography.js";
import { formatInt } from "./utils/format.js";
import {
  computeTotalRadiatedEnergy,
  detectSeismicSwarm,
  playSeismicChime,
  unlockSeismicAudio
} from "./utils/observatory.js";
import { alertPayloadToFeature, recordAlertHistory } from "./utils/seismicAlerts.js";
import { fetchUnifiedSeismicFeed } from "./utils/seismicFeeds.js";
import {
  fetchHistoricalUsgsCatalog,
  fetchJsonAsset,
  getMmiColor
} from "./utils/usgsArchive.js";

let activeRequestSeq = 0;

async function loadSeismicFeed({
  feedKey = state.feedKey,
  dataSource = state.dataSource,
  activeSources = state.activeSources,
  forceRefresh = false,
  silent = false
} = {}) {
  const reqId = ++activeRequestSeq;
  state.isLoadingFeed = true;
  emit("feed:loading", true);

  try {
    const result = await fetchUnifiedSeismicFeed({
      feedKey,
      dataSource,
      activeSources,
      forceRefresh
    });
    if (reqId !== activeRequestSeq) return;

    setFeedData(result.feed.key, result.geojson, {
      dataSource: result.dataSource,
      activeSources: result.activeSources,
      stats: result.stats,
      nowMs: result.nowMs
    });

    if (result.partialWarning === "ipma_unavailable") {
      showToast(t("feed_partial_ipma_warn"), "warn", 4200);
    } else if (result.partialWarning === "usgs_unavailable") {
      showToast(t("feed_partial_usgs_warn"), "warn", 4200);
    } else if (!silent) {
      const badge = result.badge || DATA_SOURCES[result.dataSource]?.badge || "USGS + IPMA";
      showToast(
        t("feed_loaded_toast", {
          count: result.geojson.features?.length ?? 0,
          period: `${t(`period_${result.feed.key}_sub`)} · ${badge}`
        }),
        "success",
        2400
      );
    }
  } catch (err) {
    if (reqId !== activeRequestSeq) return;
    console.error("Seismic feed fetch error:", err);
    showToast(t("feed_error_toast"), "error", 4500);
  } finally {
    if (reqId === activeRequestSeq) {
      state.isLoadingFeed = false;
      emit("feed:loading", false);
    }
  }
}

async function loadHistoricalArchive(map, { queryPatch = null, silent = false } = {}) {
  const reqId = ++activeRequestSeq;
  const query = {
    ...state.historicalQuery,
    ...(queryPatch || {})
  };
  state.isLoadingFeed = true;
  emit("feed:loading", true);

  const histStatusEl = document.getElementById("hist-status-text");
  if (histStatusEl) histStatusEl.textContent = t("hist_loading");

  try {
    const result = await fetchHistoricalUsgsCatalog({
      ...query,
      bounds: query.scope === "viewport" ? map.getBounds() : null
    });
    if (reqId !== activeRequestSeq) return;

    setHistoricalData(result.geojson, {
      minTime: result.minTime,
      maxTime: result.maxTime,
      query,
      totalMatched: result.totalMatched,
      nowMs: result.nowMs
    });

    const count = result.geojson.features?.length ?? 0;
    if (histStatusEl) {
      histStatusEl.textContent = t("hist_loaded_status", {
        count: formatInt(count),
        mag: Number(query.minMag).toFixed(1)
      });
    }
    if (!silent) {
      showToast(
        t("hist_loaded_toast", { count: formatInt(count) }),
        "success",
        2400
      );
    }
  } catch (err) {
    if (reqId !== activeRequestSeq) return;
    console.error("Historical USGS fetch error:", err);
    if (histStatusEl) histStatusEl.textContent = t("feed_error_toast");
    showToast(t("feed_error_toast"), "error", 4500);
  } finally {
    if (reqId === activeRequestSeq) {
      state.isLoadingFeed = false;
      emit("feed:loading", false);
    }
  }
}

function initMapChrome(map, sheetController, methodology, tutorial, getAlertsModal) {
  const zoomInBtn = document.getElementById("zoom-in-btn");
  const zoomOutBtn = document.getElementById("zoom-out-btn");
  const resetViewBtn = document.getElementById("reset-view-btn");
  const locateBtn = document.getElementById("locate-me-button");
  const tutorialBtn = document.getElementById("tutorial-restart-btn");
  const fullscreenBtn = document.getElementById("eq-fullscreen-btn");
  const coordsEl = document.getElementById("coords-readout");
  const stageEl = document.getElementById("eq-stage");

  zoomInBtn?.addEventListener("click", () => map.zoomIn());
  zoomOutBtn?.addEventListener("click", () => map.zoomOut());
  resetViewBtn?.addEventListener("click", () => resetGlobalView(map));
  tutorialBtn?.addEventListener("click", () => tutorial.start());

  function setExpanded(expanded) {
    document.body.classList.toggle("eq-expanded", expanded);
    document.querySelector(".eq-scope")?.classList.toggle("is-expanded", expanded);
    fullscreenBtn?.setAttribute("aria-pressed", String(expanded));
    window.setTimeout(() => map.invalidateSize({ pan: false }), 60);
    window.setTimeout(() => map.invalidateSize({ pan: false }), 280);
  }

  fullscreenBtn?.addEventListener("click", () => {
    setExpanded(!document.body.classList.contains("eq-expanded"));
  });

  if (typeof ResizeObserver === "function" && stageEl) {
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });
    ro.observe(stageEl);
  }

  let geoController = null;
  if (locateBtn) {
    geoController = initGeolocation(map, locateBtn);
  }

  const countPillBtn = document.getElementById("count-pill-btn");
  countPillBtn?.addEventListener("click", () => {
    sheetController.setActiveTab("list");
    sheetController.open(window.innerWidth < 768 ? "half" : "full");
  });

  if (coordsEl) {
    const updateCenter = () => {
      const c = map.getCenter();
      coordsEl.textContent = formatCoords(c.lat, c.lng);
    };
    map.on("mousemove", (ev) => {
      coordsEl.textContent = formatCoords(ev.latlng.lat, ev.latlng.lng);
    });
    map.on("moveend", updateCenter);
    updateCenter();
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    const alerts = getAlertsModal?.();
    if (tutorial.isOpen()) {
      tutorial.close({ persist: true });
    } else if (alerts?.isOpen()) {
      alerts.close();
    } else if (methodology.isOpen()) {
      methodology.close();
    } else if (state.selectedItem) {
      setSelectedItem(null);
    } else if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    } else if (document.body.classList.contains("eq-expanded")) {
      setExpanded(false);
    }
  });

  map.on("click", () => {
    if (window.innerWidth < 768 && sheetController.getSnap() === "full") {
      sheetController.close();
    }
  });

  return { geoController };
}

function bootstrap() {
  initI18nController(document.getElementById("lang-select"));
  initThemeController(document.getElementById("theme-toggle-btn"));

  const { map, renderers } = createMap("map");
  const eqLayer = createEarthquakeLayer(map, renderers.quakes);
  const overlayManager = createOverlayManager(map, renderers, eqLayer);
  const sheetController = initSheetController();
  const methodology = initMethodologyModal();
  const tutorial = initTutorial({ sheetController });

  initFiltersUI({
    onSelectSource: (nextSources) =>
      loadSeismicFeed({ feedKey: state.feedKey, activeSources: nextSources }),
    onSelectFeed: (feedKey) =>
      loadSeismicFeed({ feedKey, activeSources: state.activeSources }),
    onRefresh: () =>
      loadSeismicFeed({
        feedKey: state.feedKey,
        activeSources: state.activeSources,
        forceRefresh: true
      }),
    onFocusPortugal: () => {
      map.flyToBounds(PORTUGAL_SEISMIC_BOUNDS, {
        padding: [28, 28],
        duration: 0.85
      });
      if (window.innerWidth < 768 && sheetController.getSnap() === "full") {
        sheetController.close();
      }
    }
  });

  initTimelineUI();
  initLayerPanelUI(overlayManager);
  initLegendUI({
    onOpenMethodology: (section) => methodology.open(section),
    onStartTutorial: () => tutorial.start()
  });
  initFileIO(overlayManager, sheetController);

  const shakeMapLayerGroup = window.L ? window.L.layerGroup().addTo(map) : null;

  async function renderShakeMapOverlay(prod, active) {
    if (!shakeMapLayerGroup || !window.L) return;
    shakeMapLayerGroup.clearLayers();
    if (!active || !prod) return;

    try {
      const tasks = [];
      if (prod.mmiContoursUrl) {
        tasks.push(
          fetchJsonAsset(prod.mmiContoursUrl).then((geojson) => {
            if (!geojson) return;
            window.L.geoJSON(geojson, {
              style: (feat) => {
                const mmi = feat?.properties?.value ?? feat?.properties?.mmi ?? 4;
                return {
                  color: getMmiColor(mmi),
                  weight: Number(mmi) >= 6 ? 2.4 : 1.4,
                  opacity: 0.85,
                  fillOpacity: 0.08
                };
              },
              onEachFeature: (feat, lyr) => {
                const val = feat?.properties?.value ?? feat?.properties?.mmi;
                if (val != null) {
                  lyr.bindTooltip(`MMI ${Number(val).toFixed(1)}`, { sticky: true });
                }
              }
            }).addTo(shakeMapLayerGroup);
          })
        );
      }
      if (prod.ruptureUrl) {
        tasks.push(
          fetchJsonAsset(prod.ruptureUrl).then((geojson) => {
            if (!geojson) return;
            window.L.geoJSON(geojson, {
              style: {
                color: "#ef4444",
                weight: 3,
                dashArray: "6 4",
                opacity: 0.95,
                fillColor: "#ef4444",
                fillOpacity: 0.14
              }
            }).addTo(shakeMapLayerGroup);
          })
        );
      }
      await Promise.all(tasks);
      showToast(t("usgs_shakemap_loaded"), "success", 2000);
    } catch {
      showToast(t("feed_error_toast"), "error", 3200);
    }
  }

  initDetailPanel({
    onClose: () => setSelectedItem(null),
    onRecenter: (item) => {
      if (item.type === "earthquake") {
        eqLayer.flyToFeature(item.feature);
      } else {
        overlayManager.fitSelectedVectorFeature(item);
      }
    },
    onToggleSpatialFilter: (item) => {
      if (!item) return;
      const isSame =
        state.spatialFilter?.type === item.type && state.spatialFilter.id === item.id;
      if (isSame) {
        setSpatialFilter(null);
        return;
      }
      if (item.type === "plate") {
        const features = overlayManager.getPlateFeatures(item.id);
        setSpatialFilter({
          type: "plate",
          id: item.id,
          label: translatePlateName(item.id),
          features
        });
      } else if (item.type === "fault") {
        const coords = item.feature?.geometry?.coordinates || [];
        setSpatialFilter({
          type: "fault",
          id: item.id,
          label: item.stats?.name || item.id,
          coords,
          radiusKm: 100
        });
      }
    },
    onOpenMethodology: (section) => methodology.open(section),
    onStartTsunamiSim: (feature, onTick) => eqLayer.startTsunamiSimulation(feature, onTick),
    onStopTsunamiSim: () => eqLayer.stopTsunamiSimulation(),
    onToggleShakeMap: (prod, active) => renderShakeMapOverlay(prod, active),
    getFaultFeatures: () => overlayManager.getFaultFeatures()
  });

  initCrossSection({ map, eqLayer });

  const spatialChip = document.getElementById("spatial-filter-chip");
  function syncSpatialFilterChip() {
    if (!spatialChip) return;
    const sf = state.spatialFilter;
    if (!sf) {
      spatialChip.hidden = true;
      spatialChip.textContent = "";
      return;
    }
    const label =
      sf.type === "plate"
        ? t("spatial_filter_plate", { name: translatePlateName(sf.id) })
        : t("spatial_filter_fault", { name: sf.label });
    spatialChip.textContent = `${label} ×`;
    spatialChip.hidden = false;
  }
  spatialChip?.addEventListener("click", () => setSpatialFilter(null));
  subscribe("spatialFilter:changed", syncSpatialFilterChip);
  subscribe("lang:changed", syncSpatialFilterChip);

  // Swarm Radar chip (with Aki b-value when >= 8 events)
  const swarmChip = document.getElementById("swarm-radar-chip");
  let currentSwarm = null;
  function syncSwarmRadar() {
    if (!swarmChip) return;
    currentSwarm = detectSeismicSwarm(state.filteredFeatures, {
      radiusKm: 35,
      minEvents: 5
    });
    if (!currentSwarm) {
      swarmChip.hidden = true;
      swarmChip.textContent = "";
      return;
    }
    const baseText = t("obs_swarm_badge", {
      count: formatInt(currentSwarm.count),
      label: currentSwarm.label,
      mag: currentSwarm.maxMag.toFixed(1)
    });
    swarmChip.textContent =
      currentSwarm.bValue != null ? `${baseText} · b=${currentSwarm.bValue.toFixed(2)}` : baseText;
    swarmChip.hidden = false;
  }
  swarmChip?.addEventListener("click", () => {
    if (!currentSwarm) return;
    map.flyToBounds(currentSwarm.bounds, { padding: [48, 48], maxZoom: 9, duration: 0.85 });
  });
  subscribe("filter:changed", syncSwarmRadar);
  subscribe("lang:changed", syncSwarmRadar);

  // Shareable URL hash (deep-linking)
  const shareBtn = document.getElementById("share-view-btn");
  function buildShareUrl() {
    const c = map.getCenter();
    const z = map.getZoom().toFixed(1);
    const sources = Array.from(state.activeSources || []).join(",");
    const hash = `#lat=${c.lat.toFixed(3)}&lng=${c.lng.toFixed(3)}&z=${z}&feed=${state.feedKey}&sources=${sources}&mode=${state.appMode}`;
    return `${window.location.origin}${window.location.pathname}${hash}`;
  }
  shareBtn?.addEventListener("click", async () => {
    const url = buildShareUrl();
    window.history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      showToast(t("share_view_copied"), "success", 2400);
    } catch {
      showToast(t("share_view_copied"), "info", 2400);
    }
  });

  // Localize collapsible map credits
  function syncMapCreditsLabel() {
    const el = document.querySelector("#eq-stage .leaflet-control-attribution .attr-toggle");
    if (el) el.textContent = t("map_credits");
  }
  subscribe("lang:changed", syncMapCreditsLabel);
  syncMapCreditsLabel();

  // Live Observatory Mode (60s auto-refresh + energy ticker + optional chime)
  const liveBtn = document.getElementById("observatory-live-btn");
  const soundBtn = document.getElementById("observatory-sound-btn");
  const tickerEl = document.getElementById("observatory-ticker");
  let liveMode = false;
  let soundEnabled = false;
  let liveTimer = null;
  let knownIds = new Set();

  function syncObservatoryTicker() {
    if (!tickerEl) return;
    if (!liveMode) {
      tickerEl.hidden = true;
      tickerEl.textContent = "";
      return;
    }
    const energy = computeTotalRadiatedEnergy(state.filteredFeatures);
    const latest = state.filteredFeatures[0];
    const latestStr = latest
      ? `M ${(latest.properties?.mag ?? 0).toFixed(1)} · ${latest.properties?.localPlace || latest.properties?.place || ""}`
      : "—";
    tickerEl.textContent = t("obs_ticker_text", {
      energy: energy.tntLabel,
      latest: latestStr
    });
    tickerEl.hidden = false;
  }

  function setLiveMode(enabled) {
    liveMode = enabled;
    liveBtn?.setAttribute("aria-pressed", String(enabled));
    liveBtn?.classList.toggle("is-live-active", enabled);
    if (soundBtn) soundBtn.hidden = !enabled;
    if (liveTimer) {
      clearInterval(liveTimer);
      liveTimer = null;
    }
    if (enabled) {
      knownIds = new Set(state.features.map((f) => f.id).filter(Boolean));
      syncObservatoryTicker();
      showToast(t("obs_live_on"), "success", 2400);
      liveTimer = setInterval(() => {
        loadSeismicFeed({
          feedKey: state.feedKey,
          activeSources: state.activeSources,
          forceRefresh: true,
          silent: true
        });
      }, 60000);
    } else {
      syncObservatoryTicker();
    }
  }

  let alertsModal = null;

  liveBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    setLiveMode(!liveMode);
  });
  soundBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    soundEnabled = !soundEnabled;
    soundBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundBtn.classList.toggle("is-live-active", soundEnabled);
    if (soundEnabled) playSeismicChime(4.2, 15);
  });

  subscribe("feed:loaded", () => {
    if (liveMode) {
      const fresh = state.features.filter((f) => f.id && !knownIds.has(f.id));
      for (const f of state.features) {
        if (f.id) knownIds.add(f.id);
      }
      if (fresh.length > 0 && !alertsModal?.isEnabled()) {
        recordAlertHistory(fresh, { isTest: false, markUnread: true });
        const top = fresh[0];
        const mag = Number(top.properties?.mag ?? 0);
        const depth = top.geometry?.coordinates?.[2] ?? 10;
        showToast(
          t("obs_new_quake", {
            mag: mag.toFixed(1),
            place: top.properties?.localPlace || top.properties?.place || ""
          }),
          "warn",
          10000,
          {
            actionLabel: t("alerts_toast_view_btn"),
            onClick: () => eqLayer.selectEarthquake(top, { shouldFly: true })
          }
        );
        if (soundEnabled) playSeismicChime(mag, depth);
      }
    }
    syncObservatoryTicker();
  });
  subscribe("filter:changed", syncObservatoryTicker);
  subscribe("lang:changed", syncObservatoryTicker);

  subscribe("selection:changed", (item) => {
    if (item && window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }
  });

  const { geoController } = initMapChrome(
    map,
    sheetController,
    methodology,
    tutorial,
    () => alertsModal
  );

  initQuakeList({
    onSelectFeature: (feature) => {
      eqLayer.selectEarthquake(feature, { shouldFly: true });
      if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
        sheetController.close();
      }
    },
    onRequestLocation: () => geoController?.start()
  });

  // Live vs Historical Mode Switcher & Entry Overlay
  const modeLiveBtn = document.getElementById("mode-live-btn");
  const modeHistBtn = document.getElementById("mode-hist-btn");
  const liveFiltersWrap = document.getElementById("live-filters-wrap");
  const histFiltersWrap = document.getElementById("historical-filters-wrap");
  const entryOverlay = document.getElementById("mode-entry-overlay");
  const entryLiveBtn = document.getElementById("entry-choose-live");
  const entryHistBtn = document.getElementById("entry-choose-hist");

  const histPresetGroup = document.getElementById("hist-preset-group");
  const histCustomYears = document.getElementById("hist-custom-years");
  const histStartYear = document.getElementById("hist-start-year");
  const histEndYear = document.getElementById("hist-end-year");
  const histMinMagGroup = document.getElementById("hist-minmag-group");
  const histScopeGroup = document.getElementById("hist-scope-group");
  const histSearchBtn = document.getElementById("hist-search-btn");

  let initialFeed = "day";
  let initialSources = state.activeSources;
  let initialMode = null;

  function syncModeUI(mode) {
    const isHist = mode === "historical";
    modeLiveBtn?.setAttribute("aria-pressed", String(!isHist));
    modeHistBtn?.setAttribute("aria-pressed", String(isHist));
    if (liveFiltersWrap) liveFiltersWrap.hidden = isHist;
    if (histFiltersWrap) histFiltersWrap.hidden = !isHist;
    if (liveBtn) liveBtn.hidden = isHist;
    if (isHist && liveMode) setLiveMode(false);
    document.body.classList.toggle("eq-mode-historical", isHist);
    shakeMapLayerGroup?.clearLayers();
  }

  async function openAlertEpicenter(payload) {
    if (!payload) return;
    if (entryOverlay) entryOverlay.hidden = true;
    alertsModal?.close();
    methodology.close();
    if (tutorial.isOpen()) tutorial.close({ persist: false });
    if (window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }

    if (state.appMode !== "live") {
      setAppMode("live");
      syncModeUI("live");
    }

    const srcParts = String(payload.source || "")
      .toLowerCase()
      .split("+")
      .map((s) => s.trim())
      .filter((s) => ["usgs", "ipma", "emsc", "geonet"].includes(s));
    let sourcesChanged = false;
    const nextSources = new Set(state.activeSources);
    for (const s of srcParts) {
      if (!nextSources.has(s)) {
        nextSources.add(s);
        sourcesChanged = true;
      }
    }

    const findMatch = () => {
      if (!state.features.length) return null;
      const byId = state.features.find((f) => f.id === payload.id);
      if (byId) return byId;
      const pLat = Number(payload.lat);
      const pLng = Number(payload.lng);
      const pTime = Number(payload.time || 0);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) return null;
      return (
        state.features.find((f) => {
          const [lng, lat] = f.geometry?.coordinates || [];
          const dt = Math.abs((f.properties?.time || 0) - pTime);
          return dt <= 90_000 && haversineKm(pLat, pLng, lat, lng) <= 50;
        }) || null
      );
    };

    const targetFeature = findMatch() || alertPayloadToFeature(payload);
    if (targetFeature) {
      eqLayer.selectEarthquake(targetFeature, { shouldFly: true });
    }

    if (payload.alertCount > 1) {
      showToast(
        t("alerts_opened_group_toast", {
          count: payload.alertCount,
          mag: Number(payload.mag ?? 0).toFixed(1)
        }),
        "info",
        3400
      );
    }

    if (!payload.isTest && (sourcesChanged || !findMatch())) {
      await loadSeismicFeed({
        feedKey: state.feedKey || "day",
        activeSources: nextSources,
        forceRefresh: true,
        silent: true
      });
      const hydrated = findMatch() || targetFeature;
      if (hydrated) {
        eqLayer.selectEarthquake(hydrated, { shouldFly: false });
      }
    }
  }

  alertsModal = initAlertsModal({
    map,
    onOpenAlertEvent: openAlertEpicenter,
    onRequestLiveRefresh: () =>
      loadSeismicFeed({
        feedKey: state.feedKey || "day",
        activeSources: state.activeSources,
        forceRefresh: true,
        silent: true
      })
  });

  function activateMode(mode, { silent = false } = {}) {
    const next = mode === "historical" ? "historical" : "live";
    setAppMode(next);
    syncModeUI(next);
    if (entryOverlay) entryOverlay.hidden = true;
    if (next === "historical") {
      loadHistoricalArchive(map, { silent });
    } else {
      loadSeismicFeed({
        feedKey: state.feedKey || initialFeed,
        activeSources: state.activeSources || initialSources,
        silent
      });
    }
    tutorial.maybeAutoStart(next);
  }

  modeLiveBtn?.addEventListener("click", () => {
    if (state.appMode !== "live") activateMode("live");
  });
  modeHistBtn?.addEventListener("click", () => {
    if (state.appMode !== "historical") activateMode("historical");
  });
  entryLiveBtn?.addEventListener("click", () => activateMode("live", { silent: true }));
  entryHistBtn?.addEventListener("click", () => {
    activateMode("historical", { silent: false });
    if (window.innerWidth >= 768) {
      sheetController.setActiveTab("filters");
      sheetController.open("full");
    }
  });

  // Historical Filter Controls
  histPresetGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-hist-preset]");
    if (!btn) return;
    const preset = btn.dataset.histPreset;
    state.historicalQuery.preset = preset;
    for (const b of histPresetGroup.querySelectorAll("[data-hist-preset]")) {
      b.setAttribute("aria-pressed", String(b === btn));
    }
    if (histCustomYears) histCustomYears.hidden = preset !== "custom";
    if (preset !== "custom") {
      loadHistoricalArchive(map, { queryPatch: { preset } });
    }
  });

  histMinMagGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-hist-mag]");
    if (!btn) return;
    const minMag = parseFloat(btn.dataset.histMag);
    if (!Number.isFinite(minMag)) return;
    state.historicalQuery.minMag = minMag;
    for (const b of histMinMagGroup.querySelectorAll("[data-hist-mag]")) {
      b.setAttribute("aria-pressed", String(b === btn));
    }
    loadHistoricalArchive(map, { queryPatch: { minMag } });
  });

  histScopeGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-hist-scope]");
    if (!btn) return;
    const scope = btn.dataset.histScope === "viewport" ? "viewport" : "global";
    state.historicalQuery.scope = scope;
    for (const b of histScopeGroup.querySelectorAll("[data-hist-scope]")) {
      b.setAttribute("aria-pressed", String(b === btn));
    }
    loadHistoricalArchive(map, { queryPatch: { scope } });
  });

  histSearchBtn?.addEventListener("click", () => {
    const sYear = parseInt(histStartYear?.value || "2000", 10);
    const eYear = parseInt(histEndYear?.value || String(new Date().getUTCFullYear()), 10);
    loadHistoricalArchive(map, {
      queryPatch: {
        startYear: Number.isFinite(sYear) ? sYear : 2000,
        endYear: Number.isFinite(eYear) ? eYear : new Date().getUTCFullYear()
      }
    });
  });

  // Restore view from URL hash if present
  if (window.location.hash && window.location.hash.includes("=")) {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const lat = parseFloat(params.get("lat"));
    const lng = parseFloat(params.get("lng"));
    const z = parseFloat(params.get("z"));
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(z)) {
      map.setView([lat, lng], z);
    }
    const fKey = params.get("feed");
    if (fKey === "hour" || fKey === "day" || fKey === "week") {
      initialFeed = fKey;
    }
    const srcParam = params.get("sources");
    if (srcParam) {
      const valid = srcParam
        .split(",")
        .filter((s) => ["usgs", "ipma", "emsc", "geonet"].includes(s));
      if (valid.length) initialSources = new Set(valid);
    }
    const mParam = params.get("mode");
    if (mParam === "historical" || mParam === "live") {
      initialMode = mParam;
    }
  }

  if (initialMode) {
    activateMode(initialMode, { silent: true });
  } else {
    syncModeUI("live");
    loadSeismicFeed({ feedKey: initialFeed, activeSources: initialSources, silent: true });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
