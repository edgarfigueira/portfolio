/**
 * Full 8-language i18n controller for the Global Volcanic Atlas (volcanoes.html).
 * Natively synchronized with portfolio/js/app.js (`site-language-change` & `localStorage['site-language']`).
 */

const STORAGE_KEY = "site-language";
export const SUPPORTED = ["pt", "es", "en", "de", "fr", "it", "no", "zh"];

const DICT = {
  pt: {
    brand_title: "Atlas Vulcânico Global",
    brand_sub_live: "USGS HANS + NASA EONET · Tempo real",
    brand_sub_hist: "Catálogo Holocénico + EONET · Arquivo",
    mode_live_short: "Atual",
    mode_hist_short: "Histórico",
    mode_entry_title: "Escolher modo de observação vulcânica",
    mode_entry_sub: "Alterna entre monitorização de erupções e alertas em tempo real e exploração do catálogo histórico global. Podes mudar de modo a qualquer momento.",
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
    focus_macaronesia: "Enquadrar Macaronésia",
    alert_heading: "Nível de alerta / Aviação",
    alert_all: "Todos",
    alert_elevated: "Elevados",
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
    feed_status_hist: "{count} vulcões no catálogo histórico",
    basemap_heading: "Mapa base",
    basemap_light: "Claro",
    basemap_dark: "Escuro",
    basemap_ocean: "Oceano",
    basemap_topo: "Relevo",
    basemap_satellite: "Satélite",
    basemap_osm: "OSM",
    overlays_heading: "Camadas temáticas",
    layer_opacity: "Opacidade",
    layer_volcanoes: "Vulcões e alertas",
    layer_volcanoes_meta: "USGS HANS · NASA EONET · GVP",
    layer_plates: "Placas tectónicas",
    layer_plates_meta: "PB2002 (Bird, 2003)",
    layer_faults: "Falhas ativas",
    layer_faults_meta: "GEM Global Active Faults",
    layer_quakes24h: "Sismos (últimas 24h)",
    layer_quakes24h_meta: "USGS + IPMA + EMSC + GeoNet",
    legend_heading: "Simbologia cartográfica",
    legend_alert_title: "Código de Aviação USGS & Alerta",
    legend_vei_title: "Índice de Explosividade (VEI)",
    legend_tectonic_title: "Contexto Tectónico & Sísmico",
    legend_plates: "Limites de placas (PB2002)",
    legend_faults: "Falhas ativas (GEM)",
    legend_quakes: "Sismos 24h (USGS + IPMA + EMSC + GeoNet)",
    legend_ref_title: "Referência espacial e fontes",
    legend_ref_crs: "Projeção Web Mercator (EPSG:3857) · Datum WGS 84",
    legend_ref_body: "Mapa base ativo: {basemap}. Distâncias calculadas geodesicamente (Haversine, R = 6 371 km).",
    vei_0: "Efusivo (Havaiano)",
    vei_1: "Suave (Estromboliano)",
    vei_2: "Explosivo moderado",
    vei_3: "Severo (Vulcaniano)",
    vei_4: "Cataclísmico (Pliniano)",
    vei_5: "Paroxismal (Vesúvio, St. Helens)",
    vei_6: "Colossal (Pinatubo, Krakatoa)",
    vei_7: "Super-colossal / Mega-caldeira",
    btn_equations: "Metodologia & Fontes",
    btn_restart_tutorial: "Tutorial guiado",
    io_heading: "Exportar dados visíveis",
    export_geojson: "GeoJSON",
    export_csv: "CSV",
    detail_elev: "Altitude",
    detail_last_year: "Última erupção",
    detail_coords: "Coordenadas (WGS 84)",
    detail_type: "Morfologia",
    detail_setting: "Enquadramento",
    detail_obs: "Observatório / Fonte",
    detail_nearby_quakes: "Sismos 24h (< 150 km)",
    detail_how_calc: "Como funciona? Ver metodologia, VEI e fontes →",
    detail_recenter: "Centrar no mapa",
    detail_link_notice: "Aviso USGS ↗",
    detail_link_gvp: "Ficha GVP ↗",
    detail_link_eonet: "NASA EONET ↗",
    plume_sim_title: "Dispersão de pluma e cinzas (VEI)",
    plume_sim_start: "Simular pluma",
    plume_sim_stop: "Parar simulação",
    plume_sim_note: "Expansão radial da nuvem-guarda-chuva e dispersão de tefra estimada segundo a escala VEI (Morton–Taylor–Turner / Mastin).",
    plume_badge_height: "Coluna ~{km} km",
    plate_select_placeholder: "Selecionar placa tectónica…",
    fault_filter_catalog: "Catálogo",
    fault_filter_regime: "Regime",
    fault_filter_all: "Todos",
    fault_regime_reverse: "Inversa",
    fault_regime_normal: "Normal",
    fault_regime_strike: "Desligamento",
    fault_regime_oblique: "Oblíqua",
    layer_color_auto: "Auto",
    detail_plate_filter: "Filtrar vulcões nesta placa",
    detail_plate_clear: "Limpar filtro da placa",
    detail_fault_filter: "Filtrar vulcões (< 150 km)",
    detail_fault_clear: "Limpar filtro da falha",
    detail_plate_volcs: "Vulcões nesta placa",
    detail_fault_volcs: "Vulcões próximos (< 150 km)",
    detail_fault_len: "Comprimento",
    detail_plate_area: "Área estimada",
    obs_live_on: "Modo Observatório em Direto ativo (60s)",
    obs_ticker_text: "Em Direto · {count} vulcões · {elevated} em alerta",
    theme_to_dark: "Mudar para modo escuro",
    theme_to_light: "Mudar para modo claro",
    tut_step_badge: "Passo {current} de {total}",
    tut_1_title: "Modo de observação e idioma",
    tut_1_body: "Alterna entre Monitorização Atual (alertas em tempo real) e Exploração Histórica (catálogo do Holoceno) ou muda entre 8 idiomas.",
    tut_2_title: "Filtrar alertas de aviação",
    tut_2_body: "Filtra por código de aviação USGS (Vermelho, Laranja, Amarelo, Verde) com contagens em direto ou enquadra os Açores e a Macaronésia.",
    tut_hist_2_title: "Pesquisar no catálogo histórico",
    tut_hist_2_body: "Pesquisa vulcões por nome ou país e filtra por morfologia (estratovulcão, caldeira, escudo, submarino) e VEI máximo.",
    tut_3_title: "Mapas base e correlação sísmica",
    tut_3_body: "Escolhe entre 6 mapas base (Claro, Escuro, Oceano, Relevo, Satélite, OSM) e ativa os sismos 24h, placas e falhas com controlo de opacidade.",
    tut_4_title: "Simbologia, VEI e exportação",
    tut_4_body: "Consulta a escala logarítmica VEI, a metodologia científica e exporta os vulcões filtrados em GeoJSON ou CSV.",
    tut_next: "Seguinte",
    tut_prev: "Anterior",
    tut_skip: "Saltar",
    tut_finish: "Concluir",
    method_title: "Metodologia científica, dados e escalas",
    method_body: `
      <section class="method-section" data-section="sources">
        <h3>1. Fontes de dados, créditos e referência espacial</h3>
        <p>O mapa usa projeção <strong>Web Mercator (EPSG:3857)</strong> sobre o datum <strong>WGS 84 (EPSG:4326)</strong>. Todas as distâncias de correlação sísmica e área das placas são calculadas <strong>geodesicamente na esfera terrestre</strong> (<code>R = 6 371 km</code>) para eliminar distorções de projeção.</p>
        <ul class="method-list">
          <li><strong><a href="https://volcanoes.usgs.gov/hans-public/api/" target="_blank" rel="noopener noreferrer">USGS Volcano Hazards Program (HANS API)</a>:</strong> Avisos operacionais em tempo real (<em>Normal, Advisory, Watch, Warning</em>) e códigos de cor para a aviação internacional (ICAO: <em>Green, Yellow, Orange, Red</em>).</li>
          <li><strong><a href="https://eonet.gsfc.nasa.gov/docs/v3" target="_blank" rel="noopener noreferrer">NASA EONET v3</a>:</strong> Eventos eruptivos globais ativos (<code>status=open</code>) e históricos (<code>status=closed</code>) curados em articulação com o Smithsonian.</li>
          <li><strong><a href="https://volcano.si.edu/" target="_blank" rel="noopener noreferrer">Smithsonian Global Volcanism Program (GVP)</a> &amp; Redes Regionais (<a href="https://www.ivar.azores.gov.pt/" target="_blank" rel="noopener noreferrer">CIVISA Açores</a> / IGN):</strong> Catálogo de sistemas vulcânicos do Holoceno (últimos 11 700 anos), morfologia, enquadramento geodinâmico e VEI máximo documentado.</li>
          <li><strong>Sismicidade 24h Multi-Agência (USGS + IPMA + EMSC + GeoNet):</strong> Feed agregado com deduplicação espaciotemporal (<code>Δt ≤ 60 s</code>, <code>Δd ≤ 50 km</code>) para deteção de enxames vulcano-tectónicos num raio de <code>150 km</code>.</li>
          <li><strong>Contexto Tectónico:</strong> 17 polígonos das placas litosféricas (<a href="https://github.com/fraxen/tectonicplates" target="_blank" rel="noopener noreferrer">PB2002 / Bird, 2003</a>) e 2 000 falhas ativas (<a href="https://github.com/GEMScienceTools/gem-global-active-faults" target="_blank" rel="noopener noreferrer">GEM Global Active Faults</a>).</li>
        </ul>
      </section>
      <section class="method-section" data-section="vei">
        <h3>2. Índice de Explosividade Vulcânica (VEI) e Simulação de Pluma</h3>
        <div class="formula-card"><div class="formula-title">Escala logarítmica VEI (Newhall &amp; Self, 1982)</div><code class="formula-eq">VEI 0–8 &nbsp;·&nbsp; V(VEI + 1) ≈ 10 × V(VEI) &nbsp;(tefra ≥ 10⁴ m³ em VEI 1)</code><p class="formula-note">Cada grau acima de VEI 1 representa cerca de <strong>10× mais volume</strong> de tefra ejetada, combinando altura da coluna e regime eruptivo.</p></div>
        <div class="formula-card"><div class="formula-title">Altura estimada da coluna e dispersão radial (Morton–Taylor–Turner / Mastin)</div><code class="formula-eq">H(VEI) ≈ 2.0 · VEI⁰·⁷⁵ + 3.0 km &nbsp;&nbsp;|&nbsp;&nbsp; c_onda ≈ 1 100 km/h (VEI ≥ 5)</code><p class="formula-note">Estima a coluna eruptiva, expansão da nuvem-guarda-chuva e onda de pressão atmosférica para erupções paroxismais.</p></div>
      </section>
      <section class="method-section" data-section="aviation">
        <h3>3. Códigos de Cor para Aviação (ICAO / USGS)</h3>
        <ul class="method-list">
          <li><strong>Verde (Normal):</strong> Estado de fundo não eruptivo.</li>
          <li><strong>Amarelo (Advisory):</strong> Agitação sísmica/geotérmica acima do nível de fundo.</li>
          <li><strong>Laranja (Watch):</strong> Agitação escalada ou erupção em curso sem emissão significativa de cinza.</li>
          <li><strong>Vermelho (Warning):</strong> Erupção maior iminente ou em curso com emissão significativa de cinza para a atmosfera.</li>
        </ul>
      </section>
    `,
    map_credits: "© Créditos",
    toast_loaded: "{count} vulcões carregados",
    toast_error: "Não foi possível atualizar uma das fontes vulcânicas.",
    toast_copied: "Link da vista copiado!"
  },
  en: {
    brand_title: "Global Volcanic Atlas",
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
    focus_macaronesia: "Frame Macaronesia",
    alert_heading: "Alert level / Aviation",
    alert_all: "All",
    alert_elevated: "Elevated",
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
    feed_status_hist: "{count} volcanoes in historical catalog",
    basemap_heading: "Basemap",
    basemap_light: "Light",
    basemap_dark: "Dark",
    basemap_ocean: "Ocean",
    basemap_topo: "Topo",
    basemap_satellite: "Satellite",
    basemap_osm: "OSM",
    overlays_heading: "Thematic layers",
    layer_opacity: "Opacity",
    layer_volcanoes: "Volcanoes & alerts",
    layer_volcanoes_meta: "USGS HANS · NASA EONET · GVP",
    layer_plates: "Tectonic plates",
    layer_plates_meta: "PB2002 (Bird, 2003)",
    layer_faults: "Active faults",
    layer_faults_meta: "GEM Global Active Faults",
    layer_quakes24h: "Earthquakes (past 24h)",
    layer_quakes24h_meta: "USGS + IPMA + EMSC + GeoNet",
    legend_heading: "Cartographic symbology",
    legend_alert_title: "USGS Aviation & Alert Codes",
    legend_vei_title: "Volcanic Explosivity Index (VEI)",
    legend_tectonic_title: "Tectonic & Seismic Context",
    legend_plates: "Plate boundaries (PB2002)",
    legend_faults: "Active faults (GEM)",
    legend_quakes: "24h earthquakes (USGS + IPMA + EMSC + GeoNet)",
    legend_ref_title: "Spatial reference & sources",
    legend_ref_crs: "Web Mercator (EPSG:3857) · WGS 84 Datum",
    legend_ref_body: "Active basemap: {basemap}. Distances computed geodesically (Haversine, R = 6,371 km).",
    vei_0: "Effusive (Hawaiian)",
    vei_1: "Gentle (Strombolian)",
    vei_2: "Moderate explosive",
    vei_3: "Severe (Vulcanian)",
    vei_4: "Cataclysmic (Plinian)",
    vei_5: "Paroxysmal (Vesuvius, St. Helens)",
    vei_6: "Colossal (Pinatubo, Krakatoa)",
    vei_7: "Super-colossal / Mega-caldera",
    btn_equations: "Methodology & Sources",
    btn_restart_tutorial: "Guided tutorial",
    io_heading: "Export visible data",
    export_geojson: "GeoJSON",
    export_csv: "CSV",
    detail_elev: "Elevation",
    detail_last_year: "Last eruption",
    detail_coords: "Coordinates (WGS 84)",
    detail_type: "Morphology",
    detail_setting: "Tectonic setting",
    detail_obs: "Observatory / Source",
    detail_nearby_quakes: "24h quakes (< 150 km)",
    detail_how_calc: "How does it work? View methodology, VEI & sources →",
    detail_recenter: "Center on map",
    detail_link_notice: "USGS Notice ↗",
    detail_link_gvp: "GVP Profile ↗",
    detail_link_eonet: "NASA EONET ↗",
    plume_sim_title: "Ash plume & tephra dispersion (VEI)",
    plume_sim_start: "Simulate plume",
    plume_sim_stop: "Stop simulation",
    plume_sim_note: "Radial umbrella-cloud expansion and tephra fallout estimated from VEI (Morton–Taylor–Turner / Mastin scaling).",
    plume_badge_height: "Column ~{km} km",
    plate_select_placeholder: "Select tectonic plate…",
    fault_filter_catalog: "Catalog",
    fault_filter_regime: "Regime",
    fault_filter_all: "All",
    fault_regime_reverse: "Reverse",
    fault_regime_normal: "Normal",
    fault_regime_strike: "Strike-slip",
    fault_regime_oblique: "Oblique",
    layer_color_auto: "Auto",
    detail_plate_filter: "Filter volcanoes on plate",
    detail_plate_clear: "Clear plate filter",
    detail_fault_filter: "Filter volcanoes (< 150 km)",
    detail_fault_clear: "Clear fault filter",
    detail_plate_volcs: "Volcanoes on this plate",
    detail_fault_volcs: "Nearby volcanoes (< 150 km)",
    detail_fault_len: "Length",
    detail_plate_area: "Estimated area",
    obs_live_on: "Live Observatory Mode active (60s)",
    obs_ticker_text: "Live · {count} volcanoes · {elevated} elevated",
    theme_to_dark: "Switch to dark mode",
    theme_to_light: "Switch to light mode",
    tut_step_badge: "Step {current} of {total}",
    tut_1_title: "Observation mode & language",
    tut_1_body: "Switch between Live Monitoring (real-time alerts) and Historical Exploration (Holocene catalog), or change between 8 languages.",
    tut_2_title: "Filter aviation alerts",
    tut_2_body: "Filter by USGS aviation color code (Red, Orange, Yellow, Green) with live counts or frame the Azores & Macaronesia.",
    tut_hist_2_title: "Search the historical catalog",
    tut_hist_2_body: "Search volcanoes by name or country and filter by morphology (stratovolcano, caldera, shield, submarine) and max VEI.",
    tut_3_title: "Basemaps & seismic correlation",
    tut_3_body: "Choose among 6 basemaps (Light, Dark, Ocean, Topo, Satellite, OSM) and toggle 24h earthquakes, plates, and faults with opacity sliders.",
    tut_4_title: "Symbology, VEI & data export",
    tut_4_body: "Inspect the logarithmic VEI scale, scientific methodology, and export visible volcanoes as GeoJSON or CSV.",
    tut_next: "Next",
    tut_prev: "Previous",
    tut_skip: "Skip",
    tut_finish: "Finish",
    method_title: "Scientific methodology, data & scales",
    method_body: `
      <section class="method-section" data-section="sources">
        <h3>1. Data sources, credits &amp; spatial reference</h3>
        <p>The map uses <strong>Web Mercator (EPSG:3857)</strong> over the <strong>WGS 84 (EPSG:4326)</strong> datum. All seismic correlation distances and plate areas are computed <strong>geodesically on the sphere</strong> (<code>R = 6,371 km</code>) to eliminate projection distortion.</p>
        <ul class="method-list">
          <li><strong><a href="https://volcanoes.usgs.gov/hans-public/api/" target="_blank" rel="noopener noreferrer">USGS Volcano Hazards Program (HANS API)</a>:</strong> Real-time operational alert levels (<em>Normal, Advisory, Watch, Warning</em>) and ICAO aviation color codes (<em>Green, Yellow, Orange, Red</em>).</li>
          <li><strong><a href="https://eonet.gsfc.nasa.gov/docs/v3" target="_blank" rel="noopener noreferrer">NASA EONET v3</a>:</strong> Active (<code>status=open</code>) and historical (<code>status=closed</code>) global volcanic events cross-linked to Smithsonian GVP.</li>
          <li><strong><a href="https://volcano.si.edu/" target="_blank" rel="noopener noreferrer">Smithsonian Global Volcanism Program (GVP)</a> &amp; Regional Networks (<a href="https://www.ivar.azores.gov.pt/" target="_blank" rel="noopener noreferrer">CIVISA Azores</a> / IGN):</strong> Holocene volcanic systems (past 11,700 years), edifice morphology, tectonic setting, and maximum documented VEI.</li>
          <li><strong>Multi-Agency 24h Seismicity (USGS + IPMA + EMSC + GeoNet):</strong> Deduplicated feed (<code>Δt ≤ 60 s</code>, <code>Δd ≤ 50 km</code>) to quantify nearby volcano-tectonic swarms within <code>150 km</code>.</li>
          <li><strong>Tectonic Context:</strong> 17 tectonic plate polygons (<a href="https://github.com/fraxen/tectonicplates" target="_blank" rel="noopener noreferrer">PB2002 / Bird, 2003</a>) and 2,000 active faults (<a href="https://github.com/GEMScienceTools/gem-global-active-faults" target="_blank" rel="noopener noreferrer">GEM Global Active Faults</a>).</li>
        </ul>
      </section>
      <section class="method-section" data-section="vei">
        <h3>2. Volcanic Explosivity Index (VEI) &amp; Plume Simulation</h3>
        <div class="formula-card"><div class="formula-title">Logarithmic VEI Scale (Newhall &amp; Self, 1982)</div><code class="formula-eq">VEI 0–8 &nbsp;·&nbsp; V(VEI + 1) ≈ 10 × V(VEI) &nbsp;(tephra ≥ 10⁴ m³ at VEI 1)</code><p class="formula-note">Each step above VEI 1 represents ~<strong>10× greater ejecta volume</strong>, combining plume height and eruption style.</p></div>
        <div class="formula-card"><div class="formula-title">Estimated column height &amp; radial dispersion (Morton–Taylor–Turner / Mastin)</div><code class="formula-eq">H(VEI) ≈ 2.0 · VEI⁰·⁷⁵ + 3.0 km &nbsp;&nbsp;|&nbsp;&nbsp; c_wave ≈ 1,100 km/h (VEI ≥ 5)</code><p class="formula-note">Estimates eruption column height, umbrella-cloud expansion, and atmospheric pressure waves for paroxysmal eruptions.</p></div>
      </section>
      <section class="method-section" data-section="aviation">
        <h3>3. Aviation Color Codes (ICAO / USGS)</h3>
        <ul class="method-list">
          <li><strong>Green (Normal):</strong> Non-eruptive background state.</li>
          <li><strong>Yellow (Advisory):</strong> Elevated unrest above background levels.</li>
          <li><strong>Orange (Watch):</strong> Heightened unrest or eruption underway with minor/no ash emission.</li>
          <li><strong>Red (Warning):</strong> Major eruption imminent or underway with significant atmospheric ash emission.</li>
        </ul>
      </section>
    `,
    map_credits: "© Credits",
    toast_loaded: "{count} volcanoes loaded",
    toast_error: "Unable to update one of the volcanic data sources.",
    toast_copied: "View link copied!"
  }
};

