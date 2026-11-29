/**
 * Cluster analysis for the Clusters page and its Recipe step.
 *
 * The page fits a model (k-means, a diagonal Gaussian mixture, or DBSCAN) on the number columns the
 * analyst picked, after an optional log of skewed columns and a scaling. The fitted model is plain
 * data: the Recipe step stores it and assigns every row with `assignRaw`, so the column added to the
 * table is exactly what the page showed, and the pandas/Polars scripts can rebuild it with numpy.
 *
 * Everything is seeded: the same input and options give the same clusters.
 */

export type ClusterMethod = "kmeans" | "gmm" | "dbscan";
export type ClusterScaling = "z" | "robust" | "minmax" | "none";

export const CLUSTER_METHOD_LABELS: Record<ClusterMethod, string> = {
  kmeans: "k-means",
  gmm: "Gaussian mixture",
  dbscan: "Density (DBSCAN)",
};

/** A fitted model, in the scaled units the rows are compared in. Clusters are numbered by size, largest first. */
export interface ClusterModel {
  method: ClusterMethod;
  /** Per column: take a signed log first (sign(x) * log(1 + |x|)). */
  log: boolean[];
  /** Per column, after the log: (x - center) / scale. */
  center: number[];
  scale: number[];
  /** k-means centroids, mixture means, or DBSCAN core points. */
  points: number[][];
  /** The cluster each point belongs to. */
  pointLabels: number[];
  /** Mixture only: per-cluster variances (one per column) and weights. */
  variances?: number[][];
  weights?: number[];
  /** DBSCAN only: a row joins the cluster of its nearest core point when it is this close; otherwise it is noise. */
  eps?: number;
  /** Number of clusters. */
  k: number;
}

export interface ClusterAssignment {
  /** 0-based cluster; -1 noise (DBSCAN); -2 a value is missing. */
  labels: Int32Array;
  /** Distance to the cluster's centre (DBSCAN: to the nearest core point), in scaled units; NaN when unassigned. */
  distance: Float64Array;
  /** Mixture only: the probability of the assigned cluster. */
  confidence: Float64Array | null;
}

export const NOISE = -1;
export const MISSING = -2;

const MAX_KMEANS_SAMPLE = 50_000;
const MAX_GMM_SAMPLE = 30_000;
const MAX_DBSCAN_SAMPLE = 4_000;
const MAX_CORES = 2_000;
const SILHOUETTE_SAMPLE = 800;
const VISUAL_SAMPLE = 5_000;

// ---------- small helpers ----------

export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slog = (x: number): number => (x >= 0 ? Math.log1p(x) : -Math.log1p(-x));

function quantileSorted(sorted: ArrayLike<number>, q: number): number {
  if (sorted.length === 0) return NaN;
  const p = (sorted.length - 1) * q;
  const lo = Math.floor(p);
  const hi = Math.ceil(p);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
}

/** `count` distinct positions out of `n`, in increasing order (all of them when n <= count). */
export function samplePositions(n: number, count: number, rng: () => number): Int32Array {
  if (n <= count) return Int32Array.from({ length: n }, (_, i) => i);
  const picked = new Int32Array(n);
  for (let i = 0; i < n; i++) picked[i] = i;
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (n - i));
    const swap = picked[i];
    picked[i] = picked[j];
    picked[j] = swap;
  }
  return picked.slice(0, count).sort();
}

function dist2(a: ArrayLike<number>, ao: number, b: ArrayLike<number>, bo: number, d: number): number {
  let s = 0;
  for (let j = 0; j < d; j++) {
    const v = a[ao + j] - b[bo + j];
    s += v * v;
  }
  return s;
}

function skewness(values: Float64Array): number {
  const n = values.length;
  if (n < 3) return 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  let m2 = 0;
  let m3 = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    m2 += d * d;
    m3 += d * d * d;
  }
  m2 /= n;
  m3 /= n;
  return m2 > 0 ? m3 / Math.pow(m2, 1.5) : 0;
}

// ---------- scaling ----------

export interface ScalingPlan {
  log: boolean[];
  center: number[];
  scale: number[];
  skew: number[];
}

/** Skew above this is "right-skewed" and logged when the analyst leaves the log on. */
export const SKEW_LOG_THRESHOLD = 1;

/** Works out the log and scaling of each column from the rows the model is fitted on. */
export function planScaling(raw: readonly Float64Array[], rows: Uint32Array, scaling: ClusterScaling, autoLog: boolean): ScalingPlan {
  const plan: ScalingPlan = { log: [], center: [], scale: [], skew: [] };
  const stride = Math.max(1, Math.floor(rows.length / 100_000));
  for (const column of raw) {
    const values = new Float64Array(Math.ceil(rows.length / stride));
    let m = 0;
    for (let i = 0; i < rows.length; i += stride) values[m++] = column[rows[i]];
    const sample = values.subarray(0, m);
    const skew = skewness(sample);
    const log = autoLog && skew > SKEW_LOG_THRESHOLD;
    const t = log ? sample.map(slog) : Float64Array.from(sample);
    let mean = 0;
    for (const v of t) mean += v;
    mean /= Math.max(1, t.length);
    let ss = 0;
    for (const v of t) ss += (v - mean) * (v - mean);
    const sd = Math.sqrt(ss / Math.max(1, t.length - 1));
    const sorted = t.sort();
    let center = mean;
    let scale = sd;
    if (scaling === "robust") {
      center = quantileSorted(sorted, 0.5);
      scale = (quantileSorted(sorted, 0.75) - quantileSorted(sorted, 0.25)) / 1.349 || sd;
    } else if (scaling === "minmax") {
      center = sorted[0] ?? 0;
      scale = (sorted[sorted.length - 1] ?? 0) - center;
    } else if (scaling === "none") {
      scale = 1;
    }
    if (!(scale > 0) || !Number.isFinite(scale)) scale = 1;
    plan.log.push(log);
    plan.center.push(Number.isFinite(center) ? center : 0);
    plan.scale.push(scale);
    plan.skew.push(skew);
  }
  return plan;
}

/** Rows × columns of scaled values for the given rows (all of which must be complete). */
export function buildMatrix(raw: readonly Float64Array[], rows: Uint32Array, plan: { log: boolean[]; center: number[]; scale: number[] }): Float64Array {
  const d = raw.length;
  const X = new Float64Array(rows.length * d);
  for (let j = 0; j < d; j++) {
    const column = raw[j];
    const log = plan.log[j];
    const c = plan.center[j];
    const s = plan.scale[j];
    for (let i = 0; i < rows.length; i++) {
      const v = column[rows[i]];
      X[i * d + j] = ((log ? slog(v) : v) - c) / s;
    }
  }
  return X;
}

