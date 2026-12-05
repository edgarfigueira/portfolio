/**
 * Multi-agency seismic feed adapter, schema normalizer, and geodesic/temporal deduplicator:
 * - Normalizes IPMA Open Data JSON (`7.json` Continente/Madeira & `3.json` Açores) to GeoJSON
 * - Excludes uncalculated sentinel magnitudes (`magnitud <= -90`, e.g. "-99.0")
 * - Deduplicates overlapping Atlantic events between IPMA Areas 7 and 3
 * - Merges USGS + IPMA catalogs within active time windows using Haversine (Δd <= 50 km)
 *   and origin-time matching (Δt <= 60 s), prioritizing IPMA solutions in Iberia/Macaronesia
 */

import {
  DATA_SOURCES,
  DEDUP_THRESHOLDS,
  IPMA_FEEDS,
  IPMA_PORTAL_URL,
  USGS_FEEDS
} from "../config.js";
import { haversineKm } from "./cartography.js";

const CACHE_TTL_MS = 60 * 1000;

const feedCache = {
  usgsByKey: new Map(),
  ipma: null
};

function collapseSpaces(str) {
  if (typeof str !== "string") return "";
  return str.replace(/\s+/g, " ").trim();
}

/**
 * Parse IPMA UTC timestamp string ("YYYY-MM-DDTHH:MM:SS") into epoch milliseconds.
 */
export function parseIpmaUtcMs(raw) {
  if (typeof raw !== "string") return NaN;
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  return Date.parse(hasTz ? trimmed : `${trimmed}Z`);
}

function normalizeIpmaMagType(rawMagType) {
  const code = collapseSpaces(rawMagType).toLowerCase();
  if (!code) return null;
  if (code === "l") return "ml";
  if (code === "w") return "mw";
  if (code === "b") return "mb";
  if (code === "d") return "md";
  if (code === "s") return "ms";
  return code;
}

/**
 * Convert a single IPMA JSON payload (`7.json` or `3.json`) into normalized GeoJSON Features.
 * Sentinel records (`magnitud <= -90` or non-finite) and malformed coordinates are excluded.
 */
export function normalizeIpmaPayload(payload, fallbackAreaId = 0) {
  const idArea = Number(payload?.idArea ?? fallbackAreaId) || 0;
  const rootUpdateMs = parseIpmaUtcMs(payload?.updateDate);
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const features = [];

  for (const row of rows) {
    const lat = Number(row?.lat);
    const lon = Number(row?.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      continue;
    }

    const mag = Number(row?.magnitud);
    if (!Number.isFinite(mag) || mag <= -90) {
      continue;
    }

    const timeMs = parseIpmaUtcMs(row?.time);
    if (!Number.isFinite(timeMs)) {
      continue;
    }

    const depthRaw = row?.depth === null || row?.depth === "" ? NaN : Number(row?.depth);
    const depthKm = Number.isFinite(depthRaw) && depthRaw >= 0 ? depthRaw : null;

    const rawUpdatedMs = parseIpmaUtcMs(row?.dataUpdate);
    const maxPlausibleUpdate = timeMs + 365 * 24 * 60 * 60 * 1000;
    const updatedMs =
      Number.isFinite(rawUpdatedMs) && rawUpdatedMs <= maxPlausibleUpdate
        ? rawUpdatedMs
        : Number.isFinite(rootUpdateMs)
          ? rootUpdateMs
          : timeMs;

    const obsRegion = collapseSpaces(row?.obsRegion);
    const localPlace = collapseSpaces(row?.local);
    const place = obsRegion || localPlace || "Portugal (IPMA)";
    const degree = collapseSpaces(row?.degree) || null;
    const sensed = Boolean(row?.sensed === true || degree);
    const sismoId = collapseSpaces(row?.sismoId) || null;
    const shakemapRaw = collapseSpaces(row?.shakemapref);
    const shakemapUrl = /^https?:\/\//i.test(shakemapRaw) ? shakemapRaw : null;

    const id = sismoId
      ? `ipma-${sismoId}`
      : `ipma-${idArea}-${timeMs}-${lat.toFixed(3)}-${lon.toFixed(3)}`;

    features.push({
      type: "Feature",
      id,
      geometry: {
        type: "Point",
        coordinates: [lon, lat, depthKm]
      },
      properties: {
        mag: Number(mag.toFixed(2)),
        place,
        time: timeMs,
        updated: updatedMs,
        url: IPMA_PORTAL_URL,
        shakemapUrl,
        magType: normalizeIpmaMagType(row?.magType),
        tsunami: 0,
        status: "reviewed",
        net: "IPMA",
        source: "IPMA",
        sources: ["IPMA"],
        ipmaArea: idArea,
        sismoId,
        sensed,
        degree,
        localPlace: localPlace || null
      }
    });
  }

  return features;
}

