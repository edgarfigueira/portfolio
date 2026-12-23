/**
 * Web Volcanic Alerts, Auto-Updates, 3x Harmonic Chime & Persistent Traceback History
 * for portfolio/volcanoes.html (1:1 visual & UX parity with earthquakes alertsModal.js).
 */

import {
  formatCoords,
  haversineKm,
  shouldUseDarkText
} from "../earthquakes/utils/cartography.js";
import {
  formatDistanceKm,
  formatRelativeTime,
  formatShortUtc
} from "../earthquakes/utils/format.js";
import { playSeismicChime, unlockSeismicAudio } from "../earthquakes/utils/observatory.js";
import { showToast } from "../earthquakes/ui/toast.js";
import { ALERT_TIERS } from "./config.js";
import { fetchLiveVolcanoes } from "./feeds.js";
import { getLang, subscribeLang, t, translateCountry } from "./i18n.js";

const CONFIG_STORAGE_KEY = "atlas-vulcanico-web-alerts-v1";
const SEEN_STORAGE_KEY = "atlas-vulcanico-web-alerts-seen-v1";
const HISTORY_STORAGE_KEY = "atlas-vulcanico-web-alerts-history-v1";
const HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_ENTRIES = 50;

const ALERT_RANK_MAP = Object.fromEntries(ALERT_TIERS.map((a) => [a.id, a.rank]));
const ALERT_COLOR_MAP = Object.fromEntries(ALERT_TIERS.map((a) => [a.id, a.color]));

export const VOLC_ALERT_LEVEL_PRESETS = ["YELLOW", "ORANGE", "RED"];
export const VOLC_ALERT_SOURCES = ["usgs", "eonet"];
export const VOLC_ALERT_RADIUS_PRESETS = [250, 500, 1000, 2500];
export const VOLC_ALERT_INTERVAL_PRESETS = [1, 5, 15];

const SOURCE_LABELS = {
  usgs: "USGS HANS",
  eonet: "NASA EONET"
};

export function createDefaultVolcanoAlertConfig() {
  return {
    enabled: false,
    sound: true,
    minLevel: "ORANGE", // "YELLOW" | "ORANGE" | "RED"
    sources: ["usgs", "eonet"],
    zoneMode: "global", // "global" | "radius"
    radiusKm: 1000,
    zoneLat: null,
    zoneLng: null,
    zoneLabel: "",
    intervalMinutes: 5
  };
}

export function sanitizeVolcanoAlertConfig(raw) {
  const base = createDefaultVolcanoAlertConfig();
  if (!raw || typeof raw !== "object") return base;

  const minLevel = VOLC_ALERT_LEVEL_PRESETS.includes(String(raw.minLevel || "").toUpperCase())
    ? String(raw.minLevel).toUpperCase()
    : base.minLevel;

  const validSources = Array.isArray(raw.sources)
    ? Array.from(
        new Set(
          raw.sources
            .map((s) => String(s || "").toLowerCase().trim())
            .filter((s) => VOLC_ALERT_SOURCES.includes(s))
        )
      )
    : [];

  const radiusKm = Number(raw.radiusKm);
  const zoneLat = raw.zoneLat === null || raw.zoneLat === undefined ? null : Number(raw.zoneLat);
  const zoneLng = raw.zoneLng === null || raw.zoneLng === undefined ? null : Number(raw.zoneLng);
  const hasValidCoords =
    Number.isFinite(zoneLat) &&
    Number.isFinite(zoneLng) &&
    zoneLat >= -90 &&
    zoneLat <= 90 &&
    zoneLng >= -180 &&
    zoneLng <= 180;
  const intervalMinutes = Number(raw.intervalMinutes);

  return {
    enabled: Boolean(raw.enabled),
    sound: raw.sound !== false,
    minLevel,
    sources: validSources.length ? validSources : base.sources,
    zoneMode: raw.zoneMode === "radius" ? "radius" : "global",
    radiusKm: Number.isFinite(radiusKm)
      ? Math.max(50, Math.min(20000, radiusKm))
      : base.radiusKm,
    zoneLat: hasValidCoords ? zoneLat : null,
    zoneLng: hasValidCoords ? zoneLng : null,
    zoneLabel: typeof raw.zoneLabel === "string" ? raw.zoneLabel.trim() : "",
    intervalMinutes: Number.isFinite(intervalMinutes)
      ? Math.max(1, Math.min(60, Math.round(intervalMinutes)))
      : base.intervalMinutes
  };
}

