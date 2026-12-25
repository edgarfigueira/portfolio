/**
 * Flood Alerts Engine, 3× Harmonic Chime & 7-Day Persistent Traceback History.
 * Strict visual & UX parity with earthquakes, volcanoes, tsunamis, and cyclones alert modals.
 */

import { haversineKm, shouldUseDarkText } from "../earthquakes/utils/cartography.js";
import { escapeHtml, formatRelativeTime } from "../earthquakes/utils/format.js";
import { playSeismicChime, unlockSeismicAudio } from "../earthquakes/utils/observatory.js";
import { showToast } from "../earthquakes/ui/toast.js";
import { FLOOD_SEVERITY_SCALE } from "./config.js";
import { getFloodName, subscribeLang, t } from "./i18n.js";

const PREFS_KEY = "flood-alerts-prefs-v1";
const HIST_KEY = "flood-alerts-history-v1";
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const RANK_MAP = Object.fromEntries(FLOOD_SEVERITY_SCALE.map((s) => [s.id, s.rank]));
const COLOR_MAP = Object.fromEntries(FLOOD_SEVERITY_SCALE.map((s) => [s.id, s.color]));
const SHORT_MAP = Object.fromEntries(FLOOD_SEVERITY_SCALE.map((s) => [s.id, s.short]));

const MIN_LEVEL_RANKS = {
  ALL: 1,
  WATCH: 3,
  WARNING: 4,
  EXTREME: 5
};

const DEFAULT_PREFS = {
  enabled: false,
  sound: true,
  minLevel: "ALL",
  sources: ["eonet", "copernicus", "glofas"],
  zoneMode: "global",
  radiusKm: 500,
  refLat: 39.24,
  refLon: -8.69,
  intervalSec: 120
};

function loadJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* ignore */
  }
}

function pseudoMagForSeverity(sev) {
  if (sev === "EXTREME") return 7.8;
  if (sev === "WARNING") return 6.8;
  if (sev === "WATCH") return 5.7;
  if (sev === "ADVISORY") return 4.8;
  return 4.1;
}