/**
 * Deduplicate overlapping Atlantic events reported simultaneously in IPMA Area 7 and Area 3.
 */
export function deduplicateIpmaInternal(features) {
  if (!Array.isArray(features) || features.length <= 1) return features || [];

  const sorted = [...features].sort((a, b) => {
    const scoreA = (a.properties?.sensed ? 4 : 0) + (a.properties?.sismoId ? 2 : 0);
    const scoreB = (b.properties?.sensed ? 4 : 0) + (b.properties?.sismoId ? 2 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return (b.properties?.time || 0) - (a.properties?.time || 0);
  });

  const kept = [];
  for (const cand of sorted) {
    const [cLon, cLat] = cand.geometry.coordinates;
    const cTime = cand.properties.time;
    const isDup = kept.some((existing) => {
      if (existing.id === cand.id) return true;
      const dt = Math.abs(existing.properties.time - cTime);
      if (dt > 15_000) return false;
      const [eLon, eLat] = existing.geometry.coordinates;
      return haversineKm(cLat, cLon, eLat, eLon) <= 25;
    });
    if (!isDup) kept.push(cand);
  }

  return kept;
}

/**
 * Ensure USGS features carry explicit normalized source provenance without mutating inputs.
 */
export function normalizeUsgsFeatures(rawFeatures) {
  if (!Array.isArray(rawFeatures)) return [];
  const out = [];
  for (const f of rawFeatures) {
    const coords = f?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const mag = f?.properties?.mag;
    if (typeof mag !== "number" || !Number.isFinite(mag)) continue;

    out.push({
      ...f,
      properties: {
        ...f.properties,
        source: "USGS",
        sources: ["USGS"]
      }
    });
  }
  return out;
}

function isIberoMacaronesianDomain(lat, lon) {
  return lat >= 28 && lat <= 45 && lon >= -36 && lon <= -4;
}

function mergeMatchedPair(ipmaFeature, usgsFeature, dtMs, distKm) {
  const [iLon, iLat] = ipmaFeature.geometry.coordinates;
  const preferIpma = isIberoMacaronesianDomain(iLat, iLon);
  const primary = preferIpma ? ipmaFeature : usgsFeature;
  const secondary = preferIpma ? usgsFeature : ipmaFeature;

  const up = usgsFeature.properties || {};
  const ip = ipmaFeature.properties || {};

  return {
    type: "Feature",
    id: primary.id,
    geometry: primary.geometry,
    properties: {
      ...up,
      ...primary.properties,
      source: "IPMA+USGS",
      sources: preferIpma ? ["IPMA", "USGS"] : ["USGS", "IPMA"],
      primaryAgency: preferIpma ? "IPMA" : "USGS",
      url: preferIpma ? ip.url : up.url,
      altUrl: preferIpma ? up.url || null : ip.url || null,
      altSource: preferIpma ? "USGS" : "IPMA",
      altMag: secondary.properties?.mag ?? null,
      altMagType: secondary.properties?.magType ?? null,
      shakemapUrl: ip.shakemapUrl || null,
      sensed: Boolean(ip.sensed || (typeof up.felt === "number" && up.felt > 0)),
      degree: ip.degree || null,
      localPlace: ip.localPlace || null,
      tsunami: up.tsunami === 1 ? 1 : 0,
      felt: up.felt ?? null,
      mmi: up.mmi ?? null,
      cdi: up.cdi ?? null,
      sig: up.sig ?? null,
      dedupDeltaSec: Number((dtMs / 1000).toFixed(1)),
      dedupDistKm: Number(distKm.toFixed(1))
    }
  };
}

/**
 * Filter IPMA features to `[windowStartMs, windowEndMs]` and merge with USGS features
 * according to `mode` ("combined" | "usgs" | "ipma").
 *
 * Conservation identity in "combined" mode:
 *   features.length === usgsInWindow.length + ipmaInWindow.length - mergedDuplicates
 */
export function mergeSeismicCatalogs({
  usgsFeatures = [],
  ipmaFeatures = [],
  windowStartMs = -Infinity,
  windowEndMs = Infinity,
  mode = "combined",
  thresholds = DEDUP_THRESHOLDS
}) {
  const normalizedMode = DATA_SOURCES[mode]?.key || "combined";
  const maxDt = thresholds?.maxDeltaTimeMs ?? DEDUP_THRESHOLDS.maxDeltaTimeMs;
  const maxDist = thresholds?.maxDistanceKm ?? DEDUP_THRESHOLDS.maxDistanceKm;

  const usgsClean = normalizeUsgsFeatures(usgsFeatures).filter((f) => {
    const t = f.properties?.time;
    return typeof t === "number" ? t >= windowStartMs && t <= windowEndMs : true;
  });

  const ipmaInWindow = deduplicateIpmaInternal(ipmaFeatures).filter((f) => {
    const t = f.properties?.time;
    return typeof t === "number" && t >= windowStartMs && t <= windowEndMs;
  });

  if (normalizedMode === "usgs") {
    const sorted = [...usgsClean].sort(
      (a, b) => (b.properties?.time || 0) - (a.properties?.time || 0)
    );
    return {
      features: sorted,
      stats: {
        usgsCount: sorted.length,
        ipmaCount: 0,
        mergedDuplicates: 0
      }
    };
  }

  if (normalizedMode === "ipma") {
    const sorted = [...ipmaInWindow].sort(
      (a, b) => (b.properties?.time || 0) - (a.properties?.time || 0)
    );
    return {
      features: sorted,
      stats: {
        usgsCount: 0,
        ipmaCount: sorted.length,
        mergedDuplicates: 0
      }
    };
  }

  // Build candidate matches within thresholds and solve greedily by best normalized distance
  const candidatePairs = [];
  for (let i = 0; i < ipmaInWindow.length; i++) {
    const ip = ipmaInWindow[i];
    const [iLon, iLat] = ip.geometry.coordinates;
    const iTime = ip.properties.time;

    for (let j = 0; j < usgsClean.length; j++) {
      const us = usgsClean[j];
      const uTime = us.properties.time;
      const dt = Math.abs(iTime - uTime);
      if (dt > maxDt) continue;

      const [uLon, uLat] = us.geometry.coordinates;
      if (Math.abs(iLat - uLat) > 1.0 || Math.abs(iLon - uLon) > 1.2) continue;

      const distKm = haversineKm(iLat, iLon, uLat, uLon);
      if (distKm <= maxDist) {
        const score = (dt / maxDt) ** 2 + (distKm / maxDist) ** 2;
        candidatePairs.push({ i, j, dt, distKm, score });
      }
    }
  }

  candidatePairs.sort((a, b) => a.score - b.score);

  const matchedIpma = new Set();
  const matchedUsgs = new Set();
  const mergedFeatures = [];

  for (const pair of candidatePairs) {
    if (matchedIpma.has(pair.i) || matchedUsgs.has(pair.j)) continue;
    matchedIpma.add(pair.i);
    matchedUsgs.add(pair.j);
    mergedFeatures.push(
      mergeMatchedPair(
        ipmaInWindow[pair.i],
        usgsClean[pair.j],
        pair.dt,
        pair.distKm
      )
    );
  }

  for (let i = 0; i < ipmaInWindow.length; i++) {
    if (!matchedIpma.has(i)) mergedFeatures.push(ipmaInWindow[i]);
  }
  for (let j = 0; j < usgsClean.length; j++) {
    if (!matchedUsgs.has(j)) mergedFeatures.push(usgsClean[j]);
  }

  mergedFeatures.sort(
    (a, b) => (b.properties?.time || 0) - (a.properties?.time || 0)
  );

  return {
    features: mergedFeatures,
    stats: {
      usgsCount: usgsClean.length,
      ipmaCount: ipmaInWindow.length,
      mergedDuplicates: matchedIpma.size
    }
  };
}

async function fetchJson(url) {
  const resp = await fetch(url, { cache: "no-cache" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} (${url})`);
  return resp.json();
}

async function getUsgsFeaturesCached(feed, forceRefresh) {
  const now = Date.now();
  const cached = feedCache.usgsByKey.get(feed.key);
  if (!forceRefresh && cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.features;
  }
  const data = await fetchJson(feed.url);
  const features = Array.isArray(data?.features) ? data.features : [];
  feedCache.usgsByKey.set(feed.key, { fetchedAt: now, features });
  return features;
}

async function getIpmaFeaturesCached(forceRefresh) {
  const now = Date.now();
  if (!forceRefresh && feedCache.ipma && now - feedCache.ipma.fetchedAt < CACHE_TTL_MS) {
    return feedCache.ipma;
  }

  const settled = await Promise.allSettled(
    IPMA_FEEDS.map(async (endpoint) => {
      const json = await fetchJson(endpoint.url);
      return normalizeIpmaPayload(json, endpoint.idArea);
    })
  );

  const features = [];
  let succeeded = 0;
  for (const res of settled) {
    if (res.status === "fulfilled") {
      succeeded++;
      features.push(...res.value);
    }
  }

  if (succeeded === 0) {
    throw new Error("All IPMA seismic endpoints failed");
  }

  const deduped = deduplicateIpmaInternal(features);
  const entry = {
    fetchedAt: now,
    features: deduped,
    partialAreaFailure: succeeded < IPMA_FEEDS.length
  };
  feedCache.ipma = entry;
  return entry;
}

/**
 * Fetch USGS and/or IPMA feeds for `(feedKey, dataSource)` with graceful partial-outage fallback.
 */
export async function fetchUnifiedSeismicFeed({
  feedKey = "day",
  dataSource = "combined",
  forceRefresh = false
} = {}) {
  const feed = USGS_FEEDS[feedKey] || USGS_FEEDS.day;
  const mode = DATA_SOURCES[dataSource]?.key || "combined";
  const needUsgs = mode === "combined" || mode === "usgs";
  const needIpma = mode === "combined" || mode === "ipma";

  const [usgsRes, ipmaRes] = await Promise.allSettled([
    needUsgs ? getUsgsFeaturesCached(feed, forceRefresh) : Promise.resolve([]),
    needIpma ? getIpmaFeaturesCached(forceRefresh) : Promise.resolve({ features: [] })
  ]);

  const usgsOk = !needUsgs || usgsRes.status === "fulfilled";
  const ipmaOk = !needIpma || ipmaRes.status === "fulfilled";

  if (!usgsOk && !ipmaOk) {
    throw usgsRes.reason || ipmaRes.reason || new Error("All seismic feeds unreachable");
  }
  if (mode === "usgs" && !usgsOk) {
    throw usgsRes.reason || new Error("USGS feed unreachable");
  }
  if (mode === "ipma" && !ipmaOk) {
    throw ipmaRes.reason || new Error("IPMA feed unreachable");
  }

  let partialWarning = null;
  if (mode === "combined") {
    if (!ipmaOk) partialWarning = "ipma_unavailable";
    else if (!usgsOk) partialWarning = "usgs_unavailable";
  }

  const nowMs = Date.now();
  const windowStartMs = nowMs - feed.durationMs;
  const windowEndMs = nowMs + 5 * 60 * 1000; // 5-min clock-skew tolerance

  const merged = mergeSeismicCatalogs({
    usgsFeatures: usgsOk ? usgsRes.value : [],
    ipmaFeatures: ipmaOk ? ipmaRes.value.features : [],
    windowStartMs,
    windowEndMs,
    mode: partialWarning === "ipma_unavailable" ? "usgs" : partialWarning === "usgs_unavailable" ? "ipma" : mode
  });

  return {
    feed,
    dataSource: mode,
    nowMs,
    partialWarning,
    stats: merged.stats,
    geojson: {
      type: "FeatureCollection",
      metadata: {
        generated: nowMs,
        source: DATA_SOURCES[mode].badge,
        period: feed.key,
        count: merged.features.length,
        stats: merged.stats
      },
      features: merged.features
    }
  };
}