const OVERRIDES = {
  es: {
    brand_title: "Atlas Volcánico Global",
    brand_sub_live: "USGS HANS + NASA EONET · Tiempo real",
    brand_sub_hist: "Catálogo Holoceno + EONET · Archivo",
    mode_live_short: "Actual",
    mode_hist_short: "Histórico",
    mode_entry_title: "Elegir modo de observación volcánica",
    mode_entry_sub: "Alterna entre monitorización de erupciones y alertas en tiempo real y exploración del catálogo histórico global.",
    mode_live_badge: "TIEMPO REAL",
    mode_live_title: "Monitorización Actual",
    mode_live_desc: "Alertas oficiales de USGS (HANS) y erupciones activas de NASA EONET con códigos de aviación, correlación sísmica 24h y placas tectónicas.",
    mode_hist_badge: "CATÁLOGO GLOBAL",
    mode_hist_title: "Exploración Histórica",
    mode_hist_desc: "Volcanes del Holoceno (Azores, Macaronesia, Anillo de Fuego) y erupciones cerradas EONET, filtrables por morfología, VEI y búsqueda.",
    tab_filters: "Filtros",
    tab_layers: "Capas",
    tab_legend: "Leyenda",
    controls_label: "Controles",
    focus_macaronesia: "Encuadrar Macaronesia",
    alert_heading: "Nivel de alerta / Aviación",
    alert_all: "Todos",
    alert_elevated: "Elevados",
    alert_RED: "Rojo · Warning",
    alert_ORANGE: "Naranja · Watch",
    alert_YELLOW: "Amarillo · Advisory",
    alert_GREEN: "Verde · Normal",
    alert_HISTORICAL: "Histórico / Catálogo",
    hist_search_heading: "Búsqueda y Morfología",
    hist_search_placeholder: "Buscar volcán o país…",
    hist_vei_heading: "VEI máximo mínimo",
    type_all: "Todos",
    type_stratovolcano: "Estratovolcán",
    type_shield: "Escudo",
    type_caldera: "Caldera",
    type_submarine: "Submarino",
    setting_subduction: "Zona de Subducción",
    setting_rift: "Rift / Divergente",
    setting_hotspot: "Punto Caliente",
    feed_refresh: "Actualizar",
    feed_loading: "Cargando datos volcánicos…",
    feed_status_live: "{count} volcanes monitorizados (USGS: {usgs} · EONET: {eonet})",
    feed_status_hist: "{count} volcanes en el catálogo histórico",
    basemap_heading: "Mapa base",
    basemap_light: "Claro",
    basemap_dark: "Oscuro",
    basemap_ocean: "Océano",
    basemap_topo: "Relieve",
    basemap_satellite: "Satélite",
    basemap_osm: "OSM",
    overlays_heading: "Capas temáticas",
    layer_opacity: "Opacidad",
    layer_volcanoes: "Volcanes y alertas",
    layer_plates: "Placas tectónicas",
    layer_faults: "Fallas activas",
    layer_quakes24h: "Sismos (últimas 24h)",
    legend_heading: "Simbología cartográfica",
    btn_equations: "Metodología y Fuentes",
    btn_restart_tutorial: "Tutorial guiado",
    io_heading: "Exportar datos visibles",
    detail_elev: "Altitud",
    detail_last_year: "Última erupción",
    detail_coords: "Coordenadas (WGS 84)",
    detail_type: "Morfología",
    detail_setting: "Contexto tectónico",
    detail_nearby_quakes: "Sismos 24h (< 150 km)",
    detail_recenter: "Centrar en el mapa",
    tut_step_badge: "Paso {current} de {total}",
    tut_next: "Siguiente",
    tut_prev: "Anterior",
    tut_skip: "Saltar",
    tut_finish: "Finalizar",
    map_credits: "© Créditos",
    toast_loaded: "{count} volcanes cargados",
    toast_copied: "¡Enlace copiado!"
  },
  de: {
    brand_title: "Globaler Vulkanatlas",
    brand_sub_live: "USGS HANS + NASA EONET · Echtzeit",
    brand_sub_hist: "Holozän-Katalog + EONET · Archiv",
    mode_live_short: "Aktuell",
    mode_hist_short: "Historisch",
    mode_entry_title: "Beobachtungsmodus wählen",
    mode_entry_sub: "Wechsle jederzeit zwischen Echtzeit-Überwachung und historischer Erkundung des globalen Holozän-Katalogs.",
    mode_live_badge: "ECHTZEIT",
    mode_live_title: "Aktuelle Überwachung",
    mode_live_desc: "Offizielle USGS-Warnungen (HANS) und aktive NASA-EONET-Ausbrüche mit Luftfahrt-Farbcodes, 24h-Erdbebenkorrelation und Plattengrenzen.",
    mode_hist_badge: "GLOBALER KATALOG",
    mode_hist_title: "Historische Erkundung",
    mode_hist_desc: "Holozän-Vulkane (Azoren, Makaronesien, Feuerring) und EONET-Archiv, filterbar nach Morphologie, VEI und Suche.",
    tab_filters: "Filter",
    tab_layers: "Ebenen",
    tab_legend: "Legende",
    controls_label: "Steuerung",
    focus_macaronesia: "Makaronesien zeigen",
    alert_heading: "Warnstufe / Luftfahrt",
    alert_all: "Alle",
    alert_elevated: "Erhöht",
    alert_RED: "Rot · Warning",
    alert_ORANGE: "Orange · Watch",
    alert_YELLOW: "Gelb · Advisory",
    alert_GREEN: "Grün · Normal",
    alert_HISTORICAL: "Historisch / Katalog",
    hist_search_heading: "Suche & Morphologie",
    hist_search_placeholder: "Vulkan oder Land suchen…",
    hist_vei_heading: "Mindest-Max-VEI",
    type_all: "Alle",
    type_stratovolcano: "Stratovulkan",
    type_shield: "Schildvulkan",
    type_caldera: "Caldera",
    type_submarine: "Submarin",
    feed_refresh: "Aktualisieren",
    feed_loading: "Vulkandaten werden geladen…",
    basemap_heading: "Basiskarte",
    basemap_light: "Hell",
    basemap_dark: "Dunkel",
    basemap_ocean: "Ozean",
    basemap_topo: "Relief",
    basemap_satellite: "Satellit",
    basemap_osm: "OSM",
    overlays_heading: "Thematische Ebenen",
    layer_opacity: "Deckkraft",
    layer_volcanoes: "Vulkane & Warnungen",
    layer_plates: "Tektonische Platten",
    layer_faults: "Aktive Störungen",
    layer_quakes24h: "Erdbeben (letzte 24h)",
    legend_heading: "Kartographische Symbologie",
    btn_equations: "Methodik & Quellen",
    btn_restart_tutorial: "Tutorial starten",
    io_heading: "Sichtbare Daten exportieren",
    detail_elev: "Höhe",
    detail_last_year: "Letzter Ausbruch",
    detail_recenter: "Auf Karte zentrieren",
    tut_step_badge: "Schritt {current} von {total}",
    tut_next: "Weiter",
    tut_prev: "Zurück",
    tut_skip: "Überspringen",
    tut_finish: "Fertig",
    map_credits: "© Quellen"
  },
  fr: {
    brand_title: "Atlas Volcanique Mondial",
    brand_sub_live: "USGS HANS + NASA EONET · Temps réel",
    brand_sub_hist: "Catalogue Holocène + EONET · Archives",
    mode_live_short: "Actuel",
    mode_hist_short: "Historique",
    mode_entry_title: "Choisir le mode d’observation volcanique",
    mode_entry_sub: "Basculez à tout moment entre la surveillance en temps réel et l’exploration du catalogue historique mondial.",
    mode_live_badge: "TEMPS RÉEL",
    mode_live_title: "Surveillance Actuelle",
    mode_live_desc: "Alertes USGS (HANS) et éruptions actives NASA EONET avec codes aéronautiques, corrélation sismique 24h et plaques tectoniques.",
    mode_hist_badge: "CATALOGUE MONDIAL",
    mode_hist_title: "Exploration Historique",
    mode_hist_desc: "Volcans de l’Holocène (Açores, Macaronésie, Ceinture de Feu) et éruptions EONET, filtrables par morphologie, VEI et recherche.",
    tab_filters: "Filtres",
    tab_layers: "Couches",
    tab_legend: "Légende",
    controls_label: "Contrôles",
    focus_macaronesia: "Cadrer Macaronésie",
    alert_heading: "Niveau d’alerte / Aviation",
    alert_all: "Tous",
    alert_elevated: "Élevés",
    alert_RED: "Rouge · Warning",
    alert_ORANGE: "Orange · Watch",
    alert_YELLOW: "Jaune · Advisory",
    alert_GREEN: "Vert · Normal",
    alert_HISTORICAL: "Historique / Catalogue",
    hist_search_heading: "Recherche & Morphologie",
    hist_search_placeholder: "Rechercher volcan ou pays…",
    type_all: "Tous",
    type_stratovolcano: "Stratovolcan",
    type_shield: "Bouclier",
    type_caldera: "Caldeira",
    type_submarine: "Sous-marin",
    feed_refresh: "Actualiser",
    basemap_heading: "Fond de carte",
    basemap_light: "Clair",
    basemap_dark: "Sombre",
    basemap_ocean: "Océan",
    basemap_topo: "Relief",
    basemap_satellite: "Satellite",
    basemap_osm: "OSM",
    overlays_heading: "Couches thématiques",
    layer_opacity: "Opacité",
    layer_volcanoes: "Volcans & alertes",
    layer_plates: "Plaques tectoniques",
    layer_faults: "Failles actives",
    layer_quakes24h: "Séismes (24h)",
    legend_heading: "Symbologie cartographique",
    btn_equations: "Méthodologie & Sources",
    btn_restart_tutorial: "Tutoriel guidé",
    io_heading: "Exporter les données visibles",
    detail_elev: "Altitude",
    detail_last_year: "Dernière éruption",
    detail_recenter: "Centrer sur la carte",
    tut_step_badge: "Étape {current} sur {total}",
    tut_next: "Suivant",
    tut_prev: "Précédent",
    tut_skip: "Passer",
    tut_finish: "Terminer",
    map_credits: "© Crédits"
  },
  it: {
    brand_title: "Atlante Vulcanico Globale",
    brand_sub_live: "USGS HANS + NASA EONET · Tempo reale",
    brand_sub_hist: "Catalogo Olocene + EONET · Archivio",
    mode_live_short: "Attuale",
    mode_hist_short: "Storico",
    mode_entry_title: "Scegli la modalità di osservazione vulcanica",
    mode_entry_sub: "Passa in qualsiasi momento dal monitoraggio in tempo reale all’esplorazione del catalogo storico globale.",
    mode_live_badge: "TEMPO REALE",
    mode_live_title: "Monitoraggio Attuale",
    mode_hist_badge: "CATALOGO GLOBALE",
    mode_hist_title: "Esplorazione Storica",
    tab_filters: "Filtri",
    tab_layers: "Livelli",
    tab_legend: "Legenda",
    controls_label: "Controlli",
    focus_macaronesia: "Inquadra Macaronesia",
    alert_heading: "Livello di allerta / Aviazione",
    alert_all: "Tutti",
    alert_elevated: "Elevati",
    alert_RED: "Rosso · Warning",
    alert_ORANGE: "Arancione · Watch",
    alert_YELLOW: "Giallo · Advisory",
    alert_GREEN: "Verde · Normal",
    alert_HISTORICAL: "Storico / Catalogo",
    type_all: "Tutti",
    type_stratovolcano: "Stratovulcano",
    type_shield: "Scudo",
    type_caldera: "Caldera",
    type_submarine: "Sottomarino",
    feed_refresh: "Aggiorna",
    basemap_heading: "Mappa di base",
    basemap_light: "Chiaro",
    basemap_dark: "Scuro",
    basemap_ocean: "Oceano",
    basemap_topo: "Rilievo",
    basemap_satellite: "Satellite",
    basemap_osm: "OSM",
    overlays_heading: "Livelli tematici",
    layer_opacity: "Opacità",
    layer_volcanoes: "Vulcani e allerte",
    layer_plates: "Placche tettoniche",
    layer_faults: "Faglie attive",
    layer_quakes24h: "Terremoti (24h)",
    legend_heading: "Simbologia cartografica",
    btn_equations: "Metodologia e Fonti",
    btn_restart_tutorial: "Tutorial guidato",
    io_heading: "Esporta dati visibili",
    detail_elev: "Altitudine",
    detail_last_year: "Ultima eruzione",
    detail_recenter: "Centra sulla mappa",
    tut_step_badge: "Passo {current} di {total}",
    tut_next: "Avanti",
    tut_prev: "Indietro",
    tut_skip: "Salta",
    tut_finish: "Fine",
    map_credits: "© Crediti"
  },
  no: {
    brand_title: "Globalt Vulkanatlas",
    brand_sub_live: "USGS HANS + NASA EONET · Sanntid",
    brand_sub_hist: "Holocen-katalog + EONET · Arkiv",
    mode_live_short: "Sanntid",
    mode_hist_short: "Historisk",
    mode_entry_title: "Velg vulkansk observasjonsmodus",
    mode_entry_sub: "Bytt når som helst mellom sanntidsovervåking og utforskning av den globale holocen-katalogen.",
    mode_live_badge: "SANNTID",
    mode_live_title: "Sanntidsovervåking",
    mode_hist_badge: "GLOBAL KATALOG",
    mode_hist_title: "Historisk utforskning",
    tab_filters: "Filtre",
    tab_layers: "Lag",
    tab_legend: "Tegnforklaring",
    controls_label: "Kontroller",
    focus_macaronesia: "Vis Makaronesia",
    alert_heading: "Varselnivå / Luftfart",
    alert_all: "Alle",
    alert_elevated: "Forhøyet",
    alert_RED: "Rød · Warning",
    alert_ORANGE: "Oransje · Watch",
    alert_YELLOW: "Gul · Advisory",
    alert_GREEN: "Grønn · Normal",
    alert_HISTORICAL: "Historisk / Katalog",
    type_all: "Alle",
    type_stratovolcano: "Stratovulkan",
    type_shield: "Skjoldvulkan",
    type_caldera: "Kaldera",
    type_submarine: "Undersjøisk",
    feed_refresh: "Oppdater",
    basemap_heading: "Bakgrunnskart",
    basemap_light: "Lyst",
    basemap_dark: "Mørkt",
    basemap_ocean: "Hav",
    basemap_topo: "Relieff",
    basemap_satellite: "Satellitt",
    basemap_osm: "OSM",
    overlays_heading: "Tematiske lag",
    layer_opacity: "Synlighet",
    layer_volcanoes: "Vulkaner og varsler",
    layer_plates: "Tektoniske plater",
    layer_faults: "Aktive forkastninger",
    layer_quakes24h: "Jordskjelv (24t)",
    legend_heading: "Kartografisk symbologi",
    btn_equations: "Metodikk og Kilder",
    btn_restart_tutorial: "Veiledning",
    io_heading: "Eksporter synlige data",
    detail_elev: "Høyde",
    detail_last_year: "Siste utbrudd",
    detail_recenter: "Sentrer på kartet",
    tut_step_badge: "Steg {current} av {total}",
    tut_next: "Neste",
    tut_prev: "Forrige",
    tut_skip: "Hopp over",
    tut_finish: "Fullfør",
    map_credits: "© Kilder"
  },
  zh: {
    brand_title: "全球火山构造图集",
    brand_sub_live: "USGS HANS + NASA EONET · 实时",
    brand_sub_hist: "全新世目录 + EONET · 历史档案",
    mode_live_short: "实时",
    mode_hist_short: "历史",
    mode_entry_title: "选择火山观测模式",
    mode_entry_sub: "随时在实时喷发预警监测与全球全新世历史火山目录之间切换。",
    mode_live_badge: "实时监测",
    mode_live_title: "实时监测模式",
    mode_hist_badge: "全球目录",
    mode_hist_title: "历史目录探索",
    tab_filters: "筛选",
    tab_layers: "图层",
    tab_legend: "图例",
    controls_label: "控制面板",
    focus_macaronesia: "定位马卡罗尼西亚",
    alert_heading: "警戒级别 / 航空色标",
    alert_all: "全部",
    alert_elevated: "升高预警",
    alert_RED: "红色 · 警告",
    alert_ORANGE: "橙色 · 观察",
    alert_YELLOW: "黄色 · 咨询",
    alert_GREEN: "绿色 · 正常",
    alert_HISTORICAL: "历史 / 目录",
    hist_search_heading: "检索与火山地貌",
    hist_search_placeholder: "搜索火山或国家…",
    type_all: "全部",
    type_stratovolcano: "层状火山",
    type_shield: "盾状火山",
    type_caldera: "破火山口",
    type_submarine: "海底火山",
    feed_refresh: "刷新",
    basemap_heading: "底图",
    basemap_light: "浅色",
    basemap_dark: "深色",
    basemap_ocean: "海洋",
    basemap_topo: "地形",
    basemap_satellite: "卫星",
    basemap_osm: "OSM",
    overlays_heading: "专题图层",
    layer_opacity: "不透明度",
    layer_volcanoes: "火山与预警",
    layer_plates: "板块边界",
    layer_faults: "活动断层",
    layer_quakes24h: "24小时地震",
    legend_heading: "地图符号说明",
    btn_equations: "科学方法与数据源",
    btn_restart_tutorial: "引导教程",
    io_heading: "导出当前可见数据",
    detail_elev: "海拔",
    detail_last_year: "最近喷发",
    detail_recenter: "在地图居中",
    tut_step_badge: "第 {current} / {total} 步",
    tut_next: "下一步",
    tut_prev: "上一步",
    tut_skip: "跳过",
    tut_finish: "完成",
    map_credits: "© 数据来源"
  }
};