/** The rows (from `ids`) with a finite value in every column. */
export function completeRows(raw: readonly Float64Array[], ids: ArrayLike<number>): Uint32Array {
  const out = new Uint32Array(ids.length);
  let n = 0;
  outer: for (let i = 0; i < ids.length; i++) {
    const row = ids[i];
    for (const column of raw) if (!Number.isFinite(column[row])) continue outer;
    out[n++] = row;
  }
  return out.slice(0, n);
}

// ---------- k-means ----------

export function kmeansOn(X: Float64Array, d: number, k: number, rng: () => number, rows: Int32Array, maxIter = 80): Float64Array {
  const m = rows.length;
  const C = new Float64Array(k * d);
  if (m === 0) return C;
  const first = rows[Math.floor(rng() * m)];
  for (let j = 0; j < d; j++) C[j] = X[first * d + j];
  const D = new Float64Array(m).fill(Infinity);
  for (let c = 1; c < k; c++) {
    let sum = 0;
    for (let t = 0; t < m; t++) {
      const dd = dist2(X, rows[t] * d, C, (c - 1) * d, d);
      if (dd < D[t]) D[t] = dd;
      sum += D[t];
    }
    let r = rng() * sum;
    let t = 0;
    for (; t < m - 1; t++) {
      r -= D[t];
      if (r <= 0) break;
    }
    for (let j = 0; j < d; j++) C[c * d + j] = X[rows[t] * d + j];
  }
  const lab = new Int32Array(m).fill(-1);
  const S = new Float64Array(k * d);
  const cnt = new Int32Array(k);
  for (let it = 0; it < maxIter; it++) {
    let changed = 0;
    S.fill(0);
    cnt.fill(0);
    for (let t = 0; t < m; t++) {
      const o = rows[t] * d;
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = dist2(X, o, C, c * d, d);
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      if (lab[t] !== best) {
        lab[t] = best;
        changed++;
      }
      cnt[best]++;
      for (let j = 0; j < d; j++) S[best * d + j] += X[o + j];
    }
    for (let c = 0; c < k; c++) {
      if (cnt[c] === 0) {
        const i = rows[Math.floor(rng() * m)];
        for (let j = 0; j < d; j++) C[c * d + j] = X[i * d + j];
        changed++;
      } else for (let j = 0; j < d; j++) C[c * d + j] = S[c * d + j] / cnt[c];
    }
    if (changed === 0) break;
  }
  return C;
}

/** k-means on every row: fitted on a sample when there are many, then refined with full passes. */
function fitKMeans(X: Float64Array, n: number, d: number, k: number, rng: () => number, rows?: Int32Array): Float64Array {
  const all = rows ?? Int32Array.from({ length: n }, (_, i) => i);
  if (all.length <= MAX_KMEANS_SAMPLE) return kmeansOn(X, d, k, rng, all);
  const pick = samplePositions(all.length, MAX_KMEANS_SAMPLE, rng);
  const C = kmeansOn(X, d, k, rng, Int32Array.from(pick, (p) => all[p]));
  return refine(X, d, k, all, C, 3);
}

/** Full Lloyd passes from given centroids. */
function refine(X: Float64Array, d: number, k: number, rows: Int32Array, start: Float64Array, passes: number): Float64Array {
  const C = Float64Array.from(start);
  const S = new Float64Array(k * d);
  const cnt = new Int32Array(k);
  for (let pass = 0; pass < passes; pass++) {
    S.fill(0);
    cnt.fill(0);
    for (let t = 0; t < rows.length; t++) {
      const o = rows[t] * d;
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = dist2(X, o, C, c * d, d);
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      cnt[best]++;
      for (let j = 0; j < d; j++) S[best * d + j] += X[o + j];
    }
    for (let c = 0; c < k; c++) if (cnt[c] > 0) for (let j = 0; j < d; j++) C[c * d + j] = S[c * d + j] / cnt[c];
  }
  return C;
}

// ---------- Gaussian mixture (diagonal) ----------

interface Mixture {
  mu: Float64Array;
  va: Float64Array;
  w: Float64Array;
  k: number;
}

function responsibilities(X: Float64Array, d: number, g: Mixture, rows: Int32Array, R: Float64Array): void {
  const { mu, va, w, k } = g;
  const lc = new Float64Array(k);
  const lp = new Float64Array(k);
  for (let c = 0; c < k; c++) {
    let s = Math.log(Math.max(w[c], 1e-12));
    for (let j = 0; j < d; j++) s -= 0.5 * Math.log(2 * Math.PI * va[c * d + j]);
    lc[c] = s;
  }
  for (let t = 0; t < rows.length; t++) {
    const o = rows[t] * d;
    let mx = -Infinity;
    for (let c = 0; c < k; c++) {
      let q = 0;
      for (let j = 0; j < d; j++) {
        const v = X[o + j] - mu[c * d + j];
        q += (v * v) / va[c * d + j];
      }
      lp[c] = lc[c] - 0.5 * q;
      if (lp[c] > mx) mx = lp[c];
    }
    let s = 0;
    for (let c = 0; c < k; c++) {
      lp[c] = Math.exp(lp[c] - mx);
      s += lp[c];
    }
    for (let c = 0; c < k; c++) R[t * k + c] = lp[c] / s;
  }
}

