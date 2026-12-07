/**
 * Chronological time-series scrubber & animation controller (8-language localized).
 */

import { USGS_FEEDS } from "../config.js";
import { t } from "../i18n/index.js";
import {
  getActiveTimeWindow,
  recomputeFilteredFeatures,
  state,
  subscribe
} from "../state.js";
import { formatShortUtc, formatUtcDateTime } from "../utils/format.js";

const PLAY_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>`;
const PAUSE_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;

export function initTimelineUI() {
  const slider = document.getElementById("time-slider");
  const playBtn = document.getElementById("play-btn");
  const readoutEl = document.getElementById("timeline-readout");
  const modeBtn = document.getElementById("timeline-mode-btn");

  let playTimer = null;

  function renderReadout() {
    if (!readoutEl || !modeBtn) return;
    const { start, end } = getActiveTimeWindow();

    if (state.appMode === "historical") {
      const fmtDate = (ms) => new Date(ms).toISOString().slice(0, 10);
      if (state.timelineMode === "window") {
        modeBtn.textContent = t("timeline_window_hist");
        readoutEl.textContent = `${fmtDate(start)} → ${fmtDate(end)}`;
      } else {
        modeBtn.textContent = t("timeline_cumulative");
        if (state.currentStep >= state.totalSteps) {
          readoutEl.textContent = t("timeline_full", { period: t("mode_hist_short") });
        } else {
          readoutEl.textContent = t("timeline_until", { time: fmtDate(end) });
        }
      }
      return;
    }

    const feed = USGS_FEEDS[state.feedKey] || USGS_FEEDS.day;
    const periodSub = t(`period_${feed.key}_sub`);

    if (state.timelineMode === "window") {
      modeBtn.textContent = t(`timeline_window_${feed.key}`);
      if (state.feedKey === "week") {
        readoutEl.textContent = `${formatUtcDateTime(start)} → ${formatShortUtc(end)}`;
      } else {
        readoutEl.textContent = `${formatShortUtc(start)}–${formatShortUtc(end)} UTC`;
      }
    } else {
      modeBtn.textContent = t("timeline_cumulative");
      if (state.currentStep >= state.totalSteps) {
        readoutEl.textContent = t("timeline_full", { period: periodSub });
      } else {
        readoutEl.textContent = t("timeline_until", {
          time: formatUtcDateTime(end)
        });
      }
    }
  }

  function syncSliderAttributes() {
    if (!slider) return;
    slider.min = "1";
    slider.max = String(state.totalSteps);
    slider.step = "1";
    slider.value = String(state.currentStep);
    renderReadout();
  }

  function setStep(step) {
    state.currentStep = Math.max(1, Math.min(state.totalSteps, step));
    if (slider) slider.value = String(state.currentStep);
    renderReadout();
    recomputeFilteredFeatures();
  }

  function stopAnim() {
    if (playTimer !== null) {
      window.clearInterval(playTimer);
      playTimer = null;
    }
    state.isPlaying = false;
    if (playBtn) {
      playBtn.innerHTML = PLAY_ICON;
      playBtn.setAttribute("aria-label", t("timeline_play"));
    }
  }

  function startAnim() {
    stopAnim();
    state.isPlaying = true;
    if (playBtn) {
      playBtn.innerHTML = PAUSE_ICON;
      playBtn.setAttribute("aria-label", t("timeline_pause"));
    }
    if (state.currentStep >= state.totalSteps) {
      setStep(1);
    }
    playTimer = window.setInterval(() => {
      const next =
        state.currentStep >= state.totalSteps ? 1 : state.currentStep + 1;
      setStep(next);
    }, 750);
  }

  slider?.addEventListener("input", (e) => {
    if (state.isPlaying) stopAnim();
    setStep(Number(e.target.value));
  });

  playBtn?.addEventListener("click", () => {
    if (state.isPlaying) stopAnim();
    else startAnim();
  });

  modeBtn?.addEventListener("click", () => {
    state.timelineMode =
      state.timelineMode === "cumulative" ? "window" : "cumulative";
    renderReadout();
    recomputeFilteredFeatures();
  });

  subscribe("feed:loaded", () => {
    stopAnim();
    syncSliderAttributes();
  });

  subscribe("lang:changed", () => {
    renderReadout();
    if (playBtn) {
      playBtn.setAttribute(
        "aria-label",
        state.isPlaying ? t("timeline_pause") : t("timeline_play")
      );
    }
  });

  syncSliderAttributes();

  return { stopAnim };
}
