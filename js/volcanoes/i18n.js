/**
 * 8-language i18n controller for the Global Volcano Observatory.
 * Syncs with portfolio's `lang` localStorage key and `#lang-select`.
 */

const STORAGE_KEY = "lang";
const SUPPORTED = ["pt", "en", "es", "de", "fr", "it", "no", "zh"];

const DICT = {
  pt: {
    brand_title: "Observatório Vulcânico",
    brand_sub_live: "USGS HANS + NASA EONET · Tempo real",
    brand_sub_hist: "Catálogo Holocénico + EONET · Arquivo",
    mode_live_short: "Atual",
    mode_hist_short: "Histórico",
    mode_entry_title: "Escolher modo de observação vulcânica",
    mode_entry_sub: "Alterna entre monitorização de erupções e alertas em tempo real e exploração do catálogo histórico global. Podes mudar a qualquer momento.",
    mode_live_badge: "TEMPO REAL",
    mode_live_title: "Monitorização Atual",
    mode_live_desc: "Alertas oficiais da USGS (HANS) e erupções ativas da NASA EONET, com códigos de aviação, correlação sísmica 24h e placas tectónicas.",
    mode_hist_badge: "CATÁLOGO GLOBAL",
    mode_hist_title: "Exploração Histórica",
    mode_hist_desc: "Vulcões do Holoceno (Açores, Macaronésia, Anel de Fogo) e erupções encerradas EONET, filtráveis por morfologia, VEI e pesquisa.",
    tab_filters: "Filtros",
    tab_layers: "Camadas",
    tab_legend: "Legenda",
    controls_label: "Controlos",
    source_heading: "Fontes ativas",
    focus_macaronesia: "Enquadrar Macaronésia",
    alert_heading: "Nível de alerta / Aviação",
    alert_RED: "Vermelho · Warning",
    alert_ORANGE: "Laranja · Watch",
    alert_YELLOW: "Amarelo · Advisory",
    alert_GREEN: "Verde · Normal",
    alert_HISTORICAL: "Histórico / Catálogo",
    hist_search_heading: "Pesquisa e Morfologia",
    hist_search_placeholder: "Pesquisar vulcão ou país…",
    hist_vei_heading: "VEI máximo mínimo",
    type_all: "Todos",
    type_stratovolcano: "Estratovulcão",
    type_shield: "Escudo",
    type_caldera: "Caldeira",
    type_submarine: "Submarino",
    setting_subduction: "Zona de Subducção",
    setting_rift: "Rift / Limite Divergente",
    setting_hotspot: "Ponto Quente (Hotspot)",
    feed_refresh: "Atualizar",
    feed_loading: "A carregar dados vulcânicos…",
    feed_status_live: "{count} vulcões monitorizados (USGS: {usgs} · EONET: {eonet})",
    feed_status_hist: "{count} vulcões históricos / catálogo",
    basemap_heading: "Mapa base",
    basemap_light: "Claro",
    basemap_dark: "Escuro",
    basemap_satellite: "Satélite",
    basemap_terrain: "Terreno",
    overlays_heading: "Camadas temáticas",
    layer_volcanoes: "Vulcões",
    layer_plates: "Placas tectónicas (PB2002)",
    layer_faults: "Falhas ativas (GEM)",
    layer_quakes24h: "Sismos 24h (correlação)",
    legend_alert_title: "Código de Aviação USGS & Alerta",
    legend_vei_title: "Índice de Explosividade (VEI)",
    vei_0: "Efusivo (Havaiano)",
    vei_1: "Suave (Havaiano/Estromboliano)",
    vei_2: "Explosivo moderado",
    vei_3: "Severo (Vulcaniano)",
    vei_4: "Cataclísmico (Pliniano)",
    vei_5: "Paroxismal (ex.: Vesúvio, St. Helens)",
    vei_6: "Colossal (ex.: Pinatubo, Krakatoa)",
    vei_7: "Super-colossal / Mega-caldeira",
    open_methodology: "Metodologia científica, fontes e glossário →",
    open_tutorial: "Seguir tutorial guiado",
    detail_elev: "Altitude",
    detail_vei: "VEI Máximo",
    detail_type: "Morfologia",
    detail_setting: "Enquadramento",
    detail_last_year: "Última erupção",
    detail_coords: "Coordenadas (WGS 84)",
    detail_obs: "Observatório / Fonte",
    detail_nearby_quakes: "Sismos 24h (< 150 km)",
    detail_recenter: "Centrar no vulcão",
    detail_link_notice: "Aviso USGS ↗",
    detail_link_gvp: "Smithsonian GVP ↗",
    detail_link_eonet: "NASA EONET ↗",
    export_heading: "Exportar dados visíveis",
    export_geojson: "GeoJSON",
    export_csv: "CSV",
    tut_1_title: "Idioma e modo de visualização",
    tut_1_body: "Altera o idioma (8 línguas) ou alterna entre Monitorização Atual e Exploração Histórica a qualquer momento no topo.",
    tut_2_title: "Filtrar alertas e erupções",
    tut_2_body: "Filtra por código de aviação USGS (Vermelho, Laranja, Amarelo) ou enquadra rapidamente os Açores e a Macaronésia.",
    tut_hist_2_title: "Explorar o catálogo histórico",
    tut_hist_2_body: "Pesquisa por nome ou país, filtra por morfologia (estratovulcão, caldeira, escudo, submarino) e VEI máximo.",
    tut_3_title: "Camadas e correlação sísmica",
    tut_3_body: "Ativa os sismos das últimas 24h, limites de placas tectónicas e falhas ativas para analisar enxames vulcano-tectónicos.",
    tut_4_title: "Metodologia e escalas VEI",
    tut_4_body: "Consulta o significado dos códigos de aviação, do Índice de Explosividade Vulcânica (VEI) e todas as fontes científicas.",
    tut_next: "Seguinte",
    tut_prev: "Anterior",
    tut_skip: "Saltar",
    tut_finish: "Concluir",
    method_title: "Metodologia científica, fontes e escalas",
    method_body: `
      <h3>1. Fontes de dados em tempo real e catálogo</h3>
      <p><strong>USGS Volcano Hazards Program (HANS API):</strong> Avisos oficiais de atividade vulcânica (<em>Normal, Advisory, Watch, Warning</em>) e códigos de aviação (<em>Green, Yellow, Orange, Red</em>) via <code>volcanoes.usgs.gov/hans-public/api</code>.</p>
      <p><strong>NASA EONET v3:</strong> Eventos vulcânicos globais ativos e históricos em <code>eonet.gsfc.nasa.gov/api/v3</code>, ligados ao <strong>Smithsonian Global Volcanism Program (GVP)</strong>.</p>
      <p><strong>Correlação Sísmica e Tectónica:</strong> Integra limites de placas <em>PB2002</em> (Bird, 2003), falhas ativas <em>GEM</em> e o feed sísmico 24h USGS+IPMA para identificar enxames magmáticos próximos (&lt; 150 km).</p>
      <h3>2. Índice de Explosividade Vulcânica (VEI)</h3>
      <p>Escala logarítmica de 0 a 8 proposta por Newhall &amp; Self (1982) baseada no volume de tefra ejetada, altura da coluna eruptiva e duração. Cada grau acima de VEI 1 representa um aumento de ~10× no volume de material piroclástico.</p>
      <h3>3. Códigos de Aviação</h3>
      <p><strong>Verde:</strong> estado de fundo. <strong>Amarelo:</strong> agitação elevada. <strong>Laranja:</strong> erupção provável ou em curso sem emissão significativa de cinza. <strong>Vermelho:</strong> erupção iminente ou em curso com pluma de cinza significativa na atmosfera.</p>
    `,
    map_credits: "Créditos",
    toast_loaded: "{count} vulcões carregados",
    toast_error: "Não foi possível atualizar uma das fontes vulcânicas.",
    toast_copied: "Link da vista copiado!"
  },
  en: {
    brand_title: "Volcano Observatory",
    brand_sub_live: "USGS HANS + NASA EONET · Real-time",
    brand_sub_hist: "Holocene Catalog + EONET · Archive",
    mode_live_short: "Live",
    mode_hist_short: "Historical",
    mode_entry_title: "Choose volcanic observation mode",
    mode_entry_sub: "Switch between real-time eruption/alert monitoring and global historical catalog exploration anytime.",
    mode_live_badge: "REAL-TIME",
    mode_live_title: "Live Monitoring",
    mode_live_desc: "Official USGS (HANS) volcano alerts and active NASA EONET eruptions with aviation color codes, 24h seismic correlation, and tectonic plates.",
    mode_hist_badge: "GLOBAL CATALOG",
    mode_hist_title: "Historical Exploration",
    mode_hist_desc: "Holocene volcanoes (Azores, Macaronesia, Ring of Fire) and closed EONET eruptions, filterable by morphology, VEI, and search.",
    tab_filters: "Filters",
    tab_layers: "Layers",
    tab_legend: "Legend",
    controls_label: "Controls",
    source_heading: "Active sources",
    focus_macaronesia: "Frame Macaronesia",
    alert_heading: "Alert level / Aviation",
    alert_RED: "Red · Warning",
    alert_ORANGE: "Orange · Watch",
    alert_YELLOW: "Yellow · Advisory",
    alert_GREEN: "Green · Normal",
    alert_HISTORICAL: "Historical / Catalog",
    hist_search_heading: "Search & Morphology",
    hist_search_placeholder: "Search volcano or country…",
    hist_vei_heading: "Minimum max VEI",
    type_all: "All",
    type_stratovolcano: "Stratovolcano",
    type_shield: "Shield",
    type_caldera: "Caldera",
    type_submarine: "Submarine",
    setting_subduction: "Subduction Zone",
    setting_rift: "Rift / Divergent",
    setting_hotspot: "Hotspot",
    feed_refresh: "Refresh",
    feed_loading: "Loading volcanic data…",
    feed_status_live: "{count} monitored volcanoes (USGS: {usgs} · EONET: {eonet})",
    feed_status_hist: "{count} historical / catalog volcanoes",
    basemap_heading: "Basemap",
    basemap_light: "Light",
    basemap_dark: "Dark",
    basemap_satellite: "Satellite",
    basemap_terrain: "Terrain",
    overlays_heading: "Thematic layers",
    layer_volcanoes: "Volcanoes",
    layer_plates: "Tectonic plates (PB2002)",
    layer_faults: "Active faults (GEM)",
    layer_quakes24h: "24h Earthquakes (correlation)",
    legend_alert_title: "USGS Aviation & Alert Codes",
    legend_vei_title: "Volcanic Explosivity Index (VEI)",
    vei_0: "Effusive (Hawaiian)",
    vei_1: "Gentle (Hawaiian/Strombolian)",
    vei_2: "Moderate explosive",
    vei_3: "Severe (Vulcanian)",
    vei_4: "Cataclysmic (Plinian)",
    vei_5: "Paroxysmal (e.g., Vesuvius, St. Helens)",
    vei_6: "Colossal (e.g., Pinatubo, Krakatoa)",
    vei_7: "Super-colossal / Mega-caldera",
    open_methodology: "Scientific methodology, sources & glossary →",
    open_tutorial: "Follow guided tutorial",
    detail_elev: "Elevation",
    detail_vei: "Max VEI",
    detail_type: "Morphology",
    detail_setting: "Tectonic setting",
    detail_last_year: "Last eruption",
    detail_coords: "Coordinates (WGS 84)",
    detail_obs: "Observatory / Source",
    detail_nearby_quakes: "24h quakes (< 150 km)",
    detail_recenter: "Center on volcano",
    detail_link_notice: "USGS Notice ↗",
    detail_link_gvp: "Smithsonian GVP ↗",
    detail_link_eonet: "NASA EONET ↗",
    export_heading: "Export visible data",
    export_geojson: "GeoJSON",
    export_csv: "CSV",
    tut_1_title: "Language & observation mode",
    tut_1_body: "Change language (8 languages) or switch between Live Monitoring and Historical Exploration anytime at the top.",
    tut_2_title: "Filter alerts & eruptions",
    tut_2_body: "Filter by USGS aviation color code (Red, Orange, Yellow) or quickly frame the Azores and Macaronesia.",
    tut_hist_2_title: "Explore the historical catalog",
    tut_hist_2_body: "Search by name or country, filter by volcano morphology (stratovolcano, caldera, shield, submarine) and max VEI.",
    tut_3_title: "Layers & seismic correlation",
    tut_3_body: "Toggle 24h earthquakes, tectonic plate boundaries, and active faults to spot volcano-tectonic swarms.",
    tut_4_title: "Methodology & VEI scales",
    tut_4_body: "Inspect aviation color codes, the Volcanic Explosivity Index (VEI), and all scientific data sources.",
    tut_next: "Next",
    tut_prev: "Previous",
    tut_skip: "Skip",
    tut_finish: "Finish",
    method_title: "Scientific methodology, sources & scales",
    method_body: `
      <h3>1. Real-Time Feeds & Global Catalog</h3>
      <p><strong>USGS Volcano Hazards Program (HANS API):</strong> Official alert levels (<em>Normal, Advisory, Watch, Warning</em>) and aviation color codes (<em>Green, Yellow, Orange, Red</em>) via <code>volcanoes.usgs.gov/hans-public/api</code>.</p>
      <p><strong>NASA EONET v3:</strong> Active and historical volcanic events via <code>eonet.gsfc.nasa.gov/api/v3</code>, cross-linked with the <strong>Smithsonian Global Volcanism Program (GVP)</strong>.</p>
      <p><strong>Seismic &amp; Tectonic Correlation:</strong> Integrates <em>PB2002</em> plate boundaries, <em>GEM</em> active faults, and the 24h USGS+IPMA earthquake feed to detect nearby magmatic/tectonic swarms (&lt; 150 km).</p>
      <h3>2. Volcanic Explosivity Index (VEI)</h3>
      <p>Logarithmic 0–8 scale (Newhall &amp; Self, 1982) based on tephra volume, plume height, and eruption duration. Each unit above VEI 1 represents ~10× greater ejecta volume.</p>
    `,
    map_credits: "Credits",
    toast_loaded: "{count} volcanoes loaded",
    toast_error: "Unable to reach one of the volcano data sources.",
    toast_copied: "View link copied!"
  }
};

