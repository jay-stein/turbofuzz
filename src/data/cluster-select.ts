/**
 * Picks the columns to cluster on, with a reason for every column left out:
 *
 * 1. Screen out columns that cannot help: mostly missing, a 0/1 flag, or one value in nearly every row.
 * 2. Drop near-copies: columns whose ranks move together (|Spearman ρ| > 0.9) keep one representative,
 *    the one with the fewest gaps, so one idea is not counted twice.
 * 3. Weight what separates groups: sparse k-means (Witten & Tibshirani, 2010, "A framework for feature
 *    selection in clustering", JASA 105:713). Columns whose variation lies within the groups, not between
 *    them, get weight 0. The sparsity is tuned by the gap against column-wise permuted copies. Each
 *    column's pull is its best over k = 2..6, since the silhouette leans to two groups and weights at too
 *    few groups miss columns that split finer ones.
 * 4. Guard: fewer columns almost always look "cleaner", even on noise, so the pick is never judged by
 *    silhouette. Instead, if no k separates the real rows clearly better than column-wise shuffled
 *    copies (by GAP_SE standard errors), there are no real groups to select for, and every screened
 *    column is kept.
 *
 * Everything runs on a sample of the rows in scope (seeded), so the same table gives the same pick.
 */
import { buildMatrix, completeRows, kCurveOn, kmeansOn, mulberry32, pickK, planScaling, samplePositions } from "./cluster.js";

export type ColumnVerdict = "chosen" | "missing" | "flag" | "constant" | "duplicate" | "noSeparation" | "overCap";

export interface ColumnChoice {
  /** Position in the input columns. */
  column: number;
  verdict: ColumnVerdict;
  /** Sparse k-means weight, 0..1 relative to the strongest column; null when not weighed. */
  weight: number | null;
  /** Plain words: why it is in or out. */
  detail: string;
  /** For a duplicate: the input position of the column kept in its place, and their |ρ|. */
  representedBy?: number;
  rho?: number;
}

export interface ColumnSelection {
  /** Input positions to cluster on, strongest first. */
  chosen: number[];
  choices: ColumnChoice[];
  /** The k the weights were worked out at. */
  k: number | null;
  /** The gap at the best k: log of the real rows' between-groups pull over shuffled copies'; NaN when not weighed. */
  gap: number;
  /** True when the guard kept every screened column: no k separated the rows clearly beyond chance. */
  guardKept: boolean;
}

export type SelectStage = "screen" | "duplicates" | "weights";

export interface SelectOptions {
  seed: number;
  onStage?: (stage: SelectStage, done: number, total: number) => void;
}

/** More than this share missing and the column is left out: every row with a gap drops out of the fit. */
export const MAX_MISSING = 0.3;
/** One value in at least this share of rows and the column barely varies. */
export const CONSTANT_SHARE = 0.95;
/** Ranks this closely tied and two columns say the same thing. */
export const DUPLICATE_RHO = 0.9;
/** Past this many columns distances blur and the map keeps little; the strongest are kept. */
export const MAX_CHOSEN = 12;
/** A column pulling less than this share of the strongest one adds noise, not groups. */
export const MIN_WEIGHT = 0.1;

const SAMPLE = 5_000;
const WEIGHT_SAMPLE = 3_000;
const PERMUTATIONS = 3;
const GRID = 5;
/** The real rows must beat the shuffled copies by this many standard errors at some k. */
export const GAP_SE = 2;
/** And by this gap (log units: about 22% more between-groups pull); pure noise stays under 0.1. */
export const MIN_GAP = 0.2;

/** Average ranks of the finite values; NaN stays NaN. */
function ranks(values: Float64Array): Float64Array {
  const order: number[] = [];
  for (let i = 0; i < values.length; i++) if (Number.isFinite(values[i])) order.push(i);
  order.sort((a, b) => values[a] - values[b]);
  const out = new Float64Array(values.length).fill(NaN);
  for (let s = 0; s < order.length; ) {
    let e = s;
    while (e + 1 < order.length && values[order[e + 1]] === values[order[s]]) e++;
    const r = (s + e) / 2;
    for (let t = s; t <= e; t++) out[order[t]] = r;
    s = e + 1;
  }
  return out;
}

