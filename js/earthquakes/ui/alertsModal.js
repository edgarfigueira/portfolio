/**
 * Web Seismic Alerts Modal & Auto-Update Controller for portfolio/earthquakes.html:
 * - Same 4 filters as the mobile app (min magnitude incl. All, 4 agencies, global/local radius,
 *   smart grouped notifications + click-to-epicenter)
 * - Built-in automatic background tab polling (1 / 5 / 15 min) + auto-refresh on tab return & reconnect
 * - Dedicated notification sound switch with instant harmonic chime preview
 */

import { getLang, subscribe as subscribeI18n, t } from "../i18n/index.js";
import { state, subscribe } from "../state.js";
import {
  formatCoords,
  getMagnitudeColor,
  shouldUseDarkText
} from "../utils/cartography.js";
import { formatDistanceKm, formatRelativeTime, formatShortUtc } from "../utils/format.js";
import { playSeismicChime, unlockSeismicAudio } from "../utils/observatory.js";
import { fetchUnifiedSeismicFeed } from "../utils/seismicFeeds.js";
import {
  ALL_ALERT_AGENCIES,
  ALERT_INTERVAL_PRESETS,
  ALERT_MAG_PRESETS,
  ALERT_RADIUS_PRESETS,
  clearAlertHistory,
  dispatchWebSmartAlert,
  evaluateNewAlertMatches,
  featureToAlertPayload,
  getBrowserNotificationPermission,
  getUnreadAlertCount,
  loadAlertConfig,
  loadAlertHistory,
  markAlertEntryRead,
  markAlertHistoryRead,
  markFeaturesSeen,
  requestBrowserNotificationPermission,
  saveAlertConfig
} from "../utils/seismicAlerts.js";
import { showToast } from "./toast.js";

const AGENCY_LABELS = {
  ipma: "IPMA",
  usgs: "USGS",
  emsc: "EMSC",
  geonet: "GeoNet"
};

