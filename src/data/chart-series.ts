import type { BitSet } from "../search/bitset.js";

export type SeriesMode = "auto" | "points" | "density";

export interface SeriesOptions {
  mode: SeriesMode;
  /** Maximum points in a scatter payload before auto-switching to density. */
  limit: number;
  gridCols: number;
  gridRows: number;
  /** Stride used to collect the quantile sample (tests shrink this). */
  sampleStride?: number;
  sampleMax?: number;
  /** false keeps the full data range (maps); default clips to p1–p99. */
  clip?: boolean;
  /** Each row's panel (category code) when the points are split into small multiples. */
  facetCodes?: Uint16Array | null;
  /** Each row's shape (a folded code, see foldCategories) when a map draws a column as shapes. */
  shapeCodes?: Uint16Array | null;
}

/** No value for a row: drawn in neither a colour group nor a shape group. */
export const NO_CODE = 0xffff;

/** A map colours its ten most common values of a text column; the rest share one grey "Other". */
export const MAP_COLOR_TOP = 10;

/** Marker shapes a map can tell apart at a glance (MAP_SHAPES in the UI); the last stands for Other when a column has more values. */
export const MAP_SHAPE_COUNT = 8;

/**
 * A text column's values, cut to the `max` most common over the whole column plus "Other" for the rest. Ranked on
 * the whole column, not the filtered rows, so a value keeps its colour or shape while filters change.
 * `codes[row]` is the value's place in `labels` (Other is last), or NO_CODE when there is no row.
 */
