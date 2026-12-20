/**
 * Centralized 8-language i18n controller natively synchronized with portfolio/js/app.js:
 * - Scopes DOM attributes to `[data-eq-i18n*]` so it never collides with portfolio `[data-i18n]`
 * - Listens directly to `site-language-change` dispatched by portfolio/js/app.js
 * - Shares `localStorage['site-language']` across pages
 */

import { emit, state, subscribe } from "../state.js";
import { LOCALE_MAP, SUPPORTED_LANGS, UI_TRANSLATIONS } from "./translations-ui.js";

const STORAGE_KEY = "site-language";

function resolveInitialLang() {
  const docLang = (document.documentElement.lang || "").slice(0, 2).toLowerCase();
  if (docLang && SUPPORTED_LANGS.includes(docLang)) return docLang;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  const nav = (navigator.language || "pt").toLowerCase().split("-")[0];
  return SUPPORTED_LANGS.includes(nav) ? nav : "pt";
}

export function getLang() {
  return SUPPORTED_LANGS.includes(state.lang) ? state.lang : "pt";
}

export function getLocale() {
  return LOCALE_MAP[getLang()] || "pt-PT";
}

export function t(key, vars = null) {
  const lang = getLang();
  const dict = UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.pt;
  let str = dict[key] ?? UI_TRANSLATIONS.en[key] ?? UI_TRANSLATIONS.pt[key] ?? key;
  if (vars && typeof vars === "object") {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v ?? ""));
    }
  }
  return str;
}

export function pickLocalized(obj, fallback = "") {
  if (!obj || typeof obj !== "object") return fallback;
  const lang = getLang();
  return obj[lang] || obj.en || obj.pt || fallback;
}

export function applyStaticI18n() {
  const lang = getLang();

  document.querySelectorAll("[data-eq-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.eqI18n);
  });
  document.querySelectorAll("[data-eq-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.eqI18nAria));
  });
  document.querySelectorAll("[data-eq-i18n-title]").forEach((el) => {
    el.setAttribute("title", t(el.dataset.eqI18nTitle));
  });
  document.querySelectorAll("[data-eq-i18n-placeholder]").forEach((el) => {
    el.setAttribute("placeholder", t(el.dataset.eqI18nPlaceholder));
  });

  const sel = document.getElementById("lang-select");
  if (sel && sel.value !== lang) sel.value = lang;
}

export function setLanguage(nextLang, { persist = false } = {}) {
  const lang = SUPPORTED_LANGS.includes(nextLang) ? nextLang : "pt";
  const changed = state.lang !== lang;
  state.lang = lang;

  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
  }

  applyStaticI18n();
  if (changed) emit("lang:changed", lang);
}

export function initI18nController(selectEl) {
  state.lang = resolveInitialLang();
  applyStaticI18n();

  selectEl?.addEventListener("change", (e) => {
    const next = e.target.value;
    if (window.siteI18n && typeof window.siteI18n.applyLanguage === "function") {
      window.siteI18n.applyLanguage(next);
    } else {
      setLanguage(next, { persist: true });
    }
  });

  // Direct same-page synchronization from portfolio/js/app.js
  window.addEventListener("site-language-change", (ev) => {
    const next = ev.detail?.lang;
    if (next && SUPPORTED_LANGS.includes(next)) {
      setLanguage(next, { persist: false });
    }
  });

  // Cross-tab localStorage synchronization
  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY && ev.newValue && SUPPORTED_LANGS.includes(ev.newValue)) {
      setLanguage(ev.newValue, { persist: false });
    }
  });

  return { setLanguage, getLang, getLocale, t };
}

export { subscribe };
