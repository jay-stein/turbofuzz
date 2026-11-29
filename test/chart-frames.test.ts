import { test } from "node:test";
import assert from "node:assert/strict";
import { computeGridCounts } from "../src/data/chart-stats.js";
import {
  computeBarFrames,
  computeBubbleFrames,
  computePlaceFrames,
  computeHistogramFrames,
} from "../src/data/chart-frames.js";

const allIds = (count: number): Uint32Array =>
  Uint32Array.from({ length: count }, (_, index) => index);

const DAY = 86_400_000;

test("grid counts bin two numeric columns into cells", () => {
  // Values lie on a 4x4 diagonal; the maximum value lands in the last cell
  // with its neighbour, so that cell holds two rows.
  const x = Float64Array.from([0, 1, 2, 3, 4]);
  const y = Float64Array.from([0, 1, 2, 3, 4]);
  const result = computeGridCounts(x, y, allIds(5), 4);
  assert.equal(result.bins, 4);
  assert.equal(result.total, 5);
  assert.equal(result.missing, 0);
  assert.equal(result.maxCount, 2);
  let sum = 0;
  for (const count of result.counts) sum += count;
  assert.equal(sum, 5, "every row lands in exactly one cell");
  assert.equal(result.xMin, 0);
  assert.equal(result.xMax, 4);

  // Stacking three rows into one corner cell increases its count.
  const stacked = computeGridCounts(
    Float64Array.from([0, 0, 0, 4]),
    Float64Array.from([0, 0, 0, 4]),
    allIds(4),
    4,
  );
  assert.equal(stacked.maxCount, 3);
  // Rows with a missing coordinate are reported, not binned.
  const sparse = computeGridCounts(
    Float64Array.from([0, Number.NaN]),
    Float64Array.from([0, 1]),
    allIds(2),
    4,
  );
  assert.equal(sparse.total, 1);
  assert.equal(sparse.missing, 1);
});

test("bar frames split category counts per month", () => {
  const times = Float64Array.from([
    Date.UTC(2024, 0, 5),
    Date.UTC(2024, 0, 20),
    Date.UTC(2024, 1, 3),
    Date.UTC(2024, 1, 10),
    Date.UTC(2024, 1, 25),
    Date.UTC(2024, 2, 1),
  ]);
  const codes = Uint16Array.from([0, 0, 1, 0, 1, 2]);
  const labels = ["closed", "open", "pending"];
  const result = computeBarFrames(times, codes, labels, allIds(6), "month", 2);
  assert.deepEqual(
    result.frames.map((frame) => frame.label),
    ["2024-01", "2024-02", "2024-03"],
  );
  assert.deepEqual(result.bar?.labels, ["closed", "open", "Other"]);
  const counts = result.bar?.counts ?? new Uint32Array();
  // January: closed 2, open 0; February: closed 1, open 2; March: pending -> Other 1.
  assert.deepEqual([...counts.slice(0, 3)], [2, 0, 0]);
  assert.deepEqual([...counts.slice(3, 6)], [1, 2, 0]);
  assert.deepEqual([...counts.slice(6, 9)], [0, 0, 1]);
  assert.equal(result.maxCount, 2);
  assert.equal(result.total, 6);
});

test("bubble frames split grid counts per month", () => {
  const times = Float64Array.from([
    Date.UTC(2024, 0, 5),
    Date.UTC(2024, 0, 6),
    Date.UTC(2024, 1, 3),
  ]);
  const x = Float64Array.from([0, 0, 10]);
  const y = Float64Array.from([0, 0, 10]);
  const result = computeBubbleFrames(times, x, y, allIds(3), "month", 4);
  assert.equal(result.frames.length, 2);
  assert.equal(result.bubble?.bins, 4);
  assert.equal(result.total, 3);
  assert.equal(result.maxCount, 2, "two January rows share one corner cell");
  const cellCount = 16;
  const january = (result.bubble?.grids ?? new Uint32Array()).slice(0, cellCount);
  const february = (result.bubble?.grids ?? new Uint32Array()).slice(cellCount, cellCount * 2);
  assert.equal([...january].reduce((sum, value) => sum + value, 0), 2);
  assert.equal([...february].reduce((sum, value) => sum + value, 0), 1);
});

test("animation frames need a date value per row", () => {
  const times = Float64Array.from([Date.UTC(2024, 0, 5), Number.NaN, Date.UTC(2024, 0, 6)]);
  const codes = Uint16Array.from([0, 0, 0]);
  const result = computeBarFrames(times, codes, ["a"], allIds(3), "month", 5);
  assert.equal(result.total, 2);
  assert.equal(result.missing, 1);
});

