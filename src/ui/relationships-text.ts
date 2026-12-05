/**
 * Relationships page: "In the text columns". The text relationships are shown only as findings to act on, never as
 * scores (owner, 2026-12-04):
 *
 *   Fix         rows that break a lookup rule with a near-spelling of the usual value ("Calfornia")
 *   Fill        blanks a rule can fill, with how often it was right on rows it never saw
 *   Exceptions  rows that break a rule with a genuinely different value: real data, or two meanings in one column
 *   Watch       two categories that go together, so a difference across one may really be the other
 */

import type { RuleFinding } from "../data/rule-findings.js";
import type { ColumnMeta } from "../worker/protocol.js";
import { el } from "./dom.js";
import type { Link } from "./relationships-links.js";

/** A filter to show some rows: a column equal to a value, or blank when value is null. */
export type RowFilter = { column: number; value: string | null };

/** A remedy recorded in the Recipe with Undo: merge spellings in a column, or fill blanks from a lookup rule. */
export type Remedy = { kind: "merge"; column: number } | { kind: "fill"; column: number; from: number; rows: number };

type Card = {
  kind: "fix" | "fill" | "exceptions" | "watch";
  title: string;
  body: (HTMLElement | string)[];
  filters?: RowFilter[];
  action?: string;
  remedy?: { label: string; remedy: Remedy };
  weight: number;
};

const KIND_LABEL = { fix: "Fix", fill: "Fill", exceptions: "Exceptions", watch: "Watch" } as const;
const ORDER = { fix: 0, fill: 1, exceptions: 2, watch: 3 } as const;
/** Cards shown; the rest wait behind "Show all". */
const SHOWN = 6;
/** A rule that is right less often than this on new rows should not fill anything. */
const FILL_ACCURACY = 0.9;

const q = (s: string): string => `“${s.length > 40 ? `${s.slice(0, 39)}…` : s}”`;
const pct = (x: number): string => `${x >= 0.995 ? (Math.floor(x * 1000) / 10).toFixed(1) : Math.round(x * 100)}%`;

/**
 * related: two columns the network links as a code and its name (Operating Airline and its IATA code). Findings on
 * such twins say the same thing, so only the biggest is shown and the rest are named under it.
 */
export function findingCards(findings: readonly RuleFinding[], linked: readonly Link[], metas: readonly ColumnMeta[], related: (a: number, b: number) => boolean = () => false): Card[] {
  const name = (c: number): string => metas[c]?.name ?? `Column ${c + 1}`;
  const cards: Card[] = [];
  const same = (a: number, b: number): boolean => a === b || related(a, b);
  const sorted = [...findings].sort((p, q2) => q2.typoRows + q2.otherRows + q2.fillRows - (p.typoRows + p.otherRows + p.fillRows));
  const groups: RuleFinding[][] = [];
  for (const f of sorted) {
    const group = groups.find((g) => same(g[0]!.determinant, f.determinant) && same(g[0]!.dependent, f.dependent));
    if (group === undefined) groups.push([f]); else group.push(f);
  }
  // Each group shows the version in plain names (Operating Airline, not its code): the shortest column names.
  const words = (f: RuleFinding): number => name(f.determinant).length + name(f.dependent).length;
  const kept: RuleFinding[] = [], also = new Map<RuleFinding, string[]>();
  for (const g of groups) {
    const shown = g.reduce((best, f) => (words(f) < words(best) ? f : best));
    kept.push(shown);
    const rest = g.filter((f) => f !== shown).map((f) => `${name(f.determinant)} → ${name(f.dependent)}`);
    if (rest.length > 0) also.set(shown, rest);
  }
  const alsoNote = (f: RuleFinding): HTMLElement[] => (also.has(f) ? [el("p", { class: "rel-note" }, [`The same holds for ${also.get(f)!.join("; ")} (codes and their names).`])] : []);
  for (const f of kept) {
    const d = name(f.determinant), e = name(f.dependent);
    if (f.typoRows > 0) {
      const t = f.typos[0]!;
      cards.push({
        kind: "fix", weight: f.typoRows,
        title: `${f.typoRows.toLocaleString()} ${f.typoRows === 1 ? "row" : "rows"} of ${e} look misspelt`,
        body: [
          el("p", {}, [`Each ${d} goes with one ${e}. Where a row says otherwise, the odd value is a near-spelling of a common one:`]),
          el("ul", {}, f.typos.slice(0, 3).map((x) => el("li", {}, [x.like === undefined
            ? `${x.key}: ${q(x.odd)} for ${q(x.usual)} (${x.rows.toLocaleString()} ${x.rows === 1 ? "row" : "rows"})`
            : `${x.key}: ${q(x.odd)}, which looks like ${q(x.like)}; ${x.key} is usually ${q(x.usual)} (${x.rows.toLocaleString()} ${x.rows === 1 ? "row" : "rows"})`]))),
          ...alsoNote(f),
        ],
        filters: [{ column: f.determinant, value: t.key }, { column: f.dependent, value: t.odd }],
        action: `See the ${q(t.odd)} rows`,
        remedy: { label: `Merge spellings in ${e}`, remedy: { kind: "merge", column: f.dependent } },
      });
    }
    if (f.fillRows > 0 && Number.isFinite(f.fillAccuracy)) {
      const good = f.fillAccuracy >= FILL_ACCURACY;
      cards.push({
        kind: "fill", weight: f.fillRows * (good ? 1 : 0.2),
        title: `${f.fillRows.toLocaleString()} blank ${f.fillRows === 1 ? "value" : "values"} of ${e} can be filled from ${d}`,
        body: [
          el("p", {}, [`${d} decides ${e}, and these rows have ${d} but no ${e}. Learned on half the rows, the rule named the right ${e} for ${pct(f.fillAccuracy)} of the other half. ${good ? "Safe to fill, then check a few." : "That is too often wrong to fill blindly: check by hand."}`]),
          el("ul", {}, f.fills.slice(0, 3).map((x) => el("li", {}, [`${x.key} → ${q(x.value)} (${x.rows.toLocaleString()} blank)`]))),
          ...alsoNote(f),
        ],
        filters: [{ column: f.dependent, value: null }, ...(f.fills.length === 1 ? [{ column: f.determinant, value: f.fills[0]!.key }] : [])],
        action: "See the blanks",
        ...(good ? { remedy: { label: "Fill the blanks", remedy: { kind: "fill" as const, column: f.dependent, from: f.determinant, rows: f.fillRows } } } : {}),
      });
    }
    if (f.otherRows > 0) {
      const t = f.others[0]!;
      // A handful of rows in a big table is worth a look as possible mistakes; many more is a pattern.
      const few = f.otherRows <= 10 || f.otherRows / Math.max(1, f.rows) < 0.001;
      cards.push({
        kind: "exceptions", weight: f.otherRows * 0.5,
        title: `${f.otherRows.toLocaleString()} ${f.otherRows === 1 ? "row breaks" : "rows break"} "${d} decides ${e}"`,
        body: [
          el("p", {}, [few
            ? `On all but ${f.otherRows.toLocaleString()} of ${f.rows.toLocaleString()} rows each ${d} has one ${e}. The odd ${f.otherRows === 1 ? "one is" : "ones are"} not a misspelling: either a mistake or a real exception. Worth a look.`
            : `On ${pct(1 - f.otherRows / Math.max(1, f.rows))} of rows each ${d} has one ${e}. These rows have a different one, and not a misspelling: more likely real (a second meaning, a change over time) than a mistake. Check before treating ${e} as a lookup.`]),
          el("ul", {}, f.others.slice(0, 3).map((x) => el("li", {}, [`${x.key}: ${q(x.odd)}, usually ${q(x.usual)} (${x.rows.toLocaleString()} ${x.rows === 1 ? "row" : "rows"})`]))),
          ...alsoNote(f),
        ],
        filters: [{ column: f.determinant, value: t.key }, { column: f.dependent, value: t.odd }],
        action: "See an example",
      });
    }
  }
  for (const l of linked) {
    cards.push({
      kind: "watch", weight: l.strength * 10,
      title: `${name(l.a)} and ${name(l.b)} go together`,
      body: [el("p", {}, [`${l.text} A difference across ${name(l.a)} may really be a difference across ${name(l.b)}.`])],
    });
  }
  return cards.sort((p, q2) => ORDER[p.kind] - ORDER[q2.kind] || q2.weight - p.weight);
}