export function foldCategories(raw: readonly string[], isNull: (value: string) => boolean, max: number, summary?: { labels: readonly string[]; counts: readonly number[] }): { codes: Uint16Array; labels: string[]; counts: number[]; other: boolean } {
  const keyOf = (value: string): string => (isNull(value) ? "(empty)" : value.trim());
  let tally: { labels: readonly string[]; counts: readonly number[] };
  if (summary !== undefined) tally = summary;
  else {
    const counts = new Map<string, number>();
    for (const value of raw) {
      const key = keyOf(value);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    tally = { labels: [...counts.keys()], counts: [...counts.values()] };
  }
  // Most rows first; ties alphabetical, so the order never depends on how the file happened to be sorted.
  const order = tally.labels.map((_, index) => index).sort((a, b) => (tally.counts[b] ?? 0) - (tally.counts[a] ?? 0) || (tally.labels[a]! < tally.labels[b]! ? -1 : 1));
  const other = order.length > max;
  const kept = other ? order.slice(0, max) : order;
  const slot = new Map<string, number>();
  kept.forEach((index, at) => slot.set(tally.labels[index]!, at));
  const labels = kept.map((index) => tally.labels[index]!);
  const counts = kept.map((index) => tally.counts[index] ?? 0);
  if (other) {
    labels.push("Other");
    counts.push(order.slice(max).reduce((sum, index) => sum + (tally.counts[index] ?? 0), 0));
  }
  const codes = new Uint16Array(raw.length);
  for (let row = 0; row < raw.length; row++) codes[row] = slot.get(keyOf(raw[row]!)) ?? (other ? max : NO_CODE);
  return { codes, labels, counts, other };
}

/** One dot per place, coloured by a category: how many rows of each value each place holds (place j's are offsets[j] to offsets[j + 1]). */
export interface PlaceMix {
  offsets: Uint32Array;
  codes: Uint16Array;
  counts: Uint32Array;
}

export interface SeriesPoints {
  mode: "points";
  x: Float64Array;
  y: Float64Array;
  colorValues: Float64Array | null;
  colorCodes: Uint16Array | null;
  size: Float64Array | null;
  /** Each shown point's panel when split into small multiples (0xffff: no value). */
  facetCodes?: Uint16Array | null;
  shown: number;
  total: number;
  outside: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  sampled: boolean;
  /** One dot per distinct place: `size` holds each place's value and `counts` the rows behind it. */
  places?: boolean;
  counts?: Float64Array | null;
  /** One dot per place: a row at each place, to name it from. */
  firstRows?: Uint32Array;
  /** Each point's shape group (NO_CODE: none); for a place, the shape most of its rows have. */
  shapeCodes?: Uint16Array | null;
  /** One dot per place coloured by a category: the values at each place, most common first (colorCodes holds that first one). */
  colorMix?: PlaceMix | null;
}

export interface SeriesGrid {
  mode: "density";
  counts: Uint32Array;
  cols: number;
  rows: number;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  total: number;
  outside: number;
  max: number;
}

export type SeriesResult = SeriesPoints | SeriesGrid;

const DEFAULT_SAMPLE_STRIDE = 64;
const DEFAULT_SAMPLE_MAX = 50_000;
const MIN_QUANTILE_SAMPLE = 100;

/** Row index -> category code, built from the column's bitsets. */
export function categoryCodes(bits: readonly BitSet[], rowCount: number): Uint16Array {
  const codes = new Uint16Array(rowCount).fill(0xffff);
  bits.forEach((set, index) => {
    set.forEachRow((row) => {
      codes[row] = index;
    });
  });
  return codes;
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 1) return sorted[0];
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

function padded(min: number, max: number): [number, number] {
  if (max > min) return [min, max];
  const pad = Math.max(1, Math.abs(min) * 0.05);
  return [min - pad, max + pad];
}

export type PlaceAgg = "count" | "sum" | "mean" | "min" | "max";
export type PlaceMeasureAgg = Exclude<PlaceAgg, "count">;

/**
 * Groups rows that sit at the same place (to about a metre: five decimals of a degree) into one point each. The place's value is its
 * row count, or an aggregate of the size column when there is one; its position is the first row's. When there are more places than
 * `limit`, the busiest are kept and the result says it was sampled. The extent is the data's own (no clipping), as maps need.
 */
export function groupPlaces(
  x: Float64Array,
  y: Float64Array,
  ids: Uint32Array,
  size: Float64Array | null,
  agg: PlaceAgg,
  limit: number,
  color?: { values: Float64Array; agg: PlaceMeasureAgg },
  categories?: { color?: Uint16Array | null; shape?: Uint16Array | null },
): SeriesPoints {
  // Rows of each value at each place, keyed place * 65536 + code: one map for every place, not one per place.
  const colorTally = categories?.color != null ? new Map<number, number>() : null;
  const shapeTally = categories?.shape != null ? new Map<number, number>() : null;
  const index = new Map<number, number>();
  const px: number[] = [], py: number[] = [], rows: number[] = [], sum: number[] = [], seen: number[] = [], lo: number[] = [], hi: number[] = [];
  const colorSum: number[] = [], colorSeen: number[] = [], colorLo: number[] = [], colorHi: number[] = [], first: number[] = [];
  let total = 0, outside = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    const xv = x[id]!, yv = y[id]!;
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    const kx = Math.round(xv * 1e5), ky = Math.round(yv * 1e5);
    if (Math.abs(kx) > 2e7 || Math.abs(ky) > 1e7) { outside++; continue; }
    const key = (kx + 2e7) * 4e7 + (ky + 1e7);
    let at = index.get(key);
    if (at === undefined) {
      at = px.length;
      index.set(key, at);
      px.push(xv); py.push(yv); rows.push(0); sum.push(0); seen.push(0); lo.push(Infinity); hi.push(-Infinity);
      colorSum.push(0); colorSeen.push(0); colorLo.push(Infinity); colorHi.push(-Infinity); first.push(id);
    }
    rows[at]!++;
    total++;
    if (size !== null) {
      const sv = size[id]!;
      if (Number.isFinite(sv)) { sum[at]! += sv; seen[at]!++; if (sv < lo[at]!) lo[at] = sv; if (sv > hi[at]!) hi[at] = sv; }
    }
    if (color !== undefined) {
      const cv = color.values[id]!;
      if (Number.isFinite(cv)) { colorSum[at]! += cv; colorSeen[at]!++; if (cv < colorLo[at]!) colorLo[at] = cv; if (cv > colorHi[at]!) colorHi[at] = cv; }
    }
    if (colorTally !== null) {
      const code = categories!.color![id]!;
      if (code !== NO_CODE) colorTally.set(at * 65536 + code, (colorTally.get(at * 65536 + code) ?? 0) + 1);
    }
    if (shapeTally !== null) {
      const code = categories!.shape![id]!;
      if (code !== NO_CODE) shapeTally.set(at * 65536 + code, (shapeTally.get(at * 65536 + code) ?? 0) + 1);
    }
  }
  let order = px.map((_, k) => k);
  const sampled = order.length > limit;
  if (sampled) order = order.sort((a, b) => rows[b]! - rows[a]!).slice(0, Math.max(1, limit));
  const n = order.length;
  const ox = new Float64Array(n), oy = new Float64Array(n), osize = new Float64Array(n), ocount = new Float64Array(n);
  const ocolor = color === undefined ? null : new Float64Array(n);
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  order.forEach((k, j) => {
    ox[j] = px[k]!; oy[j] = py[k]!; ocount[j] = rows[k]!;
    osize[j] = size === null || agg === "count" ? rows[k]!
      : agg === "sum" ? sum[k]!
        : agg === "mean" ? (seen[k]! > 0 ? sum[k]! / seen[k]! : Number.NaN)
          : agg === "min" ? (seen[k]! > 0 ? lo[k]! : Number.NaN) : (seen[k]! > 0 ? hi[k]! : Number.NaN);
    if (ocolor !== null && color !== undefined) {
      ocolor[j] = colorSeen[k]! === 0 ? Number.NaN
        : color.agg === "sum" ? colorSum[k]!
          : color.agg === "mean" ? colorSum[k]! / colorSeen[k]!
            : color.agg === "min" ? colorLo[k]! : colorHi[k]!;
    }
    if (ox[j]! < xMin) xMin = ox[j]!; if (ox[j]! > xMax) xMax = ox[j]!;
    if (oy[j]! < yMin) yMin = oy[j]!; if (oy[j]! > yMax) yMax = oy[j]!;
  });
  if (n === 0) { xMin = 0; xMax = 1; yMin = 0; yMax = 1; }
  [xMin, xMax] = padded(xMin, xMax);
  [yMin, yMax] = padded(yMin, yMax);
  const colorMix = colorTally === null ? null : placeMix(colorTally, order);
  const shapeMix = shapeTally === null ? null : placeMix(shapeTally, order);
  return {
    mode: "points", x: ox, y: oy, colorValues: ocolor, colorCodes: colorMix === null ? null : leading(colorMix), size: osize, counts: ocount,
    firstRows: Uint32Array.from(order, (k) => first[k]!), places: true, shown: n, total, outside, xMin, xMax, yMin, yMax, sampled,
    ...(colorMix === null ? {} : { colorMix }),
    ...(shapeMix === null ? {} : { shapeCodes: leading(shapeMix) }),
  };
}

