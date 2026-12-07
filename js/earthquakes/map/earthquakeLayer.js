/**
 * Proportional earthquake symbol layer with basemap-adaptive palettes,
 * custom color modes (magnitude / depth / solid), impact ring graphics & viewport-aware flyTo.
 */

import { BASEMAPS } from "../config.js";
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
import { TSUNAMI_ISOCHRONES_MIN, getTsunamiRadiusKm } from "../utils/tsunami.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export function createEarthquakeLayer(map, renderer) {
  const layerGroup = L.layerGroup();
  const pulseGroup = L.layerGroup();
  const impactGroup = L.layerGroup();
  const markersById = new Map();

  if (state.overlays.earthquakes.visible) {
    pulseGroup.addTo(map);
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
    const compact = state.appMode === "historical";
    const baseRadius = getMagnitudeRadius(mag, { compact });

    if (isSelected) {
      return {
        radius: Math.max(baseRadius, compact ? 5.5 : 7),
        fillColor,
        color: palette.highlight,
        weight: 3,
        opacity: 1,
        fillOpacity: Math.min(1, Math.max(0.88, baseOpacity))
      };
    }

    return {
      radius: baseRadius,
      fillColor,
      color: palette.stroke,
      weight: mag >= 5 ? (compact ? 1.1 : 1.5) : 1.0,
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

  function buildPulseIcon(feature, { sizePx, delaySec, isRecent1h }) {
    const color = getEarthquakeFillColor(
      feature,
      state.activeBasemap,
      state.layerColors.earthquakes
    );
    const baseOpacity = state.overlays.earthquakes.opacity;
    const isLightMap = BASEMAPS[state.activeBasemap]?.theme !== "dark";
    return L.divIcon({
      className: "eq-pulse-wrapper",
      html: `<span class="eq-pulse-ring${isRecent1h ? " is-recent-1h" : ""}${isLightMap ? " is-light-basemap" : ""}" style="--pulse-size:${sizePx}px;--pulse-color:${color};--pulse-opacity:${baseOpacity};--pulse-delay:${delaySec.toFixed(2)}s"></span>`,
      iconSize: [0, 0]
    });
  }

  function syncPulseVisuals() {
    pulseGroup.eachLayer((marker) => {
      if (!marker.feature || !marker._pulseMeta) return;
      marker.setIcon(buildPulseIcon(marker.feature, marker._pulseMeta));
    });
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
    pulseGroup.clearLayers();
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

    const referenceNowMs = state.maxTime || Date.now();
    const MAX_PULSES = 180;
    let pulseIdx = 0;

    for (const feature of sorted) {
      const coords = feature?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const isSelected = Boolean(selectedId && feature.id === selectedId);
      const style = buildMarkerStyle(feature, isSelected);
      const marker = L.circleMarker([lat, lng], {
        renderer,
        pane: "quakesPane",
        ...style
      });
      marker.feature = feature;

      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        selectEarthquake(feature, { shouldFly: true });
      });

      marker.addTo(layerGroup);
      if (feature.id) markersById.set(feature.id, marker);

      const eqTime = feature.properties?.time;
      if (Number.isFinite(eqTime) && pulseIdx < MAX_PULSES) {
        const ageMs = referenceNowMs - eqTime;
        const mag = safeMagnitude(feature.properties?.mag);
        const isRecent1h = ageMs >= 0 && ageMs <= HOUR_MS;
        if (ageMs >= 0 && ageMs <= DAY_MS && (isRecent1h || mag >= 2.0)) {
          const pulseMeta = {
            isRecent1h,
            sizePx: Math.round(Math.max(style.radius, 4) * 2),
            delaySec: -((pulseIdx % 12) * 0.22)
          };
          pulseIdx += 1;

          const pulseMarker = L.marker([lat, lng], {
            pane: "pulsePane",
            interactive: false,
            keyboard: false,
            icon: buildPulseIcon(feature, pulseMeta)
          });
          pulseMarker.feature = feature;
          pulseMarker._pulseMeta = pulseMeta;
          pulseMarker.addTo(pulseGroup);
        }
      }
    }

    if (selectedId && markersById.has(selectedId)) {
      markersById.get(selectedId).bringToFront();
    }
  }

  function setVisible(visible) {
    state.overlays.earthquakes.visible = visible;
    if (visible) {
      if (!map.hasLayer(pulseGroup)) pulseGroup.addTo(map);
      if (!map.hasLayer(layerGroup)) layerGroup.addTo(map);
      if (!map.hasLayer(impactGroup)) impactGroup.addTo(map);
      syncPulseVisuals();
    } else {
      if (map.hasLayer(pulseGroup)) map.removeLayer(pulseGroup);
      if (map.hasLayer(layerGroup)) map.removeLayer(layerGroup);
      if (map.hasLayer(impactGroup)) map.removeLayer(impactGroup);
    }
  }

  function setOpacity(val) {
    state.overlays.earthquakes.opacity = val;
    syncSelectionVisuals();
    syncPulseVisuals();
  }

  // Tapping empty map dismisses any active selection (earthquake, fault, or plate)
  map.on("click", () => {
    if (state.selectedItem) {
      setSelectedItem(null);
    }
  });

  const tsunamiGroup = L.layerGroup().addTo(map);
  let tsunamiRafId = null;

  function stopTsunamiSimulation() {
    if (tsunamiRafId) {
      cancelAnimationFrame(tsunamiRafId);
      tsunamiRafId = null;
    }
    tsunamiGroup.clearLayers();
  }

  function startTsunamiSimulation(feature, onTick) {
    stopTsunamiSimulation();
    if (!feature?.geometry?.coordinates) return;
    const [lng, lat] = feature.geometry.coordinates;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const ll = L.latLng(lat, lng);
    const waveColor = "#0284c7";

    for (const mins of TSUNAMI_ISOCHRONES_MIN) {
      const km = getTsunamiRadiusKm(mins);
      L.circle(ll, {
        pane: "impactPane",
        radius: km * 1000,
        fill: false,
        color: waveColor,
        weight: mins === 60 || mins === 180 ? 1.8 : 1.1,
        opacity: 0.65,
        dashArray: "5 5",
        interactive: false
      }).addTo(tsunamiGroup);

      const labelPos = computeNorthEndpoint(lat, lng, km);
      const labelText = mins >= 60 ? `+${mins / 60}h` : `+${mins}m`;
      L.marker(labelPos, {
        pane: "impactPane",
        interactive: false,
        icon: L.divIcon({
          className: "impact-label-wrapper",
          html: `<span class="tsunami-iso-label">${labelText}</span>`,
          iconSize: [0, 0]
        })
      }).addTo(tsunamiGroup);
    }

    const waveCircle = L.circle(ll, {
      pane: "impactPane",
      radius: 1000,
      fill: true,
      fillColor: "#38bdf8",
      fillOpacity: 0.14,
      color: "#0ea5e9",
      weight: 2.4,
      interactive: false
    }).addTo(tsunamiGroup);

    const maxMin = 180;
    const durationMs = 9000;
    let startTs = null;

    function frame(ts) {
      if (!startTs) startTs = ts;
      const elapsed = (ts - startTs) % durationMs;
      const progress = elapsed / durationMs;
      const simMinutes = Math.round(progress * maxMin);
      const km = getTsunamiRadiusKm(simMinutes);
      waveCircle.setRadius(Math.max(1000, km * 1000));
      onTick?.(simMinutes, Math.round(km));
      tsunamiRafId = requestAnimationFrame(frame);
    }

    tsunamiRafId = requestAnimationFrame(frame);
  }

  subscribe("filter:changed", renderMarkers);
  subscribe("basemap:changed", () => {
    syncSelectionVisuals();
    syncPulseVisuals();
  });
  subscribe("style:changed", () => {
    syncSelectionVisuals();
    syncPulseVisuals();
  });
  subscribe("theme:changed", () => {
    syncSelectionVisuals();
    syncPulseVisuals();
  });
  subscribe("selection:changed", () => {
    stopTsunamiSimulation();
    syncSelectionVisuals();
  });

  return {
    layerGroup,
    selectEarthquake,
    flyToFeature,
    setVisible,
    setOpacity,
    startTsunamiSimulation,
    stopTsunamiSimulation
  };
}