export function loadVolcanoAlertConfig() {
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return createDefaultVolcanoAlertConfig();
    return sanitizeVolcanoAlertConfig(JSON.parse(raw));
  } catch {
    return createDefaultVolcanoAlertConfig();
  }
}

export function saveVolcanoAlertConfig(cfg) {
  const clean = sanitizeVolcanoAlertConfig(cfg);
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* ignore */
  }
  return clean;
}

/* ---------- Browser Notification Permission Helpers ---------- */

function getNotificationPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

async function requestNotificationPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  try {
    const res = await Notification.requestPermission();
    return res === "granted" ? "granted" : res === "denied" ? "denied" : "prompt";
  } catch {
    return "denied";
  }
}

/* ---------- Seen State Registry (Detects New Eruptions & Level Escalations) ---------- */

function loadSeenMap() {
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Map();
    const cutoff = Date.now() - HISTORY_RETENTION_MS;
    const map = new Map();
    for (const e of parsed) {
      if (e && typeof e.id === "string" && e.id && Number(e.ts || 0) >= cutoff) {
        map.set(e.id, {
          rank: Number(e.rank || 0),
          colorCode: String(e.colorCode || "GREEN"),
          ts: Number(e.ts || Date.now())
        });
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

function saveSeenMap(map) {
  const arr = [];
  for (const [id, info] of map.entries()) {
    arr.push({ id, rank: info.rank, colorCode: info.colorCode, ts: info.ts });
  }
  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(arr.slice(0, 600)));
  } catch {
    /* ignore */
  }
}

export function markVolcanoesSeen(items = []) {
  if (!Array.isArray(items) || !items.length) return;
  const map = loadSeenMap();
  const now = Date.now();
  for (const it of items) {
    if (!it?.id) continue;
    const rank = ALERT_RANK_MAP[it.colorCode] ?? 0;
    map.set(String(it.id), { rank, colorCode: it.colorCode || "GREEN", ts: now });
  }
  saveSeenMap(map);
}

/* ---------- Persistent Alert History (Traceback Log) ---------- */

function sanitizeHistoryEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lat = Number(raw.lat);
  const lon = Number(raw.lon ?? raw.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const alertedAt = Number(raw.alertedAt || raw.updatedMs || Date.now());
  const updatedMs = Number(raw.updatedMs || alertedAt);
  const elev =
    raw.elev !== null && raw.elev !== undefined && Number.isFinite(Number(raw.elev))
      ? Number(raw.elev)
      : null;
  const maxVei =
    raw.maxVei !== null && raw.maxVei !== undefined && Number.isFinite(Number(raw.maxVei))
      ? Number(raw.maxVei)
      : null;
  const distanceKm =
    raw.distanceKm !== null &&
    raw.distanceKm !== undefined &&
    Number.isFinite(Number(raw.distanceKm))
      ? Number(raw.distanceKm)
      : null;

  return {
    entryId: String(raw.entryId || `${raw.id || "volc"}-${alertedAt}`),
    id: String(raw.id || `volc-${updatedMs}`),
    vnum: String(raw.vnum || ""),
    name: String(raw.name || "Volcano"),
    country: String(raw.country || "Global"),
    lat,
    lon,
    elev,
    colorCode: String(raw.colorCode || "ORANGE").toUpperCase(),
    alertLevel: String(raw.alertLevel || "WATCH").toUpperCase(),
    maxVei,
    type: String(raw.rawType || raw.type || "stratovolcano"),
    setting: String(raw.setting || "subduction"),
    lastYear: raw.lastYear ?? null,
    source: String(raw.source || "USGS"),
    observatory: String(raw.observatory || raw.source || "USGS"),
    noticeUrl: raw.noticeUrl || null,
    gvpUrl: raw.gvpUrl || null,
    eonetUrl: raw.eonetUrl || null,
    updatedMs: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
    alertedAt: Number.isFinite(alertedAt) ? alertedAt : Date.now(),
    distanceKm,
    isTest: Boolean(raw.isTest),
    unread: Boolean(raw.unread)
  };
}

export function loadVolcanoAlertHistory() {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - HISTORY_RETENTION_MS;
    return parsed
      .map(sanitizeHistoryEntry)
      .filter((e) => e && e.alertedAt >= cutoff)
      .sort((a, b) => b.alertedAt - a.alertedAt)
      .slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

function saveVolcanoAlertHistory(entries) {
  const cutoff = Date.now() - HISTORY_RETENTION_MS;
  const pruned = (entries || [])
    .map(sanitizeHistoryEntry)
    .filter((e) => e && e.alertedAt >= cutoff)
    .sort((a, b) => b.alertedAt - a.alertedAt)
    .slice(0, MAX_HISTORY_ENTRIES);
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    /* ignore */
  }
  return pruned;
}

export function getUnreadVolcanoAlertCount() {
  return loadVolcanoAlertHistory().reduce((acc, item) => acc + (item.unread ? 1 : 0), 0);
}

export function recordVolcanoAlertHistory(items = [], { isTest = false, markUnread = true, config = null } = {}) {
  if (!Array.isArray(items) || !items.length) return loadVolcanoAlertHistory();
  const existing = loadVolcanoAlertHistory();
  const byId = new Map();
  for (const entry of existing) byId.set(entry.id, entry);

  const now = Date.now();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || !Number.isFinite(Number(item.lat)) || !Number.isFinite(Number(item.lon ?? item.lng))) {
      continue;
    }
    const lat = Number(item.lat);
    const lon = Number(item.lon ?? item.lng);
    let distanceKm = item.distanceKm ?? null;
    if (
      distanceKm == null &&
      config &&
      Number.isFinite(config.zoneLat) &&
      Number.isFinite(config.zoneLng)
    ) {
      distanceKm = Math.round(haversineKm(config.zoneLat, config.zoneLng, lat, lon));
    }
    const alertedAt = now + (items.length - i);
    const id = String(item.id || `volc-${item.vnum || alertedAt}`);
    byId.set(
      id,
      sanitizeHistoryEntry({
        ...item,
        id,
        lat,
        lon,
        distanceKm,
        entryId: `${id}-${alertedAt}`,
        alertedAt,
        isTest: Boolean(isTest || item.isTest),
        unread: Boolean(markUnread)
      })
    );
  }
  return saveVolcanoAlertHistory(Array.from(byId.values()));
}

