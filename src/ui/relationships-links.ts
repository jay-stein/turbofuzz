/**
 * Relationships page: every relationship the worker found, as one list of plain-worded links between columns, for
 * the network ("The whole table as a network"). One link per pair of columns, the most telling kind winning:
 *
 *   same     one number in two units (pounds and tonnes): from the correlation map's checks
 *   code     a code and its name, one each way (airline and IATA code): a lookup rule that holds both ways
 *   rollup   many values into fewer, no exceptions (region into summary): a lookup rule one way
 *   rule     a lookup rule some rows break (operating airline → published airline, SkyWest)
 *   drives   a category explains part of a number (airline → cargo weight, η²)
 *   moves    two numbers move together or opposite (correlation)
 *   linked   two categories go together (Cramér's V)
 *
 * Shared-vocabulary scores between text columns are left out: they rarely mean anything to act on.
 */

import type { ColumnMeta, ColumnNetworkMessage, CorrelationMessage, DependenciesMessage } from "../worker/protocol.js";

export type LinkKind = "same" | "code" | "rollup" | "rule" | "drives" | "moves" | "linked";

export const LINK_KINDS: readonly { kind: LinkKind; label: string }[] = [
  { kind: "same", label: "Same number" },
  { kind: "rollup", label: "Rolls up into" },
  { kind: "code", label: "Code and name" },
  { kind: "rule", label: "Rule with exceptions" },
  { kind: "drives", label: "Drives a number" },
  { kind: "moves", label: "Numbers move together" },
  { kind: "linked", label: "Linked" },
];

export type NodeRole = "number" | "category" | "text" | "date" | "code";

export interface LinkNode { column: number; label: string; role: NodeRole }

export interface Link {
  /** For directed kinds (rollup, rule, drives) a → b: a rolls up into, decides or drives b. */
  a: number;
  b: number;
  kind: LinkKind;
  /** 0..1, for line width. */
  strength: number;
  /** moves: +1 together, -1 opposite. */
  sign?: number;
  /** One sentence for the reader. */
  text: string;
}

/** Below these a link is noise for this picture. Category pairs need a strong link: weaker ones only clutter it. */
const MIN_ETA2 = 0.02, MIN_R = 0.3, MIN_V = 0.5;

const PRIORITY: Record<LinkKind, number> = { same: 0, code: 1, rollup: 2, rule: 3, drives: 4, moves: 5, linked: 6 };

export function roleOf(meta: ColumnMeta): NodeRole {
  if (meta.type === "integer" || meta.type === "number") return "number";
  if (meta.type === "date" || meta.type === "datetime") return "date";
  if (meta.type === "identifier") return "code";
  if (meta.type === "category" || meta.type === "boolean") return "category";
  return "text";
}

const pct = (x: number): string => `${x * 100 < 10 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`;
const word = (x: number): string => (x >= 0.7 ? "strongly" : x >= 0.4 ? "clearly" : "a little");

export interface LinkInput {
  metas: readonly ColumnMeta[];
  rowCount: number;
  corr: CorrelationMessage | null;
  deps: DependenciesMessage | null;
  net: ColumnNetworkMessage | null;
  /** Category columns of numbers (a 1–5 rating) the correlation map treats as numbers. */
  scores?: readonly string[];
}

/** Load stamps and audit columns: when a row was loaded, not a fact about it. */
const BOOKKEEPING = /(^|[^a-z])(as[_ ]?of|loaded|load[_ ]?(date|time)|ingest|extract(ed)?[_ ]?(at|on|date)|snapshot|etl|updated[_ ]?(at|on)|created[_ ]?(at|on)|modified[_ ]?(at|on))([^a-z]|$)/i;
/** Words that make a column the code of another (Operating Airline IATA Code is the code of Operating Airline). */
const CODEISH = /^(code|codes|iata|icao|iso|abbr|abbrev|abbreviation|symbol|ticker|short|acronym|id|no|num|number)$/i;

const tokens = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** One name is the other's plus a code word: "Operating Airline" and "Operating Airline IATA Code". */
export function namesCodeAndName(x: string, y: string): boolean {
  const [short, long] = tokens(x).length <= tokens(y).length ? [tokens(x), tokens(y)] : [tokens(y), tokens(x)];
  if (short.length === 0 || long.length === short.length) return false;
  const extra = long.filter((t) => !short.includes(t));
  return short.every((t) => long.includes(t)) && extra.length > 0 && extra.some((t) => CODEISH.test(t));
}

/** Bookkeeping columns and free text (almost every value different) say nothing to act on in a relationship. */
export function leftOut(meta: ColumnMeta | undefined, rowCount: number): boolean {
  if (meta === undefined) return true;
  if (BOOKKEEPING.test(meta.name)) return true;
  return roleOf(meta) === "text" && rowCount > 20 && meta.stats.distinct > rowCount * 0.5;
}

