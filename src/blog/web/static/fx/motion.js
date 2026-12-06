// Small pointer and text effects: text scramble, holographic avatar tilt, magnetic CTA.
// Off for prefers-reduced-motion; pointer effects need a fine pointer.
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var finePointer = window.matchMedia('(pointer: fine)').matches;

  // Scramble: characters resolve left to right; the final text is the original, byte for byte.
  var GLYPHS = '▓▒░<>/\\_#*+=';
  function scramble(el) {
    var text = el.textContent;
    var len = text.length;
    var t0 = performance.now();
    var DURATION = 900;
    el.setAttribute('aria-label', text);
    function step(now) {
      var t = Math.min(1, (now - t0) / DURATION);
      if (t >= 1) { el.textContent = text; return; }
      var out = '';
      for (var k = 0; k < len; k++) {
        var ch = text[k];
        var resolved = t >= (k / len) * 0.7 + 0.3;
        out += resolved || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = out;
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  document.querySelectorAll('[data-scramble]').forEach(scramble);

  if (!finePointer) return;

  // Holo tilt: CSS reads --rx/--ry (deg), --mx/--my (sheen position), --hover.
  document.querySelectorAll('.holo').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      var y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--rx', ((x - 0.5) * 24).toFixed(2) + 'deg');
      el.style.setProperty('--ry', ((0.5 - y) * 24).toFixed(2) + 'deg');
      el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      el.style.setProperty('--hover', '1');
    });
    el.addEventListener('pointerleave', function () {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--mx', '50%');
      el.style.setProperty('--my', '50%');
      el.style.setProperty('--hover', '0');
    });
  });

  // Magnetic: within 80 px of the center the element leans toward the pointer (max 8 px).
  var magnets = document.querySelectorAll('[data-magnetic]');
  if (!magnets.length) return;
  var clamp8 = function (v) { return Math.max(-8, Math.min(8, v)); };
  window.addEventListener('pointermove', function (e) {
    magnets.forEach(function (el) {
      var r = el.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2);
      var dy = e.clientY - (r.top + r.height / 2);
      var near = Math.hypot(dx, dy) < 80;
      el.style.setProperty('--tx', (near ? clamp8(dx * 0.25) : 0) + 'px');
      el.style.setProperty('--ty', (near ? clamp8(dy * 0.25) : 0) + 'px');
    });
  }, { passive: true });
})();
