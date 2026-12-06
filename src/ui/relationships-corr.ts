/**
 * Relationships page, lead feature: "How the number columns move together". The correlation map for number columns
 * only, lower triangle, red for columns that rise together and blue for ones that move opposite. A click on a square
 * says what the pair does in plain words, how much of the ups and downs they share (r²), and whether it holds on both
 * halves of the rows. Columns that are one number in two units (pounds and tonnes) are named and left out.
 */

import type { CorrelationMessage } from "../worker/protocol.js";
import { el } from "./dom.js";

export interface CorrelationMapOptions {
  /** Opens a scatter chart of two dataset columns on the Chart page. */
  onScatter?(x: number, y: number): void;
}

/** A pair needs this many rows with both values before its number means anything. */
const MIN_ROWS = 10;
/** Plain and rank correlation this far apart: a few values decide the plain one, and the detail says so. */
const RANK_GAP = 0.2;

function linkWord(r: number): string {
  const a = Math.abs(r);
  return a >= 0.7 ? "strong" : a >= 0.4 ? "clear" : "weak";
}

function cellColor(r: number): string {
  const a = 0.12 + Math.min(1, Math.abs(r)) * 0.78;
  return r >= 0 ? `rgba(220, 38, 38, ${a})` : `rgba(37, 99, 235, ${a})`;
}

function strength(r: number): string {
  const a = Math.abs(r);
  return a >= 0.7 ? "strongly" : a >= 0.4 ? "clearly" : a >= 0.2 ? "a little" : "hardly";
}

const fmt = (r: number): string => (r < 0 ? `−${Math.abs(r).toFixed(2)}` : r.toFixed(2));

/** "holds" when both halves of the rows agree on the direction and roughly on the size. */
export function holds(full: number, a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (Math.abs(full) < 0.2) return Math.abs(a) < 0.3 && Math.abs(b) < 0.3;
  return Math.sign(a) === Math.sign(b) && Math.abs(a - b) < 0.25;
}

const num = (v: number): string => Number(v.toPrecision(5)).toLocaleString("en", { maximumFractionDigits: 6 });

/** b = slope × a + intercept, in words: "÷ 2,204.6" reads better than "× 0.000454". */
export function lineWords(slope: number, intercept: number): string {
  const s = Math.abs(slope) < 1 && slope !== 0 ? `÷ ${num(1 / slope)}` : `× ${num(slope)}`;
  return intercept === 0 ? s : `${s} ${intercept < 0 ? "−" : "+"} ${num(Math.abs(intercept))}`;
}

export class CorrelationMap {
  readonly element = el("section", { class: "rel-section rel-corr", "aria-labelledby": "rel-corr-title" });
  private message: CorrelationMessage | null = null;
  private selected: [number, number] | null = null;
  private numberColumns = 0;
  private scores: readonly string[] = [];

  constructor(private readonly options: CorrelationMapOptions) {}

  /**
   * message null: not loaded or fewer than two number columns; numberColumns: how many the table has in all;
   * scores: category columns of numbers (a 1–5 rating) the map treats as numbers, which the page says it did.
   */
  set(message: CorrelationMessage | null, loading: boolean, numberColumns: number, scores: readonly string[] = []): void {
    if (message !== this.message) this.selected = null;
    this.message = message;
    this.numberColumns = numberColumns;
    this.scores = scores;
    this.render(loading);
  }