export class TextFindings {
  readonly element = el("section", { class: "rel-section rel-text", "aria-labelledby": "rel-text-title" });

  constructor(
    private readonly onShowRows: (filters: RowFilter[]) => void,
    private readonly onRemedy: (remedy: Remedy) => void,
  ) {}

  set(cards: Card[] | null, loading: boolean): void {
    const box = this.element;
    box.replaceChildren(el("h2", { class: "rel-h2", id: "rel-text-title" }, ["In the text columns"]));
    if (cards === null || cards.length === 0) {
      box.hidden = !loading;
      if (loading) box.append(el("p", { class: "rel-note" }, ["Checking the lookup rules…"]));
      return;
    }
    box.hidden = false;
    box.append(el("p", { class: "rel-note" }, ["What the lookup rules between text columns turn up: values to fix, blanks to fill, exceptions to know about, and columns to keep apart."]));
    const grid = el("div", { class: "rel-text-grid" });
    const draw = (all: boolean): void => {
      grid.replaceChildren(...(all ? cards : cards.slice(0, SHOWN)).map((c) => this.card(c)));
      if (!all && cards.length > SHOWN) {
        const more = el("button", { type: "button", class: "button rel-text-more" }, [`Show all ${cards.length}`]);
        more.addEventListener("click", () => draw(true));
        grid.append(more);
      }
    };
    draw(false);
    box.append(grid);
  }

  private card(c: Card): HTMLElement {
    const parts: (HTMLElement | string)[] = [
      el("span", { class: `rel-text-kind k-${c.kind}` }, [KIND_LABEL[c.kind]]),
      el("h3", {}, [c.title]),
      ...c.body,
    ];
    const actions = el("div", { class: "rel-actions" });
    if (c.remedy !== undefined) {
      const { label, remedy } = c.remedy;
      const fix = el("button", { type: "button", class: "button primary" }, [label]);
      fix.addEventListener("click", () => this.onRemedy(remedy));
      actions.append(fix);
    }
    if (c.filters !== undefined && c.action !== undefined) {
      const b = el("button", { type: "button", class: "button" }, [c.action]);
      const filters = c.filters;
      b.addEventListener("click", () => this.onShowRows(filters));
      actions.append(b);
    }
    if (actions.childElementCount > 0) parts.push(actions);
    return el("article", { class: `rel-panel rel-text-card k-${c.kind}` }, parts);
  }
}
