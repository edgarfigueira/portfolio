/**
 * Leaflet map initialization, cartographic panes, Canvas renderers,
 * metric scale bar, and bottom-left attribution (clear of inverted right sidebar).
 */

import { INITIAL_VIEW } from "../config.js";

export function isMobileViewport() {
  return window.innerWidth < 768;
}

export function getInitialZoom() {
  return isMobileViewport() ? INITIAL_VIEW.mobileZoom : INITIAL_VIEW.desktopZoom;
}

export function createMap(containerId = "map") {
  const map = L.map(containerId, {
    center: INITIAL_VIEW.center,
    zoom: getInitialZoom(),
    minZoom: INITIAL_VIEW.minZoom,
    maxZoom: INITIAL_VIEW.maxZoom,
    zoomSnap: 0.5,
    zoomDelta: 0.5,
    zoomControl: false,
    attributionControl: false,
    worldCopyJump: true,
    preferCanvas: true,
    maxBounds: [
      [-85, -540],
      [85, 540]
    ],
    maxBoundsViscosity: 0.75,
    tapTolerance: 18
  });

  // Attribution docked cleanly at bottom-left so inverted right sidebar never covers it
  L.control
    .attribution({ position: "bottomleft", prefix: "Leaflet" })
    .addTo(map);

  // Strict cartographic z-order panes so overlays never cover seismic points
  const panes = [
    ["faultsPane", 415],
    ["platesPane", 425],
    ["customPane", 435],
    ["pulsePane", 445],
    ["quakesPane", 450],
    ["impactPane", 460]
  ];
  for (const [name, zIndex] of panes) {
    const pane = map.createPane(name);
    pane.style.zIndex = String(zIndex);
  }
  map.getPane("pulsePane").style.pointerEvents = "none";
  map.getPane("impactPane").style.pointerEvents = "none";

  // SVG renderers for quakes & plates (with CSS pointer-events pass-through)
  // so clicks/hovers on empty space reach faults Canvas below
  const renderers = {
    plates: L.svg({ pane: "platesPane", padding: 0.5 }),
    faults: L.canvas({ pane: "faultsPane", padding: 0.5, tolerance: 12 }),
    custom: L.canvas({ pane: "customPane", padding: 0.5, tolerance: 10 }),
    quakes: L.svg({ pane: "quakesPane", padding: 0.5 })
  };

  // Metric cartographic scale bar mounted inside custom HUD container
  const scaleCtrl = L.control.scale({
    metric: true,
    imperial: false,
    maxWidth: 110,
    position: "bottomleft"
  });
  scaleCtrl.addTo(map);

  const scaleSlot = document.getElementById("scale-slot");
  if (scaleSlot && scaleCtrl.getContainer()) {
    scaleSlot.appendChild(scaleCtrl.getContainer());
  }

  return { map, renderers };
}

export function resetGlobalView(map) {
  map.flyTo(INITIAL_VIEW.center, getInitialZoom(), {
    duration: 0.65,
    easeLinearity: 0.25
  });
}
