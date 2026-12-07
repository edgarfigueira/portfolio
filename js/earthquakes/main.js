/**
 * Native portfolio entry point for Earthquakes Atlas (portfolio/earthquakes.html):
 * Wires i18n, theme sync, Leaflet map, tectonic/fault overlays, right-sidebar/bottom-sheet
 * controls, scientific methodology modal, guided tutorial, fullscreen stage toggle,
 * and unified USGS + IPMA real-time seismic feeds.
 */

import { DATA_SOURCES, PORTUGAL_SEISMIC_BOUNDS } from "./config.js";
import { initI18nController, t } from "./i18n/index.js";
import { emit, setFeedData, setSelectedItem, setSpatialFilter, state, subscribe } from "./state.js";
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
import { initDetailPanel } from "./ui/detailPanel.js";
import { initMethodologyModal } from "./ui/methodology.js";
import { initTutorial } from "./ui/tutorial.js";
import { initFileIO } from "./ui/fileIO.js";
import { showToast } from "./ui/toast.js";
import { formatCoords, translatePlateName } from "./utils/cartography.js";
import { fetchUnifiedSeismicFeed } from "./utils/seismicFeeds.js";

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

function initMapChrome(map, sheetController, methodology, tutorial) {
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

  if (locateBtn) {
    initGeolocation(map, locateBtn);
  }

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
    if (tutorial.isOpen()) {
      tutorial.close({ persist: true });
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
    onOpenMethodology: (section) => methodology.open(section)
  });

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

  subscribe("selection:changed", (item) => {
    if (item && window.innerWidth < 1024 && sheetController.getSnap() !== "closed") {
      sheetController.close();
    }
  });

  initMapChrome(map, sheetController, methodology, tutorial);
  loadSeismicFeed({ feedKey: "day", dataSource: "combined", silent: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