function fitMixture(X: Float64Array, n: number, d: number, k: number, rng: () => number, rows?: Int32Array): Mixture {
  const all = rows ?? Int32Array.from({ length: n }, (_, i) => i);
  const fit = all.length <= MAX_GMM_SAMPLE ? all : Int32Array.from(samplePositions(all.length, MAX_GMM_SAMPLE, rng), (p) => all[p]);
  const m = fit.length;
  const C = kmeansOn(X, d, k, rng, fit);
  const mu = Float64Array.from(C);
  const va = new Float64Array(k * d);
  const w = new Float64Array(k);
  const cnt = new Float64Array(k);
  for (let t = 0; t < m; t++) {
    const o = fit[t] * d;
    let best = 0;
    let bd = Infinity;
    for (let c = 0; c < k; c++) {
      const dd = dist2(X, o, C, c * d, d);
      if (dd < bd) {
        bd = dd;
        best = c;
      }
    }
    cnt[best]++;
    for (let j = 0; j < d; j++) {
      const v = X[o + j] - mu[best * d + j];
      va[best * d + j] += v * v;
    }
  }
  for (let c = 0; c < k; c++) {
    w[c] = Math.max(cnt[c], 1) / Math.max(1, m);
    for (let j = 0; j < d; j++) va[c * d + j] = Math.max(va[c * d + j] / Math.max(cnt[c], 1), 0.02);
  }
  const g: Mixture = { mu, va, w, k };
  const R = new Float64Array(m * k);
  for (let it = 0; it < 40; it++) {
    responsibilities(X, d, g, fit, R);
    const Nk = new Float64Array(k);
    mu.fill(0);
    for (let t = 0; t < m; t++) {
      const o = fit[t] * d;
      for (let c = 0; c < k; c++) {
        const r = R[t * k + c];
        Nk[c] += r;
        for (let j = 0; j < d; j++) mu[c * d + j] += r * X[o + j];
      }
    }
    for (let c = 0; c < k; c++) for (let j = 0; j < d; j++) mu[c * d + j] /= Math.max(Nk[c], 1e-9);
    va.fill(0);
    for (let t = 0; t < m; t++) {
      const o = fit[t] * d;
      for (let c = 0; c < k; c++) {
        const r = R[t * k + c];
        for (let j = 0; j < d; j++) {
          const v = X[o + j] - mu[c * d + j];
          va[c * d + j] += r * v * v;
        }
      }
    }
    for (let c = 0; c < k; c++) {
      w[c] = Nk[c] / Math.max(1, m);
      for (let j = 0; j < d; j++) va[c * d + j] = Math.max(va[c * d + j] / Math.max(Nk[c], 1e-9), 1e-3);
    }
  }
  return g;
}

// ---------- DBSCAN ----------

/** DBSCAN on the given rows; returns labels per position and which positions are core points. */
function dbscanOn(X: Float64Array, d: number, eps: number, minPts: number, rows: Int32Array): { labels: Int32Array; core: Uint8Array } {
  const m = rows.length;
  const e2 = eps * eps;
  const labels = new Int32Array(m).fill(-3);
  const core = new Uint8Array(m);
  const queued = new Uint8Array(m);
  const neighbours = (t: number): number[] => {
    const o = rows[t] * d;
    const out: number[] = [];
    for (let u = 0; u < m; u++) {
      const p = rows[u] * d;
      let s = 0;
      let j = 0;
      for (; j < d; j++) {
        const v = X[o + j] - X[p + j];
        s += v * v;
        if (s > e2) break;
      }
      if (s <= e2) out.push(u);
    }
    return out;
  };
  let c = 0;
  for (let t = 0; t < m; t++) {
    if (labels[t] !== -3) continue;
    const first = neighbours(t);
    if (first.length < minPts) {
      labels[t] = NOISE;
      continue;
    }
    labels[t] = c;
    core[t] = 1;
    queued[t] = 1;
    const queue: number[] = [];
    for (const u of first) if (queued[u] === 0) {
      queued[u] = 1;
      queue.push(u);
    }
    for (let h = 0; h < queue.length; h++) {
      const u = queue[h];
      if (labels[u] === NOISE) {
        labels[u] = c;
        continue;
      }
      if (labels[u] !== -3) continue;
      labels[u] = c;
      const next = neighbours(u);
      if (next.length >= minPts) {
        core[u] = 1;
        for (const v of next) if (queued[v] === 0) {
          queued[v] = 1;
          queue.push(v);
        }
      }
    }
    c++;
  }
  return { labels, core };
}

/** The `minPts`-th nearest-neighbour distance at the 85th percentile: a starting ε for DBSCAN. */
function suggestEps(X: Float64Array, d: number, rows: Int32Array, minPts: number, rng: () => number): number {
  const probes = samplePositions(rows.length, 300, rng);
  const distances: number[] = [];
  const tmp = new Float64Array(rows.length);
  for (const p of probes) {
    const o = rows[p] * d;
    for (let u = 0; u < rows.length; u++) tmp[u] = dist2(X, o, X, rows[u] * d, d);
    const sorted = Float64Array.from(tmp).sort();
    distances.push(Math.sqrt(sorted[Math.min(sorted.length - 1, minPts)]));
  }
  distances.sort((a, b) => a - b);
  const eps = quantileSorted(distances, 0.85);
  return Number.isFinite(eps) && eps > 0 ? eps : 1;
}

// ---------- assignment ----------

/** Assigns rows of a scaled matrix to the model's clusters. */
export function assignScaled(model: ClusterModel, X: Float64Array, n: number, d: number): ClusterAssignment {
  const labels = new Int32Array(n);
  const distance = new Float64Array(n);
  const k = model.points.length;
  const P = new Float64Array(k * d);
  model.points.forEach((point, c) => P.set(point.slice(0, d), c * d));
  if (model.method === "kmeans") {
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = dist2(X, i * d, P, c * d, d);
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      labels[i] = model.pointLabels[best];
      distance[i] = Math.sqrt(bd);
    }
    return { labels, distance, confidence: null };
  }
  if (model.method === "gmm") {
    const va = new Float64Array(k * d);
    (model.variances ?? []).forEach((row, c) => va.set(row.slice(0, d), c * d));
    const g: Mixture = { mu: P, va, w: Float64Array.from(model.weights ?? []), k };
    const R = new Float64Array(n * k);
    responsibilities(X, d, g, Int32Array.from({ length: n }, (_, i) => i), R);
    const confidence = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let best = 0;
      for (let c = 1; c < k; c++) if (R[i * k + c] > R[i * k + best]) best = c;
      labels[i] = model.pointLabels[best];
      confidence[i] = R[i * k + best];
      distance[i] = Math.sqrt(dist2(X, i * d, P, best * d, d));
    }
    return { labels, distance, confidence };
  }
  // DBSCAN: the nearest core point within ε. Cores go in a grid of ε-sized cells over the (up to)
  // three columns where they spread most; a core within ε of a row is always in a neighbouring cell.
  const eps = model.eps ?? 1;
  const e2 = eps * eps;
  const spread = Array.from({ length: d }, (_, j) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let c = 0; c < k; c++) {
      lo = Math.min(lo, P[c * d + j]);
      hi = Math.max(hi, P[c * d + j]);
    }
    return { j, range: hi - lo };
  });
  const dims = spread.sort((a, b) => b.range - a.range).slice(0, Math.min(3, d)).map((s) => s.j);
  const [d0, d1, d2] = [dims[0], dims[1] ?? -1, dims[2] ?? -1];
  const SIDE = 2048;
  const wrap = (cell: number): number => ((cell % SIDE) + SIDE) % SIDE;
  const cell = (values: ArrayLike<number>, offset: number, dim: number): number => (dim < 0 ? 0 : Math.floor(values[offset + dim] / eps));
  const key = (a: number, b: number, c: number): number => (wrap(a) * SIDE + wrap(b)) * SIDE + wrap(c);
  const lists = new Map<number, number[]>();
  for (let c = 0; c < k; c++) {
    const at = key(cell(P, c * d, d0), cell(P, c * d, d1), cell(P, c * d, d2));
    const bucket = lists.get(at);
    if (bucket === undefined) lists.set(at, [c]);
    else bucket.push(c);
  }
  const grid = new Map<number, Int32Array>();
  lists.forEach((bucket, at) => grid.set(at, Int32Array.from(bucket)));
  const r1 = d1 < 0 ? 0 : 1;
  const r2 = d2 < 0 ? 0 : 1;
  for (let i = 0; i < n; i++) {
    const o = i * d;
    const a0 = cell(X, o, d0);
    const b0 = cell(X, o, d1);
    const c0 = cell(X, o, d2);
    let best = -1;
    let bd = e2;
    for (let da = -1; da <= 1; da++) {
      for (let db = -r1; db <= r1; db++) {
        for (let dc = -r2; dc <= r2; dc++) {
          const bucket = grid.get(key(a0 + da, b0 + db, c0 + dc));
          if (bucket === undefined) continue;
          for (let t = 0; t < bucket.length; t++) {
            const co = bucket[t] * d;
            let dd = 0;
            for (let j = 0; j < d && dd <= bd; j++) {
              const v = X[o + j] - P[co + j];
              dd += v * v;
            }
            if (dd <= bd) {
              bd = dd;
              best = bucket[t];
            }
          }
        }
      }
    }
    labels[i] = best < 0 ? NOISE : model.pointLabels[best];
    distance[i] = best < 0 ? NaN : Math.sqrt(bd);
  }
  return { labels, distance, confidence: null };
}

