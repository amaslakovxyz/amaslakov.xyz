// Nomad widgets: now-chip status and sky, travel globe, counters, visitor distance.
// No network calls and no storage. Data comes from <script id="nomad-data"> (city level).
(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function readData() {
    var el = document.getElementById('nomad-data');
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (e) { return null; }
  }
  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function hourIn(tz) {
    try {
      var p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .format(new Date()).split(':');
      return (+p[0] % 24) + (+p[1]) / 60;
    } catch (e) { return new Date().getHours(); }
  }
  function safe(fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } }

  // --- now chip: a status guess from the local hour, and a sky strip --------------
  safe(function () {
    var chip = document.querySelector('.now-chip');
    if (!chip) return;
    var tz = chip.dataset.tz || 'UTC';
    var status = document.getElementById('now-status');
    var sky = document.getElementById('sky');
    var orb = sky && sky.querySelector('.orb');
    var KEYS = [[0, '#07061a', '#1b1640'], [5, '#141033', '#3a2a6a'], [6.5, '#ff9a8b', '#6d5bd6'],
      [9, '#5b8cff', '#a7d8ff'], [13, '#3a6de0', '#8fd3ff'], [17.5, '#f5c66b', '#f472b6'],
      [19.5, '#6d3a8a', '#2a2150'], [21, '#120f2a', '#2a2150'], [24, '#07061a', '#1b1640']];
    function hex(c) { return [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); }
    function mix(a, b, t) {
      a = hex(a); b = hex(b);
      return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
    }
    function guess(h) {
      if (h < 7) return 'probably asleep 💤';
      if (h < 10) return 'morning run / coffee ☕';
      if (h < 13) return 'deep work — slow replies';
      if (h < 19) return 'building things';
      if (h < 23) return 'offline-ish 🌆';
      return 'about to sleep 🌙';
    }
    function paint() {
      var h = hourIn(tz);
      if (status) status.textContent = guess(h);
      if (!sky) return;
      var i = 0;
      while (KEYS[i + 1][0] < h) i++;
      var a = KEYS[i], b = KEYS[i + 1], t = (h - a[0]) / (b[0] - a[0]);
      sky.style.background = 'linear-gradient(90deg,' + mix(a[1], b[1], t) + ',' + mix(a[2], b[2], t) + ')';
      var day = h >= 6 && h <= 20;
      var f = day ? (h - 6) / 14 : ((h < 6 ? h + 24 : h) - 20) / 10;
      if (orb) {
        orb.style.left = (4 + f * 92) + '%';
        orb.classList.toggle('moon', !day);
      }
      sky.title = 'the sky in ' + tz.split('/').pop().replace(/_/g, ' ') + ' now';
    }
    paint();
    setInterval(paint, 60000);
  });

  // --- counters: count up once when visible ----------------------------------------
  safe(function () {
    var els = document.querySelectorAll('[data-count]');
    if (!els.length || reduced || !('IntersectionObserver' in window)) return;
    var fmt = new Intl.NumberFormat('en');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        var el = e.target, to = +el.dataset.count, t0 = performance.now();
        (function step(t) {
          var k = Math.min(1, (t - t0) / 1400), v = Math.round((1 - Math.pow(1 - k, 3)) * to);
          el.textContent = fmt.format(v);
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      });
    });
    els.forEach(function (el) { io.observe(el); });
  });

  // --- globe: land dots, flight arcs, drag to spin ---------------------------------
  safe(function () {
    var cv = document.getElementById('globe');
    var data = readData();
    if (!cv || !data) return;
    var land = window.NOMAD_LAND || [];
    var trips = (data.trips || []).slice().reverse(); // oldest first
    var D = Math.PI / 180;
    var size = 320, dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * dpr; cv.height = size * dpr;
    var x = cv.getContext('2d');
    x.scale(dpr, dpr);
    var R = size / 2 - 14, cx = size / 2, cy = size / 2;
    var home = data.now || (trips.length ? trips[trips.length - 1].to : { lat: 40, lon: 30 });
    var lam0 = home.lon, phi0 = Math.max(-40, Math.min(40, home.lat * 0.6));
    var drag = null, visible = true, T = 0;

    function v3(lat, lon) {
      lat *= D; lon *= D;
      return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
    }
    function proj(p, k) {
      var lat = Math.asin(Math.max(-1, Math.min(1, p[2]))), lon = Math.atan2(p[1], p[0]);
      var l = lon - lam0 * D, f0 = phi0 * D, cl = Math.cos(lat);
      var cosc = Math.sin(f0) * Math.sin(lat) + Math.cos(f0) * cl * Math.cos(l);
      return {
        x: cx + R * k * cl * Math.sin(l),
        y: cy - R * k * (Math.cos(f0) * Math.sin(lat) - Math.sin(f0) * cl * Math.cos(l)),
        z: cosc
      };
    }
    function slerp(a, b, t) {
      var d = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      if (d < 1e-6) return a;
      var s = Math.sin(d), u = Math.sin((1 - t) * d) / s, w = Math.sin(t * d) / s;
      return [a[0] * u + b[0] * w, a[1] * u + b[1] * w, a[2] * u + b[2] * w];
    }
    var landV = [];
    for (var i = 0; i < land.length; i += 2) landV.push(v3(land[i] / 10, land[i + 1] / 10));
    var arcs = trips.map(function (t) { return [v3(t.from.lat, t.from.lon), v3(t.to.lat, t.to.lon)]; });
    var cities = {};
    trips.forEach(function (t) { cities[t.from.code] = t.from; cities[t.to.code] = t.to; });
    var cityList = Object.keys(cities).map(function (k) { return cities[k]; });

    var col = {};
    function readColors() {
      col.dot = cssVar('--c-violet', '#8b7cf6');
      col.arcA = cssVar('--c-pink', '#f472b6');
      col.arcB = cssVar('--c-cyan', '#3fd0d6');
      col.city = cssVar('--c-yellow', '#f5c66b');
      col.home = cssVar('--c-green', '#6ee7a8');
      col.fg = cssVar('--fg', '#e8e6f5');
      col.border = cssVar('--border', '#262238');
    }
    readColors();
    new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    var PER = 90; // frames to draw one arc
    function draw() {
      x.clearRect(0, 0, size, size);
      x.beginPath(); x.arc(cx, cy, R, 0, 7);
      x.strokeStyle = col.border; x.lineWidth = 1; x.stroke();
      x.fillStyle = col.dot;
      for (var i = 0; i < landV.length; i++) {
        var p = proj(landV[i], 1);
        if (p.z <= 0) continue;
        x.globalAlpha = 0.15 + 0.6 * p.z;
        x.fillRect(p.x - 1, p.y - 1, 2, 2);
      }
      x.globalAlpha = 1;
      var total = arcs.length * PER + 120;
      var cyc = reduced ? Infinity : T % total;
      arcs.forEach(function (ab, j) {
        var prog = Math.max(0, Math.min(1, (cyc - j * PER) / PER));
        if (prog <= 0) return;
        x.beginPath();
        var pen = false, steps = Math.ceil(48 * prog), last = null;
        for (var s = 0; s <= steps; s++) {
          var t = Math.min(prog, s / 48), g = slerp(ab[0], ab[1], t);
          var base = proj(g, 1), pp = proj(g, 1 + 0.18 * Math.sin(Math.PI * t));
          if (base.z > -0.05) { if (pen) x.lineTo(pp.x, pp.y); else x.moveTo(pp.x, pp.y); pen = true; last = pp; }
          else pen = false;
        }
        x.strokeStyle = j % 2 ? col.arcB : col.arcA; x.lineWidth = 1.6; x.stroke();
        if (prog < 1 && last) { x.beginPath(); x.arc(last.x, last.y, 3, 0, 7); x.fillStyle = col.fg; x.fill(); }
      });
      x.font = '10px ui-monospace, Menlo, monospace';
      cityList.forEach(function (c) {
        var p = proj(v3(c.lat, c.lon), 1);
        if (p.z <= 0) return;
        var isHome = data.now && c.city === data.now.city;
        x.beginPath(); x.arc(p.x, p.y, isHome ? 4 : 2.6, 0, 7);
        x.fillStyle = isHome ? col.home : col.city; x.fill();
        x.globalAlpha = Math.min(1, p.z * 2);
        x.fillStyle = col.fg; x.fillText(c.code, p.x + 5, p.y - 4);
        x.globalAlpha = 1;
      });
    }
    function loop() {
      if (visible) {
        if (!drag && !reduced) lam0 += 0.15;
        T++;
        draw();
      }
      requestAnimationFrame(loop);
    }
    cv.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, l: lam0, p: phi0 };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var scale = size / cv.getBoundingClientRect().width;
      lam0 = drag.l - (e.clientX - drag.x) * 0.5 * scale;
      phi0 = Math.max(-80, Math.min(80, drag.p + (e.clientY - drag.y) * 0.4 * scale));
      if (reduced) draw();
    });
    function up() { drag = null; }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe(cv);
    }
    draw();
    if (!reduced) requestAnimationFrame(loop);
  });

  // --- distance: "you are N km from me", from the browser time zone only -----------
  safe(function () {
    var box = document.getElementById('distance');
    var pick = document.getElementById('distance-pick');
    var data = readData();
    if (!box || !data || !data.now) return;
    var me = data.now;
    var Z = {
      'Europe/London': [51.5, -0.13, 'London'], 'Europe/Dublin': [53.35, -6.26, 'Dublin'],
      'Europe/Lisbon': [38.72, -9.14, 'Lisbon'], 'Europe/Madrid': [40.42, -3.7, 'Madrid'],
      'Europe/Paris': [48.86, 2.35, 'Paris'], 'Europe/Amsterdam': [52.37, 4.9, 'Amsterdam'],
      'Europe/Berlin': [52.52, 13.4, 'Berlin'], 'Europe/Prague': [50.08, 14.44, 'Prague'],
      'Europe/Vienna': [48.21, 16.37, 'Vienna'], 'Europe/Rome': [41.9, 12.5, 'Rome'],
      'Europe/Warsaw': [52.23, 21.01, 'Warsaw'], 'Europe/Budapest': [47.5, 19.04, 'Budapest'],
      'Europe/Belgrade': [44.8, 20.46, 'Belgrade'], 'Europe/Athens': [37.98, 23.73, 'Athens'],
      'Europe/Helsinki': [60.17, 24.94, 'Helsinki'], 'Europe/Stockholm': [59.33, 18.07, 'Stockholm'],
      'Europe/Riga': [56.95, 24.1, 'Riga'], 'Europe/Vilnius': [54.69, 25.28, 'Vilnius'],
      'Europe/Tallinn': [59.44, 24.75, 'Tallinn'], 'Europe/Minsk': [53.9, 27.56, 'Minsk'],
      'Europe/Kyiv': [50.45, 30.52, 'Kyiv'], 'Europe/Kiev': [50.45, 30.52, 'Kyiv'],
      'Europe/Moscow': [55.75, 37.62, 'Moscow'], 'Europe/Istanbul': [41.01, 28.98, 'Istanbul'],
      'Asia/Tbilisi': [41.72, 44.79, 'Tbilisi'], 'Asia/Yerevan': [40.18, 44.51, 'Yerevan'],
      'Asia/Baku': [40.41, 49.87, 'Baku'], 'Asia/Dubai': [25.2, 55.27, 'Dubai'],
      'Asia/Almaty': [43.24, 76.89, 'Almaty'], 'Asia/Tashkent': [41.3, 69.24, 'Tashkent'],
      'Asia/Kolkata': [28.61, 77.21, 'Delhi'], 'Asia/Bangkok': [13.75, 100.5, 'Bangkok'],
      'Asia/Ho_Chi_Minh': [10.82, 106.63, 'Ho Chi Minh City'], 'Asia/Makassar': [-8.65, 115.22, 'Bali'],
      'Asia/Singapore': [1.35, 103.82, 'Singapore'], 'Asia/Shanghai': [31.23, 121.47, 'Shanghai'],
      'Asia/Seoul': [37.57, 126.98, 'Seoul'], 'Asia/Tokyo': [35.68, 139.69, 'Tokyo'],
      'Australia/Sydney': [-33.87, 151.21, 'Sydney'], 'Africa/Cairo': [30.04, 31.24, 'Cairo'],
      'Africa/Johannesburg': [-26.2, 28.05, 'Johannesburg'], 'America/New_York': [40.71, -74.0, 'New York'],
      'America/Toronto': [43.65, -79.38, 'Toronto'], 'America/Chicago': [41.88, -87.63, 'Chicago'],
      'America/Los_Angeles': [34.05, -118.24, 'Los Angeles'], 'America/Mexico_City': [19.43, -99.13, 'Mexico City'],
      'America/Sao_Paulo': [-23.55, -46.63, 'São Paulo'], 'America/Argentina/Buenos_Aires': [-34.6, -58.38, 'Buenos Aires']
    };
    function offset(tz) {
      var d = new Date();
      var a = new Date(d.toLocaleString('en-US', { timeZone: tz }));
      var b = new Date(d.toLocaleString('en-US', { timeZone: me.tz }));
      return Math.round((a - b) / 36e5 * 2) / 2;
    }
    function km(a, b) {
      var D = Math.PI / 180, dl = (b[0] - a[0]) * D, dn = (b[1] - a[1]) * D;
      var h = Math.pow(Math.sin(dl / 2), 2) + Math.cos(a[0] * D) * Math.cos(b[0] * D) * Math.pow(Math.sin(dn / 2), 2);
      return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function render(tz) {
      var p = Z[tz], h = Math.floor(hourIn(me.tz));
      var awake = h >= 7 && h < 23 ? 'I am probably awake.' : 'I am probably asleep.';
      var clock = String(h).padStart(2, '0') + ':xx';
      var dh = 0;
      try { dh = offset(tz); } catch (e) { dh = 0; }
      var rel = dh === 0 ? 'in my time zone' : Math.abs(dh) + ' h ' + (dh > 0 ? 'ahead of' : 'behind') + ' me';
      if (!p) {
        box.innerHTML = '👋 Hello from <b>' + esc(tz || 'somewhere') + '</b>. You are ' + rel +
          '. I am in <b class="c">' + esc(me.city) + '</b>.';
        return;
      }
      var d = Math.round(km(p, [me.lat, me.lon]));
      if (d < 60) {
        box.innerHTML = '👋 You are in <b>' + esc(p[2]) + '</b>? So am I. Let’s get a coffee.';
        return;
      }
      box.innerHTML = '👋 Hello, <b>' + esc(p[2]) + '</b>. You are <b class="y">' +
        new Intl.NumberFormat('en').format(d) + ' km</b> from me and ' + rel + '.<br>' +
        '<span class="dim">It is ' + clock + ' in ' + esc(me.city) + '. ' + awake + '</span>';
    }
    var mine;
    try { mine = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { mine = ''; }
    if (pick) {
      var seen = {};
      Object.keys(Z).forEach(function (k) {
        if (seen[Z[k][2]]) return;
        seen[Z[k][2]] = 1;
        var o = document.createElement('option');
        o.value = k; o.textContent = Z[k][2];
        pick.appendChild(o);
      });
      if (Z[mine]) pick.value = mine; else { var o = document.createElement('option'); o.value = mine; o.textContent = 'your zone'; o.selected = true; pick.prepend(o); }
      pick.addEventListener('change', function () { render(pick.value); });
    }
    render(mine);
  });
})();