export function initFloodAlerts({ map, getLiveItems, onOpenAlertEvent, onRequestLiveRefresh }) {
  const modal = document.getElementById("alerts-modal");
  const backdrop = document.getElementById("alerts-backdrop");
  const openBtn = document.getElementById("alerts-btn");
  const closeBtn = document.getElementById("alerts-close-btn");
  const badgeEl = document.getElementById("alerts-unread-badge");
  const tabBtns = Array.from(modal?.querySelectorAll("[data-alert-tab]") || []);
  const tabPanels = Array.from(modal?.querySelectorAll("[data-alert-panel]") || []);

  const enableToggle = document.getElementById("alerts-enable-toggle");
  const soundToggle = document.getElementById("alerts-sound-toggle");
  const soundPreviewBtn = document.getElementById("alerts-sound-test-btn");
  const statusPill = document.getElementById("alerts-status-pill");
  const permBanner = document.getElementById("alerts-perm-banner");
  const permBtn = document.getElementById("alerts-perm-btn");

  const levelGroup = document.getElementById("alerts-level-group");
  const sourceGroup = document.getElementById("alerts-source-group");
  const zoneModeGroup = document.getElementById("alerts-zone-mode-group");
  const radiusBox = document.getElementById("alerts-radius-box");
  const radiusGroup = document.getElementById("alerts-radius-group");
  const locText = document.getElementById("alerts-zone-location-text");
  const gpsBtn = document.getElementById("alerts-zone-gps-btn");
  const centerBtn = document.getElementById("alerts-zone-center-btn");
  const intervalGroup = document.getElementById("alerts-interval-group");
  const checkNowBtn = document.getElementById("alerts-check-now-btn");
  const testBtn = document.getElementById("alerts-test-btn");
  const lastCheckEl = document.getElementById("alerts-last-check");

  const histSummary = document.getElementById("alerts-history-summary");
  const histClearBtn = document.getElementById("alerts-history-clear-btn");
  const histList = document.getElementById("alerts-history-list");
  const histTabBadge = document.getElementById("alerts-hist-tab-badge");

  const prefs = { ...DEFAULT_PREFS, ...loadJson(PREFS_KEY, {}) };
  let history = (loadJson(HIST_KEY, []) || []).filter(
    (h) => Date.now() - (h.notifiedAt || 0) <= RETENTION_MS
  );
  let unread = 0;
  let seenIds = new Set();
  let timerId = null;

  function persistPrefs() {
    saveJson(PREFS_KEY, prefs);
  }

  function persistHistory() {
    history = history.filter((h) => Date.now() - (h.notifiedAt || 0) <= RETENTION_MS).slice(0, 80);
    saveJson(HIST_KEY, history);
  }

  function updateBadges() {
    if (badgeEl) {
      badgeEl.hidden = unread <= 0;
      badgeEl.textContent = unread > 99 ? "99+" : String(unread);
    }
    if (openBtn) {
      openBtn.classList.toggle("is-active", prefs.enabled);
      openBtn.setAttribute("aria-pressed", String(prefs.enabled));
    }
    if (histTabBadge) {
      histTabBadge.hidden = history.length === 0;
      histTabBadge.textContent = String(history.length);
    }
    if (statusPill) {
      statusPill.textContent = t(prefs.enabled ? "alerts_status_on" : "alerts_status_off");
      statusPill.className = `status-pill ${prefs.enabled ? "status-pill--ok" : ""}`;
    }
  }

  function setTab(tabName) {
    for (const btn of tabBtns) {
      btn.setAttribute("aria-selected", String(btn.dataset.alertTab === tabName));
    }
    for (const panel of tabPanels) {
      panel.hidden = panel.dataset.alertPanel !== tabName;
    }
    if (tabName === "history") {
      unread = 0;
      updateBadges();
      renderHistory();
    }
  }

  function renderChips() {
    if (levelGroup) {
      const levels = [
        { id: "EXTREME", key: "alerts_min_extreme" },
        { id: "WARNING", key: "alerts_min_warning" },
        { id: "WATCH", key: "alerts_min_watch" },
        { id: "ALL", key: "alerts_min_all" }
      ];
      levelGroup.innerHTML = levels
        .map(
          (lv) => `
          <button type="button" class="alerts-pill-btn" data-min-level="${lv.id}" aria-pressed="${prefs.minLevel === lv.id}">
            ${escapeHtml(t(lv.key))}
          </button>`
        )
        .join("");
      levelGroup.querySelectorAll("[data-min-level]").forEach((btn) => {
        btn.addEventListener("click", () => {
          prefs.minLevel = btn.dataset.minLevel;
          persistPrefs();
          renderChips();
        });
      });
    }

    if (sourceGroup) {
      const srcs = [
        { id: "eonet", label: t("source_eonet") },
        { id: "copernicus", label: t("source_copernicus") },
        { id: "glofas", label: t("source_glofas") }
      ];
      sourceGroup.innerHTML = srcs
        .map(
          (s) => `
          <button type="button" class="alerts-pill-btn" data-alert-src="${s.id}" aria-pressed="${prefs.sources.includes(s.id)}">
            ${escapeHtml(s.label)}
          </button>`
        )
        .join("");
      sourceGroup.querySelectorAll("[data-alert-src]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.alertSrc;
          const set = new Set(prefs.sources);
          if (set.has(id) && set.size > 1) set.delete(id);
          else set.add(id);
          prefs.sources = Array.from(set);
          persistPrefs();
          renderChips();
        });
      });
    }

    if (radiusGroup) {
      const radii = [150, 500, 1000, 2000];
      radiusGroup.innerHTML = radii
        .map(
          (r) => `
          <button type="button" class="alerts-pill-btn" data-radius="${r}" aria-pressed="${prefs.radiusKm === r}">
            ${r} km
          </button>`
        )
        .join("");
      radiusGroup.querySelectorAll("[data-radius]").forEach((btn) => {
        btn.addEventListener("click", () => {
          prefs.radiusKm = Number(btn.dataset.radius);
          persistPrefs();
          renderChips();
        });
      });
    }

    if (intervalGroup) {
      const intervals = [60, 120, 300, 600];
      intervalGroup.innerHTML = intervals
        .map(
          (s) => `
          <button type="button" class="alerts-pill-btn" data-interval="${s}" aria-pressed="${prefs.intervalSec === s}">
            ${s >= 60 ? `${s / 60} min` : `${s} s`}
          </button>`
        )
        .join("");
      intervalGroup.querySelectorAll("[data-interval]").forEach((btn) => {
        btn.addEventListener("click", () => {
          prefs.intervalSec = Number(btn.dataset.interval);
          persistPrefs();
          restartTimer();
          renderChips();
        });
      });
    }

    zoneModeGroup?.querySelectorAll("[data-alert-zone]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.alertZone === prefs.zoneMode));
    });
    if (radiusBox) radiusBox.hidden = prefs.zoneMode !== "radius";
    if (locText) locText.textContent = `${Number(prefs.refLat).toFixed(2)}°, ${Number(prefs.refLon).toFixed(2)}°`;
    if (enableToggle) enableToggle.checked = !!prefs.enabled;
    if (soundToggle) soundToggle.checked = !!prefs.sound;

    if (permBanner) {
      const supported = "Notification" in window;
      permBanner.hidden = !supported || Notification.permission !== "denied";
      if (permBtn) permBtn.hidden = !supported || Notification.permission !== "default";
    }
  }

  function renderHistory() {
    if (!histList || !histSummary) return;
    if (histClearBtn) histClearBtn.hidden = history.length === 0;
    if (!history.length) {
      histSummary.textContent = t("alerts_hist_empty_title");
      histList.innerHTML = `
        <div class="alerts-history-empty">
          <strong>${escapeHtml(t("alerts_hist_empty_title"))}</strong>
          <p>${escapeHtml(t("alerts_hist_empty_desc"))}</p>
        </div>`;
      return;
    }
    histSummary.textContent = t("alerts_hist_count", { count: history.length });
    histList.innerHTML = history
      .map((item, idx) => {
        const bg = COLOR_MAP[item.severity] || "#0284c7";
        const fg = shouldUseDarkText(bg) ? "#141923" : "#ffffff";
        const shortSev = SHORT_MAP[item.severity] || "RP 5y";
        const utc = new Date(item.notifiedAt).toISOString().slice(11, 16);
        const rel = formatRelativeTime(item.notifiedAt);
        const displayName = item.isTest ? t("alerts_test_name") : getFloodName(item);
        const badgeTop = (item.sourceLabel || "GLOFAS").replace(/\s+v?\d+$/i, "").slice(0, 6);
        return `
          <button type="button" class="alerts-history-item" data-hist-idx="${idx}">
            <span class="quake-row-mag fld-row-badge mono" style="background:${bg};color:${fg};">
              <span class="fld-row-badge-top">${escapeHtml(badgeTop)}</span>
              <span class="fld-row-badge-val">${escapeHtml(shortSev)}</span>
            </span>
            <span class="alerts-history-info">
              <span class="alerts-history-top">
                <span class="alerts-history-place">${escapeHtml(displayName)}</span>
                ${item.isTest ? `<span class="mini-tag mini-tag--warn">${escapeHtml(t("alerts_hist_test_tag"))}</span>` : ""}
              </span>
              <span class="alerts-history-alerted mono">${escapeHtml(t("alerts_hist_notified_at", { rel, utc }))}</span>
            </span>
            <span class="alerts-history-go" aria-hidden="true">→</span>
          </button>`;
      })
      .join("");
    histList.querySelectorAll("[data-hist-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = history[Number(btn.dataset.histIdx)];
        if (item) {
          close();
          onOpenAlertEvent?.(item);
        }
      });
    });
  }

  function passesFilter(it) {
    if (!it) return false;
    const minRank = MIN_LEVEL_RANKS[prefs.minLevel] ?? 1;
    const rank = RANK_MAP[it.severity] ?? 1;
    if (rank < minRank) return false;
    if (!prefs.sources.includes(it.source)) return false;
    if (prefs.zoneMode === "radius" && Number.isFinite(it.lat) && Number.isFinite(it.lon)) {
      if (haversineKm(prefs.refLat, prefs.refLon, it.lat, it.lon) > prefs.radiusKm) return false;
    }
    return true;
  }

  function recordAlert(item, isTest = false) {
    const today = new Date().toISOString().slice(0, 10);
    const entry = {
      ...item,
      id: item.id || `test-tejo-${Date.now()}`,
      name: item.name || t("alerts_test_name"),
      region: item.region || "IBERIA_PT",
      basin: item.basin || "Tejo",
      year: item.year || new Date().getUTCFullYear(),
      dateIso: item.dateIso || today,
      cause: item.cause || "fluvial",
      severity: item.severity || "WARNING",
      returnPeriodYr: item.returnPeriodYr ?? 20,
      peakDischargeM3s: item.peakDischargeM3s ?? 4850,
      rainfallMm: item.rainfallMm ?? 145,
      inundatedAreaKm2: item.inundatedAreaKm2 ?? 260,
      lat: item.lat ?? 39.236,
      lon: item.lon ?? -8.685,
      source: item.source || "glofas",
      sourceLabel: item.sourceLabel || "GLOFAS",
      url: item.url || "https://www.globalfloods.eu/",
      altUrl: item.altUrl || "https://mapping.emergency.copernicus.eu/",
      notifiedAt: Date.now(),
      isTest
    };
    history.unshift(entry);
    persistHistory();
    unread += 1;
    updateBadges();
    if (modal?.classList.contains("is-open")) renderHistory();

    const sevLabel = t(`sev_${entry.severity}`);
    const displayName = isTest ? t("alerts_test_name") : getFloodName(entry);
    showToast(
      t("obs_new_alert", { sev: sevLabel, name: displayName }),
      entry.severity === "EXTREME" || entry.severity === "WARNING" ? "error" : "warn",
      9000,
      {
        actionLabel: t("alerts_toast_view_btn"),
        onClick: () => onOpenAlertEvent?.(entry)
      }
    );

    if (prefs.sound) {
      playSeismicChime(pseudoMagForSeverity(entry.severity), 10);
    }

    if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
      try {
        const n = new Notification(`${t("alerts_title")} · ${sevLabel}`, { body: displayName });
        n.onclick = () => {
          window.focus();
          onOpenAlertEvent?.(entry);
        };
      } catch {
        /* ignore */
      }
    }
  }

  function syncLiveItems(items = [], notify = false) {
    const matching = items.filter(passesFilter);
    if (!seenIds.size) {
      seenIds = new Set(items.map((it) => String(it.id)));
      return;
    }
    if (notify && prefs.enabled) {
      const fresh = matching.filter((it) => !seenIds.has(String(it.id)));
      for (const item of fresh.slice(0, 3)) {
        recordAlert(item, false);
      }
    }
    for (const it of items) seenIds.add(String(it.id));
    if (lastCheckEl) {
      lastCheckEl.textContent = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    }
  }

  function restartTimer() {
    if (timerId) window.clearInterval(timerId);
    timerId = null;
    if (prefs.enabled) {
      timerId = window.setInterval(async () => {
        await onRequestLiveRefresh?.();
        syncLiveItems(getLiveItems?.() || [], true);
      }, prefs.intervalSec * 1000);
    }
  }

  function open() {
    if (!modal || !backdrop) return;
    backdrop.classList.add("is-open");
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    backdrop.setAttribute("aria-hidden", "false");
    renderChips();
    renderHistory();
  }

  function close() {
    if (!modal || !backdrop) return;
    backdrop.classList.remove("is-open");
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    backdrop.setAttribute("aria-hidden", "true");
  }

  openBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    open();
  });
  closeBtn?.addEventListener("click", close);
  backdrop?.addEventListener("click", close);

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => setTab(btn.dataset.alertTab));
  });

  enableToggle?.addEventListener("change", () => {
    unlockSeismicAudio();
    prefs.enabled = enableToggle.checked;
    persistPrefs();
    updateBadges();
    restartTimer();
  });

  soundToggle?.addEventListener("change", () => {
    unlockSeismicAudio();
    prefs.sound = soundToggle.checked;
    persistPrefs();
  });

  soundPreviewBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    playSeismicChime(6.8, 10);
  });

  permBtn?.addEventListener("click", () => {
    Notification?.requestPermission?.().then(() => renderChips());
  });

  zoneModeGroup?.querySelectorAll("[data-alert-zone]").forEach((btn) => {
    btn.addEventListener("click", () => {
      prefs.zoneMode = btn.dataset.alertZone;
      persistPrefs();
      renderChips();
    });
  });

  gpsBtn?.addEventListener("click", () => {
    navigator.geolocation?.getCurrentPosition((pos) => {
      prefs.refLat = pos.coords.latitude;
      prefs.refLon = pos.coords.longitude;
      persistPrefs();
      renderChips();
    });
  });

  centerBtn?.addEventListener("click", () => {
    const c = map?.getCenter?.();
    if (c) {
      prefs.refLat = c.lat;
      prefs.refLon = c.lng;
      persistPrefs();
      renderChips();
    }
  });

  histClearBtn?.addEventListener("click", () => {
    history = [];
    unread = 0;
    persistHistory();
    updateBadges();
    renderHistory();
  });

  checkNowBtn?.addEventListener("click", async () => {
    await onRequestLiveRefresh?.();
    const list = getLiveItems?.() || [];
    syncLiveItems(list, true);
    showToast(t("alerts_check_done", { count: list.length }), "success", 2400);
  });

  testBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    const today = new Date().toISOString().slice(0, 10);
    recordAlert(
      {
        id: `test-tejo-${Date.now()}`,
        name: t("alerts_test_name"),
        region: "IBERIA_PT",
        basin: "Tejo · Santarém",
        year: new Date().getUTCFullYear(),
        dateIso: today,
        cause: "fluvial",
        severity: "WARNING",
        returnPeriodYr: 20,
        peakDischargeM3s: 4850,
        rainfallMm: 145,
        inundatedAreaKm2: 260,
        lat: 39.236,
        lon: -8.685,
        source: "glofas",
        sourceLabel: "GLOFAS",
        hydrograph: [
          [0, 620],
          [1, 1540],
          [2, 3380],
          [3, 4850],
          [4, 4120],
          [5, 2940],
          [6, 1890],
          [7, 1120]
        ]
      },
      true
    );
  });

  subscribeLang(() => {
    renderChips();
    renderHistory();
    updateBadges();
  });

  updateBadges();
  renderChips();
  renderHistory();
  restartTimer();

  return {
    open,
    close,
    isOpen: () => modal?.classList.contains("is-open") || false,
    isEnabled: () => !!prefs.enabled,
    syncLiveItems
  };
}
