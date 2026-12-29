/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   paint.js — Long lists without freezing the page
   The first rows are added right away (they fill the screen); the rest go in over the
   next frames, each one stopping as soon as it has used its share of the frame.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
(function (w) {
  const FIRST = 8, MAX = 16, MIN = 2, BUDGET_MS = 6;
  /* make(row) → element. current() false stops the paint (a newer one took over). */
  function paintInFrames(list, rows, make, { current, onBatch, onDone } = {}) {
    let cursor = 0;
    function batch(count, min) {
      const fragment = document.createDocumentFragment();
      const start = performance.now(), from = cursor;
      while (cursor < rows.length && cursor - from < count && (cursor - from < min || performance.now() - start < BUDGET_MS)) fragment.appendChild(make(rows[cursor++]));
      list.appendChild(fragment);
      if (onBatch) onBatch();
      if (cursor < rows.length) requestAnimationFrame(next);
      else if (onDone) onDone();
    }
    function next() { if (!current || current()) batch(MAX, MIN); }
    batch(FIRST, FIRST);
  }
  w.paintInFrames = paintInFrames;
})(window);