export function initAlertsModal({ map, onOpenAlertEvent, onRequestLiveRefresh }) {
  const backdrop = document.getElementById("alerts-backdrop");
  const modal = document.getElementById("alerts-modal");
  const closeBtn = document.getElementById("alerts-close-btn");
  const triggerBtn = document.getElementById("alerts-btn");
  const unreadBadgeEl = document.getElementById("alerts-unread-badge");

  const tabBtns = Array.from(document.querySelectorAll("[data-alert-tab]"));
  const tabPanels = Array.from(document.querySelectorAll("[data-alert-panel]"));
  const histTabBadgeEl = document.getElementById("alerts-hist-tab-badge");
  const historyListEl = document.getElementById("alerts-history-list");
  const historySummaryEl = document.getElementById("alerts-history-summary");
  const historyClearBtn = document.getElementById("alerts-history-clear-btn");

  const enableToggle = document.getElementById("alerts-enable-toggle");
  const soundToggle = document.getElementById("alerts-sound-toggle");
  const soundTestBtn = document.getElementById("alerts-sound-test-btn");
  const statusPillEl = document.getElementById("alerts-status-pill");
  const permBannerEl = document.getElementById("alerts-perm-banner");
  const permBtn = document.getElementById("alerts-perm-btn");

  const magGroupEl = document.getElementById("alerts-mag-group");
  const allMagHintEl = document.getElementById("alerts-allmag-hint");
  const sourceGroupEl = document.getElementById("alerts-source-group");
  const zoneModeGroupEl = document.getElementById("alerts-zone-mode-group");
  const radiusBoxEl = document.getElementById("alerts-radius-box");
  const radiusGroupEl = document.getElementById("alerts-radius-group");
  const zoneLocationTextEl = document.getElementById("alerts-zone-location-text");
  const zoneGpsBtn = document.getElementById("alerts-zone-gps-btn");
  const zoneCenterBtn = document.getElementById("alerts-zone-center-btn");

  const intervalGroupEl = document.getElementById("alerts-interval-group");
  const checkNowBtn = document.getElementById("alerts-check-now-btn");
  const testBtn = document.getElementById("alerts-test-btn");
  const lastCheckEl = document.getElementById("alerts-last-check");

  let config = loadAlertConfig();
  let permissionState = getBrowserNotificationPermission();
  let lastCheckMs = 0;
  let pollTimer = null;
  let initialBaselineDone = false;
  let busyCheck = false;
  let activeAlertTab = "settings";
  let viewedHistoryInSession = false;

  async function reverseGeocodeShort(lat, lng) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&accept-language=${encodeURIComponent(getLang())}`;
      const resp = await fetch(url, { headers: { Accept: "application/json" } });
      if (!resp.ok) return "";
      const data = await resp.json();
      const addr = data?.address;
      if (addr) {
        const shortPlace = [
          addr.city || addr.town || addr.village || addr.municipality || addr.state,
          addr.country
        ]
          .filter(Boolean)
          .join(", ");
        if (shortPlace) return shortPlace;
      }
      return "";
    } catch {
      return "";
    }
  }

  function isOpen() {
    return modal?.classList.contains("is-open") || false;
  }

  function setAlertTab(tabId) {
    activeAlertTab = tabId === "history" ? "history" : "settings";
    if (activeAlertTab === "history") viewedHistoryInSession = true;
    for (const btn of tabBtns) {
      btn.setAttribute("aria-selected", String(btn.dataset.alertTab === activeAlertTab));
    }
    for (const panel of tabPanels) {
      panel.hidden = panel.dataset.alertPanel !== activeAlertTab;
    }
    if (activeAlertTab === "history") {
      renderHistory();
    }
  }

  function syncTriggerVisual() {
    const unread = getUnreadAlertCount();
    const total = loadAlertHistory().length;

    if (triggerBtn) {
      triggerBtn.classList.toggle("is-alert-enabled", Boolean(config.enabled));
      triggerBtn.classList.toggle("has-unread-alerts", unread > 0);
      triggerBtn.setAttribute("aria-pressed", String(isOpen()));
    }
    if (unreadBadgeEl) {
      unreadBadgeEl.textContent = unread > 9 ? "9+" : String(unread);
      unreadBadgeEl.hidden = unread === 0;
    }
    if (histTabBadgeEl) {
      if (unread > 0) {
        histTabBadgeEl.textContent = unread > 99 ? "99+" : String(unread);
        histTabBadgeEl.classList.add("is-unread");
        histTabBadgeEl.hidden = false;
      } else if (total > 0) {
        histTabBadgeEl.textContent = String(total);
        histTabBadgeEl.classList.remove("is-unread");
        histTabBadgeEl.hidden = false;
      } else {
        histTabBadgeEl.hidden = true;
      }
    }
  }

  function renderHistory() {
    if (!historyListEl) return;
    const history = loadAlertHistory();
    const unread = history.reduce((acc, e) => acc + (e.unread ? 1 : 0), 0);

    if (historySummaryEl) {
      if (history.length === 0) {
        historySummaryEl.textContent = t("alerts_hist_count_zero");
      } else if (unread > 0) {
        historySummaryEl.textContent = t("alerts_hist_count_unread", {
          count: history.length,
          unread
        });
      } else {
        historySummaryEl.textContent = t("alerts_hist_count", { count: history.length });
      }
    }
    if (historyClearBtn) {
      historyClearBtn.hidden = history.length === 0;
    }

    historyListEl.innerHTML = "";
    if (history.length === 0) {
      const emptyBox = document.createElement("div");
      emptyBox.className = "alerts-history-empty";
      const title = document.createElement("strong");
      title.textContent = t("alerts_hist_empty_title");
      const desc = document.createElement("p");
      desc.textContent = t("alerts_hist_empty_desc");
      emptyBox.append(title, desc);
      historyListEl.appendChild(emptyBox);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of history) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `alerts-history-item${item.unread ? " is-unread" : ""}`;

      const magHex = getMagnitudeColor(item.mag, state.activeBasemap);
      const badge = document.createElement("span");
      badge.className = "quake-row-mag mono";
      badge.style.backgroundColor = magHex;
      badge.style.color = shouldUseDarkText(magHex) ? "#141923" : "#ffffff";
      badge.textContent = Number.isFinite(item.mag) ? item.mag.toFixed(1) : "—";

      const info = document.createElement("span");
      info.className = "alerts-history-info";

      const topRow = document.createElement("span");
      topRow.className = "alerts-history-top";

      const place = document.createElement("span");
      place.className = "alerts-history-place";
      place.textContent = item.place || t("detail_no_place");
      topRow.appendChild(place);

      if (item.unread) {
        const newTag = document.createElement("span");
        newTag.className = "mini-tag mini-tag--accent";
        newTag.textContent = t("alerts_hist_new_badge");
        topRow.appendChild(newTag);
      }
      if (item.isTest) {
        const testTag = document.createElement("span");
        testTag.className = "mini-tag mini-tag--muted";
        testTag.textContent = t("alerts_test_prefix");
        topRow.appendChild(testTag);
      }

      const metaParts = [formatRelativeTime(item.time)];
      if (item.depth != null) metaParts.push(`${Math.round(item.depth)} km`);
      if (item.distanceKm != null) metaParts.push(formatDistanceKm(item.distanceKm));
      metaParts.push(item.source || "USGS");

      const meta = document.createElement("span");
      meta.className = "alerts-history-meta";
      meta.textContent = metaParts.filter(Boolean).join(" · ");

      const alertedLine = document.createElement("span");
      alertedLine.className = "alerts-history-alerted mono";
      alertedLine.textContent = t("alerts_hist_notified_at", {
        rel: formatRelativeTime(item.alertedAt),
        utc: formatShortUtc(item.alertedAt)
      });

      info.append(topRow, meta, alertedLine);

      const action = document.createElement("span");
      action.className = "alerts-history-go";
      action.setAttribute("aria-hidden", "true");
      action.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg>';

      btn.append(badge, info, action);
      btn.addEventListener("click", () => {
        markAlertEntryRead(item.entryId);
        onOpenAlertEvent?.(item);
      });
      frag.appendChild(btn);
    }

    historyListEl.appendChild(frag);
  }

  function restartAutoPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (!config.enabled) return;

    const intervalMs = Math.max(1, config.intervalMinutes) * 60 * 1000;
    pollTimer = window.setInterval(() => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      runPollCheck({ silent: true });
    }, intervalMs);
  }

  async function runPollCheck({ silent = false } = {}) {
    if (busyCheck) return;
    busyCheck = true;
    if (checkNowBtn) checkNowBtn.disabled = true;

    try {
      const wantedSources = new Set(config.sources);
      const res = await fetchUnifiedSeismicFeed({
        feedKey: "day",
        activeSources: wantedSources,
        forceRefresh: true
      });
      const fetched = res?.geojson?.features || [];
      lastCheckMs = Date.now();

      const matches = evaluateNewAlertMatches(fetched, config, { ignoreSeen: false });
      markFeaturesSeen(fetched);

      // Keep the visible live map synced when in live mode
      if (state.appMode === "live") {
        await onRequestLiveRefresh?.();
      }

      if (matches.length > 0) {
        dispatchWebSmartAlert(matches, config, {
          isTest: false,
          onOpenEvent: onOpenAlertEvent
        });
      } else if (!silent) {
        showToast(t("alerts_check_none_toast"), "info", 2600);
      }

      if (isOpen()) renderControls();
    } catch (err) {
      console.warn("Web seismic alert poll failed:", err);
      if (!silent) showToast(t("feed_error_toast"), "error", 3200);
    } finally {
      busyCheck = false;
      if (checkNowBtn) checkNowBtn.disabled = false;
    }
  }

  function renderControls() {
    permissionState = getBrowserNotificationPermission();

    if (enableToggle) enableToggle.checked = Boolean(config.enabled);
    if (soundToggle) soundToggle.checked = config.sound !== false;

    if (statusPillEl) {
      statusPillEl.className = "status-pill";
      if (config.enabled && permissionState === "granted") {
        statusPillEl.classList.add("status-pill--ok");
        statusPillEl.textContent = t("alerts_status_on");
      } else if (config.enabled && permissionState === "denied") {
        statusPillEl.classList.add("status-pill--warn");
        statusPillEl.textContent = t("alerts_status_inpage_only");
      } else if (config.enabled) {
        statusPillEl.classList.add("status-pill--ok");
        statusPillEl.textContent = t("alerts_status_on");
      } else {
        statusPillEl.textContent = t("alerts_status_off");
      }
    }

    if (permBannerEl) {
      permBannerEl.hidden = !(
        permissionState === "denied" ||
        (config.enabled && permissionState === "prompt")
      );
      if (permBtn) {
        permBtn.hidden = permissionState !== "prompt";
      }
    }

    // 1. Magnitude presets
    if (magGroupEl) {
      magGroupEl.innerHTML = "";
      for (const mag of ALERT_MAG_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-pill-btn";
        btn.setAttribute("aria-pressed", String(Math.abs(config.minMag - mag) < 0.05));
        btn.textContent = mag <= 0 ? t("alerts_mag_all") : `M ≥ ${mag.toFixed(1)}`;
        btn.addEventListener("click", () => {
          config = saveAlertConfig({ ...config, minMag: mag });
          renderControls();
        });
        magGroupEl.appendChild(btn);
      }
    }

    if (allMagHintEl) {
      allMagHintEl.hidden = !(config.minMag <= 0 && config.zoneMode === "global");
    }

    // 2. Agency multi-select chips
    if (sourceGroupEl) {
      sourceGroupEl.innerHTML = "";
      const allActive = config.sources.length >= ALL_ALERT_AGENCIES.length;

      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "alerts-source-btn";
      allBtn.setAttribute("aria-pressed", String(allActive));
      allBtn.textContent = t("alerts_sources_all");
      allBtn.addEventListener("click", () => {
        config = saveAlertConfig({ ...config, sources: [...ALL_ALERT_AGENCIES] });
        renderControls();
      });
      sourceGroupEl.appendChild(allBtn);

      for (const agency of ALL_ALERT_AGENCIES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-source-btn";
        btn.setAttribute("aria-pressed", String(config.sources.includes(agency)));
        btn.textContent = AGENCY_LABELS[agency];
        btn.addEventListener("click", () => {
          const set = new Set(config.sources);
          if (set.size === ALL_ALERT_AGENCIES.length) {
            config = saveAlertConfig({ ...config, sources: [agency] });
          } else if (set.has(agency)) {
            if (set.size > 1) {
              set.delete(agency);
              config = saveAlertConfig({ ...config, sources: Array.from(set) });
            }
          } else {
            set.add(agency);
            config = saveAlertConfig({
              ...config,
              sources: ALL_ALERT_AGENCIES.filter((a) => set.has(a))
            });
          }
          renderControls();
        });
        sourceGroupEl.appendChild(btn);
      }
    }

    // 3. Geographic zone (Global vs Local radius)
    if (zoneModeGroupEl) {
      for (const btn of zoneModeGroupEl.querySelectorAll("[data-alert-zone]")) {
        btn.setAttribute("aria-pressed", String(btn.dataset.alertZone === config.zoneMode));
      }
    }
    if (radiusBoxEl) radiusBoxEl.hidden = config.zoneMode !== "radius";

    if (radiusGroupEl) {
      radiusGroupEl.innerHTML = "";
      for (const km of ALERT_RADIUS_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-pill-btn";
        btn.setAttribute("aria-pressed", String(Math.round(config.radiusKm) === km));
        btn.textContent = `${km} km`;
        btn.addEventListener("click", () => {
          config = saveAlertConfig({ ...config, radiusKm: km });
          renderControls();
        });
        radiusGroupEl.appendChild(btn);
      }
    }

    if (zoneLocationTextEl) {
      if (Number.isFinite(config.zoneLat) && Number.isFinite(config.zoneLng)) {
        const coordsStr = formatCoords(config.zoneLat, config.zoneLng);
        zoneLocationTextEl.textContent = config.zoneLabel
          ? `${config.zoneLabel} (${coordsStr})`
          : coordsStr;
      } else {
        zoneLocationTextEl.textContent = t("alerts_zone_unset");
      }
    }

    // 4. Auto-update interval (1 / 5 / 15 min)
    if (intervalGroupEl) {
      intervalGroupEl.innerHTML = "";
      for (const mins of ALERT_INTERVAL_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-pill-btn";
        btn.setAttribute("aria-pressed", String(config.intervalMinutes === mins));
        btn.textContent = `${mins} min`;
        btn.addEventListener("click", () => {
          config = saveAlertConfig({ ...config, intervalMinutes: mins });
          restartAutoPolling();
          renderControls();
        });
        intervalGroupEl.appendChild(btn);
      }
    }

    if (lastCheckEl) {
      lastCheckEl.textContent =
        lastCheckMs > 0
          ? t("alerts_last_check", { time: formatShortUtc(lastCheckMs) })
          : t("alerts_last_check_never");
    }

    syncTriggerVisual();
  }

  async function setZoneAnchor(lat, lng, fallbackLabel = "") {
    config = saveAlertConfig({
      ...config,
      zoneLat: Number(lat),
      zoneLng: Number(lng),
      zoneLabel: fallbackLabel
    });
    renderControls();

    const resolved = await reverseGeocodeShort(lat, lng);
    if (
      resolved &&
      Math.abs(config.zoneLat - lat) < 1e-5 &&
      Math.abs(config.zoneLng - lng) < 1e-5
    ) {
      config = saveAlertConfig({ ...config, zoneLabel: resolved });
      renderControls();
    }
  }

  /* ---------- Event Wiring ---------- */

  enableToggle?.addEventListener("change", async () => {
    unlockSeismicAudio();
    const wantsEnable = Boolean(enableToggle.checked);
    if (!wantsEnable) {
      config = saveAlertConfig({ ...config, enabled: false });
      restartAutoPolling();
      renderControls();
      showToast(t("alerts_disabled_toast"), "info", 2200);
      return;
    }

    if (getBrowserNotificationPermission() === "prompt") {
      permissionState = await requestBrowserNotificationPermission();
    } else {
      permissionState = getBrowserNotificationPermission();
    }

    if (config.zoneMode === "radius" && !Number.isFinite(config.zoneLat) && map) {
      const c = map.getCenter();
      config.zoneLat = c.lat;
      config.zoneLng = c.lng;
    }

    config = saveAlertConfig({ ...config, enabled: true });
    markFeaturesSeen(state.features);
    restartAutoPolling();
    renderControls();

    if (config.sound) playSeismicChime(4.2, 15);
    showToast(
      permissionState === "granted"
        ? t("alerts_enabled_toast")
        : t("alerts_enabled_inpage_toast"),
      "success",
      2800
    );
  });

  soundToggle?.addEventListener("change", () => {
    unlockSeismicAudio();
    const on = Boolean(soundToggle.checked);
    config = saveAlertConfig({ ...config, sound: on });
    if (on) playSeismicChime(4.2, 15);
    renderControls();
  });

  soundTestBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    playSeismicChime(4.8, 12);
  });

  permBtn?.addEventListener("click", async () => {
    permissionState = await requestBrowserNotificationPermission();
    renderControls();
  });

  zoneModeGroupEl?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-alert-zone]");
    if (!btn) return;
    const nextMode = btn.dataset.alertZone === "radius" ? "radius" : "global";
    config = saveAlertConfig({ ...config, zoneMode: nextMode });
    if (nextMode === "radius" && !Number.isFinite(config.zoneLat) && map) {
      const c = map.getCenter();
      await setZoneAnchor(c.lat, c.lng);
      return;
    }
    renderControls();
  });

  zoneGpsBtn?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      showToast(t("geo_unsupported"), "error", 3000);
      return;
    }
    zoneGpsBtn.disabled = true;
    showToast(t("geo_locating"), "info", 1800);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        zoneGpsBtn.disabled = false;
        await setZoneAnchor(pos.coords.latitude, pos.coords.longitude);
        showToast(t("alerts_zone_saved_toast"), "success", 2200);
      },
      (err) => {
        zoneGpsBtn.disabled = false;
        showToast(t(err?.code === 1 ? "geo_err_denied" : "geo_err_unavail"), "warn", 3400);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
    );
  });

  zoneCenterBtn?.addEventListener("click", async () => {
    if (!map) return;
    const c = map.getCenter();
    await setZoneAnchor(c.lat, c.lng);
    showToast(t("alerts_zone_saved_toast"), "success", 2000);
  });

  checkNowBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    runPollCheck({ silent: false });
  });

  testBtn?.addEventListener("click", async () => {
    unlockSeismicAudio();
    if (getBrowserNotificationPermission() === "prompt") {
      permissionState = await requestBrowserNotificationPermission();
      renderControls();
    }

    const matching = evaluateNewAlertMatches(state.features, config, { ignoreSeen: true }).slice(
      0,
      2
    );
    const samplePayloads = matching.length
      ? matching.map((f) => featureToAlertPayload(f, config))
      : [
          {
            id: `test-azores-${Date.now()}`,
            lat: 38.72,
            lng: -27.22,
            mag: Math.max(4.6, config.minMag || 4.6),
            depth: 12,
            place: "Terceira, Açores",
            time: Date.now(),
            source: "IPMA",
            url: "https://www.ipma.pt/pt/geofisica/sismicidade/"
          }
        ];

    dispatchWebSmartAlert(samplePayloads, config, {
      isTest: true,
      onOpenEvent: onOpenAlertEvent
    });
  });

  for (const btn of tabBtns) {
    btn.addEventListener("click", () => {
      setAlertTab(btn.dataset.alertTab);
    });
  }

  historyClearBtn?.addEventListener("click", () => {
    clearAlertHistory();
    renderHistory();
    syncTriggerVisual();
    showToast(t("alerts_hist_cleared_toast"), "info", 2000);
  });

  /* ---------- Modal Open / Close ---------- */

  function open(preferredTab = null) {
    if (!modal || !backdrop) return;
    viewedHistoryInSession = false;
    const defaultTab =
      preferredTab || (getUnreadAlertCount() > 0 ? "history" : "settings");
    renderControls();
    setAlertTab(defaultTab);
    backdrop.classList.add("is-open");
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    backdrop.setAttribute("aria-hidden", "false");
    syncTriggerVisual();
    closeBtn?.focus();
  }

  function close() {
    if (!modal || !backdrop) return;
    backdrop.classList.remove("is-open");
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    backdrop.setAttribute("aria-hidden", "true");
    if (viewedHistoryInSession) {
      viewedHistoryInSession = false;
      markAlertHistoryRead();
    }
    syncTriggerVisual();
  }

  triggerBtn?.addEventListener("click", () => {
    if (isOpen()) close();
    else open();
  });
  closeBtn?.addEventListener("click", close);
  backdrop?.addEventListener("click", close);

  /* ---------- Foreground Feed Hook & Smart Tab-Resume / Online Refresh ---------- */

  subscribe("alerts:historyChanged", () => {
    syncTriggerVisual();
    if (isOpen() && activeAlertTab === "history") {
      renderHistory();
    }
  });

  subscribe("basemap:changed", () => {
    if (isOpen() && activeAlertTab === "history") renderHistory();
  });

  subscribe("feed:loaded", () => {
    if (state.appMode !== "live") return;
    if (!initialBaselineDone) {
      initialBaselineDone = true;
      markFeaturesSeen(state.features);
      return;
    }

    if (config.enabled) {
      const freshMatches = evaluateNewAlertMatches(state.features, config, { ignoreSeen: false });
      markFeaturesSeen(state.features);
      if (freshMatches.length > 0) {
        lastCheckMs = Date.now();
        dispatchWebSmartAlert(freshMatches, config, {
          isTest: false,
          onOpenEvent: onOpenAlertEvent
        });
        if (isOpen()) renderControls();
      }
    } else {
      markFeaturesSeen(state.features);
    }
  });

  subscribeI18n("lang:changed", () => {
    if (isOpen()) {
      renderControls();
      if (activeAlertTab === "history") renderHistory();
    }
  });

  // Auto-refresh when returning to a stale tab (> 3 min) or reconnecting online
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || state.appMode !== "live") return;
    const staleMs = Date.now() - (state.lastUpdated || 0);
    if (config.enabled && staleMs > 60_000) {
      runPollCheck({ silent: true });
    } else if (staleMs > 3 * 60 * 1000) {
      onRequestLiveRefresh?.();
    }
  });

  window.addEventListener("online", () => {
    if (state.appMode !== "live") return;
    if (config.enabled) runPollCheck({ silent: true });
    else onRequestLiveRefresh?.();
  });

  // Restore active polling on page load if alerts were previously enabled
  if (config.enabled) {
    restartAutoPolling();
  }
  renderControls();
  renderHistory();
  setAlertTab("settings");

  return {
    open,
    close,
    isOpen,
    isEnabled: () => Boolean(config.enabled)
  };
}
