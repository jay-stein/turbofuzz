/**
 * Hierarchies for the Relationships page: the rows of a chain of nested columns (country › province › region),
 * totalled down each branch, for the tentacle tree. Sized by row counts, or by the sum of a number column.
 *
 * Each branch keeps its biggest children (CHILD_CAP); the rest are gathered into one "N more" branch, so a level
 * with thousands of values stays a readable picture. Rows with a blank at any level are counted under "(blank)".
 */

import type { ColumnData } from "./column.js";

export interface HierNode {
  label: string;
  value: number;
  /** Rows under this branch (the same as value when sizing by rows). */
  rows: number;
  children: HierNode[];
  /** A gathered "N more" branch: how many values it holds. Not opened. */
  more?: number;
}

export const CHILD_CAP = 40;
const BLANK = "(blank)";

interface Building { value: number; rows: number; kids: Map<string, Building> }

function finish(label: string, b: Building, cap: number): HierNode {
  const kids = [...b.kids.entries()].sort((p, q) => q[1].value - p[1].value || p[0].localeCompare(q[0]));
  const shown = kids.slice(0, cap).map(([k, v]) => finish(k, v, cap));
  const rest = kids.slice(cap);
  if (rest.length > 0) {
    shown.push({
      label: `${rest.length.toLocaleString()} more`,
      value: rest.reduce((s, [, v]) => s + v.value, 0),
      rows: rest.reduce((s, [, v]) => s + v.rows, 0),
      children: [],
      more: rest.length,
    });
  }
  return { label, value: b.value, rows: b.rows, children: shown };
}

/** columns run from the top level to the bottom one; measure null sizes by rows; ids are the rows to use. */
export function buildHierarchy(columns: readonly ColumnData[], measure: Float64Array | null, ids: Uint32Array, cap = CHILD_CAP): HierNode {
  const root: Building = { value: 0, rows: 0, kids: new Map() };
  for (let r = 0; r < ids.length; r++) {
    const row = ids[r]!;
    let v = 1;
    if (measure !== null) {
      v = measure[row]!;
      if (!Number.isFinite(v)) continue;
    }
    root.value += v; root.rows++;
    let node = root;
    for (const column of columns) {
      const raw = column.nullMask.get(row) ? "" : (column.raw[row] ?? "").trim();
      const key = raw === "" ? BLANK : raw;
      let next = node.kids.get(key);
      if (next === undefined) { next = { value: 0, rows: 0, kids: new Map() }; node.kids.set(key, next); }
      next.value += v; next.rows++;
      node = next;
    }
  }
  return finish("All rows", root, cap);
}

/**
 * Chains of roll-ups, top level first, from "a rolls up into b" pairs (a has more values than b). Each chain is a
 * longest path; a pair already inside a longer chain is not reported again (region_1 › country is implied by
 * region_1 › province › country).
 */
export function rollupChains(pairs: readonly { child: number; parent: number }[]): number[][] {
  const parents = new Map<number, number[]>();
  for (const p of pairs) parents.set(p.child, [...(parents.get(p.child) ?? []), p.parent]);
  const childrenOf = new Set(pairs.map((p) => p.parent));
  // Longest chain upwards from a column (memoised; the pairs come from a strict many-to-few order, so no cycles).
  const memo = new Map<number, number[]>();
  const up = (c: number, seen: Set<number>): number[] => {
    const known = memo.get(c);
    if (known !== undefined) return known;
    let best: number[] = [c];
    for (const parent of parents.get(c) ?? []) {
      if (seen.has(parent)) continue;
      const path = [c, ...up(parent, new Set([...seen, parent]))];
      if (path.length > best.length) best = path;
    }
    memo.set(c, best);
    return best;
  };
  const leaves = [...parents.keys()].filter((c) => !childrenOf.has(c));
  const chains = leaves.map((leaf) => up(leaf, new Set([leaf])).reverse()).filter((chain) => chain.length >= 2);
  chains.sort((p, q) => q.length - p.length);
  // Drop a chain whose every link sits inside one already kept.
  const kept: number[][] = [];
  const inKept = (a: number, b: number): boolean => kept.some((k) => { const i = k.indexOf(a); return i >= 0 && k.includes(b); });
  for (const chain of chains) {
    const novel = chain.some((c, i) => i > 0 && !inKept(chain[i - 1]!, c));
    if (novel) kept.push(chain);
  }
  return kept;
}