export function markVolcanoAlertRead(entryId) {
  const current = loadVolcanoAlertHistory();
  let changed = false;
  const next = current.map((e) => {
    if ((e.entryId === entryId || e.id === entryId) && e.unread) {
      changed = true;
      return { ...e, unread: false };
    }
    return e;
  });
  return changed ? saveVolcanoAlertHistory(next) : current;
}

export function markAllVolcanoAlertsRead() {
  const current = loadVolcanoAlertHistory();
  if (!current.some((e) => e.unread)) return current;
  return saveVolcanoAlertHistory(current.map((e) => ({ ...e, unread: false })));
}

export function clearVolcanoAlertHistory() {
  return saveVolcanoAlertHistory([]);
}

/* ---------- Matching Logic ---------- */

function itemMatchesSource(item, allowedSources) {
  if (!Array.isArray(allowedSources) || !allowedSources.length) return true;
  if (allowedSources.length >= VOLC_ALERT_SOURCES.length) return true;
  const src = String(item?.source || "").toUpperCase();
  return (
    (allowedSources.includes("usgs") && src.includes("USGS")) ||
    (allowedSources.includes("eonet") && src.includes("EONET"))
  );
}

export function evaluateVolcanoAlertMatches(
  items = [],
  config = loadVolcanoAlertConfig(),
  { ignoreSeen = false } = {}
) {
  if (!Array.isArray(items) || !items.length) return [];
  const minRank = ALERT_RANK_MAP[config.minLevel] ?? 3;
  const seenMap = ignoreSeen ? new Map() : loadSeenMap();
  const hasRadius =
    config.zoneMode === "radius" &&
    Number.isFinite(config.zoneLat) &&
    Number.isFinite(config.zoneLng);

  const matches = [];
  for (const it of items) {
    if (!it || !Number.isFinite(Number(it.lat)) || !Number.isFinite(Number(it.lon))) continue;
    const rank = ALERT_RANK_MAP[it.colorCode] ?? 0;
    if (rank < minRank) continue;
    if (!itemMatchesSource(it, config.sources)) continue;

    if (hasRadius) {
      const dist = haversineKm(config.zoneLat, config.zoneLng, it.lat, it.lon);
      if (dist > config.radiusKm) continue;
    }

    if (!ignoreSeen) {
      const prev = seenMap.get(String(it.id));
      // Trigger only if brand-new OR escalated to a higher alert rank
      if (prev && rank <= prev.rank) continue;
    }

    matches.push(it);
  }

  matches.sort((a, b) => {
    const dr = (ALERT_RANK_MAP[b.colorCode] ?? 0) - (ALERT_RANK_MAP[a.colorCode] ?? 0);
    if (dr !== 0) return dr;
    return Number(b.maxVei ?? 0) - Number(a.maxVei ?? 0);
  });

  return matches;
}

