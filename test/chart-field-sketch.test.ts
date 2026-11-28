import { test } from "node:test";
import assert from "node:assert/strict";
import { sketchHeights } from "../src/ui/chart-field-sketch.js";
import type { ColumnMeta } from "../src/worker/protocol.js";

const histogram = (bins: number[]): ColumnMeta["histogram"] => ({ bins, min: 0, max: 1, symlog: false, below: 0, above: 0, p05: 0, p95: 1 });

test("a number sketches its own histogram, scaled to its tallest bin", () => {
  const sketch = sketchHeights({ histogram: histogram([1, 3, 2, 2, 4, 4, 1, 1, 0, 2, 0, 0, 1, 1, 0, 0]), categories: null }, "measure");
  assert.equal(sketch?.shape, "bars");
  assert.deepEqual(sketch?.heights, [0.5, 0.5, 1, 0.25, 0.25, 0, 0.25, 0]);
});

test("a date sketches its rows over time as a line", () => {
  const sketch = sketchHeights({ histogram: histogram([0, 2, 4, 2]), categories: null }, "time");
  assert.equal(sketch?.shape, "area");
  assert.deepEqual(sketch?.heights, [0, 0.5, 1, 0.5]);
});

test("a category sketches its biggest values, biggest first", () => {
  const sketch = sketchHeights({ histogram: null, categories: { labels: ["a", "b", "c"], counts: [5, 20, 10] } }, "cat-low");
  assert.deepEqual(sketch?.heights, [1, 0.5, 0.25]);
});

test("an ID, or a field with nothing profiled, gets no sketch rather than a made-up one", () => {
  assert.equal(sketchHeights({ histogram: histogram([1, 1]), categories: null }, "id"), null);
  assert.equal(sketchHeights({ histogram: null, categories: null }, "measure"), null);
  assert.equal(sketchHeights({ histogram: histogram([0, 0]), categories: null }, "measure"), null);
});