/** Assigns every row of the table; a row with a missing or non-numeric value gets MISSING. */
export function assignRaw(model: ClusterModel, raw: readonly Float64Array[], rowCount: number): ClusterAssignment {
  const all = Uint32Array.from({ length: rowCount }, (_, i) => i);
  const complete = completeRows(raw, all);
  const X = buildMatrix(raw, complete, model);
  const part = assignScaled(model, X, complete.length, raw.length);
  const labels = new Int32Array(rowCount).fill(MISSING);
  const distance = new Float64Array(rowCount).fill(NaN);
  const confidence = part.confidence === null ? null : new Float64Array(rowCount).fill(NaN);
  for (let i = 0; i < complete.length; i++) {
    const row = complete[i];
    labels[row] = part.labels[i];
    distance[row] = part.distance[i];
    if (confidence !== null && part.confidence !== null) confidence[row] = part.confidence[i];
  }
  return { labels, distance, confidence };
}

// ---------- fitting ----------

export interface FitOptions {
  method: ClusterMethod;
  k: number;
  eps: number;
  minPts: number;
  seed: number;
}

/** Fits on rows of a scaled matrix (all rows unless `rows` is given) and returns an unsorted model and its labels. */
function fitScaled(X: Float64Array, n: number, d: number, plan: { log: boolean[]; center: number[]; scale: number[] }, options: FitOptions, rows?: Int32Array): ClusterModel {
  const rng = mulberry32(options.seed);
  const base = { log: plan.log.slice(), center: plan.center.slice(), scale: plan.scale.slice() };
  const toRows = (flat: Float64Array, k: number): number[][] => Array.from({ length: k }, (_, c) => Array.from(flat.subarray(c * d, c * d + d)));
  if (options.method === "kmeans") {
    const k = Math.max(1, options.k);
    const C = fitKMeans(X, n, d, k, rng, rows);
    return { method: "kmeans", ...base, points: toRows(C, k), pointLabels: Array.from({ length: k }, (_, c) => c), k };
  }
  if (options.method === "gmm") {
    const k = Math.max(1, options.k);
    const g = fitMixture(X, n, d, k, rng, rows);
    return {
      method: "gmm",
      ...base,
      points: toRows(g.mu, k),
      variances: toRows(g.va, k),
      weights: Array.from(g.w),
      pointLabels: Array.from({ length: k }, (_, c) => c),
      k,
    };
  }
  const all = rows ?? Int32Array.from({ length: n }, (_, i) => i);
  const fit = all.length <= MAX_DBSCAN_SAMPLE ? all : Int32Array.from(samplePositions(all.length, MAX_DBSCAN_SAMPLE, rng), (p) => all[p]);
  const { labels, core } = dbscanOn(X, d, options.eps, options.minPts, fit);
  const cores: number[] = [];
  for (let t = 0; t < fit.length; t++) if (core[t] === 1) cores.push(t);
  const stride = Math.max(1, cores.length / MAX_CORES);
  const kept: number[] = [];
  for (let s = 0; s < cores.length && kept.length < MAX_CORES; s += stride) kept.push(cores[Math.floor(s)]);
  let k = 0;
  for (const t of kept) k = Math.max(k, labels[t] + 1);
  return {
    method: "dbscan",
    ...base,
    points: kept.map((t) => Array.from(X.subarray(fit[t] * d, fit[t] * d + d))),
    pointLabels: kept.map((t) => labels[t]),
    eps: options.eps,
    k,
  };
}

/** Renumbers a model's clusters by size on the given labels (largest first) and drops empty ones. */
function sortBySize(model: ClusterModel, labels: Int32Array): { model: ClusterModel; labels: Int32Array } {
  const counts = new Array<number>(model.k).fill(0);
  for (const v of labels) if (v >= 0) counts[v]++;
  const order = counts.map((_, c) => c).filter((c) => counts[c] > 0).sort((a, b) => counts[b] - counts[a] || a - b);
  const map = new Int32Array(model.k).fill(NOISE);
  order.forEach((c, i) => (map[c] = i));
  const relabelled = labels.map((v) => (v < 0 ? v : map[v]));
  if (model.method === "dbscan") {
    const keep = model.pointLabels.map((label) => map[label] >= 0);
    return {
      model: {
        ...model,
        points: model.points.filter((_, i) => keep[i]),
        pointLabels: model.pointLabels.filter((_, i) => keep[i]).map((label) => map[label]),
        k: order.length,
      },
      labels: relabelled,
    };
  }
  return {
    model: {
      ...model,
      points: order.map((c) => model.points[c]),
      variances: model.variances === undefined ? undefined : order.map((c) => model.variances![c]),
      weights: model.weights === undefined ? undefined : order.map((c) => model.weights![c]),
      pointLabels: order.map((_, i) => i),
      k: order.length,
    },
    labels: relabelled,
  };
}

