import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDataset } from "../src/data/build.js";
import { findFillSources } from "../src/data/fill-sources.js";
import { fillChoices, cleanFillOptions } from "../src/ui/fill-menu.js";
import type { ColumnMeta } from "../src/worker/protocol.js";

const REGION: Record<string, string> = { Germany: "Europe", France: "Europe", Japan: "APAC", India: "APAC", USA: "North America", Canada: "North America" };
const COUNTRIES = Object.keys(REGION);

function orders(n: number, gap: (i: number) => boolean) {
  return Array.from({ length: n }, (_, i) => {
    const country = COUNTRIES[i % COUNTRIES.length]!;
    return [`O${i}`, country, gap(i) ? "" : REGION[country]!, String(10 + (i % 7))];
  });
}

test("a column that decides another is found: each country has one region, so its gaps are filled from country", () => {
  const ds = buildDataset("orders", ["order_id", "country", "region", "qty"], orders(600, (i) => i % 10 === 0));
  const found = findFillSources(ds.columns, ds.rowCount);
  assert.deepEqual(found, [{ target: 2, column: 1, fillable: 60, gaps: 60, groups: 6 }]);
});

test("no rule, no source: a region that varies within a country, or an id that never repeats", () => {
  // Every fourth row says APAC: half of each country's rows, so no country keeps one region.
  const mixed = orders(600, (i) => i % 10 === 0).map((row, i) => (i % 4 === 0 && row[2] !== "" ? [row[0]!, row[1]!, "APAC", row[3]!] : row));
  assert.deepEqual(findFillSources(buildDataset("mixed", ["order_id", "country", "region", "qty"], mixed).columns, 600), []);
  // order_id is unique: it decides everything trivially but never fills a gap, so it is never offered.
  const onlyId = orders(600, (i) => i % 10 === 0).map((row) => [row[0]!, row[2]!]);
  assert.deepEqual(findFillSources(buildDataset("ids", ["order_id", "region"], onlyId).columns, 600), []);
});

test("a few typos do not break a rule; most rows disagreeing does", () => {
  const typos = orders(2000, (i) => i % 10 === 0).map((row, i) => (i === 7 && row[2] !== "" ? [row[0]!, row[1]!, "Eurpoe", row[3]!] : row));
  assert.equal(findFillSources(buildDataset("t", ["order_id", "country", "region", "qty"], typos).columns, 2000)[0]?.column, 1);
});

test("the deciding column leads the fill choices, ahead of the most common value, and on the Clean page", () => {
  const meta = {
    name: "region",
    type: "category",
    stats: { nulls: 801, topValues: [{ label: "North America", count: 44_000 }] },
    fillFrom: { column: 6, name: "country", fillable: 801, groups: 11 },
  } as unknown as ColumnMeta;
  const [first, second] = fillChoices(meta);
  assert.equal(first?.id, "fromSource");
  assert.equal(first?.short, "From “country” (each has one region)");
  assert.equal(first?.groupColumn, 6);
  assert.deepEqual(first?.strategy, { kind: "mode" });
  assert.match(first?.note ?? "", /all 801 gaps get their own country's region/);
  assert.equal(second?.id, "mode");
  assert.equal(cleanFillOptions(meta)[0]?.id, "fromSource");
  // Without a deciding column, nothing changes.
  assert.equal(fillChoices({ ...meta, fillFrom: null })[0]?.id, "mode");
});
