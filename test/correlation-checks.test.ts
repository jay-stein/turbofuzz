import { test } from "node:test";
import assert from "node:assert/strict";
import { computeCorrelation } from "../src/data/chart-stats.js";
import { correlationChecks, sameNumber, splitHalves } from "../src/data/correlation-checks.js";
import { holds, lineWords } from "../src/ui/relationships-corr.js";

const ids = (n: number): Uint32Array => Uint32Array.from({ length: n }, (_, i) => i);

test("split halves deal the rows out alternately and keep every row once", () => {
  const [even, odd] = splitHalves(Uint32Array.from([10, 11, 12, 13, 14]));
  assert.deepEqual([...even], [10, 12, 14]);
  assert.deepEqual([...odd], [11, 13]);
});

test("one number in two units is found: pounds and tonnes, Celsius and Fahrenheit", () => {
  const n = 200;
  const lbs = Float64Array.from({ length: n }, (_, i) => 1000 + i * 37.5 + (i % 7) * 900);
  // Tonnes rounded to two decimals, as a file would hold them.
  const tonnes = Float64Array.from(lbs, (v) => Math.round((v / 2204.62) * 100) / 100);
  const line = sameNumber(lbs, tonnes, ids(n));
  assert.ok(line !== null, "rounded tonnes still count as the same number");
  assert.ok(Math.abs(line.slope * 2204.62 - 1) < 1e-3);
  assert.equal(line.intercept, 0, "an offset smaller than the rounding is no offset");
  assert.match(lineWords(line.slope, line.intercept), /^÷ 2,20[45]\.\d+$/, "a ratio under 1 reads as a division");
  assert.equal(lineWords(1.8, 32), "× 1.8 + 32");
  const c = Float64Array.from({ length: n }, (_, i) => -10 + (i % 40));
  const f = Float64Array.from(c, (v) => v * 1.8 + 32);
  const cf = sameNumber(c, f, ids(n))!;
  assert.ok(Math.abs(cf.slope - 1.8) < 1e-9 && Math.abs(cf.intercept - 32) < 1e-9, "a line with an offset counts too");
});

test("a strong correlation that is not the same number is left alone", () => {
  const n = 300;
  const x = Float64Array.from({ length: n }, (_, i) => i);
  const y = Float64Array.from(x, (v, i) => v * 2 + ((i * 7919) % 13) - 6);
  assert.equal(sameNumber(x, y, ids(n)), null);
});

test("checks pair each duplicate once and give both halves' matrices", () => {
  const n = 400;
  const a = Float64Array.from({ length: n }, (_, i) => Math.sin(i / 9) * 50 + i);
  const b = Float64Array.from(a, (v) => v * 100);
  const c = Float64Array.from({ length: n }, (_, i) => ((i * 2654435761) % 1000) / 10);
  const cols = [a, b, c], all = ids(n), full = computeCorrelation(cols, all);
  const checks = correlationChecks(cols, all, full);
  assert.equal(checks.same.length, 1);
  assert.equal(checks.same[0]!.a, 0);
  assert.equal(checks.same[0]!.b, 1);
  assert.equal(checks.halves[0].length, 9);
  assert.ok(Math.abs(checks.halves[0][1]! - 1) < 1e-9 && Math.abs(checks.halves[1][1]! - 1) < 1e-9);
});

test("a pair holds when both halves agree on direction and size", () => {
  assert.equal(holds(-0.77, -0.77, -0.78), true);
  assert.equal(holds(0.72, 0.82, 0.59), true, "within a quarter of each other");
  assert.equal(holds(0.5, 0.8, 0.2), false, "the halves disagree on size");
  assert.equal(holds(0.3, 0.45, -0.1), false, "the halves disagree on direction");
  assert.equal(holds(0.05, 0.1, -0.08), true, "no link, on both halves");
  assert.equal(holds(0.6, Number.NaN, 0.6), false);
});
