/**
 * Web Seismic Alerts engine for portfolio/earthquakes.html (1:1 parity with mobile app):
 * - Persistent alert preferences (minMag incl. All, 4 agencies, global/local radius,
 *   auto-update interval, notification sound)
 * - 48h spatio-temporal novelty deduplication (<= 60s, <= 50 km) across USGS, IPMA, EMSC, GeoNet
 * - Smart grouped browser Notification + clickable in-page toast + harmonic seismic chime
 *   + background browser tab title indicator
 */

import { DEDUP_THRESHOLDS } from "../config.js";
import { t } from "../i18n/index.js";
import { emit } from "../state.js";
import { showToast } from "../ui/toast.js";
import { haversineKm } from "./cartography.js";
import { playSeismicChime } from "./observatory.js";

const CONFIG_STORAGE_KEY = "atlas-sismico-web-alerts-v1";
const SEEN_STORAGE_KEY = "atlas-sismico-web-alerts-seen-v1";
const HISTORY_STORAGE_KEY = "atlas-sismico-web-alerts-history-v1";
const SEEN_RETENTION_MS = 48 * 60 * 60 * 1000;
const HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_EVENT_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN_ENTRIES = 650;
const MAX_HISTORY_ENTRIES = 50;

export const ALL_ALERT_AGENCIES = ["ipma", "usgs", "emsc", "geonet"];
export const ALERT_MAG_PRESETS = [0, 2.5, 3.0, 4.0, 4.5, 5.5];
export const ALERT_RADIUS_PRESETS = [100, 250, 500, 1000];
export const ALERT_INTERVAL_PRESETS = [1, 5, 15];

export function createDefaultAlertConfig() {
  return {
    enabled: false,
    sound: true,
    minMag: 4.0,
    sources: ["usgs", "ipma", "emsc", "geonet"],
    zoneMode: "global", // "global" | "radius"
    radiusKm: 500,
    zoneLat: null,
    zoneLng: null,
    zoneLabel: "",
    intervalMinutes: 5
  };
}

export function sanitizeAlertConfig(raw) {
  const base = createDefaultAlertConfig();
  if (!raw || typeof raw !== "object") return base;

  const minMag = Number(raw.minMag);
  const validSources = Array.isArray(raw.sources)
    ? Array.from(
        new Set(
          raw.sources
            .map((s) => String(s || "").toLowerCase().trim())
            .filter((s) => ALL_ALERT_AGENCIES.includes(s))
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
    minMag: Number.isFinite(minMag) ? Math.max(0, Math.min(9.5, minMag)) : base.minMag,
    sources: validSources.length ? validSources : base.sources,
    zoneMode: raw.zoneMode === "radius" ? "radius" : "global",
    radiusKm: Number.isFinite(radiusKm)
      ? Math.max(25, Math.min(20000, radiusKm))
      : base.radiusKm,
    zoneLat: hasValidCoords ? zoneLat : null,
    zoneLng: hasValidCoords ? zoneLng : null,
    zoneLabel: typeof raw.zoneLabel === "string" ? raw.zoneLabel.trim() : "",
    intervalMinutes: Number.isFinite(intervalMinutes)
      ? Math.max(1, Math.min(60, Math.round(intervalMinutes)))
      : base.intervalMinutes
  };
}

export function loadAlertConfig() {
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return createDefaultAlertConfig();
    return sanitizeAlertConfig(JSON.parse(raw));
  } catch {
    return createDefaultAlertConfig();
  }
}

export function saveAlertConfig(cfg) {
  const clean = sanitizeAlertConfig(cfg);
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* ignore storage errors */
  }
  return clean;
}

/* ---------- Browser Notification Permission Helpers ---------- */

export function getBrowserNotificationPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

export async function requestBrowserNotificationPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  try {
    const res = await Notification.requestPermission();
    return res === "granted" ? "granted" : res === "denied" ? "denied" : "prompt";
  } catch {
    return "denied";
  }
}

/* ---------- Seen Event Registry (48h Spatio-Temporal Dedup) ---------- */

export function loadSeenRegistry() {
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - SEEN_RETENTION_MS;
    return parsed.filter(
      (e) =>
        e &&
        typeof e.id === "string" &&
        e.id &&
        typeof e.time === "number" &&
        e.time >= cutoff &&
        Number.isFinite(e.lat) &&
        Number.isFinite(e.lng)
    );
  } catch {
    return [];
  }
}

function saveSeenRegistry(entries) {
  const cutoff = Date.now() - SEEN_RETENTION_MS;
  const pruned = entries
    .filter((e) => e && e.id && e.time >= cutoff)
    .sort((a, b) => b.time - a.time)
    .slice(0, MAX_SEEN_ENTRIES);
  try {
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    /* ignore */
  }
  return pruned;
}

