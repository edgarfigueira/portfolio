/**
 * Multi-agency Volcano Data Adapter:
 * - Live Mode: USGS HANS Elevated Volcanoes (`getElevatedVolcanoes` + `getVolcano/{vnum}`)
 *   merged with NASA EONET v3 active volcanic events (`status=open`)
 * - Historical / Catalog Mode: NASA EONET closed eruptions (`status=closed`)
 *   merged with the curated Smithsonian GVP Holocene Volcano Catalog
 */

import { HOLOCENE_VOLCANOES } from "./catalog.js";
import { VOLCANO_APIS } from "./config.js";
import { haversineKm } from "../earthquakes/utils/cartography.js";

const volcanoCoordCache = new Map();
const catalogByVnum = new Map(HOLOCENE_VOLCANOES.map((v) => [v.vnum, v]));

function extractVnumFromEonet(ev) {
  const sources = Array.isArray(ev?.sources) ? ev.sources : [];
  for (const s of sources) {
    const m = String(s?.url || "").match(/vn=(\d+)/i);
    if (m) return m[1];
  }
  return null;
}

async function resolveUsgsCoords(vnum) {
  if (!vnum) return null;
  const cat = catalogByVnum.get(String(vnum));
  if (cat) return { lat: cat.lat, lon: cat.lon, elev: cat.elev };
  if (volcanoCoordCache.has(vnum)) return volcanoCoordCache.get(vnum);

  try {
    const res = await fetch(`${VOLCANO_APIS.usgsVolcano}${encodeURIComponent(vnum)}`);
    if (!res.ok) return null;
    const data = await res.json();
    const lat = Number(data?.latitude);
    const lon = Number(data?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const coords = {
      lat,
      lon,
      elev: data?.elevation_m != null ? Number(data.elevation_m) : null
    };
    volcanoCoordCache.set(vnum, coords);
    return coords;
  } catch {
    return null;
  }
}

export async function fetchLiveVolcanoes() {
  const [usgsRes, eonetRes] = await Promise.allSettled([
    fetch(VOLCANO_APIS.usgsElevated).then((r) => (r.ok ? r.json() : [])),
    fetch(VOLCANO_APIS.eonetOpen).then((r) => (r.ok ? r.json() : { events: [] }))
  ]);

  const usgsRaw = usgsRes.status === "fulfilled" && Array.isArray(usgsRes.value) ? usgsRes.value : [];
  const eonetRaw =
    eonetRes.status === "fulfilled" && Array.isArray(eonetRes.value?.events)
      ? eonetRes.value.events
      : [];

  const usgsOk = usgsRes.status === "fulfilled";
  const eonetOk = eonetRes.status === "fulfilled";
  if (!usgsOk && !eonetOk) {
    throw new Error("Both USGS HANS and NASA EONET unavailable");
  }

  // Resolve coordinates for USGS elevated volcanoes
  const usgsResolved = await Promise.all(
    usgsRaw.map(async (u) => {
      const coords = await resolveUsgsCoords(u.vnum);
      if (!coords) return null;
      const cat = catalogByVnum.get(String(u.vnum));
      return {
        id: `usgs-${u.vnum}`,
        vnum: String(u.vnum || ""),
        name: u.volcano_name || cat?.name || "Unknown Volcano",
        country: cat?.country || u.obs_fullname || "USGS",
        lat: coords.lat,
        lon: coords.lon,
        elev: coords.elev ?? cat?.elev ?? null,
        colorCode: String(u.color_code || "YELLOW").toUpperCase(),
        alertLevel: String(u.alert_level || "ADVISORY").toUpperCase(),
        source: "USGS",
        observatory: u.obs_fullname || u.obs_abbr || "USGS",
        noticeUrl: u.notice_url || null,
        gvpUrl: u.vnum ? `https://volcano.si.edu/volcano.cfm?vn=${u.vnum}` : null,
        eonetUrl: null,
        updatedMs: u.sent_unixtime ? Number(u.sent_unixtime) * 1000 : Date.now(),
        type: cat?.type || "stratovolcano",
        setting: cat?.setting || "subduction",
        maxVei: cat?.maxVei ?? null,
        lastYear: cat?.lastYear ?? new Date().getUTCFullYear()
      };
    })
  );

  const items = usgsResolved.filter(Boolean);

  for (const ev of eonetRaw) {
    const geom = Array.isArray(ev.geometry) ? ev.geometry[ev.geometry.length - 1] : null;
    const coords = geom?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const vnum = extractVnumFromEonet(ev);
    const cat = vnum ? catalogByVnum.get(vnum) : null;
    const updatedMs = geom?.date ? Date.parse(geom.date) : Date.now();

    // Check if already in USGS elevated list
    const existing = items.find(
      (it) =>
        (vnum && it.vnum === vnum) ||
        haversineKm(it.lat, it.lon, lat, lon) <= 25
    );
    if (existing) {
      existing.source = "USGS + EONET";
      existing.eonetUrl = ev.link || null;
      existing.eonetTitle = ev.title || null;
      if (!existing.gvpUrl && vnum) {
        existing.gvpUrl = `https://volcano.si.edu/volcano.cfm?vn=${vnum}`;
      }
      continue;
    }

    items.push({
      id: ev.id || `eonet-${lat.toFixed(2)}-${lon.toFixed(2)}`,
      vnum: vnum || "",
      name: ev.title?.replace(/\s*Volcano.*$/i, "").trim() || cat?.name || ev.title || "Volcano",
      country: cat?.country || (ev.title?.includes(",") ? ev.title.split(",").slice(1).join(",").trim() : "Global"),
      lat,
      lon,
      elev: cat?.elev ?? null,
      colorCode: "ORANGE",
      alertLevel: "ERUPTING",
      source: "EONET",
      observatory: "NASA EONET / GVP",
      noticeUrl: null,
      gvpUrl: vnum ? `https://volcano.si.edu/volcano.cfm?vn=${vnum}` : null,
      eonetUrl: ev.link || null,
      updatedMs: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
      type: cat?.type || "stratovolcano",
      setting: cat?.setting || "subduction",
      maxVei: cat?.maxVei ?? null,
      lastYear: Number.isFinite(updatedMs) ? new Date(updatedMs).getUTCFullYear() : cat?.lastYear ?? null
    });
  }

  return {
    items,
    stats: {
      usgsCount: items.filter((i) => i.source.includes("USGS")).length,
      eonetCount: items.filter((i) => i.source.includes("EONET")).length
    },
    partialWarning: !usgsOk ? "usgs_unavailable" : !eonetOk ? "eonet_unavailable" : null
  };
}

export async function fetchHistoricalCatalog() {
  let eonetClosed = [];
  try {
    const res = await fetch(VOLCANO_APIS.eonetClosed);
    if (res.ok) {
      const json = await res.json();
      eonetClosed = Array.isArray(json?.events) ? json.events : [];
    }
  } catch {
    /* fallback cleanly to Holocene catalog */
  }

  const items = HOLOCENE_VOLCANOES.map((v) => ({
    id: `gvp-${v.vnum}`,
    vnum: v.vnum,
    name: v.name,
    country: v.country,
    lat: v.lat,
    lon: v.lon,
    elev: v.elev,
    colorCode: "HISTORICAL",
    alertLevel: "CATALOG",
    source: "Smithsonian GVP",
    observatory: "Smithsonian GVP",
    noticeUrl: null,
    gvpUrl: `https://volcano.si.edu/volcano.cfm?vn=${v.vnum}`,
    eonetUrl: null,
    updatedMs: v.lastYear > 1970 ? Date.UTC(v.lastYear, 0, 1) : Date.now(),
    type: v.type,
    setting: v.setting,
    maxVei: v.maxVei,
    lastYear: v.lastYear
  }));

  for (const ev of eonetClosed) {
    const geom = Array.isArray(ev.geometry) ? ev.geometry[ev.geometry.length - 1] : null;
    const coords = geom?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const vnum = extractVnumFromEonet(ev);
    const updatedMs = geom?.date ? Date.parse(geom.date) : Date.now();
    const year = Number.isFinite(updatedMs) ? new Date(updatedMs).getUTCFullYear() : null;

    const existing = items.find(
      (it) =>
        (vnum && it.vnum === vnum) ||
        haversineKm(it.lat, it.lon, lat, lon) <= 25
    );
    if (existing) {
      if (year && (!existing.lastYear || year > existing.lastYear)) {
        existing.lastYear = year;
        existing.updatedMs = updatedMs;
      }
      existing.eonetUrl = ev.link || existing.eonetUrl;
      continue;
    }

    items.push({
      id: ev.id || `hist-${lat.toFixed(2)}-${lon.toFixed(2)}`,
      vnum: vnum || "",
      name: ev.title?.replace(/\s*Volcano.*$/i, "").trim() || ev.title || "Volcano",
      country: ev.title?.includes(",") ? ev.title.split(",").slice(1).join(",").trim() : "Global",
      lat,
      lon,
      elev: null,
      colorCode: "HISTORICAL",
      alertLevel: "HISTORICAL",
      source: "NASA EONET",
      observatory: "NASA EONET / GVP",
      noticeUrl: null,
      gvpUrl: vnum ? `https://volcano.si.edu/volcano.cfm?vn=${vnum}` : null,
      eonetUrl: ev.link || null,
      updatedMs: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
      type: "stratovolcano",
      setting: "subduction",
      maxVei: 3,
      lastYear: year
    });
  }

  return {
    items,
    stats: { catalogCount: items.length }
  };
}