// ---------- quality ----------

/** Mean silhouette over the given positions (noise left out); NaN with fewer than two clusters. */
export function silhouette(X: Float64Array, d: number, labels: ArrayLike<number>, positions: ArrayLike<number>): number {
  let K = 0;
  for (let t = 0; t < positions.length; t++) K = Math.max(K, labels[positions[t]] + 1);
  if (K < 2) return NaN;
  const ns = new Int32Array(K);
  for (let t = 0; t < positions.length; t++) if (labels[positions[t]] >= 0) ns[labels[positions[t]]]++;
  let present = 0;
  for (const c of ns) if (c > 0) present++;
  if (present < 2) return NaN;
  const sums = new Float64Array(K);
  let total = 0;
  let count = 0;
  for (let ta = 0; ta < positions.length; ta++) {
    const a = positions[ta];
    const la = labels[a];
    if (la < 0) continue;
    sums.fill(0);
    for (let tb = 0; tb < positions.length; tb++) {
      const b = positions[tb];
      const lb = labels[b];
      if (lb < 0 || b === a) continue;
      sums[lb] += Math.sqrt(dist2(X, a * d, X, b * d, d));
    }
    count++;
    if (ns[la] <= 1) continue;
    const A = sums[la] / (ns[la] - 1);
    let B = Infinity;
    for (let c = 0; c < K; c++) if (c !== la && ns[c] > 0) B = Math.min(B, sums[c] / ns[c]);
    const denominator = Math.max(A, B);
    if (Number.isFinite(B) && denominator > 0) total += (B - A) / denominator;
  }
  return count === 0 ? NaN : total / count;
}

/** Adjusted Rand index between two labelings of the same rows (noise counts as its own group). */
export function adjustedRand(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = a.length;
  if (n < 2) return 1;
  const pairs = new Map<number, number>();
  const ra = new Map<number, number>();
  const rb = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const key = (a[i] + 2) * 100_003 + (b[i] + 2);
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
    ra.set(a[i], (ra.get(a[i]) ?? 0) + 1);
    rb.set(b[i], (rb.get(b[i]) ?? 0) + 1);
  }
  const c2 = (v: number): number => (v * (v - 1)) / 2;
  let index = 0;
  let sa = 0;
  let sb = 0;
  pairs.forEach((v) => (index += c2(v)));
  ra.forEach((v) => (sa += c2(v)));
  rb.forEach((v) => (sb += c2(v)));
  const expected = (sa * sb) / c2(n);
  const max = (sa + sb) / 2;
  return max === expected ? 1 : (index - expected) / (max - expected);
}

// ---------- rules ----------

export interface ClusterRulePart {
  /** Position in the analysed columns. */
  column: number;
  op: "<=" | ">";
  threshold: number;
}

export interface ClusterRule {
  parts: ClusterRulePart[];
  /** Share of the cluster the rule finds. */
  recall: number;
  /** Share of the rows the rule finds that belong to the cluster. */
  precision: number;
}

interface Split extends ClusterRulePart {
  f1: number;
  tp: number;
  predicted: number;
}

function bestSplit(raw: readonly Float64Array[], sorted: readonly Uint32Array[], inCluster: Uint8Array, mask: Uint8Array, positives: number, skip: number): Split | null {
  let best: Split | null = null;
  for (let column = 0; column < raw.length; column++) {
    if (column === skip) continue;
    const values = raw[column];
    const order = sorted[column];
    const vals: number[] = [];
    const pos: number[] = [];
    for (let t = 0; t < order.length; t++) {
      const i = order[t];
      if (mask[i] === 0) continue;
      vals.push(values[i]);
      pos.push(inCluster[i]);
    }
    const m = vals.length;
    let total = 0;
    for (const p of pos) total += p;
    let cum = 0;
    for (let t = 0; t < m - 1; t++) {
      cum += pos[t];
      if (vals[t] === vals[t + 1]) continue;
      const threshold = (vals[t] + vals[t + 1]) / 2;
      const low = (2 * cum) / (t + 1 + positives);
      if (best === null || low > best.f1) best = { column, op: "<=", threshold, f1: low, tp: cum, predicted: t + 1 };
      const tpHigh = total - cum;
      const high = (2 * tpHigh) / (m - t - 1 + positives);
      if (high > best.f1) best = { column, op: ">", threshold, f1: high, tp: tpHigh, predicted: m - t - 1 };
    }
  }
  return best;
}

/**
 * The simplest rule (one or two conditions) that picks out each cluster, chosen by F1 over the given
 * rows. `raw` holds the analysed columns indexed by position 0..n-1 of `labels`.
 */
export function clusterRules(raw: readonly Float64Array[], labels: Int32Array, k: number): (ClusterRule | null)[] {
  const n = labels.length;
  const sorted = raw.map((values) => Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => values[a] - values[b]));
  const rules: (ClusterRule | null)[] = [];
  for (let c = 0; c < k; c++) {
    const inCluster = new Uint8Array(n);
    let positives = 0;
    for (let i = 0; i < n; i++) if (labels[i] === c) {
      inCluster[i] = 1;
      positives++;
    }
    if (positives === 0) {
      rules.push(null);
      continue;
    }
    const first = bestSplit(raw, sorted, inCluster, new Uint8Array(n).fill(1), positives, -1);
    if (first === null) {
      rules.push(null);
      continue;
    }
    const mask = new Uint8Array(n);
    const values = raw[first.column];
    for (let i = 0; i < n; i++) mask[i] = (first.op === "<=" ? values[i] <= first.threshold : values[i] > first.threshold) ? 1 : 0;
    const second = raw.length > 1 ? bestSplit(raw, sorted, inCluster, mask, positives, first.column) : null;
    const final = second !== null && second.f1 > first.f1 + 0.02 ? second : first;
    const parts = final === first ? [first] : [first, final];
    rules.push({
      parts: parts.map(({ column, op, threshold }) => ({ column, op, threshold })),
      recall: final.tp / positives,
      precision: final.predicted === 0 ? 0 : final.tp / final.predicted,
    });
  }
  return rules;
}

// ---------- PCA ----------