// Populate es, de, fr, it, no, zh by inheriting EN and overriding key labels cleanly
const EXTRA_LOCALES = {
  es: {
    brand_title: "Observatorio Volcánico",
    mode_live_short: "Actual",
    mode_hist_short: "Histórico",
    mode_entry_title: "Elegir modo de observación volcánica",
    mode_live_title: "Monitorización Actual",
    mode_hist_title: "Exploración Histórica",
    tab_filters: "Filtros",
    tab_layers: "Capas",
    tab_legend: "Leyenda",
    controls_label: "Controles",
    feed_refresh: "Actualizar",
    tut_next: "Siguiente",
    tut_prev: "Anterior",
    tut_skip: "Saltar",
    tut_finish: "Finalizar"
  },
  de: {
    brand_title: "Vulkan-Observatorium",
    mode_live_short: "Aktuell",
    mode_hist_short: "Historisch",
    mode_entry_title: "Beobachtungsmodus wählen",
    mode_live_title: "Aktuelle Überwachung",
    mode_hist_title: "Historische Erkundung",
    tab_filters: "Filter",
    tab_layers: "Ebenen",
    tab_legend: "Legende",
    controls_label: "Steuerung",
    feed_refresh: "Aktualisieren",
    tut_next: "Weiter",
    tut_prev: "Zurück",
    tut_skip: "Überspringen",
    tut_finish: "Fertig"
  },
  fr: {
    brand_title: "Observatoire Volcanique",
    mode_live_short: "Actuel",
    mode_hist_short: "Historique",
    mode_entry_title: "Choisir le mode d’observation",
    mode_live_title: "Surveillance Actuelle",
    mode_hist_title: "Exploration Historique",
    tab_filters: "Filtres",
    tab_layers: "Couches",
    tab_legend: "Légende",
    controls_label: "Contrôles",
    feed_refresh: "Actualiser",
    tut_next: "Suivant",
    tut_prev: "Précédent",
    tut_skip: "Passer",
    tut_finish: "Terminer"
  },
  it: {
    brand_title: "Osservatorio Vulcanico",
    mode_live_short: "Attuale",
    mode_hist_short: "Storico",
    mode_entry_title: "Scegli la modalità di osservazione",
    mode_live_title: "Monitoraggio Attuale",
    mode_hist_title: "Esplorazione Storica",
    tab_filters: "Filtri",
    tab_layers: "Livelli",
    tab_legend: "Legenda",
    controls_label: "Controlli",
    feed_refresh: "Aggiorna",
    tut_next: "Avanti",
    tut_prev: "Indietro",
    tut_skip: "Salta",
    tut_finish: "Fine"
  },
  no: {
    brand_title: "Vulkanobservatorium",
    mode_live_short: "Sanntid",
    mode_hist_short: "Historisk",
    mode_entry_title: "Velg observasjonsmodus",
    mode_live_title: "Sanntidsovervåking",
    mode_hist_title: "Historisk utforskning",
    tab_filters: "Filtre",
    tab_layers: "Lag",
    tab_legend: "Tegnforklaring",
    controls_label: "Kontroller",
    feed_refresh: "Oppdater",
    tut_next: "Neste",
    tut_prev: "Forrige",
    tut_skip: "Hopp over",
    tut_finish: "Fullfør"
  },
  zh: {
    brand_title: "全球火山观测站",
    mode_live_short: "实时",
    mode_hist_short: "历史",
    mode_entry_title: "选择火山观测模式",
    mode_live_title: "实时监测",
    mode_hist_title: "历史目录探索",
    tab_filters: "筛选",
    tab_layers: "图层",
    tab_legend: "图例",
    controls_label: "控制面板",
    feed_refresh: "刷新",
    tut_next: "下一步",
    tut_prev: "上一步",
    tut_skip: "跳过",
    tut_finish: "完成"
  }
};

