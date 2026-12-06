// Pure FX decisions for the blog background scene. UMD: browser global + node (tests).
// Kept separate from scene.js so it can be unit-tested headlessly (tests/fx/fx-core.test.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FXCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var COUNTS = {
    hero: { fine: 60000, coarse: 16000 },
    ambient: { fine: 20000, coarse: 6000 },
    void: { fine: 30000, coarse: 8000 },
  };

  // env: { preset, reducedMotion, saveData, gpu, webgl2, query } -> 'off' | 'static' | preset.
  // First match wins: opt-out, data saving, no GPU backend, reduced motion, then the page preset.
  function fxMode(env) {
    if (env.query === 'off') return 'off';
    if (env.saveData) return 'off';
    if (!env.gpu && !env.webgl2) return 'off';
    if (env.reducedMotion) return 'static';
    return Object.prototype.hasOwnProperty.call(COUNTS, env.preset) ? env.preset : 'ambient';
  }

  // Particle budget per preset; coarse pointers (phones, tablets) get a smaller field.
  function particleCount(preset, coarsePointer) {
    var c = Object.prototype.hasOwnProperty.call(COUNTS, preset) ? COUNTS[preset] : COUNTS.ambient;
    return coarsePointer ? c.coarse : c.fine;
  }

  return { fxMode: fxMode, particleCount: particleCount };
});
