/**
 * Basemaps, interactive tectonic plate boundaries & geological fault lines
 * (hover + click selection + spatial stats + custom colors),
 * basemap-adaptive heatmap, and custom uploaded GeoJSON/KML overlays.
 */

import { BASEMAPS, DATA_URLS } from "../config.js";
import { t } from "../i18n/index.js";
import { emit, setSelectedItem, state, subscribe } from "../state.js";
import {
  EARTH_SURFACE_KM2,
  computeGeometryAreaKm2,
  computeGeometryBoundaryKm,
  computeLineLengthKm,
  computeLineMidpoint,
  countQuakesNearLine,
  estimateFaultMaxMagnitude,
  getActivePalette,
  getEffectiveFaultColor,
  getEffectivePlateColor,
  getFaultCatalogInfo,
  getFaultRegimeGroup,
  getPlateContext,
  getSlipTypeInfo,
  pointInGeoJsonPolygon,
  safeMagnitude,
  translatePlateName
} from "../utils/cartography.js";
import { escapeHtml, translateSlipType } from "../utils/format.js";
import { showToast } from "../ui/toast.js";

export function createOverlayManager(map, renderers, eqLayer) {
  const tileLayers = {};
  let currentTileLayer = null;
  let heatmapLayer = null;
  let platesLayer = null;
  let faultsLayer = null;

  // Registries for fast highlight/selection & framing of vector features
  const plateGroupsByName = new Map(); // plateName -> { features[], layers[] }
  const faultLayersById = new Map(); // faultId -> L.Polyline
  const customLayerRefs = new Map();
  const faultBufferGroup = L.layerGroup().addTo(map);
  const faultCatalogs = new Set();
  let visibleFaultCount = 0;

  let hoveredPlateName = null;
  let hoveredFaultId = null;

  /* ---------- Basemaps ---------- */

  function getOrCreateBasemap(id) {
    if (!tileLayers[id]) {
      const cfg = BASEMAPS[id] || BASEMAPS.light;
      const base = L.tileLayer(cfg.url, cfg.options);
      if (cfg.referenceUrl) {
        const ref = L.tileLayer(cfg.referenceUrl, {
          ...cfg.options,
          attribution: "",
          opacity: 0.85
        });
        tileLayers[id] = L.layerGroup([base, ref]);
      } else {
        tileLayers[id] = base;
      }
    }
    return tileLayers[id];
  }

  function isDarkTheme() {
    return BASEMAPS[state.activeBasemap]?.theme === "dark";
  }

  function setBasemap(id) {
    if (!BASEMAPS[id]) return;
    if (currentTileLayer && map.hasLayer(currentTileLayer)) {
      map.removeLayer(currentTileLayer);
    }
    currentTileLayer = getOrCreateBasemap(id);
    currentTileLayer.addTo(map);
    state.activeBasemap = id;

    map.getContainer().classList.toggle("basemap-dark", isDarkTheme());

    restyleVectorOverlays();
    if (state.overlays.heatmap.visible) {
      rebuildHeatmapGradient();
    }
    emit("basemap:changed", id);
  }

  /* ---------- Adaptive & Customizable Vector Styles ---------- */

  function getSelectedPlateName() {
    return state.selectedItem?.type === "plate" ? state.selectedItem.id : null;
  }

  function getSelectedFaultId() {
    return state.selectedItem?.type === "fault" ? state.selectedItem.id : null;
  }

  function getPlateStyle(plateName) {
    const palette = getActivePalette(state.activeBasemap);
    const op = state.overlays.plates.opacity;
    const isSelected = plateName && plateName === getSelectedPlateName();
    const isHovered = plateName && plateName === hoveredPlateName;

    if (isSelected) {
      return {
        color: "#1dd5e2",
        weight: 3.8,
        opacity: 1,
        dashArray: null
      };
    }
    if (isHovered) {
      return {
        color: getEffectivePlateColor(state.activeBasemap, state.layerColors.plates),
        weight: 3.0,
        opacity: 1,
        dashArray: "8 4"
      };
    }
    return {
      color: getEffectivePlateColor(state.activeBasemap, state.layerColors.plates),
      weight: 1.7,
      opacity: op * 0.86,
      dashArray: "6 5"
    };
  }

  function getFaultStyle(faultId) {
    const palette = getActivePalette(state.activeBasemap);
    const op = state.overlays.faults.opacity;
    const isSelected = faultId && faultId === getSelectedFaultId();
    const isHovered = faultId && faultId === hoveredFaultId;

    if (isSelected) {
      return {
        color: palette.highlight,
        weight: 4.5,
        opacity: 1
      };
    }
    if (isHovered) {
      return {
        color: palette.highlight,
        weight: 3.4,
        opacity: 0.95
      };
    }
    return {
      color: getEffectiveFaultColor(state.activeBasemap, state.layerColors.faults),
      weight: 1.5,
      opacity: op * 0.84
    };
  }

  function restylePlateGroup(plateName) {
    const entry = plateGroupsByName.get(plateName);
    if (!entry) return;
    const style = getPlateStyle(plateName);
    for (const lyr of entry.layers) {
      lyr.setStyle(style);
      if (plateName === getSelectedPlateName()) lyr.bringToFront();
    }
  }

  function restyleAllPlates() {
    for (const name of plateGroupsByName.keys()) {
      restylePlateGroup(name);
    }
  }

  function restyleAllFaults() {
    for (const [id, lyr] of faultLayersById.entries()) {
      lyr.setStyle(getFaultStyle(id));
      if (id === getSelectedFaultId()) lyr.bringToFront();
    }
  }

  function restyleVectorOverlays() {
    restyleAllPlates();
    restyleAllFaults();
  }

  /* ---------- Spatial Selection Helpers for Plates & Faults ---------- */

  function selectPlate(plateName) {
    const entry = plateGroupsByName.get(plateName);
    if (!entry) return;

    // Live point-in-polygon seismic cross-analysis for the active dataset
    let quakeCount = 0;
    let maxMag = null;
    for (const q of state.filteredFeatures) {
      const c = q?.geometry?.coordinates;
      if (!Array.isArray(c) || c.length < 2) continue;
      const [lng, lat] = c;
      if (entry.features.some((pf) => pointInGeoJsonPolygon(lng, lat, pf.geometry))) {
        quakeCount++;
        const m = q.properties?.mag;
        if (typeof m === "number" && (maxMag === null || m > maxMag)) maxMag = m;
      }
    }

    const boundaryKm = entry.features.reduce(
      (sum, pf) => sum + computeGeometryBoundaryKm(pf.geometry),
      0
    );
    const areaKm2 = entry.features.reduce(
      (sum, pf) => sum + computeGeometryAreaKm2(pf.geometry),
      0
    );
    const rawShapeAreaDeg2 = entry.features.reduce(
      (sum, pf) => sum + (Number(pf.properties?.Shape__Area) || 0),
      0
    );
    const rawShapeLengthDeg = entry.features.reduce(
      (sum, pf) => sum + (Number(pf.properties?.Shape__Length) || 0),
      0
    );

    const primaryProps = entry.features[0]?.properties || {};
    const ctx = getPlateContext(plateName);
    const earthPct = (areaKm2 / EARTH_SURFACE_KM2) * 100;
    const densityPerMkm2 = areaKm2 > 0 ? quakeCount / (areaKm2 / 1e6) : 0;

    setSelectedItem({
      type: "plate",
      id: plateName,
      feature: entry.features[0],
      stats: {
        namePt: ctx.namePt,
        nameEn: plateName,
        nameFr: primaryProps.Plaque || null,
        crust: ctx.crust,
        summary: ctx.summary,
        platesId: primaryProps.PLATES_ID ?? null,
        fids: entry.features
          .map((f) => f.properties?.FID)
          .filter((v) => v != null),
        origFid: primaryProps.ORIG_FID ?? null,
        segmentCount: entry.features.length,
        areaKm2,
        earthPct,
        boundaryKm: Math.round(boundaryKm),
        rawShapeAreaDeg2,
        rawShapeLengthDeg,
        quakeCount,
        maxMag,
        densityPerMkm2
      }
    });
  }

  function selectFault(faultId, feature) {
    const p = feature.properties || {};
    const coords = feature?.geometry?.coordinates || [];
    const lengthKm = computeLineLengthKm(coords);
    const midpoint = computeLineMidpoint(coords);
    const nearby = countQuakesNearLine(state.filteredFeatures, coords, 100);

    const rawName = String(p.name || "").trim();
    const fallbackName = p.catalog_id
      ? `Falha ${String(p.catalog_id).trim()}`
      : "Falha sem designação";
    const rawSlipType = String(p.slip_type || "").trim();
    const slipInfo = getSlipTypeInfo(rawSlipType);
    const catalogInfo = getFaultCatalogInfo(p.catalog_na);
    const wcEstimate = estimateFaultMaxMagnitude(lengthKm, rawSlipType);

    setSelectedItem({
      type: "fault",
      id: faultId,
      feature,
      stats: {
        name: rawName || fallbackName,
        slipType: slipInfo.label,
        slipRegime: slipInfo.regime,
        slipDescription: slipInfo.description,
        rawSlipType,
        catalog: p.catalog_na || null,
        catalogInfo,
        catalogId: p.catalog_id || null,
        objectId: p.OBJECTID ?? null,
        lengthKm,
        rawShapeLengthDeg: Number(p.Shape__Length) || null,
        wcEstimate,
        midpoint,
        nearbyQuakes: nearby.count,
        nearbyMaxMag: nearby.maxMag
      }
    });
  }

  function fitSelectedVectorFeature(item) {
    if (!item) return;
    const isMobile = window.innerWidth < 768;
    // Inverted right-side sidebar on tablet/desktop: reserve right padding for sidebar and left for detail card
    const padOpts = isMobile
      ? { paddingTopLeft: [24, 84], paddingBottomRight: [24, 290], maxZoom: 9 }
      : { paddingTopLeft: [420, 60], paddingBottomRight: [380, 110], maxZoom: 9 };

    if (item.type === "fault") {
      const lyr = faultLayersById.get(item.id);
      const bounds = lyr?.getBounds?.();
      if (bounds && bounds.isValid()) map.flyToBounds(bounds, padOpts);
      return;
    }

    if (item.type === "plate") {
      const entry = plateGroupsByName.get(item.id);
      if (!entry?.layers.length) return;
      const bounds = L.latLngBounds([]);
      for (const lyr of entry.layers) {
        const b = lyr.getBounds?.();
        if (b && b.isValid()) bounds.extend(b);
      }
      if (bounds.isValid()) {
        map.flyToBounds(bounds, { ...padOpts, maxZoom: 4.5 });
      }
    }
  }

  /* ---------- Heatmap (Synced with active filters & basemap contrast) ---------- */

  function buildHeatPoints() {
    return state.filteredFeatures
      .filter((f) => Array.isArray(f?.geometry?.coordinates))
      .map((f) => {
        const [lng, lat] = f.geometry.coordinates;
        const intensity = Math.max(0.15, (safeMagnitude(f.properties?.mag) + 1) / 8);
        return [lat, lng, intensity];
      });
  }

  function rebuildHeatmapGradient() {
    const pts = buildHeatPoints();
    const gradient = getActivePalette(state.activeBasemap).heatmapGradient;
    if (heatmapLayer && map.hasLayer(heatmapLayer)) {
      map.removeLayer(heatmapLayer);
    }
    if (typeof L.heatLayer === "function") {
      heatmapLayer = L.heatLayer(pts, {
        radius: 34,
        blur: 24,
        maxZoom: 9,
        max: 1.0,
        gradient
      });
      if (state.overlays.heatmap.visible) {
        heatmapLayer.addTo(map);
      }
    }
    applyHeatmapOpacity(state.overlays.heatmap.opacity);
  }

  function syncHeatmap() {
    if (!heatmapLayer) {
      rebuildHeatmapGradient();
      return;
    }
    heatmapLayer.setLatLngs(buildHeatPoints());
    applyHeatmapOpacity(state.overlays.heatmap.opacity);
  }

  function applyHeatmapOpacity(val) {
    state.overlays.heatmap.opacity = val;
    document.documentElement.style.setProperty("--heatmap-opacity", String(val));
  }

  /* ---------- Interactive Tectonic Plate Boundaries ---------- */

  function extractBoundaryLatLngs(geometry) {
    if (!geometry) return [];
    const lines = [];
    const convertRing = (ring) =>
      ring
        .filter((pt) => Array.isArray(pt) && pt.length >= 2)
        .map(([lng, lat]) => [lat, lng]);

    if (geometry.type === "Polygon") {
      for (const ring of geometry.coordinates || []) {
        const ll = convertRing(ring);
        if (ll.length >= 2) lines.push(ll);
      }
    } else if (geometry.type === "MultiPolygon") {
      for (const poly of geometry.coordinates || []) {
        for (const ring of poly || []) {
          const ll = convertRing(ring);
          if (ll.length >= 2) lines.push(ll);
        }
      }
    }
    return lines;
  }

  async function ensurePlatesLoaded() {
    if (platesLayer || state.overlays.plates.loading) return;
    state.overlays.plates.loading = true;
    emit("overlays:changed");

    try {
      const resp = await fetch(DATA_URLS.plates);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const geojson = await resp.json();

      platesLayer = L.layerGroup();
      plateGroupsByName.clear();

      for (const feature of geojson.features || []) {
        const plateName = feature.properties?.PLATE || `Placa ${feature.properties?.FID || ""}`;
        const rings = extractBoundaryLatLngs(feature.geometry);
        if (!rings.length) continue;

        if (!plateGroupsByName.has(plateName)) {
          plateGroupsByName.set(plateName, { features: [], layers: [] });
        }
        const groupEntry = plateGroupsByName.get(plateName);
        groupEntry.features.push(feature);

        // Render boundaries as interactive polylines so clicks hit only the tectonic
        // boundaries (within 10px touch tolerance) without blocking ocean/map clicks.
        const polyline = L.polyline(rings, {
          renderer: renderers.plates,
          pane: "platesPane",
          ...getPlateStyle(plateName)
        });

        const labelPt = translatePlateName(plateName);
        polyline.bindTooltip(escapeHtml(labelPt), {
          className: "geo-tooltip",
          sticky: true,
          opacity: 0.96
        });

        polyline.on("mouseover", () => {
          hoveredPlateName = plateName;
          restylePlateGroup(plateName);
          map.getContainer().style.cursor = "pointer";
        });

        polyline.on("mouseout", () => {
          if (hoveredPlateName === plateName) hoveredPlateName = null;
          restylePlateGroup(plateName);
          map.getContainer().style.cursor = "";
        });

        polyline.on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          selectPlate(plateName);
        });

        polyline.addTo(platesLayer);
        groupEntry.layers.push(polyline);
      }

      state.overlays.plates.loaded = true;
      if (state.overlays.plates.visible) {
        platesLayer.addTo(map);
      }
    } catch (err) {
      console.error("Erro ao carregar placas tectónicas:", err);
      state.overlays.plates.visible = false;
      showToast(t("plates_err_toast"), "error");
    } finally {
      state.overlays.plates.loading = false;
      emit("overlays:changed");
    }
  }

  /* ---------- Interactive Geological Fault Lines ---------- */

  function buildFaultTooltipHtml(feature) {
    const p = feature.properties || {};
    const rawName = String(p.name || "").trim();
    const name =
      rawName ||
      (p.catalog_id
        ? t("detail_fault_prefix_id", { id: String(p.catalog_id).trim() })
        : t("detail_fault_generic"));
    const slip = translateSlipType(p.slip_type);
    return `<strong>${escapeHtml(name)}</strong> · ${escapeHtml(slip)}`;
  }

  async function ensureFaultsLoaded() {
    if (faultsLayer || state.overlays.faults.loading) return;
    state.overlays.faults.loading = true;
    emit("overlays:changed");
    showToast(t("faults_loading_toast"), "info", 2200);

    try {
      const resp = await fetch(DATA_URLS.faults);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const geojson = await resp.json();

      faultsLayer = L.layerGroup();
      faultLayersById.clear();
      faultCatalogs.clear();

      for (let i = 0; i < (geojson.features || []).length; i++) {
        const feature = geojson.features[i];
        const coords = feature?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;

        const faultId = String(feature.properties?.OBJECTID ?? i);
        const latlngs = coords.map(([lng, lat]) => [lat, lng]);
        const catalogName = String(feature.properties?.catalog_na || "").trim();
        if (catalogName) faultCatalogs.add(catalogName);

        const polyline = L.polyline(latlngs, {
          renderer: renderers.faults,
          pane: "faultsPane",
          ...getFaultStyle(faultId)
        });
        polyline._faultFeature = feature;
        polyline._faultCatalog = catalogName;
        polyline._faultRegime = getFaultRegimeGroup(feature.properties?.slip_type);

        polyline.bindTooltip(buildFaultTooltipHtml(feature), {
          className: "geo-tooltip",
          sticky: true,
          opacity: 0.96
        });

        polyline.on("mouseover", () => {
          hoveredFaultId = faultId;
          polyline.setStyle(getFaultStyle(faultId));
          polyline.bringToFront();
          map.getContainer().style.cursor = "pointer";
        });

        polyline.on("mouseout", () => {
          if (hoveredFaultId === faultId) hoveredFaultId = null;
          polyline.setStyle(getFaultStyle(faultId));
          map.getContainer().style.cursor = "";
        });

        polyline.on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          selectFault(faultId, feature);
        });

        faultLayersById.set(faultId, polyline);
      }

      applyFaultFilters();
      state.overlays.faults.loaded = true;
      if (state.overlays.faults.visible) {
        faultsLayer.addTo(map);
      }
      showToast(t("faults_loaded_toast"), "success", 2800);
    } catch (err) {
      console.error("Erro ao carregar falhas geológicas:", err);
      state.overlays.faults.visible = false;
      showToast(t("faults_err_toast"), "error");
    } finally {
      state.overlays.faults.loading = false;
      emit("overlays:changed");
    }
  }

  function applyFaultFilters() {
    if (!faultsLayer) return;
    faultsLayer.clearLayers();
    const { catalog = "all", regime = "all" } = state.faultFilters || {};
    let count = 0;
    for (const [id, lyr] of faultLayersById.entries()) {
      const catOk = catalog === "all" || lyr._faultCatalog === catalog;
      const regOk = regime === "all" || lyr._faultRegime === regime;
      if (catOk && regOk) {
        lyr.addTo(faultsLayer);
        count++;
        if (id === getSelectedFaultId()) lyr.bringToFront();
      }
    }
    visibleFaultCount = count;
  }

  function syncFaultBuffer(item) {
    faultBufferGroup.clearLayers();
    if (!item || item.type !== "fault" || !state.overlays.faults.visible) return;
    const coords = item.feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return;

    const palette = getActivePalette(state.activeBasemap);
    const step = Math.max(1, Math.floor(coords.length / 12));
    for (let i = 0; i < coords.length; i += step) {
      const [lng, lat] = coords[i];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      L.circle([lat, lng], {
        pane: "impactPane",
        radius: 100000,
        stroke: false,
        fill: true,
        fillColor: palette.highlight,
        fillOpacity: 0.06,
        interactive: false
      }).addTo(faultBufferGroup);
    }
    const [lastLng, lastLat] = coords[coords.length - 1];
    if (Number.isFinite(lastLat) && Number.isFinite(lastLng)) {
      L.circle([lastLat, lastLng], {
        pane: "impactPane",
        radius: 100000,
        stroke: false,
        fill: true,
        fillColor: palette.highlight,
        fillOpacity: 0.06,
        interactive: false
      }).addTo(faultBufferGroup);
    }
  }

  /* ---------- Overlay Toggle & Opacity ---------- */

  async function setOverlayVisibility(key, visible) {
    if (key === "earthquakes") {
      eqLayer.setVisible(visible);
      emit("overlays:changed");
      return;
    }

    if (key === "heatmap") {
      state.overlays.heatmap.visible = visible;
      if (visible) {
        syncHeatmap();
        if (heatmapLayer && !map.hasLayer(heatmapLayer)) heatmapLayer.addTo(map);
      } else if (heatmapLayer && map.hasLayer(heatmapLayer)) {
        map.removeLayer(heatmapLayer);
      }
      emit("overlays:changed");
      return;
    }

    if (key === "plates") {
      state.overlays.plates.visible = visible;
      if (visible) {
        await ensurePlatesLoaded();
        if (platesLayer && !map.hasLayer(platesLayer)) platesLayer.addTo(map);
      } else {
        if (platesLayer && map.hasLayer(platesLayer)) map.removeLayer(platesLayer);
        if (state.selectedItem?.type === "plate") setSelectedItem(null);
      }
      emit("overlays:changed");
      return;
    }

    if (key === "faults") {
      state.overlays.faults.visible = visible;
      if (visible) {
        await ensureFaultsLoaded();
        if (faultsLayer && !map.hasLayer(faultsLayer)) faultsLayer.addTo(map);
      } else {
        if (faultsLayer && map.hasLayer(faultsLayer)) map.removeLayer(faultsLayer);
        if (state.selectedItem?.type === "fault") setSelectedItem(null);
      }
      emit("overlays:changed");
    }
  }

  function setOverlayOpacity(key, val) {
    if (key === "earthquakes") {
      eqLayer.setOpacity(val);
      return;
    }
    if (key === "heatmap") {
      applyHeatmapOpacity(val);
      return;
    }
    if (key === "plates") {
      state.overlays.plates.opacity = val;
      restyleAllPlates();
      return;
    }
    if (key === "faults") {
      state.overlays.faults.opacity = val;
      restyleAllFaults();
    }
  }

  /* ---------- Custom Uploaded GeoJSON/KML Layers ---------- */

  function buildCustomStyle(color, opacity) {
    return {
      color,
      weight: 2.2,
      opacity,
      fillColor: color,
      fillOpacity: Math.min(0.55, opacity * 0.3)
    };
  }

  function addCustomLayer(name, geojson) {
    const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const color = "#0284c7";
    const opacity = 0.9;

    const layer = L.geoJSON(geojson, {
      renderer: renderers.custom,
      pane: "customPane",
      style: () => buildCustomStyle(color, opacity),
      pointToLayer: (feature, latlng) =>
        L.circleMarker(latlng, {
          renderer: renderers.custom,
          pane: "customPane",
          radius: 6,
          color: "#0f172a",
          weight: 1.2,
          fillColor: color,
          fillOpacity: 0.85
        }),
      onEachFeature: (feature, lyr) => {
        const props = feature.properties;
        if (!props || typeof props !== "object") return;
        const rows = Object.entries(props)
          .filter(([, v]) => v != null && String(v).trim() !== "")
          .slice(0, 6)
          .map(
            ([k, v]) =>
              `<strong>${escapeHtml(k)}:</strong> ${escapeHtml(String(v).slice(0, 120))}`
          );
        if (rows.length) lyr.bindPopup(rows.join("<br>"));
      }
    }).addTo(map);

    const bounds = layer.getBounds();
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 12 });
    }

    customLayerRefs.set(id, layer);
    state.customLayers.push({
      id,
      name,
      color,
      visible: true,
      opacity,
      featureCount: Array.isArray(geojson.features) ? geojson.features.length : 1
    });

    emit("overlays:changed");
    return id;
  }

  function setCustomLayerVisibility(id, visible) {
    const item = state.customLayers.find((c) => c.id === id);
    const layer = customLayerRefs.get(id);
    if (!item || !layer) return;
    item.visible = visible;
    if (visible) layer.addTo(map);
    else map.removeLayer(layer);
    emit("overlays:changed");
  }

  function setCustomLayerOpacity(id, val) {
    const item = state.customLayers.find((c) => c.id === id);
    const layer = customLayerRefs.get(id);
    if (!item || !layer) return;
    item.opacity = val;
    layer.setStyle(buildCustomStyle(item.color, val));
  }

  function setCustomLayerColor(id, color) {
    const item = state.customLayers.find((c) => c.id === id);
    const layer = customLayerRefs.get(id);
    if (!item || !layer) return;
    item.color = color;
    layer.setStyle(buildCustomStyle(color, item.opacity));
    emit("style:changed", { layerKey: id, color });
  }

  function zoomToCustomLayer(id) {
    const layer = customLayerRefs.get(id);
    if (!layer) return;
    const bounds = layer.getBounds();
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
    }
  }

  function removeCustomLayer(id) {
    const layer = customLayerRefs.get(id);
    if (layer && map.hasLayer(layer)) map.removeLayer(layer);
    customLayerRefs.delete(id);
    state.customLayers = state.customLayers.filter((c) => c.id !== id);
    emit("overlays:changed");
  }

  // Initialize default basemap (matching active portfolio Light/Dark theme) & plates layer
  if (document.documentElement.dataset.theme === "dark" && state.activeBasemap === "light") {
    state.activeBasemap = "dark";
  }
  setBasemap(state.activeBasemap);
  applyHeatmapOpacity(state.overlays.heatmap.opacity);
  if (state.overlays.plates.visible) {
    ensurePlatesLoaded();
  }

  function relocalizeTooltips() {
    for (const [plateName, entry] of plateGroupsByName.entries()) {
      const label = escapeHtml(translatePlateName(plateName));
      for (const lyr of entry.layers) {
        lyr.setTooltipContent(label);
      }
    }
    for (const lyr of faultLayersById.values()) {
      if (lyr._faultFeature) {
        lyr.setTooltipContent(buildFaultTooltipHtml(lyr._faultFeature));
      }
    }
  }

  function selectPlateByName(plateName) {
    if (!plateName || !plateGroupsByName.has(plateName)) return;
    selectPlate(plateName);
    fitSelectedVectorFeature({ type: "plate", id: plateName });
  }

  function getPlateOptions() {
    return Array.from(plateGroupsByName.keys())
      .map((name) => ({ id: name, label: translatePlateName(name) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  function getPlateFeatures(plateName) {
    return plateGroupsByName.get(plateName)?.features || [];
  }

  function getFaultFilterMeta() {
    return {
      catalogs: Array.from(faultCatalogs).sort(),
      visibleCount: visibleFaultCount,
      totalCount: faultLayersById.size
    };
  }

  subscribe("filter:changed", syncHeatmap);
  subscribe("style:changed", restyleVectorOverlays);
  subscribe("selection:changed", (item) => {
    restyleVectorOverlays();
    syncFaultBuffer(item);
  });
  subscribe("faultFilters:changed", () => {
    applyFaultFilters();
    emit("overlays:changed");
  });
  subscribe("lang:changed", relocalizeTooltips);
  subscribe("theme:changed", (nextTheme) => {
    if (state.activeBasemap === "light" || state.activeBasemap === "dark") {
      setBasemap(nextTheme === "dark" ? "dark" : "light");
    }
  });

  function getFaultFeatures() {
    if (!state.overlays.faults.loaded) return [];
    const out = [];
    for (const lyr of faultLayersById.values()) {
      if (lyr._faultFeature) out.push(lyr._faultFeature);
    }
    return out;
  }

  return {
    setBasemap,
    setOverlayVisibility,
    setOverlayOpacity,
    fitSelectedVectorFeature,
    selectPlateByName,
    getPlateOptions,
    getPlateFeatures,
    getFaultFilterMeta,
    getFaultFeatures,
    addCustomLayer,
    setCustomLayerVisibility,
    setCustomLayerOpacity,
    setCustomLayerColor,
    zoomToCustomLayer,
    removeCustomLayer
  };
}