  private render(loading: boolean): void {
    const m = this.message, box = this.element;
    box.replaceChildren(
      el("h2", { class: "rel-h2 rel-lead", id: "rel-corr-title" }, ["How the number columns move together"]),
    );
    if (m === null) {
      box.hidden = !loading && this.numberColumns < 2;
      if (loading) box.append(el("p", { class: "rel-note" }, ["Working out the correlations…"]));
      return;
    }
    box.hidden = false;
    const k = m.columns.length, r = (i: number, j: number): number => m.result.values[i * k + j]!;
    const n = (i: number, j: number): number => m.result.counts[i * k + j]!;
    const same = m.checks?.same ?? [];
    const dropped = new Set(same.map((s) => s.b));
    const keep = m.columns.map((_, i) => i).filter((i) => !dropped.has(i));
    const capped = this.numberColumns > k ? ` The first ${k} of your ${this.numberColumns} number columns.` : "";
    const scores = this.scores.filter((s) => m.labels.includes(s));
    const scoreNote = scores.length === 0 ? "" : ` ${scores.join(", ")} ${scores.length === 1 ? "is a score" : "are scores"} (a few whole-number values in order), so ${scores.length === 1 ? "it is treated as a number" : "they are treated as numbers"} here.`;
    box.append(el("p", { class: "rel-note" }, [`How each pair of number columns rises and falls together: red together, blue opposite. Click a square.${capped}${scoreNote}`]));
    for (const code of m.checks?.codes ?? []) {
      box.append(el("p", { class: "rel-note" }, [
        `${code.value} in ${m.labels[code.column]} (${code.cells.toLocaleString()} ${code.cells === 1 ? "row" : "rows"}) is left out: Clean flags it as a missing-value code, not a measurement.`,
      ]));
    }
    for (const s of same) {
      const A = m.labels[s.a]!, copy = Math.abs(s.slope - 1) < 1e-9 && s.intercept === 0;
      const how = copy ? `is an exact copy of ${A}` : Math.abs(s.slope + 1) < 1e-9 ? `is ${num(s.intercept)} − ${A}` : `is ${A} ${lineWords(s.slope, s.intercept)}`;
      box.append(el("p", { class: "rel-same" }, [
        el("b", {}, [m.labels[s.b]!]), ` ${how} on every row: ${copy ? "the same column twice" : "the same number in other units"}, so it is left out. Analyse one of them, or totals will count it twice.`,
      ]));
    }
    if (keep.length < 2) {
      box.append(el("p", { class: "rel-note" }, ["That leaves fewer than two number columns, so there is nothing to compare."]));
      return;
    }
    // The strongest readable pair is shown first.
    const pairs: [number, number][] = [];
    for (let a = 1; a < keep.length; a++) for (let b = 0; b < a; b++) pairs.push([keep[a]!, keep[b]!]);
    const readable = pairs.filter(([i, j]) => n(i, j) >= MIN_ROWS && Number.isFinite(r(i, j)));
    const ranked = [...readable].sort((p, q) => Math.abs(r(q[0], q[1])) - Math.abs(r(p[0], p[1])));
    this.selected ??= ranked[0] ?? null;

    // Past ten columns the squares shrink and the numbers move into the tooltip and the detail, so the map fits.
    const compact = keep.length > 10;
    const grid = el("div", { class: `rel-corr-grid${compact ? " compact" : ""}`, role: "grid", "aria-label": "Correlation of each pair of number columns" });
    grid.style.gridTemplateColumns = compact ? `minmax(90px, 170px) repeat(${keep.length - 1}, 20px)` : `minmax(90px, 160px) repeat(${keep.length - 1}, minmax(52px, 1fr))`;
    grid.append(el("span", {}));
    for (const j of keep.slice(0, -1)) grid.append(el("span", { class: "rel-corr-col", title: m.labels[j]! }, [m.labels[j]!]));
    for (let a = 1; a < keep.length; a++) {
      const i = keep[a]!;
      grid.append(el("span", { class: "rel-corr-row", title: m.labels[i]! }, [m.labels[i]!]));
      for (let b = 0; b < keep.length - 1; b++) {
        const j = keep[b]!;
        if (b >= a) { grid.append(el("span", { class: "rel-corr-cell empty" })); continue; }
        const v = r(i, j), ok = n(i, j) >= MIN_ROWS && Number.isFinite(v);
        const isSel = this.selected !== null && this.selected[0] === i && this.selected[1] === j;
        const label = `${m.labels[i]} and ${m.labels[j]}: ${ok ? fmt(v) : "too few rows"}`;
        const cell = el("button", {
          type: "button", class: `rel-corr-cell${ok ? "" : " thin"}`, "aria-pressed": String(isSel), "aria-label": label, title: label,
        }, compact ? [] : [ok ? fmt(v) : "–"]);
        if (ok) { cell.style.background = cellColor(v); cell.style.color = Math.abs(v) > 0.55 ? "#fff" : "var(--text)"; }
        cell.addEventListener("click", () => { this.selected = [i, j]; this.render(false); });
        grid.append(cell);
      }
    }
    const legend = el("div", { class: "rel-corr-legend", "aria-hidden": "true" }, [el("span", {}, ["−1 opposite"]), el("i"), el("span", {}, ["+1 together"])]);
    box.append(el("div", { class: `rel-corr-body${compact ? " wide" : ""}` }, [el("div", { class: "rel-panel" }, [el("div", { class: "rel-corr-scroll" }, [grid]), legend]), this.detail(m, ranked)]));
  }