function jacobi(A0: Float64Array[], n: number): { values: number[]; vectors: Float64Array[] } {
  const A = A0.map((row) => Float64Array.from(row));
  const V = Array.from({ length: n }, (_, i) => {
    const row = new Float64Array(n);
    row[i] = 1;
    return row;
  });
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
    if (off < 1e-18) break;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p][q];
        if (Math.abs(apq) < 1e-15) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const a = A[k][p];
          const b = A[k][q];
          A[k][p] = c * a - s * b;
          A[k][q] = s * a + c * b;
        }
        for (let k = 0; k < n; k++) {
          const a = A[p][k];
          const b = A[q][k];
          A[p][k] = c * a - s * b;
          A[q][k] = s * a + c * b;
        }
        for (let k = 0; k < n; k++) {
          const a = V[k][p];
          const b = V[k][q];
          V[k][p] = c * a - s * b;
          V[k][q] = s * a + c * b;
        }
      }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[b][b] - A[a][a]);
  return { values: order.map((i) => A[i][i]), vectors: order.map((i) => Float64Array.from({ length: n }, (_, k) => V[k][i])) };
}

interface Pca {
  mean: Float64Array;
  axes: [Float64Array, Float64Array];
  share: [number, number];
}

function pca2(X: Float64Array, n: number, d: number, rng: () => number): Pca {
  const positions = samplePositions(n, 200_000, rng);
  const m = positions.length;
  const mean = new Float64Array(d);
  for (const p of positions) for (let j = 0; j < d; j++) mean[j] += X[p * d + j];
  for (let j = 0; j < d; j++) mean[j] /= Math.max(1, m);
  const A = Array.from({ length: d }, () => new Float64Array(d));
  for (const p of positions) {
    for (let a = 0; a < d; a++) {
      const da = X[p * d + a] - mean[a];
      for (let b = a; b < d; b++) A[a][b] += da * (X[p * d + b] - mean[b]);
    }
  }
  for (let a = 0; a < d; a++) for (let b = a; b < d; b++) {
    A[a][b] /= Math.max(1, m - 1);
    A[b][a] = A[a][b];
  }
  const { values, vectors } = jacobi(A, d);
  const total = values.reduce((s, v) => s + Math.max(0, v), 0) || 1;
  const axis = (i: number): Float64Array => {
    const v = vectors[i] ?? new Float64Array(d);
    let big = 0;
    for (let j = 1; j < d; j++) if (Math.abs(v[j]) > Math.abs(v[big])) big = j;
    if (v[big] < 0) for (let j = 0; j < d; j++) v[j] = -v[j];
    return v;
  };
  return { mean, axes: [axis(0), axis(1)], share: [Math.max(0, values[0] ?? 0) / total, Math.max(0, values[1] ?? 0) / total] };
}

// ---------- the page's analysis ----------

export interface ClusterAnalysisOptions extends FitOptions {
  scaling: ClusterScaling;
  autoLog: boolean;
  /** null: start from the suggested ε. */
  epsOverride: number | null;
  withKCurve: boolean;
  withCompare: boolean;
}

export interface MethodComparison {
  method: ClusterMethod;
  clusters: number;
  noiseShare: number;
  silhouette: number;
  stability: number;
}

export interface ClusterAnalysis {
  model: ClusterModel;
  /** Rows the model was fitted on (complete in every analysed column). */
  analysed: number;
  /** Rows of the input left out for a missing value. */
  excluded: number;
  /** Per cluster, rows of the whole table assigned to it; then noise and missing counts for the table. */
  tableCounts: number[];
  tableNoise: number;
  tableMissing: number;
  /** Per cluster, fitted rows in it. */
  counts: number[];
  noise: number;
  silhouette: number;
  stability: number;
  kCurve: { k: number; silhouette: number }[] | null;
  compare: MethodComparison[] | null;
  epsSuggested: number;
  eps: number;
  skew: number[];
  log: boolean[];
  /** Two principal axes of the scaled columns, and the share of variation each keeps. */
  pcaShare: [number, number];
  loadings: [number[], number[]];
  fitNote: string;
  /** The plotted sample (table row indexes) and its coordinates, clusters, distance and confidence. */
  visualRows: Uint32Array;
  visualX: Float32Array;
  visualY: Float32Array;
  visualLabels: Int16Array;
  visualDistance: Float32Array;
  visualConfidence: Float32Array | null;
  /** Sample × profile columns, row-major: the plotted rows' values for the tooltip and pinned card. */
  visualValues: Float64Array;
  /** Cluster × profile column: effect size in SD units (after a log where the column is skewed). */
  effects: number[][];
  /** Cluster × profile column medians, then overall medians, in the column's own units. */
  medians: number[][];
  overallMedians: number[];
  rules: (ClusterRule | null)[];
}

function fitAndSort(X: Float64Array, n: number, d: number, plan: ScalingPlan, options: FitOptions, rows?: Int32Array): { model: ClusterModel; labels: Int32Array } {
  const model = fitScaled(X, n, d, plan, options, rows);
  const subset = rows ?? null;
  if (subset === null) return sortBySize(model, assignScaled(model, X, n, d).labels);
  const sub = new Float64Array(subset.length * d);
  for (let t = 0; t < subset.length; t++) sub.set(X.subarray(subset[t] * d, subset[t] * d + d), t * d);
  return sortBySize(model, assignScaled(model, sub, subset.length, d).labels);
}

/** Labels for a sub-matrix of positions of X. */
function labelsOn(model: ClusterModel, X: Float64Array, d: number, positions: Int32Array): Int32Array {
  const sub = new Float64Array(positions.length * d);
  for (let t = 0; t < positions.length; t++) sub.set(X.subarray(positions[t] * d, positions[t] * d + d), t * d);
  return assignScaled(model, sub, positions.length, d).labels;
}

/** The k-means silhouette at k = 2..8, on a sample of up to 8,000 rows scored on 800 of them. */
export function kCurveOn(X: Float64Array, n: number, d: number, plan: { log: boolean[]; center: number[]; scale: number[] }, seed: number): { k: number; silhouette: number }[] {
  const pool = Int32Array.from(samplePositions(n, 8_000, mulberry32(seed + 11)));
  const probe = Int32Array.from(samplePositions(pool.length, SILHOUETTE_SAMPLE, mulberry32(seed + 13)), (p) => pool[p]);
  const curve: { k: number; silhouette: number }[] = [];
  for (let k = 2; k <= 8; k++) {
    const C = kmeansOn(X, d, k, mulberry32(100 + k + seed), pool);
    const m: ClusterModel = { method: "kmeans", log: plan.log, center: plan.center, scale: plan.scale, points: Array.from({ length: k }, (_, c) => Array.from(C.subarray(c * d, c * d + d))), pointLabels: Array.from({ length: k }, (_, c) => c), k };
    const probeLabels = labelsOn(m, X, d, probe);
    curve.push({ k, silhouette: silhouette(X, d, scatter(probeLabels, probe, n), probe) });
  }
  return curve;
}

