/**
 * Relationships page: "What drives a number?". Pick a number column; every other column is ranked on one scale, the
 * share of its variation explained (η² for a category, r² for a number), and checked on rows it was not fitted on
 * (see src/data/drivers.ts). Click one to read it: the group averages or the trend in bands, and a way on to the Pivot
 * View or a chart. Bars are SVG with width attributes: the deployed CSP blocks style attributes.
 */

import type { Driver, DriversResult } from "../data/drivers.js";
import type { ColumnMeta, DriversMessage } from "../worker/protocol.js";
import { el } from "./dom.js";

const SVG = "http://www.w3.org/2000/svg";
/** Drivers listed before the rest are summed into one line. */
const LISTED = 12;
/** Below this on new rows, a column explains nothing worth a bar. */
const NOTHING = 0.01;

export type DriverCandidate = { column: number; kind: "number" | "category" };

export interface DriverOptions {
  request(target: number, candidates: DriverCandidate[]): Promise<DriversMessage | null>;
  onPivot(dimension: number, measure: number): void;
  onBox(values: number, groups: number): void;
  onScatter(x: number, y: number): void;
  /** The strongest driver that holds, in one sentence, each time a number's drivers arrive. */
  onTop?(sentence: string): void;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

const pct = (x: number): string => (x < 0.001 ? "0%" : x < 0.1 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);
const num = (v: number): string => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : Math.abs(v) >= 10 ? v.toFixed(1) : v.toPrecision(3));

/** "holds" when most of the share carries over to new rows, "shaky" when it does not, "none" when there is none. */
export function verdict(d: Pick<Driver, "share" | "fresh">): "holds" | "shaky" | "none" {
  if (d.share < NOTHING && d.fresh < NOTHING) return "none";
  return d.fresh >= 0.6 * d.share || d.share - d.fresh < 0.02 ? "holds" : "shaky";
}

export class DriverPanel {
  readonly element = el("section", { class: "rel-section rel-drivers", "aria-labelledby": "rel-drivers-title" });
  private metas: readonly ColumnMeta[] = [];
  private targets: number[] = [];
  private candidates: (target: number) => DriverCandidate[] = () => [];
  private related: (a: number, b: number) => boolean = () => false;
  private target = -1;
  private picked = -1;
  private result: DriversResult | null = null;
  private token = 0;
  private readonly controls = el("div", { class: "rel-drivers-controls" });
  private readonly list = el("ol", { class: "rel-drivers-list" });
  private readonly detail = el("div", { class: "rel-panel rel-drivers-detail", "aria-live": "polite" });

  constructor(private readonly options: DriverOptions) {}

  /** targets: number columns worth explaining; candidates: the columns to rank for one of them. */
  set(state: {
    metas: readonly ColumnMeta[];
    targets: number[];
    candidates: (target: number) => DriverCandidate[];
    /** Two columns the network links as a code and its name, a roll-up or a rule. */
    related: (a: number, b: number) => boolean;
  } | null, loading: boolean): void {
    this.token++;
    const box = this.element;
    box.replaceChildren(el("h2", { class: "rel-h2", id: "rel-drivers-title" }, ["What drives a number?"]));
    if (state === null || state.targets.length === 0) {
      box.hidden = !loading;
      if (loading) box.append(el("p", { class: "rel-note" }, ["Waiting for the columns…"]));
      return;
    }
    this.metas = state.metas;
    this.targets = state.targets;
    this.candidates = state.candidates;
    this.related = state.related;
    if (!this.targets.includes(this.target)) this.target = this.targets[0]!;
    box.hidden = false;
    box.append(
      el("p", { class: "rel-note" }, ["How much of a number's ups and downs each other column accounts for, all on one scale. The solid bar is measured on rows the fit never saw (fitted on half the rows, checked on the other half); the pale bar on all rows. A big pale bar with a small solid one is a column that fits its own rows and little else."]),
      this.controls,
      el("div", { class: "rel-drivers-body" }, [el("div", { class: "rel-panel rel-drivers-rank" }, [this.list]), this.detail]),
    );
    this.renderControls();
    void this.load();
  }

  private name(c: number): string { return this.metas[c]?.name ?? `Column ${c + 1}`; }