/** Pearson correlation on the rows where both are finite (Spearman when given ranks). */
function correlation(a: Float64Array, b: Float64Array): number {
  let n = 0;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < a.length; i++) {
    if (Number.isNaN(a[i]) || Number.isNaN(b[i])) continue;
    n++;
    sa += a[i];
    sb += b[i];
  }
  if (n < 3) return 0;
  const ma = sa / n;
  const mb = sb / n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < a.length; i++) {
    if (Number.isNaN(a[i]) || Number.isNaN(b[i])) continue;
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Nearest-centre labels for the given rows of X (d columns). */
function nearest(X: Float64Array, d: number, C: Float64Array, k: number, rows: Int32Array): Int32Array {
  const labels = new Int32Array(rows.length);
  for (let t = 0; t < rows.length; t++) {
    const o = rows[t] * d;
    let best = 0;
    let bd = Infinity;
    for (let c = 0; c < k; c++) {
      let s = 0;
      for (let j = 0; j < d; j++) s += (X[o + j] - C[c * d + j]) ** 2;
      if (s < bd) {
        bd = s;
        best = c;
      }
    }
    labels[t] = best;
  }
  return labels;
}

/** Per column: the variation between the groups (total minus within), on unweighted X. */
function betweenSS(X: Float64Array, n: number, d: number, labels: Int32Array, k: number): Float64Array {
  const mean = new Float64Array(d);
  const sum = new Float64Array(k * d);
  const count = new Int32Array(k);
  for (let i = 0; i < n; i++) {
    count[labels[i]]++;
    for (let j = 0; j < d; j++) {
      mean[j] += X[i * d + j];
      sum[labels[i] * d + j] += X[i * d + j];
    }
  }
  const out = new Float64Array(d);
  for (let j = 0; j < d; j++) {
    const m = mean[j] / Math.max(1, n);
    for (let c = 0; c < k; c++) if (count[c] > 0) out[j] += count[c] * (sum[c * d + j] / count[c] - m) ** 2;
  }
  return out;
}

/** Soft-thresholded, unit-length weights with an L1 norm of at most s. */
function sparseWeights(a: Float64Array, s: number): Float64Array {
  const pos = a.map((v) => Math.max(0, v));
  const at = (delta: number): Float64Array => {
    const w = pos.map((v) => Math.max(0, v - delta));
    const norm = Math.hypot(...w);
    return norm > 0 ? w.map((v) => v / norm) : w;
  };
  const l1 = (w: Float64Array): number => w.reduce((t, v) => t + v, 0);
  let w = at(0);
  if (l1(w) <= s) return w;
  let lo = 0;
  let hi = Math.max(...pos);
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (l1(at(mid)) > s) lo = mid;
    else hi = mid;
  }
  w = at(hi);
  return w;
}

/** Sparse k-means on rows 0..n-1 of X: weights and the weighted between-groups objective. */
function sparseKMeans(X: Float64Array, n: number, d: number, k: number, s: number, seed: number): { w: Float64Array; objective: number } {
  let w: Float64Array = new Float64Array(d).fill(1 / Math.sqrt(d));
  const all = Int32Array.from({ length: n }, (_, i) => i);
  const Xw = new Float64Array(n * d);
  let a: Float64Array = new Float64Array(d);
  for (let it = 0; it < 6; it++) {
    for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) Xw[i * d + j] = X[i * d + j] * Math.sqrt(w[j]);
    const C = kmeansOn(Xw, d, k, mulberry32(seed + it), all, 30);
    const labels = nearest(Xw, d, C, k, all);
    a = betweenSS(X, n, d, labels, k);
    const next = sparseWeights(a, s);
    let change = 0;
    let base = 0;
    for (let j = 0; j < d; j++) {
      change += Math.abs(next[j] - w[j]);
      base += Math.abs(w[j]);
    }
    w = next;
    if (change / Math.max(1e-12, base) < 1e-4) break;
  }
  let objective = 0;
  for (let j = 0; j < d; j++) objective += w[j] * a[j];
  return { w, objective };
}

const pct = (share: number): string => `${Math.round(share * 100)}%`;

/**
 * Picks the columns to cluster on from `raw` (number columns, in table order) over the rows `ids`.
 * `names` are only used in the reasons.
 */