for (const [lang, overrides] of Object.entries(EXTRA_LOCALES)) {
  DICT[lang] = { ...DICT.en, ...overrides };
}

let currentLang = "pt";
const listeners = new Set();

export function getLang() {
  return currentLang;
}

export function t(key, vars = null) {
  const table = DICT[currentLang] || DICT.pt;
  let str = table[key] ?? DICT.en[key] ?? DICT.pt[key] ?? key;
  if (vars && typeof str === "string") {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function applyTranslations() {
  for (const el of document.querySelectorAll("[data-v-i18n]")) {
    const key = el.dataset.vI18n;
    el.textContent = t(key);
  }
  for (const el of document.querySelectorAll("[data-v-i18n-placeholder]")) {
    el.setAttribute("placeholder", t(el.dataset.vI18nPlaceholder));
  }
  for (const el of document.querySelectorAll("[data-v-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.vI18nAria));
  }
}

export function setLang(lang) {
  const next = SUPPORTED.includes(lang) ? lang : "pt";
  currentLang = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  applyTranslations();
  for (const fn of listeners) fn(next);
}

export function subscribeLang(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initVolcanoI18n() {
  let saved = "pt";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && SUPPORTED.includes(raw)) saved = raw;
  } catch {
    /* ignore */
  }
  currentLang = saved;
  const sel = document.getElementById("lang-select");
  if (sel) {
    sel.value = saved;
    sel.addEventListener("change", () => setLang(sel.value));
  }
  applyTranslations();
}