  private renderControls(): void {
    const select = el("select", { "aria-label": "Number to explain" }) as HTMLSelectElement;
    select.append(...this.targets.map((t) => el("option", { value: String(t) }, [this.name(t)])));
    select.value = String(this.target);
    select.addEventListener("change", () => { this.target = Number(select.value); void this.load(); });
    this.controls.replaceChildren(el("label", { class: "rel-drivers-pick" }, ["Explain ", select]));
  }

  private async load(): Promise<void> {
    const token = ++this.token;
    this.picked = -1;
    this.result = null;
    this.list.replaceChildren(el("li", { class: "rel-note" }, ["Measuring every column against it…"]));
    this.detail.replaceChildren();
    const message = await this.options.request(this.target, this.candidates(this.target)).catch(() => null);
    if (token !== this.token) return;
    if (message === null) { this.list.replaceChildren(el("li", { class: "rel-note" }, ["This could not be worked out."])); return; }
    this.result = message.result;
    const first = this.result.drivers.find((d) => verdict(d) !== "none");
    this.picked = first?.column ?? -1;
    if (first !== undefined && verdict(first) === "holds") {
      this.options.onTop?.(`${this.name(first.column)} accounts for ${pct(first.fresh)} of the variation in ${this.name(this.target)}, on rows the fit never saw.`);
    }
    this.renderList();
    this.renderDetail();
  }

  /**
   * One finding once: a column the network links to one listed above it (a code and its name, a roll-up, a rule)
   * that explains the same share joins that line as "also" instead of repeating it.
   */
  private folded(): { shown: Driver[]; also: Map<number, number[]>; rest: number } {
    const drivers = (this.result?.drivers ?? []).filter((d) => verdict(d) !== "none");
    const shown: Driver[] = [], also = new Map<number, number[]>();
    for (const d of drivers) {
      const twin = shown.find((s) => this.related(s.column, d.column) && Math.abs(s.fresh - d.fresh) < 0.01);
      if (twin !== undefined) also.set(twin.column, [...(also.get(twin.column) ?? []), d.column]);
      else if (shown.length < LISTED) shown.push(d);
    }
    const listed = shown.length + [...also.values()].reduce((s, a) => s + a.length, 0);
    return { shown, also, rest: (this.result?.drivers.length ?? 0) - listed };
  }

  private renderList(): void {
    const { shown, also, rest } = this.folded();
    if (shown.length === 0) {
      this.list.replaceChildren(el("li", { class: "rel-note" }, [`No column explains more than 1% of ${this.name(this.target)}.`]));
      return;
    }
    const top = Math.max(...shown.map((d) => d.share), 0.05);
    this.list.replaceChildren(...shown.map((d) => {
      const v = verdict(d);
      const bar = svg("svg", { viewBox: "0 0 100 10", preserveAspectRatio: "none", class: "rel-drivers-bar", "aria-hidden": "true" });
      bar.append(svg("rect", { x: 0, y: 0, width: ((d.share / top) * 100).toFixed(2), height: 10, rx: 2, class: "all" }));
      bar.append(svg("rect", { x: 0, y: 0, width: ((Math.min(d.fresh, d.share) / top) * 100).toFixed(2), height: 10, rx: 2, class: "fresh" }));
      const b = el("button", {
        type: "button", class: "rel-drivers-row", "aria-pressed": String(d.column === this.picked), "data-column": String(d.column),
        "aria-label": `${this.name(d.column)}: ${pct(d.fresh)} on new rows, ${pct(d.share)} on all rows, ${v}`,
      }, [
        el("span", { class: "rel-drivers-name" }, [
          this.name(d.column),
          el("small", {}, [d.kind === "number" ? " number" : ` ${d.levels!.toLocaleString()} groups`]),
          ...(also.has(d.column) ? [el("small", { class: "rel-drivers-also" }, [`also ${also.get(d.column)!.map((c) => this.name(c)).join(", ")}`])] : []),
        ]),
        bar,
        el("span", { class: "rel-drivers-val" }, [pct(d.fresh)]),
        el("span", { class: `rel-tag ${v === "holds" ? "ok" : "warn"}` }, [v]),
      ]);
      b.addEventListener("click", () => { this.picked = d.column; this.renderList(); this.renderDetail(); });
      return el("li", {}, [b]);
    }));
    if (rest > 0) this.list.append(el("li", { class: "rel-note" }, [`${rest} more ${rest === 1 ? "column explains" : "columns explain"} under 1% on new rows.`]));
  }