export function selectClusterColumns(raw: readonly Float64Array[], names: readonly string[], ids: ArrayLike<number>, options: SelectOptions): ColumnSelection {
  const p = raw.length;
  const stage = options.onStage ?? (() => undefined);
  const choices: ColumnChoice[] = raw.map((_, column) => ({ column, verdict: "chosen", weight: null, detail: "" }));
  const sampleIds = Uint32Array.from(samplePositions(ids.length, SAMPLE, mulberry32(options.seed + 101)), (i) => ids[i]);

  // 1. Screen.
  stage("screen", 0, p);
  const missingShare: number[] = [];
  for (let j = 0; j < p; j++) {
    let missing = 0;
    const counts = new Map<number, number>();
    for (const row of sampleIds) {
      const v = raw[j][row];
      if (!Number.isFinite(v)) missing++;
      else counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const present = sampleIds.length - missing;
    const share = missing / Math.max(1, sampleIds.length);
    missingShare.push(share);
    const top = Math.max(0, ...counts.values());
    if (share > MAX_MISSING) Object.assign(choices[j], { verdict: "missing", detail: `${pct(share)} of rows are empty; each would drop out of the fit` });
    else if (top / Math.max(1, present) >= CONSTANT_SHARE) Object.assign(choices[j], { verdict: "constant", detail: counts.size <= 1 ? "one value only" : `barely varies: one value in ${pct(top / Math.max(1, present))} of rows` });
    else if (counts.size <= 2) Object.assign(choices[j], { verdict: "flag", detail: "a 0/1-style flag: after scaling it would outweigh real measures" });
  }
  let screened = choices.filter((c) => c.verdict === "chosen").map((c) => c.column);
  if (screened.length < 2) {
    // Too strict for this table: take back the least-missing columns so there is something to group on.
    const back = choices
      .filter((c) => c.verdict !== "chosen" && raw.length >= 2)
      .sort((a, b) => missingShare[a.column] - missingShare[b.column])
      .slice(0, 2 - screened.length);
    for (const c of back) Object.assign(c, { verdict: "chosen", detail: `kept despite: ${c.detail}, as the table has few other number columns` });
    screened = choices.filter((c) => c.verdict === "chosen").map((c) => c.column);
  }
  stage("screen", p, p);

  // 2. Near-copies, by rank correlation on the sample.
  stage("duplicates", 0, screened.length);
  const rank = new Map<number, Float64Array>();
  for (const j of screened) rank.set(j, ranks(Float64Array.from(sampleIds, (row) => raw[j][row])));
  const rho = new Map<string, number>();
  const rhoOf = (a: number, b: number): number => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    let value = rho.get(key);
    if (value === undefined) {
      value = Math.abs(correlation(rank.get(a)!, rank.get(b)!));
      rho.set(key, value);
    }
    return value;
  };
  const typical = new Map<number, number>();
  for (const a of screened) typical.set(a, screened.reduce((t, b) => (a === b ? t : t + rhoOf(a, b)), 0));
  const order = screened.slice().sort((a, b) => missingShare[a] - missingShare[b] || typical.get(b)! - typical.get(a)! || a - b);
  const kept: number[] = [];
  for (const j of order) {
    const rep = kept.find((r) => rhoOf(r, j) > DUPLICATE_RHO);
    if (rep === undefined) kept.push(j);
    else Object.assign(choices[j], { verdict: "duplicate", representedBy: rep, rho: rhoOf(rep, j), detail: `moves with ${names[rep] ?? "another column"} (ρ ${rhoOf(rep, j).toFixed(2)}), which stands in for it` });
  }
  kept.sort((a, b) => a - b);
  stage("duplicates", screened.length, screened.length);

  // 3. Weights, by sparse k-means on rows complete in the kept columns.
  const base = { chosen: kept, k: null as number | null, gap: NaN, guardKept: false };
  const rows = completeRows(kept.map((j) => raw[j]), sampleIds);
  if (kept.length < 3 || rows.length < 60) {
    for (const j of kept) choices[j].detail ||= "chosen";
    return { ...base, choices };
  }
  const keptRaw = kept.map((j) => raw[j]);
  const plan = planScaling(keptRaw, rows, "z", true);
  const X = buildMatrix(keptRaw, rows, plan);
  const d = kept.length;
  const n = rows.length;
  const k = pickK(kCurveOn(X, n, d, plan, options.seed)) ?? 3;
  const wn = Math.min(n, WEIGHT_SAMPLE);
  const wRows = samplePositions(n, wn, mulberry32(options.seed + 103));
  const W = new Float64Array(wn * d);
  for (let t = 0; t < wn; t++) W.set(X.subarray(wRows[t] * d, wRows[t] * d + d), t * d);
  const grid = Array.from({ length: GRID }, (_, i) => 1.1 + ((Math.sqrt(d) - 1.1) * i) / (GRID - 1));
  const permuted = Array.from({ length: PERMUTATIONS }, (_, b) => {
    const rng = mulberry32(options.seed + 200 + b);
    const P = new Float64Array(W);
    for (let j = 0; j < d; j++) {
      for (let i = wn - 1; i > 0; i--) {
        const r = Math.floor(rng() * (i + 1));
        const swap = P[i * d + j];
        P[i * d + j] = P[r * d + j];
        P[r * d + j] = swap;
      }
    }
    return P;
  });
  // The silhouette leans to k = 2, so the weights are not worked out at its k alone: each k = 2..6 is tried.
  const ks = [...new Set([2, 3, 4, 5, 6, k])].filter((value) => value <= Math.min(8, wn - 1));
  const total = ks.length * grid.length * (PERMUTATIONS + 1);
  let done = 0;
  const w = new Float64Array(d);
  // 4. Guard, from the same runs: the gap (log of the real between-groups pull over the shuffled copies'),
  // and the same in standard errors of the copies.
  let strongest = -Infinity;
  let bestGap = -Infinity;
  for (const kk of ks) {
    let best: { gap: number; se: number; w: Float64Array } | null = null;
    for (const s of grid) {
      const real = sparseKMeans(W, wn, d, kk, s, options.seed + 300);
      stage("weights", ++done, total);
      const logs: number[] = [];
      for (const P of permuted) {
        logs.push(Math.log(Math.max(1e-12, sparseKMeans(P, wn, d, kk, s, options.seed + 300).objective)));
        stage("weights", ++done, total);
      }
      const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
      const sd = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, logs.length - 1));
      const gap = Math.log(Math.max(1e-12, real.objective)) - mean;
      if (best === null || gap > best.gap) best = { gap, se: sd * Math.sqrt(1 + 1 / logs.length), w: real.w };
    }
    // The weights come from the k whose real rows beat the shuffled copies most (the gap statistic's k):
    // at too many groups k-means also splits along noise columns, so their weights mean little.
    if (best!.gap > bestGap) {
      bestGap = best!.gap;
      const top = Math.max(...best!.w);
      for (let t = 0; t < d; t++) w[t] = top > 0 ? best!.w[t] / top : 0;
    }
    strongest = Math.max(strongest, best!.gap / Math.max(1e-9, best!.se));
  }
  const ranked = kept.map((j, t) => ({ j, t })).sort((a, b) => w[b.t] - w[a.t]);
  let chosen = ranked.filter(({ t }) => w[t] >= MIN_WEIGHT).map(({ t }) => t);
  const overCap = chosen.slice(MAX_CHOSEN);
  chosen = chosen.slice(0, MAX_CHOSEN);
  const everyone = ranked.slice(0, MAX_CHOSEN).map(({ t }) => t);
  // Real groups must pull clearly more than shuffled data (MIN_GAP) and beyond the copies' own spread
  // (GAP_SE); with only a few copies the spread is rough, so the size of the gap matters most.
  const guardKept = chosen.length < 2 || bestGap < MIN_GAP || strongest < GAP_SE;
  const final = guardKept ? everyone : chosen;
  for (const { j, t } of ranked) {
    const c = choices[j];
    c.weight = w[t];
    if (final.includes(t)) {
      c.verdict = "chosen";
      c.detail = guardKept ? "kept: no column clearly separates groups, so none is dropped for it" : `${Math.round(w[t] * 100)}% of the strongest column's pull`;
    } else if (overCap.includes(t) || (guardKept && !everyone.includes(t))) {
      c.verdict = "overCap";
      c.detail = `weaker than the ${MAX_CHOSEN} columns kept; more columns blur distances`;
    } else {
      c.verdict = "noSeparation";
      c.detail = "varies as much inside the groups as between them, so it adds noise";
    }
  }
  return {
    chosen: final.map((t) => kept[t]),
    choices,
    k,
    gap: bestGap,
    guardKept,
  };
}
