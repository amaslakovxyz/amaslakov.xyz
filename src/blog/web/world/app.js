// Монолит — world site. Canvas 2D spectacle engine + flow.
// Loads content/characters.json (exported from the art repo). No dependencies, DOM-safe.
// Design: art/3-ops/spectacle-design.md.
'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;

  const C = {
    void: '#0C0A08', bg: '#14100D', text: '#EDE4D6', muted: '#B4A48D',
    accent: '#F04A23', cyan: '#5AC8D8', magenta: '#E0468A', gold: '#C9A24B', brass: '#8A6E3A'
  };
  const MONO = 'ui-monospace,"SFMono-Regular","PT Mono",Menlo,monospace';
  function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }

  const cv = $('#stage'), ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  addEventListener('resize', () => { resize(); if (reduce) paintOnce(); });
  resize();

  // ── overture monolith anchor (shared by draw + hit-test) ──
  const monoCX = () => W / 2, monoCY = () => H * 0.34, monoScale = () => Math.min(W, H) * 0.11;
  function monoHit(x, y) { return Math.hypot(x - monoCX(), y - monoCY()) < monoScale() * 2.4; }

  // ── pointer + monolith drag-rotation ──
  const M = { x: W / 2, y: H / 2, active: false };
  const monoRot = { x: -0.35, y: 0.5 };
  let pulses = [], dragging = false, lastPX = 0, lastPY = 0;
  let cityPins = [];
  let scene = 'cover'; // cover | enter | city | frame
  let clock = 0, transStart = -1;   // enter-dive timeline
  const nodeImgs = {};              // id -> Image (city mini-icons)

  // Cursor lives on <body>: the transparent #cover / #city overlays sit above the
  // canvas and intercept hover, so a cursor set on the canvas would never show.
  function updateCursor() {
    document.body.style.cursor = MonolitCursor.cursorFor({
      scene, dragging,
      overMono: scene === 'cover' && monoHit(M.x, M.y),
      overPin: scene === 'city' && cityPins.some(p => Math.hypot(M.x - p.x, M.y - p.y) < 20)
    });
  }
  addEventListener('pointermove', (e) => {
    M.x = e.clientX; M.y = e.clientY; M.active = true;
    if (dragging) {
      monoRot.y += (e.clientX - lastPX) * 0.008; monoRot.x += (e.clientY - lastPY) * 0.008;
      lastPX = e.clientX; lastPY = e.clientY;
    }
    updateCursor();
  });
  addEventListener('pointerdown', (e) => {
    if (scene === 'cover') {
      if (monoHit(e.clientX, e.clientY)) { dragging = true; lastPX = e.clientX; lastPY = e.clientY; updateCursor(); return; }
      pulses.push({ x: e.clientX, y: e.clientY, t: 0 });
    } else if (scene === 'city') {
      for (const p of cityPins) { if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 20) { openFrame(p.id); return; } }
    }
  });
  addEventListener('pointerup', () => { if (dragging) { dragging = false; updateCursor(); } });

  // ── rhombicuboctahedron geometry (24 verts: perms of (±1,±1,±(1+√2))) ──
  const S = 1 + Math.SQRT2;
  const verts = [];
  for (const p of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-S, S]) {
      const t = [0, 0, 0]; t[p[0]] = a; t[p[1]] = b; t[p[2]] = c; verts.push(t);
    }
  }
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const edges = [], tris = [], EPS = 0.04;
  for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++)
    if (Math.abs(dist3(verts[i], verts[j]) - 2) < EPS) edges.push([i, j]);
  for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) for (let k = j + 1; k < verts.length; k++)
    if (Math.abs(dist3(verts[i], verts[j]) - 2) < EPS && Math.abs(dist3(verts[j], verts[k]) - 2) < EPS && Math.abs(dist3(verts[i], verts[k]) - 2) < EPS)
      tris.push([i, j, k]);

  // ── wave field (Chladni, centred on the Monolith) ──
  function drawWave(t) {
    const cx = monoCX(), cy = monoCY();
    const step = W < 720 ? 15 : 14;
    const period = 3.0, phase = (t % period) / period;
    const ringR = phase * Math.hypot(W, H) * 0.55, ringAmp = (1 - phase) * (1 - phase);
    for (let y = 0; y < H; y += step) {
      for (let x = 0; x < W; x += step) {
        const dC = Math.hypot(x - cx, y - cy);
        const nx = (x / W) * Math.PI, ny = (y / H) * Math.PI;
        const n = 3 + Math.sin(t * 0.25) * 1.5, m = 4 + Math.cos(t * 0.2) * 1.5;
        let v = Math.sin(n * nx) * Math.sin(m * ny) - Math.sin(m * nx) * Math.sin(n * ny);
        if (M.active) { const dm = Math.hypot(x - M.x, y - M.y); v += Math.exp(-dm / 150) * Math.sin(dm * 0.11 - t * 3.0) * 1.3; }
        let pv = 0; for (const p of pulses) { const dp = Math.hypot(x - p.x, y - p.y); pv += Math.exp(-Math.abs(dp - p.t * 6) / 26) * 1.3; }
        const ring = Math.exp(-Math.abs(dC - ringR) / 20) * ringAmp;
        const a = Math.max(0, 0.5 - Math.abs(v)) * 1.15 + ring * 0.5 + pv * 0.4;
        if (a < 0.03) continue;
        ctx.fillStyle = hexA(C.text, Math.min(a, 0.9));
        const jx = ((x * 13 + y * 7) % 3) - 1, jy = ((x * 7 + y * 13) % 3) - 1;
        ctx.fillRect(x + jx * 0.5, y + jy * 0.5, 1.0, 1.0);
      }
    }
  }

  // ── Monolith ──
  function drawMonolith() {
    const cx = monoCX(), cy = monoCY(), scale = monoScale();
    if (!dragging && !reduce) monoRot.y += 0.004;
    const cosY = Math.cos(monoRot.y), sinY = Math.sin(monoRot.y), cosX = Math.cos(monoRot.x), sinX = Math.sin(monoRot.x);
    const focal = 6;
    const proj = verts.map(v => {
      const x1 = v[0] * cosY - v[2] * sinY, z1 = v[0] * sinY + v[2] * cosY;
      const y1 = v[1] * cosX - z1 * sinX, z2 = v[1] * sinX + z1 * cosX;
      const pf = focal / (focal - z2 * 0.5);
      return { sx: cx + x1 * scale * pf, sy: cy + y1 * scale * pf, z: z2, pf };
    });
    const faces = tris.map(f => ({ f, zc: (proj[f[0]].z + proj[f[1]].z + proj[f[2]].z) / 3 })).sort((a, b) => a.zc - b.zc);
    for (const { f, zc } of faces) {
      const a = proj[f[0]], b = proj[f[1]], c = proj[f[2]], depth = (zc + S) / (2 * S);
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.lineTo(c.sx, c.sy); ctx.closePath();
      const g = ctx.createLinearGradient(a.sx, a.sy, c.sx, c.sy);
      g.addColorStop(0, hexA(C.cyan, 0.05 + depth * 0.10)); g.addColorStop(1, hexA(C.accent, 0.03 + depth * 0.06));
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.lineWidth = 1;
    for (const [i, j] of edges) {
      const a = proj[i], b = proj[j], depth = ((a.z + b.z) / 2 + S) / (2 * S);
      ctx.strokeStyle = hexA(C.cyan, 0.12 + depth * 0.55);
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
    }
    for (const p of proj) { if (p.z < 0.2) continue; ctx.fillStyle = hexA(C.text, 0.25 + (p.z / S) * 0.5); ctx.beginPath(); ctx.arc(p.sx, p.sy, 1.2 + p.pf * 0.8, 0, 7); ctx.fill(); }
    const gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, scale * 1.4);
    gg.addColorStop(0, hexA(C.cyan, 0.10)); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, scale * 1.4, 0, 7); ctx.fill();
  }

  // ── Storm (de Jong haze + lightning) — fills the Monolith during the enter dive ──
  let bolts = [];
  function drawStorm(t, k, cx, cy, sc) {
    if (k <= 0.01) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const a = 1.7 + Math.sin(t * 0.6) * 0.7, b = -1.8 + Math.cos(t * 0.5) * 0.6, c = 1.5 + Math.sin(t * 0.4) * 0.5, d = -1.9 + Math.cos(t * 0.45) * 0.5;
    let x = 0.1, y = 0.1;
    for (let i = 0; i < 1800; i++) {
      const nx = Math.sin(a * y) - Math.cos(b * x), ny = Math.sin(c * x) - Math.cos(d * y);
      x = nx; y = ny;
      ctx.fillStyle = hexA(i % 5 === 0 ? C.cyan : C.magenta, 0.05 * k);
      ctx.beginPath(); ctx.arc(cx + x * sc * 0.42, cy + y * sc * 0.42, 1.6, 0, 7); ctx.fill();
    }
    const rad = sc * 0.55;
    if (!reduce && Math.random() < 0.12 * k) bolts.push({ pts: jaggedPath(insidePt(cx, cy, rad), insidePt(cx, cy, rad)), life: 6 });
    for (const bt of bolts) {
      const a2 = Math.min(1, bt.life / 4);
      ctx.strokeStyle = hexA(C.cyan, 0.25 * a2); ctx.lineWidth = 3; strokePath(bt.pts);
      ctx.strokeStyle = hexA(C.text, 0.9 * a2); ctx.lineWidth = 1; strokePath(bt.pts);
      bt.life--;
    }
    bolts = bolts.filter(b => b.life > 0);
    ctx.restore();
  }
  function insidePt(cx, cy, r) { const a = Math.random() * 7, rr = Math.random() * r; return { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr }; }
  function jaggedPath(p1, p2) { const pts = [p1], seg = 5; for (let i = 1; i < seg; i++) { const f = i / seg; pts.push({ x: p1.x + (p2.x - p1.x) * f + (Math.random() - 0.5) * 20, y: p1.y + (p2.y - p1.y) * f + (Math.random() - 0.5) * 20 }); } pts.push(p2); return pts; }
  function strokePath(pts) { ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke(); }

  // ── City (bird's-eye) ──
  function label(x, y, txt) { ctx.font = '500 10px ' + MONO; ctx.fillStyle = hexA(C.muted, 0.85); ctx.fillText(txt, x, y); }
  function drawCity(t) {
    const cx = W / 2 - (M.x - W / 2) * 0.02, cy = H * 0.5 - (M.y - H / 2) * 0.02, R = Math.min(W, H) * 0.42;
    ctx.fillStyle = hexA(C.brass, 0.18);
    for (let i = 0; i < 420; i++) { const ang = i * 2.399, rr = R * (1.02 + (i % 7) * 0.012); ctx.fillRect(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, 1.4, 1.4); }
    for (let k = 1; k <= 5; k++) { ctx.strokeStyle = hexA(C.muted, 0.10); ctx.beginPath(); ctx.arc(cx, cy, R * k / 5.5, 0, 7); ctx.stroke(); }
    ctx.strokeStyle = hexA(C.muted, 0.08);
    for (let k = 0; k < 16; k++) { const ang = k * Math.PI / 8; ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * R * 0.16, cy + Math.sin(ang) * R * 0.16); ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R); ctx.stroke(); }
    ctx.strokeStyle = hexA(C.cyan, 0.10);
    for (let k = 0; k < 10; k++) { let bx = cx, by = cy, ba = k * 0.62 + t * 0.02; ctx.beginPath(); ctx.moveTo(bx, by); for (let s = 0; s < 5; s++) { ba += Math.sin(s * 1.3 + k) * 0.4; bx += Math.cos(ba) * R * 0.06; by += Math.sin(ba) * R * 0.06; ctx.lineTo(bx, by); } ctx.stroke(); }
    const step = W < 720 ? 26 : 22;
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) { const d = Math.hypot(x - cx, y - cy); if (d > R * 1.05) continue; const a = Math.max(0, Math.sin(d * 0.045 - t * 1.2)) * 0.28; if (a < 0.03) continue; ctx.fillStyle = hexA(C.cyan, a); ctx.fillRect(x - 1, y - 1, 2, 2); }
    ctx.strokeStyle = hexA(C.accent, 0.5); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R * 0.15, 0, 7); ctx.stroke(); ctx.lineWidth = 1;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.2); ctx.strokeStyle = hexA(C.cyan, 0.9); ctx.strokeRect(-8, -8, 16, 16); ctx.restore();
    const tx = cx + R * 0.24, ty = cy - R * 0.22, pr = 3 + Math.abs(Math.sin(t * 1.6)) * 3;
    ctx.fillStyle = hexA(C.accent, 0.9); ctx.beginPath(); ctx.arc(tx, ty, pr, 0, 7); ctx.fill();
    ctx.strokeStyle = hexA(C.accent, 0.25); ctx.beginPath(); ctx.arc(tx, ty, pr + 8, 0, 7); ctx.stroke();
    label(tx + 8, ty - 6, 'БАШНЯ'); label(cx - 14, cy + R * 0.15 + 16, 'КРАТЕР');
    cityPins = [];
    ready.forEach((c, i) => {
      const pos = PIN_POS[c.id] || { a: -Math.PI / 2 + i * (2 * Math.PI / Math.max(ready.length, 1)), r: 0.55 };
      const px = cx + Math.cos(pos.a) * R * pos.r, py = cy + Math.sin(pos.a) * R * pos.r;
      cityPins.push({ x: px, y: py, id: c.id });
      const hot = M.active && Math.hypot(M.x - px, M.y - py) < 20;
      const r = hot ? 18 : 14, im = nodeImgs[c.id];
      if (im && im.complete && im.naturalWidth) {
        ctx.save(); ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.closePath(); ctx.clip();
        ctx.drawImage(im, px - r, py - r, r * 2, r * 2); ctx.restore();
      } else {
        ctx.fillStyle = hexA(C.gold, 0.9); ctx.beginPath(); ctx.arc(px, py, r * 0.7, 0, 7); ctx.fill();
      }
      ctx.lineWidth = hot ? 2 : 1; ctx.strokeStyle = hexA(C.gold, hot ? 0.95 : 0.55);
      ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.stroke(); ctx.lineWidth = 1;
      if (hot) { ctx.strokeStyle = hexA(C.gold, 0.4); ctx.beginPath(); ctx.arc(px, py, r + 5, 0, 7); ctx.stroke(); }
      label(px + r + 6, py + 4, (c.name || '').toUpperCase() + (hot ? '  ▸' : ''));
    });
  }
  const PIN_POS = { 'jazzoded': { a: -0.5, r: 0.55 }, 'reverse-man': { a: 2.3, r: 0.62 }, 'babka-lyudmila': { a: 3.7, r: 0.5 } };

  // ── Frame card (пьеса → Излом) ──
  let frameTimers = [], currentChar = null, izTimer = null;
  function playMono(lines) {
    const box = $('#fcMono'); box.replaceChildren();
    frameTimers.forEach(clearTimeout); frameTimers = [];
    (lines || []).forEach((ln, i) => {
      const p = el('p', null, '«' + ln + '»'); box.appendChild(p);
      if (reduce) { p.classList.add('on'); }
      else { frameTimers.push(setTimeout(() => p.classList.add('on'), 350 + i * 950)); }
    });
  }
  function clearMono() { frameTimers.forEach(clearTimeout); frameTimers = []; if (izTimer) { clearTimeout(izTimer); izTimer = null; } }

  // Излом — the choice that follows the played scene
  function resetIzlom() {
    $('#fcIzlom').hidden = true; $('#izResponse').hidden = true;
    $('#izChoices').replaceChildren();
    $('#izLine').textContent = ''; $('#izReveal').textContent = '';
  }
  function buildIzlom(c) {
    resetIzlom();
    if (!c.izlom || !Array.isArray(c.izlom.choices)) return;
    $('#izPrompt').textContent = c.izlom.prompt || '';
    const box = $('#izChoices');
    c.izlom.choices.forEach((ch) => {
      const b = el('button', 'iz-choice');
      b.appendChild(el('span', 'k', ch.key)); b.appendChild(document.createTextNode(ch.action));
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => pickChoice(c, ch, b));
      box.appendChild(b);
    });
  }
  function scheduleIzlom(c) {
    if (!c.izlom) return;
    const n = (c.monologue || []).length;
    izTimer = setTimeout(() => { if (currentChar === c) { $('#fcIzlom').hidden = false; $('.fc-body').classList.add('expanded'); } }, reduce ? 400 : 350 + (n - 1) * 950 + 1100);
  }
  function voiceIndex(c, name) { return (c.parliament && name) ? c.parliament.voices.findIndex(v => v.name === name) : -1; }
  function pickChoice(c, ch, btn) {
    $('#izChoices').querySelectorAll('.iz-choice').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
    $('#izLine').textContent = '«' + ch.line + '»';
    $('#izReveal').textContent = ch.reveal || '';
    $('#izResponse').hidden = false;
    // effect: surface the parliament, shift the NPC-meter, flash the voice
    if (c.parliament) {
      openParliament(c);
      const base = c.parliament.npc_ratio || 0;
      npcTarget = Math.max(0, Math.min(1, base + (ch.npc || 0)));
      if (reduce) npcShown = npcTarget;
      parlSel = voiceIndex(c, ch.voice);
      if (parlSel >= 0) showParlLine(c.parliament.voices[parlSel]);
      if (reduce) paintOnce();
    }
  }
  function openParliament(c) {
    if (!c.parliament) return;
    parlOpen = true; $('#fcParliament').hidden = false; $('#fcParl').textContent = 'скрыть парламент ▾';
    $('.fc-body').classList.add('expanded');
    buildParliament(c);
    if (!parlLine.parentNode) $('#fcParliament').appendChild(parlLine);
    sizeParl();
  }

  function openFrame(id) {
    const c = byId[id]; if (!c) return; currentChar = c;
    const img = $('#fcImg'); img.src = 'content/img/' + c.image; img.alt = c.name;
    $('#fcName').textContent = c.name;
    $('#fcLoop').textContent = c.loop || '';
    $('#fcPlate').textContent = c.name;
    parlOpen = false; $('#fcParliament').hidden = true; parlSel = -1;
    const hasParl = c.parliament && Array.isArray(c.parliament.voices) && c.parliament.voices.length;
    $('#fcParl').hidden = !hasParl;
    buildIzlom(c);
    $('.fc-body').classList.remove('expanded');
    $('.fc-body').scrollTop = 0;
    $('#framecard').hidden = false;
    scene = 'frame';
    playMono(c.monologue);
    scheduleIzlom(c);
  }
  function closeFrame() { $('#framecard').hidden = true; clearMono(); parlOpen = false; resetIzlom(); showCity(); }

  // ── inner parliament (mini-canvas) ──
  const pcv = $('#parlCanvas'), pctx = pcv.getContext('2d');
  let parlOpen = false, parlSel = -1, PW = 0, PH = 0, npcBase = 0, npcTarget = 0, npcShown = 0;
  function sizeParl() {
    PW = pcv.clientWidth || 400; PH = 140;
    pcv.width = PW * DPR; pcv.height = PH * DPR; pctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function buildParliament(c) {
    const box = $('#parlVoices'); box.replaceChildren();
    c.parliament.voices.forEach((v, i) => {
      const b = el('button', 'parl-voice', v.name);
      b.style.color = v.color; b.style.borderColor = v.color;
      b.addEventListener('click', () => { parlSel = i; showParlLine(v); });
      box.appendChild(b);
    });
    npcBase = c.parliament.npc_ratio || 0; npcTarget = npcBase; npcShown = npcBase;
    $('#parlMeter').textContent = 'NPC-метр · ' + Math.round(npcBase * 100) + '% сценария — чем выше, тем ровнее линия';
    parlLine.textContent = ''; parlLine.style.color = C.muted;
  }
  const parlLine = el('p', 'parl-meter');
  function showParlLine(v) { parlLine.textContent = '«' + v.line + '»'; parlLine.style.color = v.color; parlLine.style.fontStyle = 'italic'; }
  function drawParliament(t) {
    const c = currentChar; if (!c || !c.parliament) return;
    npcShown += (npcTarget - npcShown) * 0.06; // animate meter toward the chosen outcome
    pctx.clearRect(0, 0, PW, PH);
    const voices = c.parliament.voices, npc = npcShown, n = voices.length;
    const pct = Math.round(npcShown * 100), d = npcShown - npcBase;
    $('#parlMeter').textContent = 'NPC-метр · ' + pct + '% сценария' + (Math.abs(d) < 0.005 ? ' — чем выше, тем ровнее линия' : (d > 0 ? ' ▲' : ' ▼'));
    const x0 = 4, x1 = PW - 4, rowH = PH / n;
    voices.forEach((v, i) => {
      const yc = rowH * (i + 0.5), sel = parlSel === i;
      const breath = 0.55 + 0.45 * Math.sin(t * 0.6 + i * 1.7);
      const amp = rowH * 0.34 * (sel ? 1.0 : (1 - npc) * breath * 0.9 + 0.05);
      const freq = 0.03 + 0.014 * i, speed = sel ? 3.0 : 1.0 + 0.35 * i;
      pctx.setLineDash([2, 5]); pctx.strokeStyle = hexA(C.accent, 0.14);
      pctx.beginPath(); pctx.moveTo(x0, yc); pctx.lineTo(x1, yc); pctx.stroke(); pctx.setLineDash([]);
      pctx.beginPath();
      for (let x = x0; x <= x1; x += 3) {
        const yy = Math.sin(x * freq - t * speed) * amp + Math.sin(x * freq * 2.4 - t * speed * 1.5) * amp * 0.32;
        const y = yc - yy; if (x === x0) pctx.moveTo(x, y); else pctx.lineTo(x, y);
      }
      pctx.strokeStyle = hexA(v.color, sel ? 1 : 0.4 + (1 - npc) * 0.3); pctx.lineWidth = sel ? 1.9 : 1.1; pctx.stroke();
    });
  }

  // ── scene navigation ──
  function hardClear() { ctx.fillStyle = C.void; ctx.fillRect(0, 0, W, H); } // kill trail ghosts on scene change
  function showCover() { scene = 'cover'; $('#cover').hidden = false; $('#city').hidden = true; $('#framecard').hidden = true; clearMono(); hardClear(); updateCursor(); if (reduce) paintOnce(); }
  function showCity() { scene = 'city'; $('#cover').hidden = true; $('#city').hidden = false; $('#framecard').hidden = true; clearMono(); hardClear(); updateCursor(); if (reduce) paintOnce(); }
  // Enter: the Monolith fills with the storm, then we dive into the city.
  function startEnter() {
    if (scene === 'enter') return;
    $('#cover').hidden = true; updateCursor();
    if (reduce) { showCity(); return; }
    scene = 'enter'; transStart = clock; bolts = [];
  }
  function preloadIcons() { ready.forEach(c => { if (c.node) { const im = new Image(); im.src = 'content/img/' + c.node; nodeImgs[c.id] = im; } }); }

  // ── render ──
  function frame(t) {
    clock = t;
    if (scene === 'frame') { if (parlOpen) drawParliament(t); return; } // framecard (DOM) covers canvas
    if (scene === 'enter') { drawEnter(t); return; }
    ctx.fillStyle = hexA(C.void, 0.28); ctx.fillRect(0, 0, W, H);
    if (scene === 'cover') { drawWave(t); drawMonolith(); }
    else if (scene === 'city') { drawCity(t); }
    pulses.forEach(p => p.t += 1); pulses = pulses.filter(p => p.t < 60);
  }
  // enter dive: storm fills the Monolith, camera zooms into its core, fades to the city
  function drawEnter(t) {
    const p = Math.min(1, (t - transStart) / 1.7);
    ctx.fillStyle = hexA(C.void, 0.3); ctx.fillRect(0, 0, W, H);
    const cx = monoCX(), cy = monoCY();
    ctx.save();
    const zoom = 1 + p * p * 8;
    ctx.translate(cx, cy); ctx.scale(zoom, zoom); ctx.translate(-cx, -cy);
    drawWave(t);
    drawStorm(t, Math.min(1, p * 1.4), cx, cy, monoScale());
    drawMonolith();
    ctx.restore();
    if (p > 0.5) { ctx.fillStyle = hexA(C.void, (p - 0.5) / 0.5); ctx.fillRect(0, 0, W, H); }
    if (p >= 1) { bolts = []; showCity(); }
  }
  let running = true;
  function loop(ts) { if (!running) return; frame(ts * 0.001); if (!reduce) requestAnimationFrame(loop); }
  function paintOnce() { ctx.fillStyle = C.void; ctx.fillRect(0, 0, W, H); frame(6.0); if (parlOpen) drawParliament(6.0); }
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running && !reduce) requestAnimationFrame(loop); });

  // ── boot ──
  let ready = [];
  const byId = {};
  async function boot() {
    let data;
    try { data = await (await fetch('content/characters.json', { cache: 'no-cache' })).json(); }
    catch (e) { $('#logline').textContent = 'не удалось загрузить мир'; return; }

    $('#logline').textContent = data.monolith.logline;
    $('#sub').textContent = data.monolith.sub;
    $('#enter').textContent = data.monolith.enter || 'войти в город';

    ready = data.characters.filter(c => c.status === 'ready');
    ready.forEach(c => { byId[c.id] = c; });
    preloadIcons();

    // wiring
    $('#enter').addEventListener('click', startEnter);
    $('#cityBack').addEventListener('click', showCover);
    $('#fcClose').addEventListener('click', closeFrame);
    $('#fcReplay').addEventListener('click', () => { if (currentChar) { clearMono(); resetIzlom(); playMono(currentChar.monologue); scheduleIzlom(currentChar); } });
    $('#fcParl').addEventListener('click', () => {
      parlOpen = !parlOpen; $('#fcParliament').hidden = !parlOpen;
      $('#fcParl').textContent = parlOpen ? 'скрыть парламент ▾' : 'внутренний парламент ▸';
      if (parlOpen) { $('.fc-body').classList.add('expanded'); buildParliament(currentChar); if (!parlLine.parentNode) $('#fcParliament').appendChild(parlLine); sizeParl(); if (reduce) paintOnce(); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && scene === 'frame') closeFrame(); });

    if (reduce) paintOnce(); else requestAnimationFrame(loop);
  }
  boot();
})();
