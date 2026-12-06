// FX decision unit tests. Run: `node tests/fx/fx-core.test.js` (part of `just test`).
'use strict';
const assert = require('assert');
const { fxMode, particleCount } = require('../../src/blog/web/static/fx/fx-core.js');

const ok = { preset: 'ambient', reducedMotion: false, saveData: false, gpu: true, webgl2: true, query: null };
const env = (over) => Object.assign({}, ok, over);

const cases = [
  ['query off disables', () => fxMode(env({ query: 'off' })), 'off'],
  ['query off beats a valid preset', () => fxMode(env({ query: 'off', preset: 'hero' })), 'off'],
  ['save-data disables', () => fxMode(env({ saveData: true })), 'off'],
  ['save-data beats reduced motion', () => fxMode(env({ saveData: true, reducedMotion: true })), 'off'],
  ['no gpu and no webgl2 disables', () => fxMode(env({ gpu: false, webgl2: false })), 'off'],
  ['no backend beats reduced motion', () => fxMode(env({ gpu: false, webgl2: false, reducedMotion: true })), 'off'],
  ['webgl2 alone is enough', () => fxMode(env({ gpu: false, webgl2: true, preset: 'void' })), 'void'],
  ['reduced motion is static', () => fxMode(env({ reducedMotion: true })), 'static'],
  ['reduced motion beats hero preset', () => fxMode(env({ reducedMotion: true, preset: 'hero' })), 'static'],
  ['hero preset', () => fxMode(env({ preset: 'hero' })), 'hero'],
  ['ambient preset', () => fxMode(env({ preset: 'ambient' })), 'ambient'],
  ['void preset', () => fxMode(env({ preset: 'void' })), 'void'],
  ['unknown preset falls back to ambient', () => fxMode(env({ preset: 'disco' })), 'ambient'],
  ['missing preset falls back to ambient', () => fxMode(env({ preset: undefined })), 'ambient'],
  ['unknown query is ignored', () => fxMode(env({ query: 'webgl', preset: 'hero' })), 'hero'],
  ['hero fine pointer count', () => particleCount('hero', false), 60000],
  ['hero coarse pointer count', () => particleCount('hero', true), 16000],
  ['ambient fine pointer count', () => particleCount('ambient', false), 20000],
  ['ambient coarse pointer count', () => particleCount('ambient', true), 6000],
  ['void fine pointer count', () => particleCount('void', false), 30000],
  ['void coarse pointer count', () => particleCount('void', true), 8000],
  ['unknown preset count is ambient (fine)', () => particleCount('disco', false), 20000],
  ['unknown preset count is ambient (coarse)', () => particleCount(undefined, true), 6000],
];

let failed = 0;
for (const [name, run, expected] of cases) {
  let got;
  try { got = run(); assert.strictEqual(got, expected); }
  catch (e) { failed++; console.error('FAIL:', name, '→ got', got, 'want', expected); }
}
if (failed) { console.error(`\n${failed}/${cases.length} fx-core tests failed`); process.exit(1); }
console.log(`fx-core tests passed (${cases.length}/${cases.length})`);
