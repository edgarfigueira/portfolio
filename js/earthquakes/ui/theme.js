/**
 * Light / Dark UI theme controller natively synchronized with portfolio/js/app.js:
 * - Reads `document.documentElement.dataset.theme` and observes live mutations from `#themeToggle`
 * - Emits `theme:changed` so cartographic legends and default Gray Canvas basemap adapt seamlessly
 */

import { t } from "../i18n/index.js";
import { emit, state, subscribe } from "../state.js";

const STORAGE_KEY = "site-theme";

const MOON_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const SUN_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;

export function initThemeController(toggleBtn) {
  const root = document.documentElement;

  function detectInitialTheme() {
    if (root.dataset.theme === "dark" || root.dataset.theme === "light") {
      return root.dataset.theme;
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch {
      /* ignore */
    }
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function syncButtonLabels(theme) {
    if (!toggleBtn) return;
    const isDark = theme === "dark";
    const label = isDark ? t("theme_to_light") : t("theme_to_dark");
    toggleBtn.innerHTML = isDark ? SUN_ICON : MOON_ICON;
    toggleBtn.setAttribute("aria-label", label);
    toggleBtn.setAttribute("title", label);
    toggleBtn.setAttribute("aria-pressed", String(isDark));
  }

  function applyTheme(theme, { persist = false } = {}) {
    const next = theme === "dark" ? "dark" : "light";
    if (state.uiTheme === next && root.dataset.theme === next) {
      syncButtonLabels(next);
      return;
    }
    state.uiTheme = next;
    if (root.dataset.theme !== next) {
      root.dataset.theme = next;
    }
    syncButtonLabels(next);

    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
    }

    emit("theme:changed", next);
  }

  toggleBtn?.addEventListener("click", () => {
    applyTheme(state.uiTheme === "dark" ? "light" : "dark", { persist: true });
  });

  // Live same-page observation when user clicks portfolio `#themeToggle`
  if (typeof MutationObserver === "function") {
    const mo = new MutationObserver(() => {
      const current = root.dataset.theme === "dark" ? "dark" : "light";
      if (current !== state.uiTheme) {
        applyTheme(current, { persist: false });
      }
    });
    mo.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  }

  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY && (ev.newValue === "dark" || ev.newValue === "light")) {
      applyTheme(ev.newValue, { persist: false });
    }
  });

  subscribe("lang:changed", () => syncButtonLabels(state.uiTheme));

  const init = detectInitialTheme();
  state.uiTheme = init;
  syncButtonLabels(init);
  emit("theme:changed", init);

  return { applyTheme };
}
