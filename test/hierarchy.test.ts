import { test } from "node:test";
import assert from "node:assert/strict";
import type { ColumnData } from "../src/data/column.js";
import { buildHierarchy, rollupChains } from "../src/data/hierarchy.js";

/** Just the fields the hierarchy reads. */
function column(values: string[]): ColumnData {
  return { raw: values, nullMask: { get: (row: number) => values[row] === "" } } as unknown as ColumnData;
}

const country = column(["US", "US", "US", "France", "France", "Italy", ""]);
const province = column(["California", "California", "Oregon", "Bordeaux", "Burgundy", "Tuscany", "Tuscany"]);
const ids = Uint32Array.from([0, 1, 2, 3, 4, 5, 6]);

test("rows nest level by level, biggest first, blanks counted", () => {
  const root = buildHierarchy([country, province], null, ids);
  assert.equal(root.value, 7);
  assert.deepEqual(root.children.map((c) => [c.label, c.value]), [["US", 3], ["France", 2], ["(blank)", 1], ["Italy", 1]]);
  assert.deepEqual(root.children[0]!.children.map((c) => [c.label, c.value]), [["California", 2], ["Oregon", 1]]);
});

test("a number column sizes the branches; missing numbers are left out", () => {
  const price = Float64Array.from([10, 20, 5, 100, 50, NaN, 1]);
  const root = buildHierarchy([country, province], price, ids);
  assert.equal(root.value, 186);
  assert.equal(root.rows, 6);
  assert.deepEqual(root.children.map((c) => c.label), ["France", "US", "(blank)"]);
});

test("past the cap, the smallest children gather into one 'more' branch", () => {
  const root = buildHierarchy([country], null, ids, 2);
  assert.deepEqual(root.children.map((c) => [c.label, c.value, c.more]), [["US", 3, undefined], ["France", 2, undefined], ["2 more", 2, 2]]);
});

test("roll-ups chain into the longest paths, top level first", () => {
  // region 3 › province 2 › country 1, region › country implied; taster 5 › handle 4 on its own.
  const chains = rollupChains([
    { child: 3, parent: 2 }, { child: 2, parent: 1 }, { child: 3, parent: 1 }, { child: 5, parent: 4 },
  ]);
  assert.deepEqual(chains, [[1, 2, 3], [4, 5]]);
});