export function featureToSeenEntry(feature) {
  const coords = feature?.geometry?.coordinates;
  if (!feature?.id || !Array.isArray(coords) || coords.length < 2) return null;
  const [lng, lat] = coords;
  const time = Number(feature.properties?.time);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(time)) return null;
  return { id: String(feature.id), time, lat, lng };
}

export function markFeaturesSeen(features = []) {
  if (!Array.isArray(features) || !features.length) return;
  const current = loadSeenRegistry();
  const knownIds = new Set(current.map((e) => e.id));

  for (const f of features) {
    const entry = featureToSeenEntry(f);
    if (!entry || knownIds.has(entry.id)) continue;
    knownIds.add(entry.id);
    current.push(entry);
  }
  saveSeenRegistry(current);
}

function isSeenEntryMatch(feature, seenList) {
  const id = String(feature.id || "");
  const [lng, lat] = feature.geometry.coordinates;
  const time = Number(feature.properties?.time || 0);
  const maxDt = DEDUP_THRESHOLDS.maxDeltaTimeMs;
  const maxDist = DEDUP_THRESHOLDS.maxDistanceKm;

  return seenList.some((s) => {
    if (id && s.id === id) return true;
    const dt = Math.abs(s.time - time);
    if (dt > maxDt) return false;
    if (Math.abs(s.lat - lat) > 1.0 || Math.abs(s.lng - lng) > 1.2) return false;
    return haversineKm(s.lat, s.lng, lat, lng) <= maxDist;
  });
}

/* ---------- Filter & Payload Conversion ---------- */

function featureMatchesAgencyFilter(feature, allowedSources) {
  if (!Array.isArray(allowedSources) || !allowedSources.length) return true;
  if (allowedSources.length >= ALL_ALERT_AGENCIES.length) return true;
  const allowed = new Set(allowedSources.map((s) => s.toLowerCase()));
  const p = feature?.properties || {};
  const list =
    Array.isArray(p.sources) && p.sources.length
      ? p.sources
      : [p.primaryAgency || p.source || "USGS"];
  return list.some((src) =>
    String(src)
      .split("+")
      .some((part) => allowed.has(part.trim().toLowerCase()))
  );
}

export function featureToAlertPayload(feature, config = null) {
  const coords = feature?.geometry?.coordinates || [];
  const [lng, lat, depth] = coords;
  const p = feature?.properties || {};
  let distanceKm = null;
  if (
    config &&
    Number.isFinite(config.zoneLat) &&
    Number.isFinite(config.zoneLng) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    distanceKm = Math.round(haversineKm(config.zoneLat, config.zoneLng, lat, lng));
  }
  return {
    id: String(feature?.id || `alert-${p.time || Date.now()}`),
    lat: Number(lat),
    lng: Number(lng),
    mag: Number(p.mag ?? 0),
    depth: Number.isFinite(Number(depth)) && Number(depth) >= 0 ? Number(depth) : null,
    place: String(p.localPlace || p.place || "Epicenter"),
    time: Number(p.time || Date.now()),
    source: String(p.source || p.primaryAgency || "USGS"),
    url: String(p.url || ""),
    distanceKm
  };
}

export function alertPayloadToFeature(payload) {
  if (!payload || !Number.isFinite(Number(payload.lat)) || !Number.isFinite(Number(payload.lng))) {
    return null;
  }
  const lat = Number(payload.lat);
  const lng = Number(payload.lng);
  const depth =
    payload.depth !== null && payload.depth !== undefined && Number.isFinite(Number(payload.depth))
      ? Number(payload.depth)
      : null;
  const sourceStr = String(payload.source || "USGS");
  const sources = sourceStr
    .split("+")
    .map((s) => s.trim())
    .filter(Boolean);
  const primaryAgency = sources[0] || "USGS";

  return {
    type: "Feature",
    id: String(payload.id || `alert-${Date.now()}`),
    geometry: {
      type: "Point",
      coordinates: [lng, lat, depth]
    },
    properties: {
      mag: Number.isFinite(Number(payload.mag)) ? Number(payload.mag) : 0,
      place: String(payload.place || "Epicenter"),
      time: Number.isFinite(Number(payload.time)) ? Number(payload.time) : Date.now(),
      updated: Date.now(),
      url: payload.url || null,
      source: sourceStr,
      sources: sources.length ? sources : [primaryAgency],
      primaryAgency,
      tsunami: 0,
      status: "automatic"
    }
  };
}