export function buildLinks({ metas, rowCount, corr, deps, net, scores = [] }: LinkInput): { nodes: LinkNode[]; links: Link[] } {
  const name = (c: number): string => metas[c]?.name ?? `Column ${c + 1}`;
  const distinct = (c: number): number => metas[c]?.stats.distinct ?? 0;
  const skip = (c: number): boolean => leftOut(metas[c], rowCount);
  const isScore = (c: number): boolean => scores.includes(name(c));
  const best = new Map<string, Link>();
  const add = (link: Link): void => {
    if (skip(link.a) || skip(link.b)) return;
    const key = link.a < link.b ? `${link.a}:${link.b}` : `${link.b}:${link.a}`;
    const was = best.get(key);
    if (was === undefined || PRIORITY[link.kind] < PRIORITY[was.kind]) best.set(key, link);
  };

  for (const s of corr?.checks?.same ?? []) {
    const a = corr!.columns[s.a]!, b = corr!.columns[s.b]!;
    add({ a: b, b: a, kind: "same", strength: 1, text: `${name(b)} is ${name(a)} in other units on every row: one number twice. Analyse one of them.` });
  }

  const pairs = deps?.pairs ?? [];
  const clean = new Set(pairs.filter((p) => p.violations === 0).map((p) => `${p.determinantColumn}>${p.dependentColumn}`));
  for (const p of pairs) {
    const x = p.determinantColumn, y = p.dependentColumn;
    if (p.violations === 0 && clean.has(`${y}>${x}`)) {
      add({ a: x, b: y, kind: "code", strength: 1, text: `Each ${name(x)} has exactly one ${name(y)}, and each ${name(y)} one ${name(x)}: a code and its name.` });
    } else if (p.violations === 0 && namesCodeAndName(name(x), name(y))) {
      // Read as a code and its name, though a few share one (135 airlines, 110 codes).
      add({ a: x, b: y, kind: "code", strength: 1, text: `Each ${name(x)} has exactly one ${name(y)}: a code and its name. ${distinct(x).toLocaleString()} values share ${distinct(y).toLocaleString()} codes, so a few share one.` });
    } else if (p.violations === 0) {
      add({ a: x, b: y, kind: "rollup", strength: 1, text: `Each of the ${distinct(x).toLocaleString()} values of ${name(x)} sits in exactly one ${name(y)} (${distinct(y).toLocaleString()} values): ${name(x)} rolls up into ${name(y)}.` });
    } else {
      const share = 1 - p.violations / Math.max(1, p.rows);
      const ex = p.examples[0];
      const example = ex === undefined ? "" : ` For example, ${ex.determinant} goes with ${ex.values.slice(0, 3).join(", ")}.`;
      // Near 100% the decimal matters: "99%" would hide the rows that break the rule.
      const shareText = share >= 0.95 ? `${(Math.floor(share * 1000) / 10).toFixed(1)}%` : pct(share);
      add({ a: x, b: y, kind: "rule", strength: share, text: `${name(x)} decides ${name(y)} on ${shareText} of rows; ${p.violations.toLocaleString()} rows break the rule.${example}` });
    }
  }

  // Numbers (and scores) from the correlation map: the same columns and numbers the map shows.
  if (corr !== null) {
    const k = corr.columns.length, same = new Set((corr.checks?.same ?? []).map((s) => s.b));
    for (let i = 0; i < k; i++) {
      for (let j = i + 1; j < k; j++) {
        if (same.has(i) || same.has(j)) continue;
        const r = corr.result.values[i * k + j]!;
        if (!(Math.abs(r) >= MIN_R) || corr.result.counts[i * k + j]! < 10) continue;
        const a = corr.columns[i]!, b = corr.columns[j]!;
        add({ a, b, kind: "moves", strength: Math.abs(r), sign: Math.sign(r), text: `${name(a)} and ${name(b)} ${r >= 0 ? "rise and fall together" : "move in opposite directions"}, ${word(Math.abs(r))} (${r.toFixed(2).replace("-", "−")}).` });
      }
    }
  }

  const roles = new Map<number, string>((net?.nodes ?? []).map((n) => [n.column, n.role]));
  for (const e of net?.edges ?? []) {
    const ra = roles.get(e.aColumn);
    if (e.method === "eta2" && e.effect >= MIN_ETA2) {
      const [cat, num] = ra === "numeric" ? [e.bColumn, e.aColumn] : [e.aColumn, e.bColumn];
      // A score is a number here: its links come from the correlations above, not as a category driving a number.
      if (isScore(cat)) continue;
      add({ a: cat, b: num, kind: "drives", strength: Math.min(1, Math.sqrt(e.effect)), text: `${name(cat)} explains ${pct(e.effect)} of the variation in ${name(num)}.` });
    } else if (e.method === "cramersV" && e.effect >= MIN_V && !isScore(e.aColumn) && !isScore(e.bColumn)) {
      add({ a: e.aColumn, b: e.bColumn, kind: "linked", strength: e.effect, text: `${name(e.aColumn)} and ${name(e.bColumn)} go together ${word(e.effect)}: knowing one tells you a lot about the other. Compare one within the other before concluding.` });
    }
  }

  const links = [...best.values()].sort((p, q) => PRIORITY[p.kind] - PRIORITY[q.kind] || q.strength - p.strength);
  const used = new Set(links.flatMap((l) => [l.a, l.b]));
  const nodes = [...used].sort((p, q) => p - q).map((c) => ({ column: c, label: name(c), role: metas[c] === undefined ? "text" as NodeRole : roleOf(metas[c]!) }));
  return { nodes, links };
}