/**
 * The tally (keyed place * 65536 + code) for the places kept, in their order, each place's values most common first.
 * `order` is the places kept, or a count for places 0 to count - 1 (the map's frames × places cells).
 */
export function placeMix(tally: Map<number, number>, order: readonly number[] | number): PlaceMix {
  const byPlace = new Map<number, [number, number][]>();
  for (const [key, count] of tally) {
    const place = Math.floor(key / 65536);
    let list = byPlace.get(place);
    if (list === undefined) byPlace.set(place, (list = []));
    list.push([key % 65536, count]);
  }
  const n = typeof order === "number" ? order : order.length;
  const offsets = new Uint32Array(n + 1);
  const codes: number[] = [], counts: number[] = [];
  for (let j = 0; j < n; j++) {
    const list = byPlace.get(typeof order === "number" ? j : order[j]!);
    if (list !== undefined) {
      list.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      for (const [code, count] of list) { codes.push(code); counts.push(count); }
    }
    offsets[j + 1] = codes.length;
  }
  return { offsets, codes: Uint16Array.from(codes), counts: Uint32Array.from(counts) };
}

/** Some places of a mix, in the order given (one frame's places out of every frame's). */
export function pickMix(mix: PlaceMix, cells: readonly number[]): PlaceMix {
  const offsets = new Uint32Array(cells.length + 1);
  let size = 0;
  cells.forEach((cell, j) => {
    size += mix.offsets[cell + 1]! - mix.offsets[cell]!;
    offsets[j + 1] = size;
  });
  const codes = new Uint16Array(size), counts = new Uint32Array(size);
  cells.forEach((cell, j) => {
    const from = mix.offsets[cell]!, to = mix.offsets[cell + 1]!;
    codes.set(mix.codes.subarray(from, to), offsets[j]!);
    counts.set(mix.counts.subarray(from, to), offsets[j]!);
  });
  return { offsets, codes, counts };
}

/** Each place's most common value (NO_CODE when it has none). */
export function leading(mix: PlaceMix): Uint16Array {
  const out = new Uint16Array(mix.offsets.length - 1).fill(NO_CODE);
  for (let j = 0; j < out.length; j++) if (mix.offsets[j + 1]! > mix.offsets[j]!) out[j] = mix.codes[mix.offsets[j]!]!;
  return out;
}

/**
 * Samples pair rows of two numeric columns for a scatter (<= limit points) or
 * builds an exact 2D histogram for density when the filtered set is larger.
 * Axes are clipped to p1-p99 when a representative sample is available, so a
 * few extreme values cannot flatten the view.
 */