test("histogram frames bin values per time bucket on a global scale", () => {
  const times = Float64Array.from([
    Date.UTC(2024, 0, 5),
    Date.UTC(2024, 0, 6),
    Date.UTC(2024, 0, 7),
    Date.UTC(2024, 1, 3),
    Date.UTC(2024, 1, 10),
  ]);
  const values = Float64Array.from([0, 10, 0, 0, 0]);
  const result = computeHistogramFrames(times, values, allIds(5), "month", 4);
  assert.equal(result.frames.length, 2);
  assert.equal(result.hist?.bins, 4);
  assert.equal(result.hist?.min, 0);
  assert.equal(result.hist?.max, 10);
  assert.equal(result.total, 5);
  assert.equal(result.maxCount, 2, "two rows share the low bin in each month");
  const width = 4;
  const january = [...(result.hist?.counts.slice(0, width) ?? [])].reduce((a, b) => a + b, 0);
  const february = [...(result.hist?.counts.slice(width, width * 2) ?? [])].reduce(
    (a, b) => a + b,
    0,
  );
  assert.equal(january, 3);
  assert.equal(february, 2);
});

test("grid counts aggregate a measure per cell", () => {
  const x = Float64Array.from([0, 0, 0, 9]);
  const y = Float64Array.from([0, 0, 0, 9]);
  const values = Float64Array.from([2, 4, 9, 100]);
  const ids = allIds(4);
  const sum = computeGridCounts(x, y, ids, 4, { values, agg: "sum" });
  assert.equal(sum.values?.[0], 15);
  assert.equal(sum.valueMax, 100);
  const mean = computeGridCounts(x, y, ids, 4, { values, agg: "mean" });
  assert.equal(mean.values?.[0], 5);
  assert.equal(mean.valueMax, 100);
  const min = computeGridCounts(x, y, ids, 4, { values, agg: "min" });
  assert.equal(min.values?.[0], 2);
  const max = computeGridCounts(x, y, ids, 4, { values, agg: "max" });
  assert.equal(max.values?.[0], 9);
  assert.ok(Number.isNaN(sum.values?.[5] ?? 0), "empty cells carry no value");
});

test("bubble frames aggregate a measure per frame", () => {
  const times = Float64Array.from([Date.UTC(2024, 0, 5), Date.UTC(2024, 0, 6), Date.UTC(2024, 1, 3)]);
  const x = Float64Array.from([0, 0, 9]);
  const y = Float64Array.from([0, 0, 9]);
  const values = Float64Array.from([2, 4, 100]);
  const result = computeBubbleFrames(times, x, y, allIds(3), "month", 4, {
    values,
    agg: "sum",
  });
  const bubble = result.bubble;
  assert.ok(bubble?.values !== null && bubble?.values !== undefined);
  assert.equal(bubble.valueMax, 100);
  assert.equal(bubble.values?.[0], 6, "January sums into the corner cell");
  const cellCount = 16;
  assert.equal(bubble.values?.[cellCount + 15], 100, "February keeps the lone value");
});


test("grouped grid counts build one grid per category over shared bounds", () => {
  const x = Float64Array.from([0, 0, 9]);
  const y = Float64Array.from([0, 0, 9]);
  const codes = Uint16Array.from([0, 1, 0]);
  const result = computeGridCounts(x, y, allIds(3), 4, undefined, {
    codes,
    labels: ["alpha", "beta"],
  });
  assert.ok(result.groups !== null);
  assert.equal(result.groups?.length, 2);
  const alpha = result.groups?.[0]?.counts.reduce((a, b) => a + b, 0);
  const beta = result.groups?.[1]?.counts.reduce((a, b) => a + b, 0);
  assert.equal(alpha, 2);
  assert.equal(beta, 1);
  assert.equal(result.counts.reduce((a, b) => a + b, 0), 3, "the combined grid covers every row");
  assert.equal(result.maxCount, 2);
});

