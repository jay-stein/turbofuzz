import assert from "node:assert/strict";
import { test } from "node:test";
import { foldCategories, groupPlaces, NO_CODE } from "../src/data/chart-series.js";

const isNull = (value: string): boolean => value.trim() === "";

test("a text column keeps its most common values, the rest become Other, ranked on the whole column", () => {
  const raw = ["c", "a", "a", "b", "b", "b", "d", "", "e"];
  const folded = foldCategories(raw, isNull, 3);
  // b 3, a 2, then a tie of one row each broken alphabetically: (empty) sorts before c.
  assert.deepEqual(folded.labels, ["b", "a", "(empty)", "Other"]);
  assert.deepEqual(folded.counts, [3, 2, 1, 3]);
  assert.equal(folded.other, true);
  assert.deepEqual(Array.from(folded.codes), [3, 1, 1, 0, 0, 0, 3, 2, 3]);
});

test("few enough values keep every one, with no Other", () => {
  const folded = foldCategories(["x", "y", "x"], isNull, 10);
  assert.deepEqual(folded.labels, ["x", "y"]);
  assert.equal(folded.other, false);
  assert.ok(!Array.from(folded.codes).includes(NO_CODE));
});

test("one dot per place counts the rows of each value there, most common first, and takes that one's colour and shape", () => {
  // Places: (0,0) holds a, a, b; (1,1) holds b only.
  const x = Float64Array.from([0, 0, 0, 1]);
  const y = Float64Array.from([0, 0, 0, 1]);
  const ids = Uint32Array.from([0, 1, 2, 3]);
  const colour = Uint16Array.from([0, 0, 1, 1]);
  const shape = Uint16Array.from([1, 0, 0, NO_CODE]);
  const result = groupPlaces(x, y, ids, null, "count", 100, undefined, { color: colour, shape });
  assert.equal(result.shown, 2);
  const mix = result.colorMix!;
  assert.deepEqual(Array.from(mix.offsets), [0, 2, 3]);
  assert.deepEqual(Array.from(mix.codes), [0, 1, 1]);
  assert.deepEqual(Array.from(mix.counts), [2, 1, 1]);
  assert.deepEqual(Array.from(result.colorCodes!), [0, 1]);
  // Shape 0 twice beats shape 1 once; the second place has no shape value.
  assert.deepEqual(Array.from(result.shapeCodes!), [0, NO_CODE]);
});

test("a place map with no category asked for carries no mix", () => {
  const result = groupPlaces(Float64Array.from([0]), Float64Array.from([0]), Uint32Array.from([0]), null, "count", 10);
  assert.equal(result.colorMix, undefined);
  assert.equal(result.colorCodes, null);
});
