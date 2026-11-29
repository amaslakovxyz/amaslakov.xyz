// Pure cursor-state logic for the world site. UMD: browser global + node (tests).
// Kept separate from app.js so it can be unit-tested headlessly (cursor.test.js).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MonolitCursor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // s: { scene, dragging, overMono, overPin } -> CSS cursor keyword.
  // Dragging the Monolith wins over everything; then per-scene hover affordances.
  function cursorFor(s) {
    if (!s) return 'default';
    if (s.dragging) return 'grabbing';
    if (s.scene === 'cover' && s.overMono) return 'grab';
    if (s.scene === 'city' && s.overPin) return 'pointer';
    return 'default';
  }
  return { cursorFor: cursorFor };
});
