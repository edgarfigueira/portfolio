/**
 * Proportional earthquake symbol layer with basemap-adaptive palettes,
 * custom color modes (magnitude / depth / solid), impact ring graphics & viewport-aware flyTo.
 */

import { setSelectedItem, state, subscribe } from "../state.js";
import {
  computeNorthEndpoint,
  getActivePalette,
  getEarthquakeFillColor,
  getImpactRadiusKm,
  getMagnitudeRadius,
  safeMagnitude
} from "../utils/cartography.js";
import { formatInt } from "../utils/format.js";

export function createEarthquakeLayer(map, renderer) {
  const layerGroup = L.layerGroup();
  const impactGroup = L.layerGroup();
  const markersById = new Map();

  if (state.overlays.earthquakes.visible) {
    layerGroup.addTo(map);
  }
  impactGroup.addTo(map);

  function getSelectedQuakeId() {
    return state.selectedItem?.type === "earthquake"
      ? state.selectedItem.id
      : null;
  }

  function buildMarkerStyle(feature, isSelected) {
    const mag = safeMagnitude(feature.properties?.mag);
    const palette = getActivePalette(state.activeBasemap);
    const fillColor = getEarthquakeFillColor(
      feature,
      state.activeBasemap,
      state.layerColors.earthquakes
    );
    const baseOpacity = state.overlays.earthquakes.opacity;

    if (isSelected) {
      return {
        radius: Math.max(getMagnitudeRadius(mag), 7),
        fillColor,
        color: palette.highlight,
        weight: 3,
        opacity: 1,
        fillOpacity: Math.min(1, Math.max(0.88, baseOpacity))
      };
    }

    return {
      radius: getMagnitudeRadius(mag),
      fillColor,
      color: palette.stroke,
      weight: mag >= 5 ? 1.5 : 1.0,
      opacity: Math.min(1, baseOpacity + 0.12),
      fillOpacity: Math.max(0.18, baseOpacity * 0.86)
    };
  }

  function clearImpactGraphics() {
    impactGroup.clearLayers();
  }

  function drawImpactGraphics(feature) {
    clearImpactGraphics();
    if (!feature?.geometry?.coordinates) return;

    const [lng, lat] = feature.geometry.coordinates;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const mag = safeMagnitude(feature.properties?.mag);
    const km = getImpactRadiusKm(mag);
    const palette = getActivePalette(state.activeBasemap);
    const ll = L.latLng(lat, lng);
    const endPoint = computeNorthEndpoint(lat, lng, km);
    const midPoint = [(lat + endPoint[0]) / 2, lng];

    L.circle(ll, {
      pane: "impactPane",
      radius: km * 1000,
      fill: true,
      fillColor: palette.impact,
      fillOpacity: 0.09,
      color: palette.impact,
      weight: 2,
      dashArray: "6 5",
      interactive: false
    }).addTo(impactGroup);

    L.polyline([ll, endPoint], {
      pane: "impactPane",
      color: palette.impact,
      weight: 1.75,
      interactive: false
    }).addTo(impactGroup);

    L.marker(midPoint, {
      pane: "impactPane",
      interactive: false,
      icon: L.divIcon({
        className: "impact-label-wrapper",
        html: `<span class="impact-label">~${formatInt(km)} km</span>`,
        iconSize: [0, 0]
      })
    }).addTo(impactGroup);
  }

  /**
   * Fly smoothly to earthquake while offsetting target center for mobile bottom card
   * or desktop side drawer so the symbol stays centered in the visible map area.
   */
  function flyToFeature(feature) {
    if (!feature?.geometry?.coordinates) return;
    const [lng, lat] = feature.geometry.coordinates;
    const mag = safeMagnitude(feature.properties?.mag);
    const targetZoom = mag >= 6 ? 5 : mag >= 4.5 ? 6 : 7;
    const ll = L.latLng(lat, lng);

    const point = map.project(ll, targetZoom);
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (vw < 768) {
      point.y += Math.round(vh * 0.16);
    } else if (document.body.classList.contains("panel-open")) {
      // Inverted right sidebar + left detail inspector: slight center balance
      point.x -= 10;
    }

    const offsetCenter = map.unproject(point, targetZoom);
    map.flyTo(offsetCenter, targetZoom, {
      duration: 0.75,
      easeLinearity: 0.25
    });
  }

  function selectEarthquake(feature, { shouldFly = true } = {}) {
    if (!feature) {
      setSelectedItem(null);
      return;
    }
    setSelectedItem({
      type: "earthquake",
      id: feature.id || `eq-${feature.properties?.time}`,
      feature
    });
    if (shouldFly) flyToFeature(feature);
  }

  function syncSelectionVisuals() {
    const selectedId = getSelectedQuakeId();
    layerGroup.eachLayer((marker) => {
      if (!marker.feature) return;
      const isSelected = Boolean(selectedId && marker.feature.id === selectedId);
      marker.setStyle(buildMarkerStyle(marker.feature, isSelected));
      if (isSelected) marker.bringToFront();
    });

    if (selectedId && state.selectedItem?.feature) {
      drawImpactGraphics(state.selectedItem.feature);
    } else {
      clearImpactGraphics();
    }
  }

  function renderMarkers() {
    layerGroup.clearLayers();
    markersById.clear();

    // Proportional-symbol z-order: draw largest FIRST (bottom), smallest LAST (top)
    const sorted = [...state.filteredFeatures].sort(
      (a, b) =>
        safeMagnitude(b.properties?.mag) - safeMagnitude(a.properties?.mag)
    );

    const selectedId = getSelectedQuakeId();
    if (
      selectedId &&
      state.selectedItem?.feature &&
      !sorted.some((f) => f.id === selectedId)
    ) {
      sorted.push(state.selectedItem.feature);
    }

    for (const feature of sorted) {
      const coords = feature?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const isSelected = Boolean(selectedId && feature.id === selectedId);
      const marker = L.circleMarker([lat, lng], {
        renderer,
        pane: "quakesPane",
        ...buildMarkerStyle(feature, isSelected)
      });
      marker.feature = feature;

      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        selectEarthquake(feature, { shouldFly: true });
      });

      marker.addTo(layerGroup);
      if (feature.id) markersById.set(feature.id, marker);
    }

    if (selectedId && markersById.has(selectedId)) {
      markersById.get(selectedId).bringToFront();
    }
  }

  function setVisible(visible) {
    state.overlays.earthquakes.visible = visible;
    if (visible) {
      if (!map.hasLayer(layerGroup)) layerGroup.addTo(map);
      if (!map.hasLayer(impactGroup)) impactGroup.addTo(map);
    } else {
      if (map.hasLayer(layerGroup)) map.removeLayer(layerGroup);
      if (map.hasLayer(impactGroup)) map.removeLayer(impactGroup);
    }
  }

  function setOpacity(val) {
    state.overlays.earthquakes.opacity = val;
    syncSelectionVisuals();
  }

  // Tapping empty map dismisses any active selection (earthquake, fault, or plate)
  map.on("click", () => {
    if (state.selectedItem) {
      setSelectedItem(null);
    }
  });

  subscribe("filter:changed", renderMarkers);
  subscribe("basemap:changed", syncSelectionVisuals);
  subscribe("style:changed", syncSelectionVisuals);
  subscribe("selection:changed", syncSelectionVisuals);

  return {
    layerGroup,
    selectEarthquake,
    flyToFeature,
    setVisible,
    setOpacity
  };
}
