/**
 * Interactive Multi-Vertex 2D Wadati–Benioff Depth Cross-Section (Distance vs. Depth)
 * with +/- 100 km visual corridor, Aki b-value diagnostic, and live Profile <-> Map hover cursor sync.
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
import {
  buildCorridorPolygon,
  estimateBValue,
  interpolateAlongPolyline,
  projectPointToPolyline
} from "../utils/observatory.js";
import { showToast } from "./toast.js";

const CORRIDOR_KM = 100;

export function initCrossSection({ map, eqLayer }) {
  const toggleBtn = document.getElementById("cross-section-btn");
  const finishChip = document.getElementById("cross-section-finish-chip");
  const panel = document.getElementById("cross-section-panel");
  const metaEl = document.getElementById("cross-section-meta");
  const svgEl = document.getElementById("cross-section-svg");
  const resetBtn = document.getElementById("cross-section-reset-btn");
  const closeBtn = document.getElementById("cross-section-close-btn");

  const transectGroup = L.layerGroup().addTo(map);
  const cursorGroup = L.layerGroup().addTo(map);
  let isDrawing = false;
  let isFinished = false;
  let vertices = [];
  let currentTotalKm = 0;
  let guideLineEl = null;
  let cursorMarker = null;

  function syncFinishChip() {
    if (!finishChip) return;
    if (isDrawing && vertices.length >= 2) {
      finishChip.textContent = t("xsec_finish_btn", { count: vertices.length });
      finishChip.hidden = false;
    } else {
      finishChip.hidden = true;
    }
  }

  function setDrawingMode(active) {
    isDrawing = active;
    toggleBtn?.setAttribute("aria-pressed", String(active || isFinished));
    map.getContainer().style.cursor = active ? "crosshair" : "";
    syncFinishChip();
  }

  function clearHoverCursor() {
    cursorGroup.clearLayers();
    cursorMarker = null;
    if (guideLineEl) guideLineEl.setAttribute("visibility", "hidden");
  }

  function clearTransect() {
    transectGroup.clearLayers();
    clearHoverCursor();
    vertices = [];
    currentTotalKm = 0;
    isFinished = false;
    if (panel) panel.hidden = true;
    document.body.classList.remove("cross-section-open");
    setDrawingMode(false);
  }

  function drawMapTransect() {
    transectGroup.clearLayers();
    if (!vertices.length) return;

    const palette = getActivePalette(state.activeBasemap);

    if (vertices.length >= 2) {
      const polyCoords = buildCorridorPolygon(vertices, CORRIDOR_KM);
      if (polyCoords.length >= 3) {
        L.polygon(polyCoords, {
          pane: "impactPane",
          color: palette.highlight,
          weight: 1,
          opacity: 0.45,
          dashArray: "4 4",
          fill: true,
          fillColor: palette.highlight,
          fillOpacity: 0.08,
          interactive: false
        }).addTo(transectGroup);
      }

      L.polyline(
        vertices.map((v) => [v.lat, v.lng]),
        {
          pane: "impactPane",
          color: palette.highlight,
          weight: 2.5,
          dashArray: "7 5",
          interactive: false
        }
      ).addTo(transectGroup);
    }

    vertices.forEach((v, idx) => {
      const label =
        idx === 0
          ? "A"
          : idx === vertices.length - 1 && isFinished
            ? "B"
            : `P${idx + 1}`;
      L.circleMarker([v.lat, v.lng], {
        pane: "impactPane",
        radius: idx === 0 || (idx === vertices.length - 1 && isFinished) ? 6 : 4.5,
        color: "#ffffff",
        weight: 2,
        fillColor: palette.highlight,
        fillOpacity: 1,
        interactive: false
      })
        .bindTooltip(label, { permanent: true, direction: "top", className: "geo-tooltip" })
        .addTo(transectGroup);
    });
  }

  function renderPlot() {
    if (!panel || !svgEl || vertices.length < 2) return;

    const projected = [];
    let totalKm = 0;
    let maxDepth = 70;

    for (const f of state.filteredFeatures) {
      const c = f?.geometry?.coordinates;
      if (!Array.isArray(c) || c.length < 2) continue;
      const [lng, lat, rawDepth] = c;
      const proj = projectPointToPolyline(lat, lng, vertices);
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

    currentTotalKm = totalKm;
    const yMax = maxDepth > 320 ? 700 : maxDepth > 120 ? 350 : 120;
    const W = 560;
    const H = 178;
    const padL = 44;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const bInfo = estimateBValue(projected.map((p) => p.f));
    if (metaEl) {
      const baseMeta = t("xsec_meta", {
        km: formatInt(Math.round(totalKm)),
        corridor: CORRIDOR_KM,
        count: formatInt(projected.length)
      });
      metaEl.textContent = bInfo ? `${baseMeta} · b=${bInfo.bValue.toFixed(2)}` : baseMeta;
    }

    svgEl.innerHTML = "";
    svgEl.setAttribute("viewBox", `0 0 ${W} ${H}`);

    const ns = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs = {}) => {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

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

    // Segment bend markers (P2, P3...) if multi-vertex
    if (vertices.length > 2 && totalKm > 0) {
      let cum = 0;
      for (let i = 0; i < vertices.length - 2; i++) {
        const segProj = projectPointToPolyline(vertices[i + 1].lat, vertices[i + 1].lng, vertices);
        if (segProj) cum = segProj.alongKm;
        const vx = padL + Math.min(1, Math.max(0, cum / totalKm)) * plotW;
        svgEl.appendChild(
          mk("line", {
            x1: vx.toFixed(1),
            y1: padT,
            x2: vx.toFixed(1),
            y2: padT + plotH,
            stroke: "currentColor",
            "stroke-opacity": "0.18",
            "stroke-dasharray": "2 3"
          })
        );
      }
    }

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

    // Live vertical hover guide line synced with map cursor marker
    guideLineEl = mk("line", {
      x1: padL,
      y1: padT,
      x2: padL,
      y2: padT + plotH,
      stroke: "#1dd5e2",
      "stroke-width": "1.6",
      "stroke-dasharray": "3 2",
      visibility: "hidden",
      "pointer-events": "none"
    });
    svgEl.appendChild(guideLineEl);

    panel.hidden = false;
    document.body.classList.add("cross-section-open");
  }

  function finishDrawing() {
    if (vertices.length < 2) return;
    isFinished = true;
    setDrawingMode(false);
    drawMapTransect();
    renderPlot();
  }

  svgEl?.addEventListener("mousemove", (ev) => {
    if (!isFinished || vertices.length < 2 || currentTotalKm <= 0) return;
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width) return;

    const W = 560;
    const padL = 44;
    const padR = 16;
    const plotW = W - padL - padR;

    const svgX = ((ev.clientX - rect.left) / rect.width) * W;
    const clampedX = Math.max(padL, Math.min(W - padR, svgX));
    const ratio = (clampedX - padL) / plotW;
    const targetKm = ratio * currentTotalKm;

    if (guideLineEl) {
      guideLineEl.setAttribute("x1", clampedX.toFixed(1));
      guideLineEl.setAttribute("x2", clampedX.toFixed(1));
      guideLineEl.setAttribute("visibility", "visible");
    }

    const pos = interpolateAlongPolyline(vertices, targetKm);
    if (pos) {
      if (!cursorMarker) {
        cursorMarker = L.circleMarker([pos.lat, pos.lng], {
          pane: "impactPane",
          radius: 7,
          color: "#ffffff",
          weight: 2.2,
          fillColor: "#1dd5e2",
          fillOpacity: 0.95,
          interactive: false
        }).addTo(cursorGroup);
      } else {
        cursorMarker.setLatLng([pos.lat, pos.lng]);
      }
    }
  });

  svgEl?.addEventListener("mouseleave", clearHoverCursor);

  toggleBtn?.addEventListener("click", () => {
    if (isDrawing || isFinished) {
      clearTransect();
    } else {
      vertices = [];
      isFinished = false;
      setDrawingMode(true);
      showToast(t("xsec_pick_multi"), "info", 3800);
    }
  });

  finishChip?.addEventListener("click", finishDrawing);

  resetBtn?.addEventListener("click", () => {
    transectGroup.clearLayers();
    clearHoverCursor();
    vertices = [];
    currentTotalKm = 0;
    isFinished = false;
    if (panel) panel.hidden = true;
    document.body.classList.remove("cross-section-open");
    setDrawingMode(true);
    showToast(t("xsec_pick_multi"), "info", 3800);
  });

  closeBtn?.addEventListener("click", clearTransect);

  map.on("click", (ev) => {
    if (!isDrawing) return;
    vertices.push(ev.latlng);
    drawMapTransect();
    syncFinishChip();
    if (vertices.length === 1) {
      showToast(t("xsec_pick_next"), "info", 3200);
    }
  });

  map.on("dblclick", (ev) => {
    if (!isDrawing || vertices.length < 2) return;
    L.DomEvent.stopPropagation(ev);
    finishDrawing();
  });

  document.addEventListener("keydown", (ev) => {
    if (isDrawing && ev.key === "Enter" && vertices.length >= 2) {
      finishDrawing();
    } else if (isDrawing && ev.key === "Escape") {
      clearTransect();
    }
  });

  subscribe("filter:changed", () => {
    if (isFinished && vertices.length >= 2 && panel && !panel.hidden) renderPlot();
  });
  subscribe("basemap:changed", () => {
    if (vertices.length >= 2) drawMapTransect();
    if (isFinished && panel && !panel.hidden) renderPlot();
  });
  subscribe("style:changed", () => {
    if (isFinished && panel && !panel.hidden) renderPlot();
  });
  subscribe("lang:changed", () => {
    syncFinishChip();
    if (isFinished && panel && !panel.hidden) renderPlot();
  });

  return { clearTransect };
}
