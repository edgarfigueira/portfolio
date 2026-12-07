/**
 * Interactive 2D Wadati–Benioff Depth Cross-Section (Distance vs. Depth)
 * along any user-drawn A -> B transect (+/- 100 km corridor).
 */

import { t } from "../i18n/index.js";
import { state, subscribe } from "../state.js";
import {
  getActivePalette,
  getEarthquakeFillColor,
  getMagnitudeRadius,
  safeMagnitude
} from "../utils/cartography.js";
import { formatInt } from "../utils/format.js";
import { projectPointToTransect } from "../utils/observatory.js";
import { showToast } from "./toast.js";

const CORRIDOR_KM = 100;

export function initCrossSection({ map, eqLayer }) {
  const toggleBtn = document.getElementById("cross-section-btn");
  const panel = document.getElementById("cross-section-panel");
  const metaEl = document.getElementById("cross-section-meta");
  const svgEl = document.getElementById("cross-section-svg");
  const resetBtn = document.getElementById("cross-section-reset-btn");
  const closeBtn = document.getElementById("cross-section-close-btn");

  const transectGroup = L.layerGroup().addTo(map);
  let drawingStep = 0; // 0 = idle, 1 = waiting A, 2 = waiting B
  let pointA = null;
  let pointB = null;

  function setDrawingMode(step) {
    drawingStep = step;
    toggleBtn?.setAttribute("aria-pressed", String(step > 0 || !panel?.hidden));
    map.getContainer().style.cursor = step > 0 ? "crosshair" : "";
  }

  function clearTransect() {
    transectGroup.clearLayers();
    pointA = null;
    pointB = null;
    if (panel) panel.hidden = true;
    document.body.classList.remove("cross-section-open");
    setDrawingMode(0);
  }

  function drawMapTransect() {
    transectGroup.clearLayers();
    if (!pointA) return;

    const palette = getActivePalette(state.activeBasemap);
    L.circleMarker([pointA.lat, pointA.lng], {
      pane: "impactPane",
      radius: 6,
      color: "#ffffff",
      weight: 2,
      fillColor: palette.highlight,
      fillOpacity: 1,
      interactive: false
    })
      .bindTooltip("A", { permanent: true, direction: "top", className: "geo-tooltip" })
      .addTo(transectGroup);

    if (!pointB) return;

    L.circleMarker([pointB.lat, pointB.lng], {
      pane: "impactPane",
      radius: 6,
      color: "#ffffff",
      weight: 2,
      fillColor: palette.highlight,
      fillOpacity: 1,
      interactive: false
    })
      .bindTooltip("B", { permanent: true, direction: "top", className: "geo-tooltip" })
      .addTo(transectGroup);

    // Wide translucent +/- 100 km corridor indicator + crisp center line
    L.polyline(
      [
        [pointA.lat, pointA.lng],
        [pointB.lat, pointB.lng]
      ],
      {
        pane: "impactPane",
        color: palette.highlight,
        weight: 2.5,
        dashArray: "7 5",
        interactive: false
      }
    ).addTo(transectGroup);
  }

  function renderPlot() {
    if (!panel || !svgEl || !pointA || !pointB) return;

    const projected = [];
    let totalKm = 0;
    let maxDepth = 70;

    for (const f of state.filteredFeatures) {
      const c = f?.geometry?.coordinates;
      if (!Array.isArray(c) || c.length < 2) continue;
      const [lng, lat, rawDepth] = c;
      const proj = projectPointToTransect(lat, lng, pointA, pointB);
      if (!proj) continue;
      totalKm = proj.totalKm;
      if (proj.alongKm < -20 || proj.alongKm > proj.totalKm + 20) continue;
      if (proj.perpKm > CORRIDOR_KM) continue;

      const depth =
        typeof rawDepth === "number" && Number.isFinite(rawDepth) && rawDepth >= 0
          ? rawDepth
          : 5;
      if (depth > maxDepth) maxDepth = depth;
      projected.push({ f, alongKm: proj.alongKm, depth });
    }

    const yMax = maxDepth > 320 ? 700 : maxDepth > 120 ? 350 : 120;
    const W = 560;
    const H = 178;
    const padL = 44;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (metaEl) {
      metaEl.textContent = t("xsec_meta", {
        km: formatInt(Math.round(totalKm)),
        corridor: CORRIDOR_KM,
        count: formatInt(projected.length)
      });
    }

    svgEl.innerHTML = "";
    svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);

    const ns = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs = {}) => {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

    // Depth grid lines (0, 70, 300, yMax)
    const guides = [0, 70, 300, yMax].filter((d, i, arr) => d <= yMax && arr.indexOf(d) === i);
    for (const d of guides) {
      const y = padT + (d / yMax) * plotH;
      svgEl.appendChild(
        mk("line", {
          x1: padL,
          y1: y,
          x2: W - padR,
          y2: y,
          stroke: "currentColor",
          "stroke-opacity": d === 0 ? "0.35" : "0.14",
          "stroke-dasharray": d === 70 || d === 300 ? "4 3" : "none"
        })
      );
      const lbl = mk("text", {
        x: padL - 6,
        y: y + 3,
        "text-anchor": "end",
        "font-size": "9.5",
        "font-family": "var(--font-mono)",
        fill: "currentColor",
        opacity: "0.7"
      });
      lbl.textContent = `${d}km`;
      svgEl.appendChild(lbl);
    }

    // X-axis A -> B labels
    const lblA = mk("text", {
      x: padL,
      y: H - 6,
      "font-size": "10",
      "font-weight": "700",
      "font-family": "var(--font-mono)",
      fill: "currentColor",
      opacity: "0.8"
    });
    lblA.textContent = "A (0 km)";
    svgEl.appendChild(lblA);

    const lblB = mk("text", {
      x: W - padR,
      y: H - 6,
      "text-anchor": "end",
      "font-size": "10",
      "font-weight": "700",
      "font-family": "var(--font-mono)",
      fill: "currentColor",
      opacity: "0.8"
    });
    lblB.textContent = `B (${formatInt(Math.round(totalKm))} km)`;
    svgEl.appendChild(lblB);

    // Plot earthquakes
    const xSpan = Math.max(1, totalKm);
    for (const item of projected) {
      const cx = padL + Math.min(1, Math.max(0, item.alongKm / xSpan)) * plotW;
      const cy = padT + Math.min(1, Math.max(0, item.depth / yMax)) * plotH;
      const mag = safeMagnitude(item.f.properties?.mag);
      const r = Math.max(3, Math.min(11, getMagnitudeRadius(mag) * 0.65));
      const fill = getEarthquakeFillColor(
        item.f,
        state.activeBasemap,
        state.layerColors.earthquakes
      );

      const dot = mk("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: r.toFixed(1),
        fill,
        "fill-opacity": "0.86",
        stroke: "#0f172a",
        "stroke-width": "0.9",
        style: "cursor:pointer"
      });
      const title = mk("title");
      title.textContent = `M ${mag.toFixed(1)} · ${item.depth.toFixed(1)} km · ${item.f.properties?.place || ""}`;
      dot.appendChild(title);

      dot.addEventListener("click", (ev) => {
        ev.stopPropagation();
        eqLayer.selectEarthquake(item.f, { shouldFly: true });
      });

      svgEl.appendChild(dot);
    }

    panel.hidden = false;
    document.body.classList.add("cross-section-open");
  }

  toggleBtn?.addEventListener("click", () => {
    if (drawingStep > 0 || !panel?.hidden) {
      clearTransect();
    } else {
      setDrawingMode(1);
      showToast(t("xsec_pick_a"), "info", 3200);
    }
  });

  resetBtn?.addEventListener("click", () => {
    transectGroup.clearLayers();
    pointA = null;
    pointB = null;
    if (panel) panel.hidden = true;
    document.body.classList.remove("cross-section-open");
    setDrawingMode(1);
    showToast(t("xsec_pick_a"), "info", 3200);
  });

  closeBtn?.addEventListener("click", clearTransect);

  map.on("click", (ev) => {
    if (drawingStep === 0) return;
    if (drawingStep === 1) {
      pointA = ev.latlng;
      drawMapTransect();
      setDrawingMode(2);
      showToast(t("xsec_pick_b"), "info", 3200);
      return;
    }
    if (drawingStep === 2) {
      pointB = ev.latlng;
      drawMapTransect();
      setDrawingMode(0);
      renderPlot();
    }
  });

  subscribe("filter:changed", () => {
    if (pointA && pointB && panel && !panel.hidden) renderPlot();
  });
  subscribe("basemap:changed", () => {
    if (pointA && pointB && panel && !panel.hidden) {
      drawMapTransect();
      renderPlot();
    }
  });
  subscribe("style:changed", () => {
    if (pointA && pointB && panel && !panel.hidden) renderPlot();
  });
  subscribe("lang:changed", () => {
    if (pointA && pointB && panel && !panel.hidden) renderPlot();
  });

  return { clearTransect };
}