/** A silhouette this close to the best counts as a tie: the silhouette leans to k = 2, and more groups say more. */
export const K_TIE = 0.02;

/** The k to use from a k-curve: the largest k within K_TIE of the best silhouette; null when none scored. */
export function pickK(curve: readonly { k: number; silhouette: number }[]): number | null {
  const scored = curve.filter((point) => Number.isFinite(point.silhouette));
  if (scored.length === 0) return null;
  const best = Math.max(...scored.map((point) => point.silhouette));
  return Math.max(...scored.filter((point) => point.silhouette >= best - K_TIE).map((point) => point.k));
}

/** ARI of the main labels against fits on `rounds` resamples of 80% of `pool`. */
function stabilityOf(X: Float64Array, n: number, d: number, plan: ScalingPlan, options: FitOptions, main: ArrayLike<number>, pool: Int32Array, rounds: number): number {
  let total = 0;
  for (let round = 0; round < rounds; round++) {
    const rng = mulberry32(options.seed * 31 + 900 + round);
    const take = samplePositions(pool.length, Math.round(pool.length * 0.8), rng);
    const rows = Int32Array.from(take, (p) => pool[p]);
    const refit = fitScaled(X, n, d, plan, { ...options, seed: options.seed * 17 + 77 + round }, rows);
    const labels = labelsOn(refit, X, d, rows);
    total += adjustedRand(Int32Array.from(rows, (r) => main[r]), labels);
  }
  return total / rounds;
}

/**
 * Fits the chosen method on `ids` (rows with a missing value are left out), assigns every row of the
 * table, and works out everything the page shows: plot sample, profiles, rules and quality checks.
 * `raw` are the analysed columns; `profileRaw` the columns profiled on the cards (analysed ones first).
 */
