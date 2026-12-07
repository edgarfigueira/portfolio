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

  // Attribution docked cleanly at bottom-left, collapsible on click
  const attrCtrl = L.control
    .attribution({
      position: "bottomleft",
      prefix:
        '<span class="attr-toggle" title="Ver ou ocultar créditos">© Créditos</span>' +
        '<span class="attr-extra"> · <a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>' +
        ' · <a href="https://earthquake.usgs.gov/" target="_blank" rel="noopener noreferrer">USGS</a>' +
        ' · <a href="https://www.ipma.pt/pt/geofisica/sismicidade/" target="_blank" rel="noopener noreferrer">IPMA</a>' +
        ' · <a href="https://www.seismicportal.eu/" target="_blank" rel="noopener noreferrer">EMSC (CC BY 4.0)</a>' +
        ' · <a href="https://www.geonet.org.nz/" target="_blank" rel="noopener noreferrer">GeoNet</a>' +
        ' · <a href="https://github.com/GEMScienceTools/gem-global-active-faults" target="_blank" rel="noopener noreferrer">GEM Faults</a></span>'
    })
    .addTo(map);

  const attrEl = attrCtrl.getContainer();
  if (attrEl) {
    attrEl.setAttribute("role", "button");
    attrEl.setAttribute("aria-expanded", "false");
    attrEl.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      const expanded = attrEl.classList.toggle("is-expanded");
      attrEl.setAttribute("aria-expanded", String(expanded));
    });
  }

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