/* ---------- Background Browser Tab Title Indicator ---------- */

let originalDocTitle = null;

function clearAlertTabTitle() {
  if (originalDocTitle !== null && typeof document !== "undefined") {
    document.title = originalDocTitle;
    originalDocTitle = null;
  }
}

function setAlertTabTitle(count, levelLabel) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (originalDocTitle === null) originalDocTitle = document.title;
  document.title = `(${count}) ${levelLabel} · ${originalDocTitle}`;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) clearAlertTabTitle();
  });
}

/* ---------- Modal & Auto-Polling Controller ---------- */

export function initVolcanoAlerts({
  map,
  getLiveItems,
  getMode,
  onOpenAlertVolcano,
  onRequestLiveRefresh
}) {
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

  const levelGroupEl = document.getElementById("alerts-level-group");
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

  let config = loadVolcanoAlertConfig();
  let permissionState = getNotificationPermission();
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

  function syncTriggerVisual() {
    const unread = getUnreadVolcanoAlertCount();
    const total = loadVolcanoAlertHistory().length;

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

  function playAlertSoundForTier(colorCode) {
    const pseudoMag = colorCode === "RED" ? 6.5 : colorCode === "ORANGE" ? 5.2 : 4.2;
    playSeismicChime(pseudoMag, 12);
  }

  function dispatchSmartVolcanoAlert(matches, { isTest = false } = {}) {
    if (!Array.isArray(matches) || !matches.length) return { count: 0 };

    const sorted = [...matches].sort(
      (a, b) => (ALERT_RANK_MAP[b.colorCode] ?? 0) - (ALERT_RANK_MAP[a.colorCode] ?? 0)
    );

    recordVolcanoAlertHistory(sorted, { isTest, markUnread: true, config });
    syncTriggerVisual();
    if (isOpen() && activeAlertTab === "history") renderHistory();

    const primary = sorted[0];
    const levelLabel = t(`alert_${primary.colorCode}`) || primary.colorCode;
    const prefix = isTest ? `${t("alerts_test_prefix")} · ` : "";

    let title;
    let body;
    if (sorted.length === 1) {
      title = `${prefix}${levelLabel} · ${primary.name}`;
      const parts = [translateCountry(primary.country), primary.source];
      if (primary.maxVei != null) parts.push(`VEI ${primary.maxVei}`);
      body = parts.filter(Boolean).join(" · ");
    } else {
      title = `${prefix}${t("alerts_group_title", { count: sorted.length, level: levelLabel })}`;
      const lines = sorted
        .slice(0, 3)
        .map((v) => `• ${t(`alert_${v.colorCode}`)} · ${v.name} (${v.source})`);
      if (sorted.length > 3) {
        lines.push(t("alerts_group_more", { count: sorted.length - 3 }));
      }
      body = lines.join("\n");
    }

    if (config.sound !== false) {
      playAlertSoundForTier(primary.colorCode);
    }

    const tapPayload = { ...primary, isTest, alertCount: sorted.length };
    showToast(
      sorted.length === 1
        ? `${title} (${primary.source})`
        : `${title} · ${primary.name}`,
      "warn",
      10000,
      {
        actionLabel: t("alerts_toast_view_btn"),
        onClick: () => {
          markVolcanoAlertRead(primary.id);
          syncTriggerVisual();
          onOpenAlertVolcano?.(tapPayload);
        }
      }
    );

    setAlertTabTitle(sorted.length, levelLabel);

    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        const notif = new Notification(title, {
          body,
          icon: "assets/favicon.svg",
          badge: "assets/favicon.svg",
          tag: isTest ? "atlas-web-volcano-test" : "atlas-web-volcano-live",
          renotify: true
        });
        notif.onclick = () => {
          try {
            window.focus();
          } catch {
            /* ignore */
          }
          clearAlertTabTitle();
          markVolcanoAlertRead(primary.id);
          syncTriggerVisual();
          notif.close();
          onOpenAlertVolcano?.(tapPayload);
        };
      } catch {
        /* ignore */
      }
    }

    return { count: sorted.length };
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
    if (activeAlertTab === "history") renderHistory();
  }

  function renderHistory() {
    if (!historyListEl) return;
    const history = loadVolcanoAlertHistory();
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

      const hex = ALERT_COLOR_MAP[item.colorCode] || "#ea580c";
      const badge = document.createElement("span");
      badge.className = "quake-row-mag volc-row-badge mono";
      badge.style.backgroundColor = hex;
      badge.style.color = shouldUseDarkText(hex) ? "#141923" : "#ffffff";
      badge.innerHTML = `<span class="volc-row-badge-top">VEI</span><span class="volc-row-badge-val">${
        item.maxVei != null ? item.maxVei : "▲"
      }</span>`;

      const info = document.createElement("span");
      info.className = "alerts-history-info";

      const topRow = document.createElement("span");
      topRow.className = "alerts-history-top";

      const place = document.createElement("span");
      place.className = "alerts-history-place";
      place.textContent = item.name;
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

      const metaParts = [t(`alert_${item.colorCode}`), translateCountry(item.country)];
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
        markVolcanoAlertRead(item.entryId);
        syncTriggerVisual();
        onOpenAlertVolcano?.(item);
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
      const res = await fetchLiveVolcanoes();
      const fetched = res?.items || [];
      lastCheckMs = Date.now();

      const matches = evaluateVolcanoAlertMatches(fetched, config, { ignoreSeen: false });
      markVolcanoesSeen(fetched);

      if (getMode?.() === "live") {
        await onRequestLiveRefresh?.();
      }

      if (matches.length > 0) {
        dispatchSmartVolcanoAlert(matches, { isTest: false });
      } else if (!silent) {
        showToast(t("alerts_check_none_toast"), "info", 2600);
      }

      if (isOpen()) renderControls();
    } catch (err) {
      console.warn("Web volcanic alert poll failed:", err);
      if (!silent) showToast(t("toast_error"), "error", 3200);
    } finally {
      busyCheck = false;
      if (checkNowBtn) checkNowBtn.disabled = false;
    }
  }

  function renderControls() {
    permissionState = getNotificationPermission();
    if (enableToggle) enableToggle.checked = Boolean(config.enabled);
    if (soundToggle) soundToggle.checked = config.sound !== false;

    if (statusPillEl) {
      statusPillEl.className = "status-pill";
      if (config.enabled && permissionState === "denied") {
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
      if (permBtn) permBtn.hidden = permissionState !== "prompt";
    }

    // 1. Minimum alert tier (YELLOW+, ORANGE+, RED)
    if (levelGroupEl) {
      levelGroupEl.innerHTML = "";
      for (const lv of VOLC_ALERT_LEVEL_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-pill-btn";
        btn.setAttribute("aria-pressed", String(config.minLevel === lv));
        btn.textContent = t(`alerts_level_${lv}`);
        btn.addEventListener("click", () => {
          config = saveVolcanoAlertConfig({ ...config, minLevel: lv });
          renderControls();
        });
        levelGroupEl.appendChild(btn);
      }
    }

    // 2. Agency multi-select chips
    if (sourceGroupEl) {
      sourceGroupEl.innerHTML = "";
      const allActive = config.sources.length >= VOLC_ALERT_SOURCES.length;

      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "alerts-source-btn";
      allBtn.setAttribute("aria-pressed", String(allActive));
      allBtn.textContent = t("alerts_sources_all");
      allBtn.addEventListener("click", () => {
        config = saveVolcanoAlertConfig({ ...config, sources: [...VOLC_ALERT_SOURCES] });
        renderControls();
      });
      sourceGroupEl.appendChild(allBtn);

      for (const src of VOLC_ALERT_SOURCES) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-source-btn";
        btn.setAttribute("aria-pressed", String(config.sources.includes(src)));
        btn.textContent = SOURCE_LABELS[src];
        btn.addEventListener("click", () => {
          const set = new Set(config.sources);
          if (set.size === VOLC_ALERT_SOURCES.length) {
            config = saveVolcanoAlertConfig({ ...config, sources: [src] });
          } else if (set.has(src)) {
            if (set.size > 1) {
              set.delete(src);
              config = saveVolcanoAlertConfig({ ...config, sources: Array.from(set) });
            }
          } else {
            set.add(src);
            config = saveVolcanoAlertConfig({
              ...config,
              sources: VOLC_ALERT_SOURCES.filter((s) => set.has(s))
            });
          }
          renderControls();
        });
        sourceGroupEl.appendChild(btn);
      }
    }

    // 3. Zone (Global vs Local Radius)
    if (zoneModeGroupEl) {
      for (const btn of zoneModeGroupEl.querySelectorAll("[data-alert-zone]")) {
        btn.setAttribute("aria-pressed", String(btn.dataset.alertZone === config.zoneMode));
      }
    }
    if (radiusBoxEl) radiusBoxEl.hidden = config.zoneMode !== "radius";

    if (radiusGroupEl) {
      radiusGroupEl.innerHTML = "";
      for (const km of VOLC_ALERT_RADIUS_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-pill-btn";
        btn.setAttribute("aria-pressed", String(Math.round(config.radiusKm) === km));
        btn.textContent = `${km} km`;
        btn.addEventListener("click", () => {
          config = saveVolcanoAlertConfig({ ...config, radiusKm: km });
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

    // 4. Auto-update interval
    if (intervalGroupEl) {
      intervalGroupEl.innerHTML = "";
      for (const mins of VOLC_ALERT_INTERVAL_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "alerts-pill-btn";
        btn.setAttribute("aria-pressed", String(config.intervalMinutes === mins));
        btn.textContent = `${mins} min`;
        btn.addEventListener("click", () => {
          config = saveVolcanoAlertConfig({ ...config, intervalMinutes: mins });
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
    config = saveVolcanoAlertConfig({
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
      config = saveVolcanoAlertConfig({ ...config, zoneLabel: resolved });
      renderControls();
    }
  }

  enableToggle?.addEventListener("change", async () => {
    unlockSeismicAudio();
    const wantsEnable = Boolean(enableToggle.checked);
    if (!wantsEnable) {
      config = saveVolcanoAlertConfig({ ...config, enabled: false });
      restartAutoPolling();
      renderControls();
      showToast(t("alerts_disabled_toast"), "info", 2200);
      return;
    }

    if (getNotificationPermission() === "prompt") {
      permissionState = await requestNotificationPermission();
    } else {
      permissionState = getNotificationPermission();
    }

    if (config.zoneMode === "radius" && !Number.isFinite(config.zoneLat) && map) {
      const c = map.getCenter();
      config.zoneLat = c.lat;
      config.zoneLng = c.lng;
    }

    config = saveVolcanoAlertConfig({ ...config, enabled: true });
    markVolcanoesSeen(getLiveItems?.() || []);
    restartAutoPolling();
    renderControls();

    if (config.sound) playAlertSoundForTier("ORANGE");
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
    config = saveVolcanoAlertConfig({ ...config, sound: on });
    if (on) playAlertSoundForTier("ORANGE");
    renderControls();
  });

  soundTestBtn?.addEventListener("click", () => {
    unlockSeismicAudio();
    playAlertSoundForTier("ORANGE");
  });

  permBtn?.addEventListener("click", async () => {
    permissionState = await requestNotificationPermission();
    renderControls();
  });

  zoneModeGroupEl?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-alert-zone]");
    if (!btn) return;
    const nextMode = btn.dataset.alertZone === "radius" ? "radius" : "global";
    config = saveVolcanoAlertConfig({ ...config, zoneMode: nextMode });
    if (nextMode === "radius" && !Number.isFinite(config.zoneLat) && map) {
      const c = map.getCenter();
      await setZoneAnchor(c.lat, c.lng);
      return;
    }
    renderControls();
  });

  zoneGpsBtn?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      showToast(t("toast_error"), "error", 3000);
      return;
    }
    zoneGpsBtn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        zoneGpsBtn.disabled = false;
        await setZoneAnchor(pos.coords.latitude, pos.coords.longitude);
        showToast(t("alerts_zone_saved_toast"), "success", 2200);
      },
      () => {
        zoneGpsBtn.disabled = false;
        showToast(t("toast_error"), "warn", 3200);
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
    if (getNotificationPermission() === "prompt") {
      permissionState = await requestNotificationPermission();
      renderControls();
    }

    const liveItems = getLiveItems?.() || [];
    const matching = evaluateVolcanoAlertMatches(liveItems, config, { ignoreSeen: true }).slice(
      0,
      2
    );
    const sampleItems = matching.length
      ? matching
      : [
          {
            id: `test-volc-azores-${Date.now()}`,
            vnum: "382050",
            name: "Santa Bárbara (Terceira)",
            country: "Portugal (Açores)",
            lat: 38.73,
            lon: -27.32,
            elev: 1021,
            colorCode: config.minLevel || "ORANGE",
            alertLevel: config.minLevel === "RED" ? "WARNING" : "WATCH",
            maxVei: 3,
            type: "stratovolcano",
            setting: "rift",
            lastYear: 2000,
            source: "CIVISA / GVP",
            observatory: "CIVISA · Açores",
            gvpUrl: "https://volcano.si.edu/volcano.cfm?vn=382050",
            updatedMs: Date.now()
          }
        ];

    dispatchSmartVolcanoAlert(sampleItems, { isTest: true });
  });

  for (const btn of tabBtns) {
    btn.addEventListener("click", () => setAlertTab(btn.dataset.alertTab));
  }

  historyClearBtn?.addEventListener("click", () => {
    clearVolcanoAlertHistory();
    renderHistory();
    syncTriggerVisual();
    showToast(t("alerts_hist_cleared_toast"), "info", 2000);
  });

  function open(preferredTab = null) {
    if (!modal || !backdrop) return;
    viewedHistoryInSession = false;
    const defaultTab =
      preferredTab || (getUnreadVolcanoAlertCount() > 0 ? "history" : "settings");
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
      markAllVolcanoAlertsRead();
    }
    syncTriggerVisual();
  }

  triggerBtn?.addEventListener("click", () => {
    if (isOpen()) close();
    else open();
  });
  closeBtn?.addEventListener("click", close);
  backdrop?.addEventListener("click", close);

  function syncLiveItems(items = []) {
    if (getMode?.() !== "live") return;
    if (!initialBaselineDone) {
      initialBaselineDone = true;
      markVolcanoesSeen(items);
      return;
    }

    if (config.enabled) {
      const freshMatches = evaluateVolcanoAlertMatches(items, config, { ignoreSeen: false });
      markVolcanoesSeen(items);
      if (freshMatches.length > 0) {
        lastCheckMs = Date.now();
        dispatchSmartVolcanoAlert(freshMatches, { isTest: false });
        if (isOpen()) renderControls();
      }
    } else {
      markVolcanoesSeen(items);
    }
  }

  function recordExternalAlerts(items = []) {
    if (!items.length) return;
    recordVolcanoAlertHistory(items, { isTest: false, markUnread: true, config });
    syncTriggerVisual();
    if (isOpen() && activeAlertTab === "history") renderHistory();
  }

  subscribeLang(() => {
    if (isOpen()) {
      renderControls();
      if (activeAlertTab === "history") renderHistory();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden || getMode?.() !== "live") return;
    if (config.enabled && Date.now() - lastCheckMs > 60_000) {
      runPollCheck({ silent: true });
    }
  });

  window.addEventListener("online", () => {
    if (getMode?.() !== "live") return;
    if (config.enabled) runPollCheck({ silent: true });
    else onRequestLiveRefresh?.();
  });

  if (config.enabled) restartAutoPolling();
  renderControls();
  renderHistory();
  setAlertTab("settings");

  return {
    open,
    close,
    isOpen,
    isEnabled: () => Boolean(config.enabled),
    syncLiveItems,
    recordExternalAlerts
  };
}
