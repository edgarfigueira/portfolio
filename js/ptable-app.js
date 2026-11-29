/* ==========================================================================
   Periodic Table 3D — 8-Language Application & Mobile/Tablet Controller
   Supported languages: pt, es, en, de, fr, it, no, zh
   Integrates seamlessly with edgarfigueira.github.io/portfolio/
   ========================================================================== */

(function () {
  var SUPPORTED = window.PTABLE_SUPPORTED_LANGS || ['pt', 'es', 'en', 'de', 'fr', 'it', 'no', 'zh'];

  function activeLang() {
    var raw = (document.documentElement.lang || 'pt').slice(0, 2).toLowerCase();
    return SUPPORTED.indexOf(raw) !== -1 ? raw : 'pt';
  }

  function elName(el, lang) {
    return (el.names && el.names[lang]) || el.pt;
  }

  function elDesc(el, lang) {
    return (el.descs && el.descs[lang]) || el.ptDesc;
  }

  var state = {
    lang: activeLang(),
    selectedZ: 4, // Default: Beryllium (Be) — featuring cosmogenic ¹⁰Be!
    selectedIsoIdx: 1, // Default on ¹⁰Be when inspecting Nucleus!
    vizMode: 'atom',
    colorMode: 'category',
    categoryFilter: null,
    searchQuery: '',
    tempK: 298,
    listView: false,
    labVisible: true
  };

  var CAT_VARS = {
    alkali: 'var(--pt-alkali)',
    alkaline: 'var(--pt-alkaline)',
    transition: 'var(--pt-transition)',
    post: 'var(--pt-post)',
    metalloid: 'var(--pt-metalloid)',
    nonmetal: 'var(--pt-nonmetal)',
    halogen: 'var(--pt-halogen)',
    noble: 'var(--pt-noble)',
    lanthanide: 'var(--pt-lanthanide)',
    actinide: 'var(--pt-actinide)'
  };

  var gridEl = document.getElementById('pt-grid');
  var legendEl = document.getElementById('pt-legend');
  var searchEl = document.getElementById('pt-search');
  var colorModeEl = document.getElementById('pt-color-mode');
  var tempSliderEl = document.getElementById('pt-temp-slider');
  var tempReadoutEl = document.getElementById('pt-temp-readout');
  var viewGridBtn = document.getElementById('pt-view-grid');
  var viewListBtn = document.getElementById('pt-view-list');
  var prevBtn = document.getElementById('pt-prev');
  var nextBtn = document.getElementById('pt-next');
  var quickSelectEl = document.getElementById('pt-quick-select');
  var resetBtn = document.getElementById('pt-reset-3d');
  var modesEl = document.getElementById('pt-modes');
  var chkCloud = document.getElementById('pt-chk-cloud');
  var chkSpin = document.getElementById('pt-chk-spin');
  var isotopesEl = document.getElementById('pt-isotopes');
  var propsEl = document.getElementById('pt-props');
  var summaryEl = document.getElementById('pt-summary');
  var fabBtn = document.getElementById('pt-mobile-fab');
  var labAnchor = document.getElementById('pt-lab-anchor');
  var tableAnchor = document.getElementById('pt-table-anchor');

  var engine = new window.Viz3DEngine(document.getElementById('viz-canvas'));

  function getElement(z) {
    for (var i = 0; i < window.ELEMENTS.length; i++) {
      if (window.ELEMENTS[i].z === z) return window.ELEMENTS[i];
    }
    return window.ELEMENTS[0];
  }

  function computePhase(el, tempK) {
    if (el.melt === null && el.boil === null) return 'unknown';
    if (el.boil !== null && tempK >= el.boil) return 'gas';
    if (el.melt !== null && tempK >= el.melt) return 'liquid';
    if (el.melt !== null) return 'solid';
    return 'unknown';
  }

  function heatColor(val, min, max) {
    if (val === null || val === undefined || isNaN(val)) return '#8a8a84';
    var t = Math.max(0, Math.min(1, (val - min) / (max - min)));
    var r, g, b;
    if (t < 0.5) {
      var u = t / 0.5;
      r = Math.round(54 + u * (45 - 54));
      g = Math.round(98 + u * (138 - 98));
      b = Math.round(140 + u * (97 - 140));
    } else {
      var u2 = (t - 0.5) / 0.5;
      r = Math.round(45 + u2 * (194 - 45));
      g = Math.round(138 + u2 * (82 - 138));
      b = Math.round(97 + u2 * (55 - 97));
    }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function getCellColor(el) {
    if (state.colorMode === 'category') return CAT_VARS[el.cat];
    if (state.colorMode === 'eneg') return heatColor(el.eneg, 0.7, 3.98);
    if (state.colorMode === 'radius') return heatColor(el.rad, 31, 348);
    if (state.colorMode === 'ie1') return heatColor(el.ie1, 376, 2372);
    if (state.colorMode === 'melt') return heatColor(el.melt, 14, 3695);
    return CAT_VARS[el.cat];
  }

  function foldAccents(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function matchesFilter(el) {
    if (state.categoryFilter && el.cat !== state.categoryFilter) return false;
    var rawQ = state.searchQuery.trim();
    if (!rawQ) return true;
    var q = foldAccents(rawQ);
    if (String(el.z) === q) return true;
    if ((el.searchBlob || '').indexOf(rawQ) !== -1) return true; // Direct CJK / exact match
    return foldAccents(el.searchBlob || '').indexOf(q) !== -1;
  }

  function syncModuleStrings() {
    state.lang = activeLang();
    var dict = window.PTABLE_I18N[state.lang] || window.PTABLE_I18N.pt;

    document.querySelectorAll('[data-pt-i18n]').forEach(function (node) {
      var key = node.getAttribute('data-pt-i18n');
      if (dict[key]) node.textContent = dict[key];
    });
    searchEl.placeholder = dict.searchPlaceholder;

    renderQuickSelect();
    renderLegend();
    renderTable();
    renderInspector();
    updateFabLabel();
  }

  function renderQuickSelect() {
    quickSelectEl.innerHTML = '';
    window.ELEMENTS.forEach(function (el) {
      var opt = document.createElement('option');
      opt.value = String(el.z);
      var nm = elName(el, state.lang);
      opt.textContent = el.z + ' · ' + el.sym + ' — ' + nm;
      if (el.z === state.selectedZ) opt.selected = true;
      quickSelectEl.appendChild(opt);
    });
  }

  function renderLegend() {
    var dict = window.PTABLE_I18N[state.lang] || window.PTABLE_I18N.pt;
    legendEl.innerHTML = '';

    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'pt-chip' + (state.categoryFilter === null ? ' is-active' : '');
    allBtn.textContent = dict.allCategories;
    allBtn.addEventListener('click', function () {
      state.categoryFilter = null;
      renderLegend();
      updateFiltering();
    });
    legendEl.appendChild(allBtn);

    Object.keys(dict.categories).forEach(function (catKey) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pt-chip' + (state.categoryFilter === catKey ? ' is-active' : '');
      btn.style.setProperty('--chip-color', CAT_VARS[catKey]);
      btn.innerHTML = '<span class="pt-chip-dot"></span><span>' + dict.categories[catKey] + '</span>';
      btn.addEventListener('click', function () {
        state.categoryFilter = state.categoryFilter === catKey ? null : catKey;
        renderLegend();
        updateFiltering();
      });
      legendEl.appendChild(btn);
    });
  }

  function renderTable() {
    var dict = window.PTABLE_I18N[state.lang] || window.PTABLE_I18N.pt;
    gridEl.innerHTML = '';
    gridEl.classList.toggle('is-list-view', state.listView);

    var laMarker = document.createElement('div');
    laMarker.className = 'pt-placeholder';
    laMarker.style.gridRow = '6';
    laMarker.style.gridColumn = '3';
    laMarker.innerText = dict.lanthanideRange;
    gridEl.appendChild(laMarker);

    var acMarker = document.createElement('div');
    acMarker.className = 'pt-placeholder';
    acMarker.style.gridRow = '7';
    acMarker.style.gridColumn = '3';
    acMarker.innerText = dict.actinideRange;
    gridEl.appendChild(acMarker);

    window.ELEMENTS.forEach(function (el) {
      var cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'pt-cell';
      cell.dataset.z = String(el.z);
      cell.style.gridRow = String(el.row);
      cell.style.gridColumn = String(el.col);
      cell.style.setProperty('--el-color', getCellColor(el));

      var phase = computePhase(el, state.tempK);
      var name = elName(el, state.lang);
      cell.title = el.z + ' · ' + name + ' (' + el.sym + ')';

      cell.innerHTML =
        '<div class="pt-cell-top">' +
          '<span class="pt-cell-z pt-mono">' + el.z + '</span>' +
          '<span class="pt-phase pt-phase--' + phase + '"></span>' +
        '</div>' +
        '<div class="pt-cell-sym">' + el.sym + '</div>' +
        '<div class="pt-cell-name">' + name + '</div>';

      if (el.z === state.selectedZ) cell.classList.add('is-selected');
      if (!matchesFilter(el)) cell.classList.add('is-dimmed');

      cell.addEventListener('click', function () {
        selectElement(el.z, true);
      });
      gridEl.appendChild(cell);
    });
  }

  function updateFiltering() {
    var cells = gridEl.querySelectorAll('.pt-cell');
    cells.forEach(function (cell) {
      var el = getElement(Number(cell.dataset.z));
      var match = matchesFilter(el);
      cell.classList.toggle('is-dimmed', !match);
      cell.classList.toggle('is-selected', el.z === state.selectedZ);
      if (state.listView) {
        cell.style.display = match ? '' : 'none';
      } else {
        cell.style.display = '';
      }
    });
  }

  function selectElement(z, fromTableTap) {
    state.selectedZ = z;
    state.selectedIsoIdx = 0;
    quickSelectEl.value = String(z);
    updateFiltering();
    renderInspector();

    if (fromTableTap && window.innerWidth <= 1160) {
      var rect = labAnchor.getBoundingClientRect();
      if (rect.bottom < 120 || rect.top > window.innerHeight - 100) {
        labAnchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  function renderInspector() {
    var el = getElement(state.selectedZ);
    var dict = window.PTABLE_I18N[state.lang] || window.PTABLE_I18N.pt;
    if (state.selectedIsoIdx >= el.iso.length) state.selectedIsoIdx = 0;
    var iso = el.iso[state.selectedIsoIdx] || el.iso[0];
    var name = elName(el, state.lang);
    var phase = computePhase(el, state.tempK);
    var phaseText = {
      solid: dict.phaseSolid,
      liquid: dict.phaseLiquid,
      gas: dict.phaseGas,
      unknown: dict.phaseUnknown
    }[phase];

    var heroTile = document.getElementById('pt-hero-tile');
    heroTile.style.setProperty('--hero-color', CAT_VARS[el.cat]);
    document.getElementById('pt-hero-z').textContent = el.z;
    document.getElementById('pt-hero-sym').textContent = el.sym;
    document.getElementById('pt-hero-name').textContent = name;

    var heroCat = document.getElementById('pt-hero-cat');
    heroCat.textContent = dict.categories[el.cat];
    heroCat.style.setProperty('--hero-color', CAT_VARS[el.cat]);
    document.getElementById('pt-hero-mass').textContent = el.mass + ' u';
    document.getElementById('pt-hero-phase').textContent = '· ' + phaseText + ' (' + state.tempK + ' K)';

    var hudTitle = document.getElementById('pt-hud-title');
    var hudSub = document.getElementById('pt-hud-sub');
    var hudRight = document.getElementById('pt-hud-right');
    if (state.vizMode === 'atom') {
      hudTitle.textContent = dict.hudAtomTitle;
      hudSub.textContent = el.config;
      hudRight.textContent = 'Z=' + el.z + ' · ' + el.vOrb.toUpperCase();
    } else if (state.vizMode === 'nucleus') {
      hudTitle.textContent = dict.hudNucleusTitle;
      var isCluster = (el.z === 4 && iso.a >= 8 && iso.a <= 10) || (el.z === 6 && iso.a >= 12 && iso.a <= 14) || (el.z === 8 && iso.a >= 16 && iso.a <= 18) || (el.z === 3 && iso.a === 11);
      hudSub.textContent = isCluster ? dict.nucleusSubCluster : dict.nucleusSubShell;
      hudRight.textContent = iso.a + el.sym + ' (Z=' + el.z + ', N=' + iso.n + ')';
    } else if (state.vizMode === 'crystal') {
      hudTitle.textContent = dict.hudCrystalTitle;
      hudSub.textContent = dict.crystals[el.cryst];
      hudRight.textContent = el.gap ? ('Eg = ' + el.gap + ' eV') : dict.bands[el.band].split('(')[0].split('（')[0].trim();
    } else {
      hudTitle.textContent = dict.hudSpectrumTitle;
      hudSub.textContent = 'λ: ' + el.spec.join(', ') + ' nm';
      hudRight.textContent = dict.trendLabels.periodCompare + ' ' + el.p;
    }

    // Isotope Selector
    isotopesEl.innerHTML = '<strong>' + dict.isotopesLabel + '</strong>';
    el.iso.forEach(function (it, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pt-iso-btn pt-mono' + (idx === state.selectedIsoIdx ? ' is-active' : '');
      var modeStr = it.mode === 'stable' ? dict.stableLabel : it.mode;
      b.textContent = it.a + el.sym + ' · ' + it.info + ' (' + modeStr + ')';
      b.addEventListener('click', function () {
        state.selectedIsoIdx = idx;
        renderInspector();
      });
      isotopesEl.appendChild(b);
    });

    // Quantitative Data Sheet
    var fmt = function (v, unit) { return (v === null || v === undefined) ? '—' : (v + (unit ? ' ' + unit : '')); };
    var propList = [
      { k: dict.props.config, v: el.config },
      { k: dict.props.shells, v: el.shells.join(' · ') },
      { k: dict.props.eneg, v: fmt(el.eneg, '') },
      { k: dict.props.radius, v: fmt(el.rad, 'pm') },
      { k: dict.props.ie1, v: fmt(el.ie1, 'kJ/mol') },
      { k: dict.props.density, v: fmt(el.dens, 'g/cm³') },
      { k: dict.props.melt, v: fmt(el.melt, 'K') },
      { k: dict.props.boil, v: fmt(el.boil, 'K') },
      { k: dict.props.crystal, v: dict.crystals[el.cryst].split('(')[0].split('（')[0].trim() }
    ];
    propsEl.innerHTML = '';
    propList.forEach(function (item) {
      var div = document.createElement('div');
      div.className = 'pt-prop';
      div.innerHTML = '<span>' + item.k + '</span><strong class="pt-mono">' + item.v + '</strong>';
      propsEl.appendChild(div);
    });

    summaryEl.innerHTML = '<strong>' + dict.summaryPrefix + '</strong> ' + elDesc(el, state.lang);

    engine.setData(el, iso, state.vizMode, state.lang);
    updateFabLabel();
  }

  function updateFabLabel() {
    var dict = window.PTABLE_I18N[state.lang] || window.PTABLE_I18N.pt;
    var el = getElement(state.selectedZ);
    fabBtn.textContent = el.z + ' ' + el.sym + ' · ' + (state.labVisible ? dict.jumpTable : dict.jumpViewer);
  }

  // Controls Wiring
  searchEl.addEventListener('input', function (e) {
    state.searchQuery = e.target.value;
    updateFiltering();
  });

  colorModeEl.addEventListener('change', function (e) {
    state.colorMode = e.target.value;
    renderTable();
    updateFiltering();
  });

  tempSliderEl.addEventListener('input', function (e) {
    state.tempK = Number(e.target.value);
    var tempC = Math.round(state.tempK - 273.15);
    tempReadoutEl.textContent = state.tempK + ' K (' + tempC + '°C)';
    renderTable();
    updateFiltering();
    renderInspector();
  });

  viewGridBtn.addEventListener('click', function () {
    state.listView = false;
    viewGridBtn.classList.add('is-active');
    viewListBtn.classList.remove('is-active');
    renderTable();
    updateFiltering();
  });

  viewListBtn.addEventListener('click', function () {
    state.listView = true;
    viewListBtn.classList.add('is-active');
    viewGridBtn.classList.remove('is-active');
    renderTable();
    updateFiltering();
  });

  prevBtn.addEventListener('click', function () {
    selectElement(state.selectedZ <= 1 ? 118 : state.selectedZ - 1, false);
  });

  nextBtn.addEventListener('click', function () {
    selectElement(state.selectedZ >= 118 ? 1 : state.selectedZ + 1, false);
  });

  quickSelectEl.addEventListener('change', function (e) {
    selectElement(Number(e.target.value), false);
  });

  resetBtn.addEventListener('click', function () {
    engine.resetView();
  });

  modesEl.querySelectorAll('button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.vizMode = btn.dataset.mode;
      modesEl.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      renderInspector();
    });
  });

  chkCloud.addEventListener('change', function (e) {
    engine.showCloud = e.target.checked;
  });

  chkSpin.addEventListener('change', function (e) {
    engine.autoSpin = e.target.checked;
  });

  fabBtn.addEventListener('click', function () {
    var target = state.labVisible ? tableAnchor : labAnchor;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  if (typeof IntersectionObserver === 'function' && labAnchor) {
    var io = new IntersectionObserver(function (entries) {
      if (entries[0]) {
        state.labVisible = entries[0].isIntersecting;
        updateFabLabel();
      }
    }, { threshold: 0.25 });
    io.observe(labAnchor);
  }

  window.addEventListener('site-language-change', function () {
    syncModuleStrings();
  });

  if (typeof MutationObserver === 'function') {
    var mo = new MutationObserver(function () {
      engine.draw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
  }

  window.addEventListener('keydown', function (e) {
    if (document.activeElement === searchEl) return;
    if (e.key === 'ArrowRight') selectElement(state.selectedZ >= 118 ? 1 : state.selectedZ + 1, false);
    else if (e.key === 'ArrowLeft') selectElement(state.selectedZ <= 1 ? 118 : state.selectedZ - 1, false);
  });

  syncModuleStrings();
})();