test("place frames hold each place's measures per period, on one scale across periods", () => {
  const day = 86_400_000;
  // Two stations over two days; station A has one row on day 2 only of a far larger duration.
  const times = Float64Array.of(0, 0, 0, day, day);
  const x = Float64Array.of(1, 1, 2, 1, 2);
  const y = Float64Array.of(5, 5, 6, 5, 6);
  const duration = Float64Array.of(10, 30, 100, 40, Number.NaN);
  const result = computePlaceFrames(times, x, y, allIds(5), "day", 100, undefined, { values: duration, agg: "mean" });
  const places = result.places!;
  assert.equal(result.frames.length, 2);
  assert.equal(places.shown, 2);
  assert.deepEqual([...places.x], [1, 2]);
  assert.deepEqual([...places.counts], [2, 1, 1, 1]);
  assert.deepEqual([...places.size], [2, 1, 1, 1], "with no size column a dot is sized by its rows");
  assert.deepEqual([...places.color!].slice(0, 3), [20, 100, 40]);
  assert.ok(Number.isNaN(places.color![3]), "rows with no value leave the colour empty");
  assert.deepEqual(places.sizeRange, { min: 1, max: 2 });
  assert.ok(places.colorRange !== null);
});

test("place frames carry each period's values of a text column at each place, and the shape most of its rows have", () => {
  const day = 86_400_000;
  // One roost over two days: day 1 rob, rob, tom; day 2 tom only. A second place has a row with no value on day 1.
  const times = Float64Array.of(0, 0, 0, day, 0);
  const x = Float64Array.of(1, 1, 1, 1, 2);
  const y = Float64Array.of(5, 5, 5, 5, 6);
  const NONE = 0xffff;
  const bird = Uint16Array.of(0, 0, 1, 1, NONE); // rob, rob, tom, tom, —
  const sex = Uint16Array.of(0, 0, 1, 1, 1); // m, m, f, f, f
  const places = computePlaceFrames(times, x, y, allIds(5), "day", 100, undefined, undefined, { color: bird, shape: sex }).places!;
  const mix = places.colorMix!;
  // Cells are frame-major: day 1 roost, day 1 second place, day 2 roost, day 2 second place.
  assert.deepEqual([...mix.offsets], [0, 2, 2, 3, 3]);
  assert.deepEqual([...mix.codes], [0, 1, 1], "most rows first: rob before tom on day 1, then tom alone on day 2");
  assert.deepEqual([...mix.counts], [2, 1, 1]);
  assert.deepEqual([...places.shapeCodes!], [0, 1, 1, NONE]);
});

test("place frames keep the busiest places when frames times places would be too many", () => {
  const n = 40;
  const times = Float64Array.from({ length: n }, () => 0);
  const x = Float64Array.from({ length: n }, (_, i) => (i < 30 ? 1 : i - 28));
  const y = new Float64Array(n);
  const result = computePlaceFrames(times, x, y, allIds(n), "day", 2);
  assert.equal(result.places!.shown, 2);
  assert.equal(result.places!.totalPlaces, 11);
  assert.equal(result.places!.x[0], 1, "the busiest stays");
});


test("a number column animates in numeric order: one frame per value, or per step", async () => {
  const { frameKey, computeHistogramFrames } = await import("../src/data/chart-frames.js");
  // Ages out of order, with a gap and a decimal.
  const ages = Float64Array.from([30, 10, 20, 10, 30, 25.5]);
  const values = Float64Array.from([1, 2, 3, 4, 5, 6]);
  const each = computeHistogramFrames(ages, values, allIds(6), { kind: "value" }, 8);
  assert.deepEqual(each.frames.map((f) => f.label), ["10", "20", "25.5", "30"]);
  const stepped = computeHistogramFrames(ages, values, allIds(6), { kind: "range", width: 10 }, 8);
  assert.deepEqual(stepped.frames.map((f) => f.label), ["10 – 20", "20 – 30", "30 – 40"]);
  // Negative values and decimal steps land in the right bucket, with no floating-point noise in the labels.
  const key = frameKey({ kind: "range", width: 0.1 });
  assert.deepEqual([key.bucket(0.3), key.bucket(-0.05), key.bucket(0.29999)], [0.3, -0.1, 0.2]);
  assert.equal(key.label(0.3), "0.3 – 0.4");
  // Dates still step by their grain.
  assert.equal(frameKey("month").label(Date.UTC(2024, 2, 15)), "2024-03");
});

test("too many frames is refused with a way out", async () => {
  const { computeHistogramFrames } = await import("../src/data/chart-frames.js");
  const many = Float64Array.from({ length: 1500 }, (_, i) => i);
  assert.throws(() => computeHistogramFrames(many, many, allIds(1500), { kind: "value" }, 8), /More than 1,000 frames: choose larger steps/);
});
