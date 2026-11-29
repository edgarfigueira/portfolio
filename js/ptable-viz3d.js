/* ==========================================================================
   Periodic Table 3D — Interactive 3D & Animated Scientific Canvas Engine
   Compatible with edgarfigueira.github.io/portfolio/ (data-theme="light|dark")
   Full Desktop Mouse + Tablet/Mobile Touch (1-finger rotate, 2-finger pinch,
   double-tap reset) & responsive mobile layout scaling.
   ========================================================================== */

(function () {
  function wavelengthToCss(nm) {
    var r = 0, g = 0, b = 0;
    if (nm >= 380 && nm < 440) {
      r = -(nm - 440) / 60; b = 1;
    } else if (nm >= 440 && nm < 490) {
      g = (nm - 440) / 50; b = 1;
    } else if (nm >= 490 && nm < 510) {
      g = 1; b = -(nm - 510) / 20;
    } else if (nm >= 510 && nm < 580) {
      r = (nm - 510) / 70; g = 1;
    } else if (nm >= 580 && nm < 645) {
      r = 1; g = -(nm - 645) / 65;
    } else if (nm >= 645 && nm <= 780) {
      r = 1;
    } else {
      r = 0.7; g = 0.4; b = 0.9;
    }
    var factor = 1.0;
    if (nm >= 380 && nm < 420) factor = 0.35 + 0.65 * (nm - 380) / 40;
    else if (nm >= 700 && nm <= 780) factor = 0.35 + 0.65 * (780 - nm) / 80;
    var R = Math.round(255 * Math.pow(r * factor, 0.8));
    var G = Math.round(255 * Math.pow(g * factor, 0.8));
    var B = Math.round(255 * Math.pow(b * factor, 0.8));
    return 'rgb(' + R + ',' + G + ',' + B + ')';
  }

  function Viz3DEngine(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = 'atom';
    this.element = null;
    this.isotope = null;
    this.lang = 'pt';
    this.showCloud = true;
    this.autoSpin = true;
    this.rotX = 0.38;
    this.rotY = -0.52;
    this.zoom = 1.0;
    this.time = 0;
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this._pinchDist = 0;
    this._lastTap = 0;
    this._nucleusCacheKey = '';
    this._nucleusParticles = [];
    this._crystalCacheKey = '';
    this._crystalData = null;

    this._bindEvents();
    this.resize();
    this._loop();
  }

  Viz3DEngine.prototype._bindEvents = function () {
    var self = this;

    // Mouse controls
    this.canvas.addEventListener('mousedown', function (e) {
      self.isDragging = true;
      self.lastX = e.clientX;
      self.lastY = e.clientY;
    });
    window.addEventListener('mousemove', function (e) {
      if (!self.isDragging) return;
      var dx = e.clientX - self.lastX;
      var dy = e.clientY - self.lastY;
      self.rotY += dx * 0.01;
      self.rotX = Math.max(-1.45, Math.min(1.45, self.rotX + dy * 0.01));
      self.lastX = e.clientX;
      self.lastY = e.clientY;
    });
    window.addEventListener('mouseup', function () {
      self.isDragging = false;
    });

    // Multi-touch controls for mobile & tablet (1-finger orbit, 2-finger pinch, double-tap reset)
    this.canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) {
        var now = Date.now();
        if (now - self._lastTap < 280) {
          self.resetView();
          self._lastTap = 0;
          e.preventDefault();
          return;
        }
        self._lastTap = now;
        self.isDragging = true;
        self.lastX = e.touches[0].clientX;
        self.lastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        self.isDragging = false;
        self._pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
      if (self.mode !== 'spectrum') e.preventDefault();
    }, { passive: false });

    this.canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length === 1 && self.isDragging) {
        var dx = e.touches[0].clientX - self.lastX;
        var dy = e.touches[0].clientY - self.lastY;
        self.rotY += dx * 0.011;
        self.rotX = Math.max(-1.45, Math.min(1.45, self.rotX + dy * 0.011));
        self.lastX = e.touches[0].clientX;
        self.lastY = e.touches[0].clientY;
        if (self.mode !== 'spectrum') e.preventDefault();
      } else if (e.touches.length === 2 && self._pinchDist > 0) {
        var dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        var ratio = dist / self._pinchDist;
        self.zoom = Math.max(0.55, Math.min(1.9, self.zoom * ratio));
        self._pinchDist = dist;
        e.preventDefault();
      }
    }, { passive: false });

    this.canvas.addEventListener('touchend', function (e) {
      if (e.touches.length === 0) {
        self.isDragging = false;
        self._pinchDist = 0;
      } else if (e.touches.length === 1) {
        self._pinchDist = 0;
        self.isDragging = true;
        self.lastX = e.touches[0].clientX;
        self.lastY = e.touches[0].clientY;
      }
    });

    this.canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.zoom = Math.max(0.55, Math.min(1.9, self.zoom - e.deltaY * 0.001));
    }, { passive: false });

    window.addEventListener('resize', function () {
      self.resize();
    }, { passive: true });

    if (typeof ResizeObserver === 'function') {
      var ro = new ResizeObserver(function () { self.resize(); });
      ro.observe(this.canvas);
    }
  };

  Viz3DEngine.prototype.resize = function () {
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  Viz3DEngine.prototype.resetView = function () {
    this.rotX = 0.38;
    this.rotY = -0.52;
    this.zoom = 1.0;
  };

  Viz3DEngine.prototype.setData = function (el, iso, mode, lang) {
    this.element = el;
    this.isotope = iso || el.iso[0];
    if (mode) this.mode = mode;
    if (lang && window.PTABLE_I18N && window.PTABLE_I18N[lang]) this.lang = lang;
  };

  Viz3DEngine.prototype._project = function (x, y, z, cx, cy, scale) {
    var cosY = Math.cos(this.rotY), sinY = Math.sin(this.rotY);
    var x1 = x * cosY + z * sinY;
    var z1 = -x * sinY + z * cosY;
    var cosX = Math.cos(this.rotX), sinX = Math.sin(this.rotX);
    var y2 = y * cosX - z1 * sinX;
    var z2 = y * sinX + z1 * cosX;
    var fov = 440;
    var p = fov / (fov + z2);
    return { x: cx + x1 * scale * p, y: cy + y2 * scale * p, z: z2, p: p };
  };

  Viz3DEngine.prototype._drawSphere = function (sx, sy, radius, kind, label, isLight, customHex) {
    if (radius < 0.8) return;
    var ctx = this.ctx;
    var grad = ctx.createRadialGradient(
      sx - radius * 0.32, sy - radius * 0.32, radius * 0.1,
      sx, sy, radius
    );
    if (kind === 'proton') {
      grad.addColorStop(0, '#f5a89e');
      grad.addColorStop(0.48, '#cc4739');
      grad.addColorStop(1, '#5e1912');
    } else if (kind === 'neutron') {
      grad.addColorStop(0, '#9bc2e6');
      grad.addColorStop(0.48, '#386fa4');
      grad.addColorStop(1, '#16304a');
    } else if (kind === 'valence') {
      grad.addColorStop(0, '#88d8b0');
      grad.addColorStop(0.48, '#2d8a61');
      grad.addColorStop(1, '#0e3b26');
    } else if (kind === 'electron') {
      grad.addColorStop(0, '#fde68a');
      grad.addColorStop(0.5, '#d98a1e');
      grad.addColorStop(1, '#633906');
    } else if (kind === 'crystal') {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.38, customHex || '#386fa4');
      grad.addColorStop(1, '#18222c');
    }

    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = isLight ? 'rgba(26,26,25,0.24)' : 'rgba(255,255,255,0.2)';
    ctx.stroke();

    if (label && radius > 8.2) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 ' + Math.max(9, Math.round(radius * 0.65)) + 'px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, sx, sy + 0.5);
    }
  };

  Viz3DEngine.prototype._colors = function () {
    var root = document.documentElement;
    var isDark = root.dataset.theme === 'dark';
    var isLight = !isDark;
    return {
      isLight: isLight,
      fg: isLight ? '#1a1a19' : '#ededeb',
      muted: isLight ? '#6d6d69' : '#a7a7a1',
      grid: isLight ? 'rgba(26,26,25,0.18)' : 'rgba(237,237,235,0.18)',
      panel: isLight ? 'rgba(243,243,241,0.92)' : 'rgba(23,23,22,0.82)',
      accent: isLight ? '#36628c' : '#659ad2',
      emerald: isLight ? '#2d7d63' : '#4dbd98',
      amber: isLight ? '#b57619' : '#e09f3e',
      red: isLight ? '#b84437' : '#e06d5f'
    };
  };

  // =========================================================================
  // 1. 3D ATOM & QUANTUM VALENCE ORBITAL MODE
  // =========================================================================
  Viz3DEngine.prototype._renderAtom = function (w, h, col) {
    var ctx = this.ctx;
    var el = this.element;
    var compact = w < 400;
    var cx = w * 0.5, cy = h * (compact ? 0.56 : 0.54);
    var fitFactor = Math.min(w, h) / 335;
    var scale = this.zoom * fitFactor * (el.shells.length >= 6 ? 0.80 : (el.shells.length >= 4 ? 0.90 : 1.0));
    var maxR = 126;
    var minR = 34;
    var nShells = el.shells.length;

    if (this.showCloud) {
      var cloudR = maxR * 0.72;
      var lobes = [];
      if (el.vOrb === 's') {
        var c0 = this._project(0, 0, 0, cx, cy, scale);
        var sr = cloudR * 0.9 * scale * c0.p;
        var gs = ctx.createRadialGradient(c0.x, c0.y, sr * 0.1, c0.x, c0.y, sr);
        gs.addColorStop(0, col.isLight ? 'rgba(54,98,140,0.18)' : 'rgba(101,154,210,0.22)');
        gs.addColorStop(1, 'rgba(54,98,140,0)');
        ctx.beginPath(); ctx.arc(c0.x, c0.y, sr, 0, Math.PI * 2); ctx.fillStyle = gs; ctx.fill();
      } else if (el.vOrb === 'p') {
        lobes = [
          { x: 50, y: 0, z: 0, r: 36, tint: 'rgba(45,125,99,0.22)' },
          { x: -50, y: 0, z: 0, r: 36, tint: 'rgba(54,98,140,0.22)' },
          { x: 0, y: 50, z: 0, r: 32, tint: 'rgba(156,70,104,0.16)' },
          { x: 0, y: -50, z: 0, r: 32, tint: 'rgba(194,106,39,0.16)' }
        ];
      } else if (el.vOrb === 'd') {
        lobes = [
          { x: 44, y: 44, z: 0, r: 30, tint: 'rgba(54,98,140,0.22)' },
          { x: -44, y: -44, z: 0, r: 30, tint: 'rgba(54,98,140,0.22)' },
          { x: 44, y: -44, z: 0, r: 30, tint: 'rgba(45,125,99,0.22)' },
          { x: -44, y: 44, z: 0, r: 30, tint: 'rgba(45,125,99,0.22)' },
          { x: 0, y: 0, z: 52, r: 26, tint: 'rgba(156,70,104,0.18)' },
          { x: 0, y: 0, z: -52, r: 26, tint: 'rgba(156,70,104,0.18)' }
        ];
      } else {
        var d = 36;
        [-1, 1].forEach(function (sx) {
          [-1, 1].forEach(function (sy) {
            [-1, 1].forEach(function (sz) {
              lobes.push({
                x: sx * d, y: sy * d, z: sz * d, r: 25,
                tint: (sx * sy * sz > 0) ? 'rgba(156,70,104,0.22)' : 'rgba(54,98,140,0.22)'
              });
            });
          });
        });
      }
      var self = this;
      lobes.map(function (lb) {
        var pr = self._project(lb.x, lb.y, lb.z, cx, cy, scale);
        return { x: pr.x, y: pr.y, z: pr.z, r: lb.r * scale * pr.p, tint: lb.tint };
      }).sort(function (a, b) { return b.z - a.z; }).forEach(function (lb) {
        var g = ctx.createRadialGradient(lb.x, lb.y, lb.r * 0.1, lb.x, lb.y, lb.r);
        g.addColorStop(0, lb.tint);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.beginPath(); ctx.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      });
    }

    var particles = [];
    var nucPts = Math.min(18, el.z + 2);
    for (var i = 0; i < nucPts; i++) {
      var phi = Math.acos(1 - 2 * (i + 0.5) / nucPts);
      var theta = Math.PI * (1 + Math.sqrt(5)) * i;
      var rad = el.z === 1 ? 0 : 9.0;
      particles.push({
        x: rad * Math.sin(phi) * Math.cos(theta),
        y: rad * Math.sin(phi) * Math.sin(theta),
        z: rad * Math.cos(phi),
        r: el.z === 1 ? 8.5 : 5.8,
        kind: (i % 2 === 0) ? 'proton' : 'neutron',
        lbl: el.z === 1 ? 'p' : ''
      });
    }

    for (var s = 0; s < nShells; s++) {
      var rShell = nShells === 1 ? 72 : (minR + (s / (nShells - 1)) * (maxR - minR));
      var tiltX = (s % 2 === 0 ? 1 : -1) * (0.28 + (s * 0.19) % 0.9);
      var tiltZ = (s * 0.48) - 0.5;
      var count = el.shells[s];
      var speed = 1.9 / (1 + s * 0.45);

      ctx.beginPath();
      for (var k = 0; k <= 64; k++) {
        var a = (k / 64) * Math.PI * 2;
        var ox = Math.cos(a) * rShell;
        var oy = Math.sin(a) * rShell * Math.cos(tiltX);
        var oz = Math.sin(a) * rShell * Math.sin(tiltX) + ox * Math.sin(tiltZ) * 0.35;
        var p = this._project(ox, oy, oz, cx, cy, scale);
        if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = col.isLight ? 'rgba(181,118,25,0.34)' : 'rgba(224,159,62,0.32)';
      ctx.lineWidth = s === nShells - 1 ? 1.4 : 0.9;
      ctx.stroke();

      for (var e = 0; e < count; e++) {
        var ea = this.time * speed + (e / count) * Math.PI * 2 + s * 0.7;
        var ex = Math.cos(ea) * rShell;
        var ey = Math.sin(ea) * rShell * Math.cos(tiltX);
        var ez = Math.sin(ea) * rShell * Math.sin(tiltX) + ex * Math.sin(tiltZ) * 0.35;
        particles.push({
          x: ex, y: ey, z: ez,
          r: s === nShells - 1 ? 6.5 : 5.0,
          kind: 'electron',
          lbl: count <= 8 && s === nShells - 1 ? 'e⁻' : ''
        });
      }
    }

    var proj = particles.map(function (pt) {
      var pr = this._project(pt.x, pt.y, pt.z, cx, cy, scale);
      return { pt: pt, sx: pr.x, sy: pr.y, sz: pr.z, sp: pr.p };
    }, this).sort(function (a, b) { return b.sz - a.sz; });

    for (var j = 0; j < proj.length; j++) {
      var item = proj[j];
      this._drawSphere(item.sx, item.sy, item.pt.r * scale * item.sp, item.pt.kind, item.pt.lbl, col.isLight);
    }

    var dict = window.PTABLE_I18N[this.lang] || window.PTABLE_I18N.pt;
    var orbStr = this.lang === 'zh'
      ? (el.vOrb + ' ' + dict.orbitalWord + ' (' + el.shells.join('·') + ')')
      : (dict.orbitalWord + ' ' + el.vOrb + ' (' + el.shells.join('·') + ')');
    this._drawBottomLegend(w, h, col, [
      { color: '#d98a1e', text: dict.electronLabel + ' (' + el.z + ')' },
      { color: col.accent, text: orbStr }
    ]);
  };

  // =========================================================================
  // 2. 3D NUCLEAR STRUCTURE & CLUSTER / HALO / SHELL MODEL
  // =========================================================================
  Viz3DEngine.prototype._buildNucleus = function (z, a) {
    var n = Math.max(0, a - z);
    var key = z + '-' + a;
    if (this._nucleusCacheKey === key) return this._nucleusParticles;

    var pts = [];
    if (z === 4 && (a === 8 || a === 9 || a === 10)) {
      var sep = 44;
      var alpha = [
        [0, 13, 9, 'proton', 'p'], [0, -13, -9, 'proton', 'p'],
        [10, 4, -13, 'neutron', 'n'], [-10, -4, 13, 'neutron', 'n']
      ];
      [-sep, sep].forEach(function (sx) {
        alpha.forEach(function (o) {
          pts.push({ x: sx + o[0], y: o[1], z: o[2], r: 13.5, kind: o[3], lbl: o[4] });
        });
      });
      for (var v = 0; v < a - 8; v++) {
        pts.push({ x: 0, y: 0, z: 0, r: 14.5, kind: 'valence', lbl: 'nᵥ', orbit: v, orbitR: 52 });
      }
      this._nucleusCacheKey = key;
      this._nucleusParticles = { pts: pts, clusters: [[-sep, 0, 0], [sep, 0, 0]] };
      return this._nucleusParticles;
    }

    if (z === 6 && (a === 12 || a === 13 || a === 14)) {
      var rTri = 44;
      var centers = [0, 1, 2].map(function (k) {
        var th = (k * 2 * Math.PI) / 3 - Math.PI / 2;
        return [Math.cos(th) * rTri, 0, Math.sin(th) * rTri];
      });
      var aOff = [
        [0, 11, 8, 'proton', 'p'], [0, -11, -8, 'proton', 'p'],
        [9, 4, -10, 'neutron', 'n'], [-9, -4, 10, 'neutron', 'n']
      ];
      centers.forEach(function (c0) {
        aOff.forEach(function (o) {
          pts.push({ x: c0[0] + o[0], y: c0[1] + o[1], z: c0[2] + o[2], r: 12, kind: o[3], lbl: o[4] });
        });
      });
      for (var vc = 0; vc < a - 12; vc++) {
        pts.push({ x: 0, y: vc === 0 ? -28 : 28, z: 0, r: 13.5, kind: 'valence', lbl: 'nᵥ', orbitPlane: vc });
      }
      this._nucleusCacheKey = key;
      this._nucleusParticles = { pts: pts, clusters: centers };
      return this._nucleusParticles;
    }

    if (z === 8 && (a === 16 || a === 17 || a === 18)) {
      var d = 30;
      var tet = [[d, d, d], [d, -d, -d], [-d, d, -d], [-d, -d, d]];
      var tOff = [
        [0, 10, 7, 'proton', 'p'], [0, -10, -7, 'proton', 'p'],
        [8, 3, -9, 'neutron', 'n'], [-8, -3, 9, 'neutron', 'n']
      ];
      tet.forEach(function (c0) {
        tOff.forEach(function (o) {
          pts.push({ x: c0[0] + o[0], y: c0[1] + o[1], z: c0[2] + o[2], r: 11, kind: o[3], lbl: o[4] });
        });
      });
      for (var vo = 0; vo < a - 16; vo++) {
        pts.push({ x: 0, y: 0, z: 0, r: 12.5, kind: 'valence', lbl: 'nᵥ', orbit: vo, orbitR: 60 });
      }
      this._nucleusCacheKey = key;
      this._nucleusParticles = { pts: pts, clusters: tet };
      return this._nucleusParticles;
    }

    if (z === 3 && a === 11) {
      for (var i = 0; i < 9; i++) {
        var phi = Math.acos(1 - 2 * (i + 0.5) / 9);
        var th = Math.PI * (1 + Math.sqrt(5)) * i;
        pts.push({ x: 19 * Math.sin(phi) * Math.cos(th), y: 19 * Math.sin(phi) * Math.sin(th), z: 19 * Math.cos(phi), r: 12, kind: i < 3 ? 'proton' : 'neutron', lbl: i < 3 ? 'p' : 'n' });
      }
      pts.push({ x: 0, y: 0, z: 0, r: 13, kind: 'valence', lbl: 'nᵥ', orbit: 0, orbitR: 68 });
      pts.push({ x: 0, y: 0, z: 0, r: 13, kind: 'valence', lbl: 'nᵥ', orbit: 1, orbitR: 68 });
      this._nucleusCacheKey = key;
      this._nucleusParticles = { pts: pts, clusters: [] };
      return this._nucleusParticles;
    }

    var totalShow = Math.min(a, 110);
    var pShow = Math.max(1, Math.round((z / Math.max(1, a)) * totalShow));
    var magic = [2, 8, 20, 28, 50, 82, 126];
    var isMagic = magic.indexOf(z) >= 0 || magic.indexOf(n) >= 0;
    var deform = isMagic ? 1.0 : 1.15;
    var baseR = a === 1 ? 0 : Math.min(64, 15 + Math.pow(a, 1 / 3) * 8.0);
    var sphR = a <= 4 ? 15.5 : (a <= 20 ? 12.5 : (a <= 60 ? 10.0 : 8.2));

    for (var idx = 0; idx < totalShow; idx++) {
      var frac = (idx + 0.5) / totalShow;
      var shellLayer = Math.cbrt(frac);
      var phi2 = Math.acos(1 - 2 * ((idx * 0.61803398875) % 1));
      var th2 = idx * 2.39996323;
      var rr = a === 1 ? 0 : baseR * shellLayer;
      var isP = ((idx * pShow) % totalShow) < pShow;
      pts.push({
        x: rr * Math.sin(phi2) * Math.cos(th2) * deform,
        y: rr * Math.sin(phi2) * Math.sin(th2) / Math.sqrt(deform),
        z: rr * Math.cos(phi2) / Math.sqrt(deform),
        r: sphR,
        kind: isP ? 'proton' : 'neutron',
        lbl: totalShow <= 24 ? (isP ? 'p' : 'n') : ''
      });
    }
    this._nucleusCacheKey = key;
    this._nucleusParticles = { pts: pts, clusters: [], baseR: baseR };
    return this._nucleusParticles;
  };

  Viz3DEngine.prototype._renderNucleus = function (w, h, col) {
    var ctx = this.ctx;
    var el = this.element;
    var iso = this.isotope || el.iso[0];
    var compact = w < 400;
    var cx = w * 0.5, cy = h * (compact ? 0.56 : 0.53);
    var fitFactor = Math.min(w, h) / 335;
    var scale = this.zoom * fitFactor * 1.12;
    var data = this._buildNucleus(el.z, iso.a);

    if (this.showCloud) {
      if (data.clusters && data.clusters.length > 0) {
        for (var k = 0; k < data.clusters.length; k++) {
          var cl = data.clusters[k];
          var cp = this._project(cl[0], cl[1], cl[2], cx, cy, scale);
          var cr = 33 * scale * cp.p;
          var gr = ctx.createRadialGradient(cp.x, cp.y, cr * 0.1, cp.x, cp.y, cr);
          gr.addColorStop(0, col.isLight ? 'rgba(184,68,55,0.18)' : 'rgba(224,109,95,0.22)');
          gr.addColorStop(1, 'rgba(184,68,55,0)');
          ctx.beginPath(); ctx.arc(cp.x, cp.y, cr, 0, Math.PI * 2); ctx.fillStyle = gr; ctx.fill();
        }
      } else if (data.baseR) {
        var c0 = this._project(0, 0, 0, cx, cy, scale);
        var sr = (data.baseR + 18) * scale * c0.p;
        var g0 = ctx.createRadialGradient(c0.x, c0.y, sr * 0.25, c0.x, c0.y, sr);
        g0.addColorStop(0, 'rgba(54,98,140,0.16)');
        g0.addColorStop(1, 'rgba(54,98,140,0)');
        ctx.beginPath(); ctx.arc(c0.x, c0.y, sr, 0, Math.PI * 2); ctx.fillStyle = g0; ctx.fill();
      }
    }

    var particles = [];
    var hasValence = false;
    for (var i = 0; i < data.pts.length; i++) {
      var p = data.pts[i];
      var x = p.x, y = p.y, z = p.z;
      if (p.kind === 'valence') {
        hasValence = true;
        if (p.orbit !== undefined) {
          var ang = this.time * 1.45 + p.orbit * Math.PI;
          var R = p.orbitR;
          x = Math.sin(ang * 2) * 10;
          y = Math.cos(ang) * R;
          z = Math.sin(ang) * R;
          if (p.orbit === 0 && this.showCloud) {
            ctx.beginPath();
            for (var s = 0; s <= 56; s++) {
              var a = (s / 56) * Math.PI * 2;
              var tr = this._project(Math.sin(a * 2) * 10, Math.cos(a) * R, Math.sin(a) * R, cx, cy, scale);
              if (s === 0) ctx.moveTo(tr.x, tr.y); else ctx.lineTo(tr.x, tr.y);
            }
            ctx.strokeStyle = 'rgba(45,138,97,0.5)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        } else if (p.orbitPlane !== undefined) {
          var ang2 = this.time * 1.45 + p.orbitPlane * Math.PI;
          var yPlane = p.orbitPlane === 0 ? -28 : 28;
          x = Math.cos(ang2) * 32;
          y = yPlane + Math.sin(ang2 * 3) * 3;
          z = Math.sin(ang2) * 32;
          if (this.showCloud) {
            ctx.beginPath();
            for (var s2 = 0; s2 <= 48; s2++) {
              var a2 = (s2 / 48) * Math.PI * 2;
              var tr2 = this._project(Math.cos(a2) * 32, yPlane, Math.sin(a2) * 32, cx, cy, scale);
              if (s2 === 0) ctx.moveTo(tr2.x, tr2.y); else ctx.lineTo(tr2.x, tr2.y);
            }
            ctx.strokeStyle = 'rgba(45,138,97,0.45)';
            ctx.lineWidth = 1.3;
            ctx.stroke();
          }
        }
      } else {
        var wob = Math.sin(this.time * 2.1 + i * 0.7) * 1.0;
        x += wob; y -= wob * 0.5;
      }
      particles.push({ x: x, y: y, z: z, r: p.r, kind: p.kind, lbl: p.lbl });
    }

    var proj = particles.map(function (pt) {
      var pr = this._project(pt.x, pt.y, pt.z, cx, cy, scale);
      return { pt: pt, sx: pr.x, sy: pr.y, sz: pr.z, sp: pr.p };
    }, this).sort(function (a, b) { return b.sz - a.sz; });

    for (var j = 0; j < proj.length; j++) {
      var it = proj[j];
      this._drawSphere(it.sx, it.sy, it.pt.r * scale * it.sp, it.pt.kind, it.pt.lbl, col.isLight);
    }

    var rFm = (1.2 * Math.pow(iso.a, 1 / 3)).toFixed(2);
    var dict = window.PTABLE_I18N[this.lang];
    var leg = [
      { color: '#cc4739', text: dict.protonLabel.replace('(Z)', '(' + el.z + ')') },
      { color: '#386fa4', text: dict.neutronLabel.replace('(N)', '(' + iso.n + ')') }
    ];
    if (hasValence && !compact) leg.push({ color: '#2d8a61', text: dict.valenceNeutronLabel });
    leg.push({ color: col.muted, text: 'R ≈ ' + rFm + ' fm' });
    this._drawBottomLegend(w, h, col, leg);
  };

  // =========================================================================
  // 3. 3D CRYSTAL LATTICE & ELECTRONIC BAND DIAGRAM
  // =========================================================================
  Viz3DEngine.prototype._buildCrystal = function (cryst) {
    if (this._crystalCacheKey === cryst) return this._crystalData;
    var nodes = [], edges = [];
    var L = 44;

    function addBox(lx, ly, lz) {
      var corners = [
        [-lx, -ly, -lz], [lx, -ly, -lz], [lx, ly, -lz], [-lx, ly, -lz],
        [-lx, -ly, lz], [lx, -ly, lz], [lx, ly, lz], [-lx, ly, lz]
      ];
      corners.forEach(function (c) { nodes.push({ x: c[0], y: c[1], z: c[2], r: 9.5 }); });
      [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(function (e) {
        edges.push(e);
      });
    }

    if (cryst === 'bcc') {
      addBox(L, L, L);
      nodes.push({ x: 0, y: 0, z: 0, r: 11.5, accent: true });
      for (var i = 0; i < 8; i++) edges.push([8, i]);
    } else if (cryst === 'fcc') {
      addBox(L, L, L);
      [[L,0,0],[-L,0,0],[0,L,0],[0,-L,0],[0,0,L],[0,0,-L]].forEach(function (f) {
        nodes.push({ x: f[0], y: f[1], z: f[2], r: 10.5, accent: true });
      });
    } else if (cryst === 'diamond') {
      addBox(L, L, L);
      [[L,0,0],[-L,0,0],[0,L,0],[0,-L,0],[0,0,L],[0,0,-L]].forEach(function (f) {
        nodes.push({ x: f[0], y: f[1], z: f[2], r: 9.0 });
      });
      var h = L * 0.5;
      [[-h,-h,-h],[h,h,-h],[h,-h,h],[-h,h,h]].forEach(function (t0) {
        var idx = nodes.length;
        nodes.push({ x: t0[0], y: t0[1], z: t0[2], r: 11.0, accent: true });
        for (var k = 0; k < 14; k++) {
          var n0 = nodes[k];
          var d2 = Math.pow(n0.x - t0[0], 2) + Math.pow(n0.y - t0[1], 2) + Math.pow(n0.z - t0[2], 2);
          if (d2 < L * L * 1.1) edges.push([idx, k]);
        }
      });
    } else if (cryst === 'hcp') {
      var R = 48, H = 40;
      for (var k = 0; k < 6; k++) {
        var a = (k / 6) * Math.PI * 2;
        nodes.push({ x: Math.cos(a) * R, y: -H, z: Math.sin(a) * R, r: 9.0 });
      }
      for (var k2 = 0; k2 < 6; k2++) {
        var a2 = (k2 / 6) * Math.PI * 2;
        nodes.push({ x: Math.cos(a2) * R, y: H, z: Math.sin(a2) * R, r: 9.0 });
      }
      nodes.push({ x: 0, y: -H, z: 0, r: 10.0, accent: true });
      nodes.push({ x: 0, y: H, z: 0, r: 10.0, accent: true });
      for (var m = 0; m < 3; m++) {
        var am = ((m * 2 + 1) / 6) * Math.PI * 2;
        nodes.push({ x: Math.cos(am) * R * 0.58, y: 0, z: Math.sin(am) * R * 0.58, r: 10.5, accent: true });
      }
      for (var k3 = 0; k3 < 6; k3++) {
        edges.push([k3, (k3 + 1) % 6]);
        edges.push([6 + k3, 6 + ((k3 + 1) % 6)]);
        edges.push([k3, 6 + k3]);
      }
    } else if (cryst === 'diatomic') {
      nodes.push({ x: -22, y: 0, z: 0, r: 16, accent: true });
      nodes.push({ x: 22, y: 0, z: 0, r: 16, accent: true });
      edges.push([0, 1]);
    } else if (cryst === 'monatomic') {
      nodes.push({ x: 0, y: 0, z: 0, r: 24, accent: true });
    } else if (cryst === 'ortho' || cryst === 'tetrag') {
      addBox(L * 0.8, L * 1.15, L * 0.68);
      nodes.push({ x: 0, y: 0, z: 0, r: 10.5, accent: true });
    } else if (cryst === 'rhomb' || cryst === 'mono') {
      var shear = 15;
      var cPts = [
        [-L+shear, -L, -L], [L+shear, -L, -L], [L-shear, L, -L], [-L-shear, L, -L],
        [-L+shear, -L, L], [L+shear, -L, L], [L-shear, L, L], [-L-shear, L, L]
      ];
      cPts.forEach(function (c) { nodes.push({ x: c[0], y: c[1], z: c[2], r: 9.5 }); });
      [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(function (e) {
        edges.push(e);
      });
    } else {
      addBox(L * 0.9, L * 0.9, L * 0.9);
    }

    this._crystalCacheKey = cryst;
    this._crystalData = { nodes: nodes, edges: edges };
    return this._crystalData;
  };

  Viz3DEngine.prototype._renderCrystal = function (w, h, col) {
    var ctx = this.ctx;
    var el = this.element;
    var narrow = w < 380;
    var leftW = narrow ? w * 0.54 : w * 0.57;
    var cx = leftW * 0.5, cy = h * 0.56;
    var fitFactor = Math.min(leftW * 1.4, h) / 320;
    var scale = this.zoom * fitFactor;
    var data = this._buildCrystal(el.cryst);

    if (this.showCloud && (el.cryst === 'diatomic' || el.cryst === 'monatomic')) {
      var cp = this._project(0, 0, 0, cx, cy, scale);
      var hr = 62 * scale * cp.p;
      var g = ctx.createRadialGradient(cp.x, cp.y, hr * 0.1, cp.x, cp.y, hr);
      g.addColorStop(0, 'rgba(54,98,140,0.22)');
      g.addColorStop(1, 'rgba(54,98,140,0)');
      ctx.beginPath(); ctx.arc(cp.x, cp.y, hr, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    }

    var vib = el.cryst === 'diatomic' ? Math.sin(this.time * 4) * 3.2 : 0;
    var projNodes = data.nodes.map(function (n, idx) {
      var x = n.x + (el.cryst === 'diatomic' ? (idx === 0 ? -vib : vib) : 0);
      var pr = this._project(x, n.y, n.z, cx, cy, scale);
      return { n: n, sx: pr.x, sy: pr.y, sz: pr.z, sp: pr.p };
    }, this);

    ctx.strokeStyle = col.isLight ? 'rgba(26,26,25,0.40)' : 'rgba(237,237,235,0.38)';
    ctx.lineWidth = el.cryst === 'diatomic' ? 3.8 : 1.5;
    for (var i = 0; i < data.edges.length; i++) {
      var e = data.edges[i];
      var a = projNodes[e[0]], b = projNodes[e[1]];
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
    }

    projNodes.slice().sort(function (a, b) { return b.sz - a.sz; }).forEach(function (it) {
      this._drawSphere(
        it.sx, it.sy, it.n.r * scale * it.sp,
        'crystal', '', col.isLight,
        it.n.accent ? '#2d8a61' : '#386fa4'
      );
    }, this);

    // Right Panel: Electronic Band Structure Diagram
    var rx = leftW + 4, rw = w - rx - 10, ry = narrow ? 68 : 56, rh = h - ry - 12;
    ctx.fillStyle = col.panel;
    ctx.strokeStyle = col.grid;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(rx, ry, rw, rh, 2); ctx.fill(); ctx.stroke();

    var dictB = window.PTABLE_I18N[this.lang] || window.PTABLE_I18N.pt;
    ctx.fillStyle = col.fg;
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(dictB.electronicBandsLabel, rx + 8, ry + 18);

    var bx = rx + 10, bw = rw - 20;
    var cbY = ry + 30, cbH = Math.max(32, Math.round(rh * 0.19));
    var vbY = ry + rh - cbH - 24, vbH = cbH;

    if (el.band === 'metal' || el.band === 'semimetal') {
      var midB = ry + rh * 0.44;
      cbY = midB - 32;
      vbY = midB - 4;
      ctx.fillStyle = 'rgba(54,98,140,0.22)';
      ctx.fillRect(bx, cbY, bw, 44);
      ctx.fillStyle = 'rgba(181,118,25,0.24)';
      ctx.fillRect(bx, vbY, bw, 44);
      ctx.strokeStyle = col.accent; ctx.strokeRect(bx, cbY, bw, 44);
      ctx.strokeStyle = col.amber; ctx.strokeRect(bx, vbY, bw, 44);

      ctx.setLineDash([4, 3]); ctx.strokeStyle = col.emerald; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx - 2, vbY + 8); ctx.lineTo(bx + bw + 2, vbY + 8); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col.emerald; ctx.font = '600 10px ui-monospace, monospace';
      ctx.fillText('E_F (0 eV)', bx + 4, vbY + 5);

      for (var c = 0; c < 4; c++) {
        var ex = bx + 10 + ((this.time * 36 + c * 28) % Math.max(12, bw - 18));
        var ey = vbY + 10 + Math.sin(this.time * 3 + c) * 10;
        ctx.beginPath(); ctx.arc(ex, ey, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = col.accent; ctx.fill();
      }
    } else {
      ctx.fillStyle = 'rgba(54,98,140,0.20)';
      ctx.fillRect(bx, cbY, bw, cbH);
      ctx.strokeStyle = col.accent; ctx.strokeRect(bx, cbY, bw, cbH);

      ctx.fillStyle = 'rgba(181,118,25,0.22)';
      ctx.fillRect(bx, vbY, bw, vbH);
      ctx.strokeStyle = col.amber; ctx.strokeRect(bx, vbY, bw, vbH);

      ctx.fillStyle = col.fg; ctx.font = '600 10px sans-serif';
      ctx.fillText(dictB.conductionLabel, bx + 6, cbY + cbH * 0.6);
      ctx.fillText(dictB.valenceLabel, bx + 6, vbY + vbH * 0.6);

      var midX = bx + bw * 0.5;
      ctx.strokeStyle = col.red; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(midX, cbY + cbH + 3); ctx.lineTo(midX, vbY - 3); ctx.stroke();
      ctx.fillStyle = col.red; ctx.font = '600 11px ui-monospace, monospace'; ctx.textAlign = 'center';
      ctx.fillText((el.gap || '?') + ' eV', midX, (cbY + cbH + vbY) * 0.5 + 4);

      if (el.band === 'semiconductor') {
        var p = (this.time * 0.6) % 1;
        var ey2 = vbY - p * (vbY - (cbY + cbH * 0.5));
        ctx.beginPath(); ctx.arc(bx + 18, ey2, 4, 0, Math.PI * 2);
        ctx.fillStyle = col.accent; ctx.fill();
      }
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = col.muted;
    ctx.font = '10.5px Inter, sans-serif';
    var bandTxt = (window.PTABLE_I18N[this.lang].bands[el.band] || '').split('(')[0].trim();
    ctx.fillText(bandTxt, rx + 8, ry + rh - 7);
  };

  // =========================================================================
  // 4. OPTICAL EMISSION SPECTRUM & PERIOD TREND COMPARISON
  // =========================================================================
  Viz3DEngine.prototype._renderSpectrum = function (w, h, col) {
    var ctx = this.ctx;
    var el = this.element;
    var dict = window.PTABLE_I18N[this.lang];
    var compact = h < 295;

    var sx = 12, sy = compact ? 64 : 56, sw = w - 24, sh = compact ? 76 : 88;
    ctx.fillStyle = '#0c0d0e';
    ctx.strokeStyle = col.grid;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 2); ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#e5e5e2';
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(dict.spectrumCaption, sx + 10, sy + 16);

    var barX = sx + 12, barW = sw - 24, barY = sy + 24, barH = sh - 42;
    ctx.fillStyle = '#050607';
    ctx.fillRect(barX, barY, barW, barH);

    ctx.fillStyle = '#8e8e88';
    ctx.font = '9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    var ticks = w < 380 ? [400, 500, 600, 700] : [400, 450, 500, 550, 600, 650, 700, 750];
    ticks.forEach(function (nm) {
      var tx = barX + ((nm - 380) / 370) * barW;
      ctx.fillRect(tx, barY + barH, 1, 3);
      ctx.fillText(String(nm), tx, barY + barH + 12);
    });

    el.spec.forEach(function (nm, idx) {
      if (nm < 380 || nm > 760) return;
      var lx = barX + ((nm - 380) / 370) * barW;
      var css = wavelengthToCss(nm);
      var glow = 0.72 + 0.28 * Math.sin(this.time * 4 + idx);
      ctx.save();
      ctx.strokeStyle = css;
      ctx.shadowColor = css;
      ctx.shadowBlur = 9 * glow;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(lx, barY + 2);
      ctx.lineTo(lx, barY + barH - 2);
      ctx.stroke();
      ctx.restore();
    }, this);

    var tx0 = 12, ty0 = sy + sh + 10, tw = w - 24, th = h - ty0 - 10;
    ctx.fillStyle = col.panel;
    ctx.strokeStyle = col.grid;
    ctx.beginPath(); ctx.roundRect(tx0, ty0, tw, th, 2); ctx.fill(); ctx.stroke();

    var samePeriod = window.ELEMENTS.filter(function (item) {
      return item.p === el.p && (el.g !== 'f' ? item.g !== 'f' : item.cat === el.cat);
    });

    ctx.fillStyle = col.fg;
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      dict.trendLabels.periodCompare + ' ' + el.p + ' · ' + dict.trendLabels.ie1 + ' / ' + dict.trendLabels.radius,
      tx0 + 10, ty0 + 17
    );

    var px = tx0 + 20, py = ty0 + 28, pw = tw - 40, ph = Math.max(40, th - 48);
    ctx.strokeStyle = col.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px, py + ph); ctx.lineTo(px + pw, py + ph); ctx.stroke();

    var maxIE = Math.max.apply(null, samePeriod.map(function (e) { return e.ie1 || 1; }));
    var maxRad = Math.max.apply(null, samePeriod.map(function (e) { return e.rad || 1; }));

    var ptsIE = [], ptsRad = [];
    samePeriod.forEach(function (item, idx) {
      var x = samePeriod.length === 1 ? px + pw * 0.5 : px + (idx / (samePeriod.length - 1)) * pw;
      var yIE = py + ph - ((item.ie1 || 0) / maxIE) * (ph - 6);
      var yRad = py + ph - ((item.rad || 0) / maxRad) * (ph - 6);
      ptsIE.push({ x: x, y: yIE, el: item });
      ptsRad.push({ x: x, y: yRad, el: item });
    });

    function drawSeries(pts, strokeCol) {
      ctx.strokeStyle = strokeCol; ctx.lineWidth = 1.8;
      ctx.beginPath();
      pts.forEach(function (pt, idx) {
        if (idx === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      pts.forEach(function (pt) {
        var cur = pt.el.z === el.z;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, cur ? 5 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = cur ? col.amber : strokeCol;
        ctx.fill();
      });
    }

    drawSeries(ptsIE, col.accent);
    drawSeries(ptsRad, col.emerald);

    ctx.font = '9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    var stepSkip = (w < 390 && ptsIE.length > 10) ? 2 : 1;
    ptsIE.forEach(function (pt, idx) {
      var cur = pt.el.z === el.z;
      if (!cur && idx % stepSkip !== 0) return;
      ctx.fillStyle = cur ? col.fg : col.muted;
      ctx.font = cur ? 'bold 10.5px ui-monospace, monospace' : '9.5px ui-monospace, monospace';
      ctx.fillText(pt.el.sym, pt.x, py + ph + 13);
    });
  };

  Viz3DEngine.prototype._drawBottomLegend = function (w, h, col, items) {
    var ctx = this.ctx;
    var x = 12, y = h - 12;
    ctx.font = '10.5px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var tw = ctx.measureText(it.text).width;
      if (x + tw + 18 > w - 8) break;
      ctx.beginPath();
      ctx.arc(x + 3.5, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = it.color;
      ctx.fill();
      ctx.fillStyle = col.muted;
      ctx.fillText(it.text, x + 10, y);
      x += tw + 20;
    }
    ctx.textBaseline = 'alphabetic';
  };

  Viz3DEngine.prototype.draw = function () {
    if (!this.element) return;
    var rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    var w = rect.width, h = rect.height;
    var col = this._colors();
    this.ctx.clearRect(0, 0, w, h);

    if (this.mode === 'atom') this._renderAtom(w, h, col);
    else if (this.mode === 'nucleus') this._renderNucleus(w, h, col);
    else if (this.mode === 'crystal') this._renderCrystal(w, h, col);
    else if (this.mode === 'spectrum') this._renderSpectrum(w, h, col);
  };

  Viz3DEngine.prototype._loop = function () {
    var self = this;
    if (this.autoSpin && !this.isDragging) {
      this.rotY += 0.0055;
    }
    this.time += 0.016;
    this.draw();
    requestAnimationFrame(function () { self._loop(); });
  };

  window.Viz3DEngine = Viz3DEngine;
})();
