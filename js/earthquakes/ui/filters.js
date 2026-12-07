/**
 * Seismic source selector (Combined USGS+IPMA / USGS / IPMA), period selector,
 * basemap-adaptive magnitude filter chips with live counts, and feed refresh control
 * (localized in 8 languages).
 */

import { DATA_SOURCES, MAG_CLASSES, USGS_FEEDS } from "../config.js";
import { t } from "../i18n/index.js";
import { recomputeFilteredFeatures, state, subscribe } from "../state.js";
import { getActivePalette, getMagnitudeClassId } from "../utils/cartography.js";
import { formatInt, formatShortUtc } from "../utils/format.js";

const SOURCE_ORDER = ["combined", "usgs", "ipma", "emsc", "geonet"];

export function initFiltersUI({
  onSelectSource,
  onSelectFeed,
  onRefresh,
  onFocusPortugal
}) {
  const sourceGroup = document.getElementById("source-group");
  const sourceBreakdownEl = document.getElementById("source-breakdown");
  const focusPtBtn = document.getElementById("focus-portugal-btn");
  const periodGroup = document.getElementById("period-group");
  const magGrid = document.getElementById("mag-grid");
  const selectAllBtn = document.getElementById("mag-select-all");
  const selectMajorBtn = document.getElementById("mag-select-major");
  const feedStatusText = document.getElementById("feed-status-text");
  const refreshBtn = document.getElementById("refresh-feed-btn");
  const subtitleEl = document.getElementById("brand-subtitle");
  const countPillEl = document.getElementById("count-pill-text");

  function renderSourceButtons() {
    if (!sourceGroup) return;
    sourceGroup.innerHTML = "";

    for (const key of SOURCE_ORDER) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "period-btn";
      btn.dataset.source = key;
      btn.setAttribute("aria-pressed", String(state.dataSource === key));

      const title = document.createElement("span");
      title.textContent = t(`source_${key}`);

      const sub = document.createElement("span");
      sub.className = "period-btn-sub";
      sub.textContent = t(`source_${key}_sub`);

      btn.append(title, sub);
      btn.addEventListener("click", () => {
        if (state.dataSource !== key) onSelectSource?.(key);
      });
      sourceGroup.appendChild(btn);
    }
  }

  function renderSourceBreakdown() {
    if (!sourceBreakdownEl) return;
    if (!state.rawGeoJson) {
      sourceBreakdownEl.textContent = "";
      return;
    }

    const {
      usgsCount = 0,
      ipmaCount = 0,
      emscCount = 0,
      geonetCount = 0,
      mergedDuplicates = 0
    } = state.feedStats || {};

    if (state.dataSource === "combined") {
      const parts = [
        `USGS: ${formatInt(usgsCount)}`,
        `IPMA: ${formatInt(ipmaCount)}`,
        `EMSC: ${formatInt(emscCount)}`,
        `GeoNet: ${formatInt(geonetCount)}`
      ];
      if (mergedDuplicates > 0) {
        parts.push(t("source_stats_merged_short", { dedup: formatInt(mergedDuplicates) }));
      }
      sourceBreakdownEl.textContent = parts.join(" · ");
    } else if (state.dataSource === "ipma") {
      sourceBreakdownEl.textContent = t("source_stats_ipma", {
        ipma: formatInt(ipmaCount)
      });
    } else if (state.dataSource === "emsc") {
      sourceBreakdownEl.textContent = t("source_stats_emsc", {
        emsc: formatInt(emscCount)
      });
    } else if (state.dataSource === "geonet") {
      sourceBreakdownEl.textContent = t("source_stats_geonet", {
        geonet: formatInt(geonetCount)
      });
    } else {
      sourceBreakdownEl.textContent = t("source_stats_usgs", {
        usgs: formatInt(usgsCount)
      });
    }
  }

  function renderPeriodButtons() {
    if (!periodGroup) return;
    periodGroup.innerHTML = "";
    const badge = DATA_SOURCES[state.dataSource]?.badge || "USGS + IPMA";

    for (const feed of Object.values(USGS_FEEDS)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "period-btn";
      btn.dataset.feed = feed.key;
      btn.setAttribute("aria-pressed", String(state.feedKey === feed.key));

      const title = document.createElement("span");
      title.textContent = t(`period_${feed.key}`);
      const sub = document.createElement("span");
      sub.className = "period-btn-sub";
      sub.textContent = badge;

      btn.append(title, sub);
      btn.addEventListener("click", () => {
        if (state.feedKey !== feed.key) onSelectFeed?.(feed.key);
      });
      periodGroup.appendChild(btn);
    }
  }

  function countByMagClass() {
    const counts = new Map(MAG_CLASSES.map((c) => [c.id, 0]));
    for (const feature of state.features) {
      const id = getMagnitudeClassId(feature.properties?.mag);
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
  }

  function renderMagChips() {
    if (!magGrid) return;
    const counts = countByMagClass();
    const palette = getActivePalette(state.activeBasemap);
    const eqCfg = state.layerColors.earthquakes;
    magGrid.innerHTML = "";

    for (const cls of MAG_CLASSES) {
      const isActive = state.activeMagClasses.has(cls.id);
      const count = counts.get(cls.id) || 0;
      const swatchColor =
        eqCfg.mode === "custom"
          ? eqCfg.customColor
          : palette.magColors[cls.id]?.color || "#f59e0b";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mag-chip";
      btn.setAttribute("aria-pressed", String(isActive));

      const left = document.createElement("span");
      left.className = "mag-chip-left";

      const swatch = document.createElement("span");
      swatch.className = "mag-swatch";
      swatch.style.backgroundColor = swatchColor;

      const label = document.createElement("span");
      label.className = "mag-label";
      label.textContent = cls.label;

      left.append(swatch, label);

      const badge = document.createElement("span");
      badge.className = "mag-count";
      badge.textContent = formatInt(count);

      btn.append(left, badge);

      btn.addEventListener("click", () => {
        if (state.activeMagClasses.has(cls.id)) {
          state.activeMagClasses.delete(cls.id);
        } else {
          state.activeMagClasses.add(cls.id);
        }
        renderMagChips();
        recomputeFilteredFeatures();
      });

      magGrid.appendChild(btn);
    }
  }

  focusPtBtn?.addEventListener("click", () => onFocusPortugal?.());

  selectAllBtn?.addEventListener("click", () => {
    state.activeMagClasses = new Set(MAG_CLASSES.map((c) => c.id));
    renderMagChips();
    recomputeFilteredFeatures();
  });

  selectMajorBtn?.addEventListener("click", () => {
    state.activeMagClasses = new Set(
      MAG_CLASSES.filter((c) => c.id >= 4).map((c) => c.id)
    );
    renderMagChips();
    recomputeFilteredFeatures();
  });

  refreshBtn?.addEventListener("click", () => onRefresh?.());

  function updateStatus() {
    const feed = USGS_FEEDS[state.feedKey] || USGS_FEEDS.day;
    const badge = DATA_SOURCES[state.dataSource]?.badge || "USGS + IPMA";
    if (subtitleEl) {
      subtitleEl.textContent = `${t(`period_${feed.key}_sub`)} · ${badge}`;
    }
    if (feedStatusText) {
      if (state.isLoadingFeed) {
        feedStatusText.textContent = t("feed_loading");
      } else if (state.lastUpdated) {
        feedStatusText.textContent = t("feed_updated_at", {
          time: formatShortUtc(state.lastUpdated)
        });
      } else {
        feedStatusText.textContent = t("feed_empty");
      }
    }
    refreshBtn?.classList.toggle("is-spinning", state.isLoadingFeed);
  }

  function updateCountPill({ filtered, total }) {
    if (!countPillEl) return;
    if (filtered.length === total) {
      countPillEl.textContent = `${formatInt(total)}`;
    } else {
      countPillEl.textContent = `${formatInt(filtered.length)}/${formatInt(total)}`;
    }
  }

  subscribe("feed:loading", updateStatus);
  subscribe("feed:loaded", () => {
    renderSourceButtons();
    renderSourceBreakdown();
    renderPeriodButtons();
    renderMagChips();
    updateStatus();
  });
  subscribe("basemap:changed", renderMagChips);
  subscribe("style:changed", renderMagChips);
  subscribe("filter:changed", updateCountPill);
  subscribe("lang:changed", () => {
    renderSourceButtons();
    renderSourceBreakdown();
    renderPeriodButtons();
    renderMagChips();
    updateStatus();
    if (state.rawGeoJson) {
      updateCountPill({
        filtered: state.filteredFeatures,
        total: state.features.length
      });
    }
  });

  renderSourceButtons();
  renderSourceBreakdown();
  renderPeriodButtons();
  renderMagChips();
  updateStatus();
}