export function evaluateNewAlertMatches(
  features = [],
  config = loadAlertConfig(),
  { ignoreSeen = false } = {}
) {
  if (!Array.isArray(features) || !features.length) return [];
  const seen = ignoreSeen ? [] : loadSeenRegistry();
  const oldestAllowed = Date.now() - MAX_EVENT_AGE_MS;
  const hasRadius =
    config.zoneMode === "radius" &&
    Number.isFinite(config.zoneLat) &&
    Number.isFinite(config.zoneLng);

  const matches = [];
  for (const f of features) {
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lng, lat] = coords;
    const mag = Number(f.properties?.mag);
    const time = Number(f.properties?.time);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(mag)) continue;
    if (!ignoreSeen && Number.isFinite(time) && time < oldestAllowed) continue;

    if (config.minMag > 0 && mag < config.minMag - 1e-6) continue;
    if (!featureMatchesAgencyFilter(f, config.sources)) continue;

    if (hasRadius) {
      const dist = haversineKm(config.zoneLat, config.zoneLng, lat, lng);
      if (dist > config.radiusKm) continue;
    }

    if (!ignoreSeen && isSeenEntryMatch(f, seen)) continue;
    matches.push(f);
  }

  matches.sort((a, b) => {
    const magDiff = Number(b.properties?.mag ?? 0) - Number(a.properties?.mag ?? 0);
    if (Math.abs(magDiff) > 1e-6) return magDiff;
    return Number(b.properties?.time ?? 0) - Number(a.properties?.time ?? 0);
  });

  return matches;
}

/* ---------- Browser Tab Title Unread Indicator ---------- */

let originalDocTitle = null;

export function clearAlertTabTitle() {
  if (originalDocTitle !== null && typeof document !== "undefined") {
    document.title = originalDocTitle;
    originalDocTitle = null;
  }
}

function setAlertTabTitle(count, magStr) {
  if (typeof document === "undefined" || !document.hidden) return;
  if (originalDocTitle === null) originalDocTitle = document.title;
  document.title = `(${count}) ${magStr} · ${originalDocTitle}`;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) clearAlertTabTitle();
  });
}

/* ---------- Persistent Alert History (Traceback Log) ---------- */

function sanitizeHistoryEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const alertedAt = Number(raw.alertedAt || raw.time || Date.now());
  const time = Number(raw.time || alertedAt);
  const depth =
    raw.depth !== null && raw.depth !== undefined && Number.isFinite(Number(raw.depth))
      ? Number(raw.depth)
      : null;
  const distanceKm =
    raw.distanceKm !== null &&
    raw.distanceKm !== undefined &&
    Number.isFinite(Number(raw.distanceKm))
      ? Number(raw.distanceKm)
      : null;
  return {
    entryId: String(raw.entryId || `${raw.id || "ev"}-${alertedAt}`),
    id: String(raw.id || `alert-${time}`),
    lat,
    lng,
    mag: Number.isFinite(Number(raw.mag)) ? Number(raw.mag) : 0,
    depth,
    place: String(raw.place || "Epicenter"),
    time: Number.isFinite(time) ? time : Date.now(),
    alertedAt: Number.isFinite(alertedAt) ? alertedAt : Date.now(),
    source: String(raw.source || "USGS"),
    url: String(raw.url || ""),
    distanceKm,
    isTest: Boolean(raw.isTest),
    unread: Boolean(raw.unread)
  };
}

export function loadAlertHistory() {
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

function saveAlertHistory(entries) {
  const cutoff = Date.now() - HISTORY_RETENTION_MS;
  const pruned = (entries || [])
    .map(sanitizeHistoryEntry)
    .filter((e) => e && e.alertedAt >= cutoff)
    .sort((a, b) => b.alertedAt - a.alertedAt)
    .slice(0, MAX_HISTORY_ENTRIES);
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    /* ignore storage quota errors */
  }
  emit("alerts:historyChanged", pruned);
  return pruned;
}

export function recordAlertHistory(
  featuresOrPayloads,
  { isTest = false, markUnread = true, config = null } = {}
) {
  const payloads = (featuresOrPayloads || [])
    .map((item) => (item?.type === "Feature" ? featureToAlertPayload(item, config) : item))
    .filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
  if (!payloads.length) return loadAlertHistory();

  const existing = loadAlertHistory();
  const byId = new Map();
  for (const item of existing) {
    byId.set(item.id, item);
  }

  const now = Date.now();
  for (let i = 0; i < payloads.length; i++) {
    const p = payloads[i];
    const alertedAt = Number.isFinite(Number(p.alertedAt)) ? Number(p.alertedAt) : now + (payloads.length - i);
    const id = String(p.id || `alert-${p.time || alertedAt}`);
    byId.set(
      id,
      sanitizeHistoryEntry({
        ...p,
        id,
        entryId: `${id}-${alertedAt}`,
        alertedAt,
        isTest: Boolean(isTest || p.isTest),
        unread: Boolean(markUnread)
      })
    );
  }

  return saveAlertHistory(Array.from(byId.values()));
}

