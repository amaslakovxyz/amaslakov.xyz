// Cursor-state unit tests. Run: `just world-test`.
'use strict';
const assert = require('assert');
const { cursorFor } = require('../../src/blog/web/world/cursor.js');

const cases = [
  ['grab over Monolith on cover', { scene: 'cover', overMono: true }, 'grab'],
  ['default off Monolith on cover', { scene: 'cover', overMono: false }, 'default'],
  ['grabbing while dragging beats grab', { scene: 'cover', overMono: true, dragging: true }, 'grabbing'],
  ['grabbing while dragging anywhere', { scene: 'city', dragging: true }, 'grabbing'],
  ['pointer over a city pin', { scene: 'city', overPin: true }, 'pointer'],
  ['default off pins in city', { scene: 'city', overPin: false }, 'default'],
  ['no mono-grab in city', { scene: 'city', overMono: true }, 'default'],
  ['no pin-pointer on cover', { scene: 'cover', overPin: true }, 'default'],
  ['default in frame scene', { scene: 'frame', overMono: true, overPin: true }, 'default'],
  ['default on empty state', undefined, 'default'],
];

let failed = 0;
for (const [name, input, expected] of cases) {
  try { assert.strictEqual(cursorFor(input), expected); }
  catch (e) { failed++; console.error('FAIL:', name, '→ got', cursorFor(input), 'want', expected); }
}
if (failed) { console.error(`\n${failed}/${cases.length} cursor tests failed`); process.exit(1); }
console.log(`cursor tests passed (${cases.length}/${cases.length})`);