for (const [lang, ov] of Object.entries(OVERRIDES)) {
  DICT[lang] = { ...DICT.en, ...ov };
}

let currentLang = "pt";
const listeners = new Set();

function resolveInitialLang() {
  const docLang = (document.documentElement.lang || "").slice(0, 2).toLowerCase();
  if (docLang && SUPPORTED.includes(docLang)) return docLang;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED.includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  const nav = (navigator.language || "pt").toLowerCase().split("-")[0];
  return SUPPORTED.includes(nav) ? nav : "pt";
}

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
    el.textContent = t(el.dataset.vI18n);
  }
  for (const el of document.querySelectorAll("[data-v-i18n-placeholder]")) {
    el.setAttribute("placeholder", t(el.dataset.vI18nPlaceholder));
  }
  for (const el of document.querySelectorAll("[data-v-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.vI18nAria));
  }
  for (const el of document.querySelectorAll("[data-v-i18n-title]")) {
    el.setAttribute("title", t(el.dataset.vI18nTitle));
  }
  const sel = document.getElementById("lang-select");
  if (sel && sel.value !== currentLang) sel.value = currentLang;
}

export function setLang(nextLang, { persist = false } = {}) {
  const next = SUPPORTED.includes(nextLang) ? nextLang : "pt";
  const changed = currentLang !== next;
  currentLang = next;
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }
  applyTranslations();
  if (changed) {
    for (const fn of listeners) fn(next);
  }
}

export function subscribeLang(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initVolcanoI18n() {
  currentLang = resolveInitialLang();
  applyTranslations();

  const sel = document.getElementById("lang-select");
  sel?.addEventListener("change", (e) => {
    const next = e.target.value;
    if (window.siteI18n && typeof window.siteI18n.applyLanguage === "function") {
      window.siteI18n.applyLanguage(next);
    } else {
      setLang(next, { persist: true });
    }
  });

  // Sync directly with portfolio top-bar #languageSelect (js/app.js)
  window.addEventListener("site-language-change", (ev) => {
    const next = ev.detail?.lang;
    if (next && SUPPORTED.includes(next)) {
      setLang(next, { persist: false });
    }
  });

  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY && ev.newValue && SUPPORTED.includes(ev.newValue)) {
      setLang(ev.newValue, { persist: false });
    }
  });
}