  private detail(m: CorrelationMessage, ranked: [number, number][]): HTMLElement {
    const k = m.columns.length, sel = this.selected, panel = el("div", { class: "rel-panel rel-corr-detail", "aria-live": "polite" });
    if (sel === null) return panel;
    const [i, j] = sel, A = m.labels[i]!, B = m.labels[j]!, v = m.result.values[i * k + j]!, rows = m.result.counts[i * k + j]!;
    const share = Math.round(v * v * 100);
    panel.append(
      el("h3", {}, [`${A} and ${B}`]),
      el("p", {}, Math.abs(v) >= 0.2
        ? [`They ${v >= 0 ? "rise and fall together" : "move in opposite directions"}, ${strength(v)}: correlation `, el("b", { class: "mono" }, [fmt(v)]), `. One accounts for about ${share}% of the other's ups and downs.`]
        : ["They hardly move together: correlation ", el("b", { class: "mono" }, [fmt(v)]), ". There's no useful straight-line link."]),
    );
    // Ranks say what most rows say. Far apart, a few extreme values decide the straight-line figure (×100 typos, codes).
    const rr = m.checks?.ranks?.[i * k + j];
    if (rr !== undefined && Number.isFinite(rr) && Math.abs(rr - v) >= RANK_GAP) {
      const hides = Math.abs(rr) > Math.abs(v);
      panel.append(el("p", { class: "rel-rank" }, [
        "On ranks, what most rows say: ",
        el("b", { class: "mono" }, [fmt(rr)]),
        hides
          ? `. A few extreme values hide a ${linkWord(rr)} link here; look at the scatter before trusting ${fmt(v)}.`
          : `. Most of ${fmt(v)} comes from a few extreme values, not from the rows in general; look at the scatter.`,
      ]));
    }
    const h = m.checks?.halves;
    if (h !== undefined) {
      const a = h[0][i * k + j]!, b = h[1][i * k + j]!, ok = holds(v, a, b);
      panel.append(el("p", { class: "rel-note" }, [
        `On each half of the rows: ${Number.isFinite(a) ? fmt(a) : "–"} and ${Number.isFinite(b) ? fmt(b) : "–"} `,
        el("span", { class: `rel-tag ${ok ? "ok" : "warn"}` }, [ok ? "holds" : "shaky"]),
        ` · ${rows.toLocaleString()} rows with both`,
      ]));
    }
    const top = ranked.slice(0, 2).map(([p, q]) => `${m.labels[p]} and ${m.labels[q]} (${fmt(m.result.values[p * k + q]!)})`);
    panel.append(el("p", { class: "rel-note" }, [`Strongest here: ${top.join("; ")}. A straight-line measure: a curved link can hide behind a low number, and correlation isn't cause.`]));
    if (this.options.onScatter !== undefined) {
      const go = el("button", { type: "button", class: "primary" }, ["Scatter plot"]);
      go.addEventListener("click", () => this.options.onScatter?.(m.columns[j]!, m.columns[i]!));
      panel.append(el("div", { class: "rel-actions" }, [go]));
    }
    return panel;
  }
}