export function computeSeries(
  x: Float64Array,
  y: Float64Array,
  ids: Uint32Array,
  colorValues: Float64Array | null,
  colorCodes: Uint16Array | null,
  size: Float64Array | null,
  options: SeriesOptions,
): SeriesResult {
  const limit = Math.max(1, Math.floor(options.limit) || 20_000);
  const stride = Math.max(1, Math.floor(options.sampleStride ?? DEFAULT_SAMPLE_STRIDE));
  const sampleMax = Math.max(MIN_QUANTILE_SAMPLE, Math.floor(options.sampleMax ?? DEFAULT_SAMPLE_MAX));
  const cols = Math.max(8, Math.min(256, Math.floor(options.gridCols) || 128));
  const rows = Math.max(8, Math.min(256, Math.floor(options.gridRows) || 72));

  const sampleX: number[] = [];
  const sampleY: number[] = [];
  let total = 0;
  let dataXMin = Infinity;
  let dataXMax = -Infinity;
  let dataYMin = Infinity;
  let dataYMax = -Infinity;

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const xv = x[id];
    const yv = y[id];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    total++;
    if (xv < dataXMin) dataXMin = xv;
    if (xv > dataXMax) dataXMax = xv;
    if (yv < dataYMin) dataYMin = yv;
    if (yv > dataYMax) dataYMax = yv;
    if (i % stride === 0 && sampleX.length < sampleMax) {
      sampleX.push(xv);
      sampleY.push(yv);
    }
  }

  if (total === 0) {
    return {
      mode: "points",
      x: new Float64Array(0),
      y: new Float64Array(0),
      colorValues: null,
      colorCodes: null,
      size: null,
      shown: 0,
      total: 0,
      outside: 0,
      xMin: 0,
      xMax: 1,
      yMin: 0,
      yMax: 1,
      sampled: false,
    };
  }

  let xMin = dataXMin;
  let xMax = dataXMax;
  let yMin = dataYMin;
  let yMax = dataYMax;
  if (options.clip !== false && sampleX.length >= MIN_QUANTILE_SAMPLE) {
    const sortedX = sampleX.slice().sort((a, b) => a - b);
    const sortedY = sampleY.slice().sort((a, b) => a - b);
    xMin = quantile(sortedX, 0.01);
    xMax = quantile(sortedX, 0.99);
    yMin = quantile(sortedY, 0.01);
    yMax = quantile(sortedY, 0.99);
  }
  [xMin, xMax] = padded(xMin, xMax);
  [yMin, yMax] = padded(yMin, yMax);

  const density = options.mode === "density" || (options.mode === "auto" && total > limit);
  if (density) {
    const counts = new Uint32Array(cols * rows);
    const xScale = cols / (xMax - xMin);
    const yScale = rows / (yMax - yMin);
    let outside = 0;
    let max = 0;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const xv = x[id];
      const yv = y[id];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      if (xv < xMin || xv > xMax || yv < yMin || yv > yMax) {
        outside++;
        continue;
      }
      let cx = Math.floor((xv - xMin) * xScale);
      let cy = Math.floor((yv - yMin) * yScale);
      if (cx >= cols) cx = cols - 1;
      if (cy >= rows) cy = rows - 1;
      const count = ++counts[cy * cols + cx];
      if (count > max) max = count;
    }
    return {
      mode: "density",
      counts,
      cols,
      rows,
      xMin,
      xMax,
      yMin,
      yMax,
      total,
      outside,
      max,
    };
  }

  const thin = total > limit;
  const step = thin ? Math.ceil(total / limit) : 1;
  const cap = Math.min(total, limit);
  const px = new Float64Array(cap);
  const py = new Float64Array(cap);
  const pColor = colorValues !== null ? new Float64Array(cap) : null;
  const pCodes = colorCodes !== null ? new Uint16Array(cap) : null;
  const pSize = size !== null ? new Float64Array(cap) : null;
  const facetCodes = options.facetCodes ?? null;
  const pFacet = facetCodes !== null ? new Uint16Array(cap) : null;
  const shapeCodes = options.shapeCodes ?? null;
  const pShape = shapeCodes !== null ? new Uint16Array(cap) : null;
  let shown = 0;
  let outside = 0;
  let seen = 0;

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const xv = x[id];
    const yv = y[id];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (xv < xMin || xv > xMax || yv < yMin || yv > yMax) {
      outside++;
      continue;
    }
    if (thin && seen++ % step !== 0) continue;
    if (shown >= cap) continue;
    px[shown] = xv;
    py[shown] = yv;
    if (pColor !== null) pColor[shown] = colorValues?.[id] ?? Number.NaN;
    if (pCodes !== null) pCodes[shown] = colorCodes?.[id] ?? 0xffff;
    if (pSize !== null) pSize[shown] = size?.[id] ?? Number.NaN;
    if (pFacet !== null) pFacet[shown] = facetCodes?.[id] ?? 0xffff;
    if (pShape !== null) pShape[shown] = shapeCodes?.[id] ?? NO_CODE;
    shown++;
  }

  return {
    mode: "points",
    x: px.subarray(0, shown),
    y: py.subarray(0, shown),
    colorValues: pColor === null ? null : pColor.subarray(0, shown),
    colorCodes: pCodes === null ? null : pCodes.subarray(0, shown),
    size: pSize === null ? null : pSize.subarray(0, shown),
    ...(pFacet === null ? {} : { facetCodes: pFacet.subarray(0, shown) }),
    ...(pShape === null ? {} : { shapeCodes: pShape.subarray(0, shown) }),
    shown,
    total,
    outside,
    xMin,
    xMax,
    yMin,
    yMax,
    sampled: thin,
  };
}