export function computeClusterAnalysis(
  raw: readonly Float64Array[],
  profileRaw: readonly Float64Array[],
  ids: ArrayLike<number>,
  rowCount: number,
  options: ClusterAnalysisOptions,
): ClusterAnalysis {
  const d = raw.length;
  const rows = completeRows(raw, ids);
  const n = rows.length;
  const plan = planScaling(raw, rows, options.scaling, options.autoLog);
  const X = buildMatrix(raw, rows, plan);
  const dbscanPool = Int32Array.from(samplePositions(n, MAX_DBSCAN_SAMPLE, mulberry32(options.seed + 5)));
  const epsSuggested = n > options.minPts ? suggestEps(X, d, dbscanPool, options.minPts, mulberry32(options.seed + 3)) : 1;
  const eps = options.epsOverride ?? epsSuggested;
  const fit: FitOptions = { method: options.method, k: options.k, eps, minPts: options.minPts, seed: options.seed };
  // Every row of the table is assigned once, with the unsorted model; the fitted rows' labels are read
  // from it, then both are renumbered by size.
  const unsorted = n === 0 ? emptyModel(plan, options.method) : fitScaled(X, n, d, plan, fit);
  const table = assignRaw(unsorted, raw, rowCount);
  const sorted = sortBySize(unsorted, Int32Array.from(rows, (row) => table.labels[row]));
  const model = sorted.model;
  const labels = sorted.labels;
  for (let i = 0; i < rows.length; i++) table.labels[rows[i]] = labels[i];
  if (rows.length < rowCount) {
    // Rows outside the fitted set (filtered out): renumber with the same mapping, found by re-assigning.
    const outside = new Uint8Array(rowCount).fill(1);
    for (const row of rows) outside[row] = 0;
    const again = assignRaw(model, raw, rowCount);
    for (let row = 0; row < rowCount; row++) if (outside[row] === 1) table.labels[row] = again.labels[row];
  }

  const counts = new Array<number>(model.k).fill(0);
  let noise = 0;
  for (const v of labels) {
    if (v >= 0) counts[v]++;
    else noise++;
  }
  const tableCounts = new Array<number>(model.k).fill(0);
  let tableNoise = 0;
  let tableMissing = 0;
  for (const v of table.labels) {
    if (v >= 0) tableCounts[v]++;
    else if (v === NOISE) tableNoise++;
    else tableMissing++;
  }

  const silPositions = Int32Array.from(samplePositions(n, SILHOUETTE_SAMPLE, mulberry32(options.seed + 7)));
  const sil = silhouette(X, d, labels, silPositions);
  const stabilityPool = options.method === "dbscan" ? dbscanPool : Int32Array.from(samplePositions(n, 10_000, mulberry32(options.seed + 9)));
  const stability = n >= 20 && model.k > 0 ? stabilityOf(X, n, d, plan, fit, labels, stabilityPool, 3) : NaN;

  const kCurve = options.withKCurve && n >= 20 ? kCurveOn(X, n, d, plan, options.seed) : null;

  let compare: MethodComparison[] | null = null;
  if (options.withCompare && n >= 20) {
    const probe = Int32Array.from(samplePositions(dbscanPool.length, SILHOUETTE_SAMPLE, mulberry32(options.seed + 15)), (p) => dbscanPool[p]);
    compare = (["kmeans", "gmm", "dbscan"] as const).map((method) => {
      const opts = { ...fit, method };
      const fitted = fitAndSort(X, n, d, plan, opts, dbscanPool);
      const all = scatter(fitted.labels, dbscanPool, n);
      let noiseCount = 0;
      for (const v of fitted.labels) if (v < 0) noiseCount++;
      return {
        method,
        clusters: fitted.model.k,
        noiseShare: noiseCount / Math.max(1, dbscanPool.length),
        silhouette: silhouette(X, d, all, probe),
        stability: stabilityOf(X, n, d, plan, opts, all, dbscanPool, 2),
      };
    });
  }

  // The plot: a random sample, with small clusters topped up so they stay visible.
  const visualPositions = visualSample(labels, model.k, mulberry32(options.seed + 17));
  const axes = n > 0 && d >= 1 ? pca2(X, n, d, mulberry32(options.seed + 19)) : null;
  const vn = visualPositions.length;
  const visualX = new Float32Array(vn);
  const visualY = new Float32Array(vn);
  const visualLabels = new Int16Array(vn);
  const visualDistance = new Float32Array(vn);
  const visualConfidence = table.confidence === null ? null : new Float32Array(vn);
  const visualRows = new Uint32Array(vn);
  const pc = profileRaw.length;
  const visualValues = new Float64Array(vn * pc);
  for (let t = 0; t < vn; t++) {
    const p = visualPositions[t];
    const row = rows[p];
    visualRows[t] = row;
    visualLabels[t] = labels[p];
    visualDistance[t] = table.distance[row];
    if (visualConfidence !== null && table.confidence !== null) visualConfidence[t] = table.confidence[row];
    if (axes !== null) {
      let a = 0;
      let b = 0;
      for (let j = 0; j < d; j++) {
        const x = X[p * d + j] - axes.mean[j];
        a += x * axes.axes[0][j];
        b += x * (d > 1 ? axes.axes[1][j] : 0);
      }
      visualX[t] = a;
      visualY[t] = b;
    }
    for (let j = 0; j < pc; j++) visualValues[t * pc + j] = profileRaw[j][row];
  }

  // Profiles: effect sizes over every fitted row, medians over a sample of them.
  const effects: number[][] = Array.from({ length: model.k }, () => new Array<number>(pc).fill(0));
  const medians: number[][] = Array.from({ length: model.k }, () => new Array<number>(pc).fill(NaN));
  const overallMedians: number[] = [];
  const medianPositions = samplePositions(n, 50_000, mulberry32(options.seed + 21));
  for (let j = 0; j < pc; j++) {
    const column = profileRaw[j];
    const present: number[] = [];
    for (let t = 0; t < medianPositions.length; t++) {
      const v = column[rows[medianPositions[t]]];
      if (Number.isFinite(v)) present.push(v);
    }
    const skew = skewness(Float64Array.from(present));
    const tf = skew > SKEW_LOG_THRESHOLD ? slog : (x: number): number => x;
    let sum = 0;
    let sq = 0;
    let m = 0;
    const sums = new Float64Array(model.k);
    const ns = new Float64Array(model.k);
    for (let p = 0; p < n; p++) {
      const v = column[rows[p]];
      if (!Number.isFinite(v)) continue;
      const x = tf(v);
      sum += x;
      sq += x * x;
      m++;
      const c = labels[p];
      if (c >= 0) {
        sums[c] += x;
        ns[c]++;
      }
    }
    const mean = sum / Math.max(1, m);
    const sd = Math.sqrt(Math.max(0, sq / Math.max(1, m) - mean * mean)) || 1;
    for (let c = 0; c < model.k; c++) effects[c][j] = ns[c] > 0 ? (sums[c] / ns[c] - mean) / sd : 0;
    overallMedians.push(quantileSorted(Float64Array.from(present).sort(), 0.5));
    const byCluster: number[][] = Array.from({ length: model.k }, () => []);
    for (let t = 0; t < medianPositions.length; t++) {
      const p = medianPositions[t];
      const c = labels[p];
      const v = column[rows[p]];
      if (c >= 0 && Number.isFinite(v)) byCluster[c].push(v);
    }
    byCluster.forEach((values, c) => (medians[c][j] = quantileSorted(Float64Array.from(values).sort(), 0.5)));
  }

  // Rules on a sample, in the analysed columns' own units.
  const rulePositions = samplePositions(n, 20_000, mulberry32(options.seed + 23));
  const ruleRaw = raw.map((column) => Float64Array.from(rulePositions, (p) => column[rows[p]]));
  const rules = clusterRules(ruleRaw, Int32Array.from(rulePositions, (p) => labels[p]), model.k);

  const sampled = n > (options.method === "kmeans" ? MAX_KMEANS_SAMPLE : options.method === "gmm" ? MAX_GMM_SAMPLE : MAX_DBSCAN_SAMPLE);
  const fitNote =
    options.method === "kmeans"
      ? sampled
        ? `fitted on a ${MAX_KMEANS_SAMPLE.toLocaleString()}-row sample, then refined on all ${n.toLocaleString()} rows`
        : `fitted on all ${n.toLocaleString()} rows`
      : options.method === "gmm"
        ? sampled
          ? `fitted on a ${MAX_GMM_SAMPLE.toLocaleString()}-row sample; every row is then assigned`
          : `fitted on all ${n.toLocaleString()} rows`
        : sampled
          ? `dense groups found in a ${MAX_DBSCAN_SAMPLE.toLocaleString()}-row sample; every row joins its nearest core point within ε`
          : `fitted on all ${n.toLocaleString()} rows`;

  return {
    model,
    analysed: n,
    excluded: ids.length - n,
    tableCounts,
    tableNoise,
    tableMissing,
    counts,
    noise,
    silhouette: sil,
    stability,
    kCurve,
    compare,
    epsSuggested,
    eps,
    skew: plan.skew,
    log: plan.log,
    pcaShare: axes?.share ?? [0, 0],
    loadings: axes === null ? [[], []] : [Array.from(axes.axes[0]), Array.from(axes.axes[1])],
    fitNote,
    visualRows,
    visualX,
    visualY,
    visualLabels,
    visualDistance,
    visualConfidence,
    visualValues,
    effects,
    medians,
    overallMedians,
    rules,
  };
}

function emptyModel(plan: ScalingPlan, method: ClusterMethod): ClusterModel {
  return { method, log: plan.log, center: plan.center, scale: plan.scale, points: [], pointLabels: [], k: 0 };
}

/** Labels for `positions`, spread into an array over all n positions (others NOISE). */
function scatter(labels: Int32Array, positions: Int32Array, n: number): Int32Array {
  const out = new Int32Array(n).fill(NOISE);
  for (let t = 0; t < positions.length; t++) out[positions[t]] = labels[t];
  return out;
}

/** Up to 5,000 positions; each cluster gets at least min(its size, 60) so small ones stay visible. */
function visualSample(labels: Int32Array, k: number, rng: () => number): Int32Array {
  const n = labels.length;
  const base = samplePositions(n, VISUAL_SAMPLE, rng);
  if (n <= VISUAL_SAMPLE) return base;
  const chosen = new Set<number>(base);
  const have = new Array<number>(k).fill(0);
  for (const p of base) if (labels[p] >= 0) have[labels[p]]++;
  for (let c = 0; c < k; c++) {
    if (have[c] >= 60) continue;
    for (let p = 0; p < n && have[c] < 60; p++) {
      if (labels[p] === c && !chosen.has(p)) {
        chosen.add(p);
        have[c]++;
      }
    }
  }
  return Int32Array.from(chosen).sort();
}
