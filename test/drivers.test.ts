import { test } from "node:test";
import assert from "node:assert/strict";
import type { ColumnData } from "../src/data/column.js";
import { computeDrivers } from "../src/data/drivers.js";

/** Just the fields the drivers read. */
function column(raw: string[]): ColumnData {
  const nums = Float64Array.from(raw, (v) => (v === "" ? NaN : Number(v)));
  return { raw, nullMask: { get: (row: number) => raw[row] === "" }, numbers: () => nums } as unknown as ColumnData;
}

// 400 rows. Price is set by region (North 100, South 200, East 300) plus noise, and rises 2 per unit of size;
// "ticket" has a value per row; "coin" is noise.
const N = 400;
const noise = (i: number, k: number): number => (((i * k) % 97) - 48) / 4;
const region = Array.from({ length: N }, (_, i) => ["North", "South", "East"][(i * 7) % 3]!);
const size = Array.from({ length: N }, (_, i) => (i * 37) % 50);
const price = region.map((r, i) => String((r === "North" ? 100 : r === "South" ? 200 : 300) + 2 * size[i]! + noise(i, 31)));
const columns = [
  column(price),
  column(region),
  column(size.map(String)),
  column(Array.from({ length: N }, (_, i) => `T${i}`)),
  column(Array.from({ length: N }, (_, i) => ((i * 13) % 2 === 0 ? "heads" : "tails"))),
];
const ids = Uint32Array.from({ length: N }, (_, i) => i);
const result = computeDrivers(columns, 0, [
  { column: 1, kind: "category" }, { column: 2, kind: "number" }, { column: 3, kind: "category" }, { column: 4, kind: "category" },
], ids);
const of = (c: number) => result.drivers.find((d) => d.column === c)!;

test("a real driver explains a big share and holds on new rows", () => {
  const r = of(1);
  assert.ok(r.share > 0.7, `region share ${r.share}`);
  assert.ok(r.fresh > 0.65, `region on new rows ${r.fresh}`);
  assert.equal(r.levels, 3);
  assert.deepEqual(r.groups.map((g) => g.label).sort(), ["East", "North", "South"]);
  assert.equal(result.drivers[0]!.column, 1, "ranked first");
});

test("a number driver gets r², its line and five bands that rise", () => {
  const s = of(2);
  assert.ok(s.r! > 0.1 && s.slope! > 1 && s.slope! < 3, `slope ${s.slope}`);
  assert.equal(s.groups.length, 5);
  assert.ok(s.groups[4]!.mean > s.groups[0]!.mean);
  assert.ok(Math.abs(s.share - s.r! * s.r!) < 1e-12);
});

test("a value per row explains everything on its own rows and nothing on new ones", () => {
  const t = of(3);
  assert.ok(t.share > 0.999, `ticket share ${t.share}`);
  assert.equal(t.fresh, 0);
  assert.ok(of(4).fresh < 0.02, "noise stays near zero");
  assert.equal(result.drivers[result.drivers.length - 1]!.fresh, 0);
});