  private renderDetail(): void {
    const r = this.result, d = r?.drivers.find((x) => x.column === this.picked);
    if (r === null || d === undefined) { this.detail.replaceChildren(); return; }
    const t = this.name(this.target), c = this.name(d.column), v = verdict(d);
    const parts: (HTMLElement | string)[] = [
      el("h3", {}, [`${c} → ${t}`]),
      el("p", {}, [`${c} accounts for ${pct(d.share)} of the variation in ${t} on all ${d.n.toLocaleString()} rows with both, and ${pct(d.fresh)} on rows the fit never saw.`]),
    ];
    if (v === "shaky") {
      parts.push(el("p", { class: "rel-drivers-warn" }, [d.kind === "category"
        ? `Most of that does not carry over: with ${d.levels!.toLocaleString()} groups, many small, the averages partly fit noise. Trust the bigger groups only.`
        : "Most of that does not carry over to new rows: a few extreme rows probably make the line."]));
    }
    if (d.kind === "number") {
      const up = d.slope! >= 0;
      parts.push(el("p", {}, [`Each 1 more of ${c} goes with ${num(Math.abs(d.slope!))} ${up ? "more" : "less"} ${t}, on average (correlation ${d.r!.toFixed(2)}).`]));
    }
    parts.push(this.groupChart(d, r.mean));
    const actions = el("div", { class: "rel-actions" });
    if (d.kind === "category") {
      const pivot = el("button", { type: "button", class: "button" }, ["Averages in the Pivot View"]);
      pivot.addEventListener("click", () => this.options.onPivot(d.column, this.target));
      const box = el("button", { type: "button", class: "button" }, ["Box plot"]);
      box.addEventListener("click", () => this.options.onBox(this.target, d.column));
      actions.append(pivot, box);
    } else {
      const scatter = el("button", { type: "button", class: "button" }, ["Scatter plot"]);
      scatter.addEventListener("click", () => this.options.onScatter(d.column, this.target));
      actions.append(scatter);
    }
    parts.push(actions);
    this.detail.replaceChildren(...parts);
  }

  /** The target's average per group (categories, biggest groups) or per band (numbers), against the overall average. */
  private groupChart(d: Driver, overall: number): HTMLElement {
    const rows = d.groups;
    const lo = Math.min(overall, ...rows.map((g) => g.mean)), hi = Math.max(overall, ...rows.map((g) => g.mean));
    const span = hi - lo || 1;
    // A fixed 180 × 12 strip (CSS sets the same size), so the dots stay round.
    const x = (v: number): number => 6 + ((v - lo) / span) * 168;
    const caption = d.kind === "category"
      ? `Average ${this.name(this.target)} in the ${rows.length < (d.levels ?? 0) ? `${rows.length} biggest of ${d.levels!.toLocaleString()} groups` : `${rows.length} groups`}; the line is the overall average, ${num(overall)}.`
      : `Average ${this.name(this.target)} in five bands of ${this.name(d.column)}, each with a fifth of the rows; the line is the overall average, ${num(overall)}.`;
    const list = el("ul", { class: "rel-drivers-groups" }, rows.map((g) => {
      const dot = svg("svg", { viewBox: "0 0 180 12", width: 180, height: 12, class: "rel-drivers-dot", "aria-hidden": "true" });
      dot.append(svg("line", { x1: x(overall), x2: x(overall), y1: 0, y2: 12, class: "avg" }));
      dot.append(svg("line", { x1: x(overall), x2: x(g.mean), y1: 6, y2: 6, class: g.mean >= overall ? "up" : "down" }));
      dot.append(svg("circle", { cx: x(g.mean), cy: 6, r: 3.2, class: g.mean >= overall ? "up" : "down" }));
      return el("li", {}, [
        el("span", { class: "rel-drivers-g", title: g.label }, [g.label]),
        dot,
        el("span", { class: "rel-drivers-m" }, [num(g.mean)]),
        el("small", {}, [`${g.n.toLocaleString()} rows`]),
      ]);
    }));
    return el("figure", { class: "rel-drivers-fig" }, [list, el("figcaption", { class: "rel-note" }, [caption])]);
  }
}