export function getUnreadAlertCount() {
  return loadAlertHistory().reduce((acc, item) => acc + (item.unread ? 1 : 0), 0);
}

export function markAlertHistoryRead() {
  const current = loadAlertHistory();
  if (!current.some((e) => e.unread)) return current;
  return saveAlertHistory(current.map((e) => ({ ...e, unread: false })));
}

export function markAlertEntryRead(entryId) {
  if (!entryId) return loadAlertHistory();
  const current = loadAlertHistory();
  let changed = false;
  const next = current.map((e) => {
    if ((e.entryId === entryId || e.id === entryId) && e.unread) {
      changed = true;
      return { ...e, unread: false };
    }
    return e;
  });
  return changed ? saveAlertHistory(next) : current;
}

export function clearAlertHistory() {
  return saveAlertHistory([]);
}

/* ---------- Smart Grouped Web Notification + Sound + Clickable Toast ---------- */

export function dispatchWebSmartAlert(
  featuresOrPayloads,
  config,
  { isTest = false, onOpenEvent = null } = {}
) {
  const payloads = (featuresOrPayloads || []).map((item) =>
    item?.type === "Feature" ? featureToAlertPayload(item, config) : item
  );
  if (!payloads.length) return { postedOs: false, count: 0 };

  payloads.sort((a, b) => {
    const dm = Number(b.mag ?? 0) - Number(a.mag ?? 0);
    if (Math.abs(dm) > 1e-6) return dm;
    return Number(b.time ?? 0) - Number(a.time ?? 0);
  });

  // Always persist every alerted quake so the user can trace back after notifications vanish
  recordAlertHistory(payloads, { isTest, markUnread: true, config });

  const primary = payloads[0];
  const magStr = `M ${Number(primary.mag ?? 0).toFixed(1)}`;
  const prefix = isTest ? `${t("alerts_test_prefix")} · ` : "";

  let title;
  let body;
  if (payloads.length === 1) {
    title = `${prefix}${magStr} · ${primary.place}`;
    const parts = [primary.source];
    if (primary.depth != null) {
      parts.push(`${t("alerts_depth_short")} ${Math.round(primary.depth)} km`);
    }
    if (primary.distanceKm != null) {
      parts.push(t("alerts_dist_away", { km: primary.distanceKm }));
    }
    body = parts.join(" · ");
  } else {
    title = `${prefix}${t("alerts_group_title", { count: payloads.length, mag: magStr })}`;
    const lines = payloads
      .slice(0, 3)
      .map((q) => `• M ${Number(q.mag ?? 0).toFixed(1)} · ${q.place} (${q.source})`);
    if (payloads.length > 3) {
      lines.push(t("alerts_group_more", { count: payloads.length - 3 }));
    }
    body = lines.join("\n");
  }

  // 1. Play upgraded seismic chime if sound enabled
  if (config?.sound !== false) {
    playSeismicChime(primary.mag, primary.depth ?? 15);
  }

  // 2. Always show clickable in-page alert toast (10s window + full persistent traceback in Bell)
  const tapPayload = { ...primary, isTest, alertCount: payloads.length };
  showToast(
    payloads.length === 1
      ? `${title} (${primary.source})`
      : `${title} · ${primary.place}`,
    "warn",
    10000,
    {
      actionLabel: t("alerts_toast_view_btn"),
      onClick: () => {
        markAlertEntryRead(primary.id);
        onOpenEvent?.(tapPayload);
      }
    }
  );

  // 3. Update tab title if page is in a background browser tab
  setAlertTabTitle(payloads.length, magStr);

  // 4. Fire native OS browser Notification when granted
  let postedOs = false;
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      const notif = new Notification(title, {
        body,
        icon: "assets/favicon.svg",
        badge: "assets/favicon.svg",
        tag: isTest ? "atlas-web-seismic-test" : "atlas-web-seismic-live",
        renotify: true
      });
      notif.onclick = () => {
        try {
          window.focus();
        } catch {
          /* ignore */
        }
        clearAlertTabTitle();
        markAlertEntryRead(primary.id);
        notif.close();
        onOpenEvent?.(tapPayload);
      };
      postedOs = true;
    } catch {
      postedOs = false;
    }
  }

  return { postedOs, count: payloads.length };
}
