/**
 * Interactive Guided Walkthrough ("Follow Tutorial") localized across all 8 languages.
 */

import { subscribe, t } from "../i18n/index.js";
import { state } from "../state.js";

const STORAGE_KEY_PREFIX = "earthquakes-tutorial-done-v2";

export function initTutorial({ sheetController }) {
  const root = document.getElementById("tutorial-root");
  const spotlight = document.getElementById("tutorial-spotlight");
  const card = document.getElementById("tutorial-card");
  const stepBadge = document.getElementById("tutorial-step-badge");
  const titleEl = document.getElementById("tutorial-title");
  const bodyEl = document.getElementById("tutorial-desc");
  const dotsEl = document.getElementById("tutorial-dots");
  const prevBtn = document.getElementById("tutorial-prev-btn");
  const nextBtn = document.getElementById("tutorial-next-btn");
  const skipBtn = document.getElementById("tutorial-skip-btn");

  let activeIndex = -1;

  function getSteps() {
    const isHist = state.appMode === "historical";
    return [
      {
        titleKey: "tut_1_title",
        bodyKey: "tut_1_body",
        selector: "#lang-select",
        prepare: () => {
          if (window.innerWidth < 1024) sheetController.close();
        }
      },
      {
        titleKey: isHist ? "tut_hist_2_title" : "tut_2_title",
        bodyKey: isHist ? "tut_hist_2_body" : "tut_2_body",
        selector: isHist ? "#hist-preset-group" : "#period-group",
        prepare: () => {
          sheetController.setActiveTab("filters");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        titleKey: "tut_3_title",
        bodyKey: "tut_3_body",
        selector: "#basemap-grid",
        prepare: () => {
          sheetController.setActiveTab("layers");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        titleKey: "tut_4_title",
        bodyKey: "tut_4_body",
        selector: "#open-methodology-btn",
        prepare: () => {
          sheetController.setActiveTab("legend");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        titleKey: isHist ? "tut_hist_5_title" : "tut_5_title",
        bodyKey: isHist ? "tut_hist_5_body" : "tut_5_body",
        selector: ".timeline-dock",
        prepare: () => {
          sheetController.setActiveTab("layers");
          sheetController.open(window.innerWidth < 768 ? "half" : "full");
        }
      },
      {
        titleKey: isHist ? "tut_hist_6_title" : "tut_6_title",
        bodyKey: isHist ? "tut_hist_6_body" : "tut_6_body",
        selector: isHist ? ".mode-switcher" : ".map-tools",
        prepare: () => {
          if (window.innerWidth < 768) sheetController.close();
        }
      },
      {
        titleKey: "tut_7_title",
        bodyKey: "tut_7_body",
        selector: null,
        prepare: () => {
          if (window.innerWidth < 768) sheetController.close();
        }
      },
      {
        titleKey: "tut_8_title",
        bodyKey: "tut_8_body",
        selector: "#cross-section-btn",
        prepare: () => {
          if (window.innerWidth < 768) sheetController.close();
        }
      }
    ];
  }

  function storageKey(mode = state.appMode) {
    return `${STORAGE_KEY_PREFIX}-${mode === "historical" ? "historical" : "live"}`;
  }

  function markCompleted() {
    try {
      window.localStorage.setItem(storageKey(), "1");
    } catch {
      /* ignore */
    }
  }

  function hasCompletedBefore(mode = state.appMode) {
    try {
      return window.localStorage.getItem(storageKey(mode)) === "1";
    } catch {
      return false;
    }
  }

  function isEmbeddedMode() {
    return true;
  }

  function positionSpotlightAndCard(selector) {
    if (!spotlight || !card) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let target = selector ? document.querySelector(selector) : null;

    if (selector === "#lang-select" && (!target || target.offsetParent === null)) {
      target = document.getElementById("languageSelect") || document.querySelector(".masthead");
    }

    if (target) {
      target.scrollIntoView({ behavior: "instant", block: "nearest" });
    }

    const rect = target ? target.getBoundingClientRect() : null;
    const validRect =
      rect &&
      rect.width > 4 &&
      rect.height > 4 &&
      rect.bottom > 0 &&
      rect.top < vh &&
      rect.right > 0 &&
      rect.left < vw;

    const pad = 6;
    if (validRect) {
      spotlight.hidden = false;
      spotlight.style.left = `${Math.max(4, rect.left - pad)}px`;
      spotlight.style.top = `${Math.max(4, rect.top - pad)}px`;
      spotlight.style.width = `${Math.min(vw - 8, rect.width + pad * 2)}px`;
      spotlight.style.height = `${Math.min(vh - 8, rect.height + pad * 2)}px`;
    } else {
      spotlight.hidden = true;
    }

    card.style.left = "0px";
    card.style.top = "0px";
    const cardRect = card.getBoundingClientRect();
    const cw = cardRect.width || Math.min(340, vw - 24);
    const ch = cardRect.height || 210;
    const margin = 14;

    let left = Math.round((vw - cw) / 2);
    let top = Math.round((vh - ch) / 2);

    if (validRect) {
      if (vw < 768) {
        if (rect.top > vh * 0.45) {
          top = Math.max(margin + 60, rect.top - ch - 14);
        } else {
          top = Math.min(vh - ch - margin, rect.bottom + 14);
        }
        left = Math.round((vw - cw) / 2);
      } else {
        if (rect.left > cw + margin * 2 + 12) {
          left = rect.left - cw - 16;
          top = rect.top;
        } else if (vw - rect.right > cw + margin * 2 + 12) {
          left = rect.right + 16;
          top = rect.top;
        } else if (rect.top > ch + margin * 2 + 12) {
          left = rect.left + (rect.width - cw) / 2;
          top = rect.top - ch - 16;
        } else {
          left = rect.left + (rect.width - cw) / 2;
          top = rect.bottom + 16;
        }
      }
    }

    left = Math.max(margin, Math.min(vw - cw - margin, Math.round(left)));
    top = Math.max(margin, Math.min(vh - ch - margin, Math.round(top)));

    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function renderStep(idx) {
    const steps = getSteps();
    activeIndex = idx;
    const step = steps[idx];
    if (!step) return;

    step.prepare?.();

    stepBadge.textContent = t("tut_step_badge", {
      current: idx + 1,
      total: steps.length
    });
    titleEl.textContent = t(step.titleKey);
    bodyEl.textContent = t(step.bodyKey);

    prevBtn.textContent = t("tut_prev");
    prevBtn.disabled = idx === 0;
    nextBtn.textContent =
      idx === steps.length - 1 ? t("tut_finish") : t("tut_next");
    if (skipBtn) skipBtn.textContent = t("tut_skip");

    dotsEl.innerHTML = "";
    for (let i = 0; i < steps.length; i++) {
      const dot = document.createElement("span");
      dot.className = `tutorial-dot${i === idx ? " is-active" : ""}`;
      dotsEl.appendChild(dot);
    }

    window.requestAnimationFrame(() => {
      positionSpotlightAndCard(step.selector);
      window.setTimeout(() => {
        if (activeIndex === idx) positionSpotlightAndCard(step.selector);
      }, 280);
    });
  }

  function start() {
    if (!root) return;
    root.hidden = false;
    root.classList.add("is-active");
    root.setAttribute("aria-hidden", "false");
    renderStep(0);
  }

  function maybeAutoStart(mode = state.appMode) {
    if (activeIndex >= 0 || hasCompletedBefore(mode)) return;
    window.setTimeout(() => {
      if (activeIndex < 0 && !hasCompletedBefore(mode)) {
        start();
      }
    }, 450);
  }

  function close({ persist = true } = {}) {
    if (!root) return;
    if (document.activeElement && root.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    activeIndex = -1;
    root.classList.remove("is-active");
    root.setAttribute("aria-hidden", "true");
    root.hidden = true;
    if (persist) markCompleted();
  }

  function isOpen() {
    return activeIndex >= 0;
  }

  prevBtn?.addEventListener("click", () => {
    if (activeIndex > 0) renderStep(activeIndex - 1);
  });

  nextBtn?.addEventListener("click", () => {
    const steps = getSteps();
    if (activeIndex < steps.length - 1) {
      renderStep(activeIndex + 1);
    } else {
      close({ persist: true });
    }
  });

  skipBtn?.addEventListener("click", () => close({ persist: true }));

  window.addEventListener("resize", () => {
    if (activeIndex >= 0) {
      const steps = getSteps();
      positionSpotlightAndCard(steps[activeIndex]?.selector);
    }
  });

  subscribe("lang:changed", () => {
    if (activeIndex >= 0) renderStep(activeIndex);
  });

  return { start, maybeAutoStart, close, isOpen };
}
