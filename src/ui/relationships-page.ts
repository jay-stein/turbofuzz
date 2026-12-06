/**
 * The Relationships page (next_steps.md, "PLAN (owner, 2026-12-05): rebuild the Relationships page"), top to bottom:
 * three headline findings; the two lead features, the correlation map and the column network; then the next look,
 * hierarchies and "What drives a number?"; then the text findings. The previous views (every pair and method) sit
 * in a closed section at the foot, "All pairs and methods (for analysts)".
 */

import type { DatasetStats } from "../data/stats.js";
import { matchGeoName } from "../data/geo.js";
import type { ColumnMeta, ColumnNetworkMessage, CorrelationMessage, DependenciesMessage, DriversMessage, HierarchyMessage, RuleFindingsMessage } from "../worker/protocol.js";
import { el } from "./dom.js";
import { OutliersPanel, type OutliersPanelOptions } from "./outliers-panel.js";
import { pageHead } from "./page-head.js";
import { CorrelationMap } from "./relationships-corr.js";
import { DriverPanel, type DriverCandidate } from "./relationships-drivers.js";
import { HeadlineCards, type Headline } from "./relationships-head.js";
import { buildLinks, leftOut, roleOf, type Link } from "./relationships-links.js";
import { ColumnNetwork } from "./relationships-net.js";
import { TextFindings, findingCards, type Remedy, type RowFilter } from "./relationships-text.js";
import { HierarchyTree, hierarchyChains } from "./relationships-tree.js";
import { correlationColumns } from "./tab-availability.js";

export interface RelationshipsPageOptions extends OutliersPanelOptions {
  /** The number columns' correlations with their split-half and "same number" checks, on the current rows. */
  requestCorrelationMap(): Promise<CorrelationMessage | null>;
  /** Opens a scatter chart of two dataset columns. */
  onScatter(x: number, y: number): void;
  /** A chain of nested columns on the current rows, sized by rows or by the sum of `measure`. */
  requestHierarchy(columns: number[], measure?: number): Promise<HierarchyMessage | null>;
  /** Each candidate's share of a number column's variance, on all rows and on new rows. */
  requestDrivers(target: number, candidates: DriverCandidate[]): Promise<DriversMessage | null>;
  /** Opens a Pivot View: the average of `measure` for each value of `dimension`. */
  onPivot(dimension: number, measure: number): void;
  /** Opens a box plot of `values` split by the category `groups`. */
  onBox(values: number, groups: number): void;
  /** Typo-like breaks, other breaks and fillable blanks for each lookup rule. */
  requestRuleFindings(pairs: { determinant: number; dependent: number }[]): Promise<RuleFindingsMessage | null>;
  /** Shows the Table filtered to some columns' values (null = blank). */
  onShowRows(filters: RowFilter[]): void;
  /** Merges spellings or fills blanks from a lookup rule, with a preview or confirmation, into the Recipe. */
  onRemedy(remedy: Remedy): void;
}

export class RelationshipsPage {
  /** Where the new sections go, in the agreed order. */
  private readonly main = el("div", { class: "rel-main" });
  /** Today's matrix, ranked list, heatmap and dependency graph, for analysts. */
  private readonly analysts: OutliersPanel;
  private readonly corr: CorrelationMap;
  private readonly net = new ColumnNetwork();
  private readonly tree: HierarchyTree;
  private readonly drivers: DriverPanel;
  private readonly text: TextFindings;
  private readonly headCards = new HeadlineCards();
  private readonly heads = new Map<"numbers" | "structure" | "text", Headline>();
  private metas: readonly ColumnMeta[] = [];
  private rowCount = 0;
  /** The rows the filters leave: a new count means the analysis must run again. */
  private visible = -1;
  /** Bumped whenever the rows or the data change, so a late answer for old rows is dropped. */
  private token = 0;
  private loaded = false;
  /**
   * One worker request per kind and scope, shared by the new sections and the analysts' views, so a big file's
   * network and lookup rules are worked out once. Emptied whenever the rows or the data change.
   */
  private readonly cache = new Map<string, Promise<unknown>>();

  constructor(root: HTMLElement, private readonly options: RelationshipsPageOptions) {
    root.classList.add("relationships-page");
    this.corr = new CorrelationMap({ onScatter: (x, y) => options.onScatter(x, y) });
    this.tree = new HierarchyTree((columns, measure) => options.requestHierarchy(columns, measure));
    this.drivers = new DriverPanel({
      request: (target, candidates) => options.requestDrivers(target, candidates),
      onPivot: (dimension, measure) => options.onPivot(dimension, measure),
      onBox: (values, groups) => options.onBox(values, groups),
      onScatter: (x, y) => options.onScatter(x, y),
      // With no hierarchy or category driver to head the page, the first number's strongest driver does.
      onTop: (sentence) => { if (!this.heads.has("structure")) this.setHead("structure", { label: "Drivers", text: sentence, target: this.drivers.element }); },
    });
    this.text = new TextFindings((filters) => options.onShowRows(filters), (remedy) => options.onRemedy(remedy));
    // The agreed order: headlines, the two lead features, then the next look, then the text findings.
    const divider = (text: string): HTMLElement => el("p", { class: "rel-divider" }, [text]);
    this.main.append(
      this.headCards.element,
      this.corr.element,
      this.net.element,
      divider("Next look"),
      this.tree.element,
      this.drivers.element,
      divider("Also on this page"),
      this.text.element,
    );
    const host = el("div", { class: "rel-analysts-body" });
    // Closed: today's matrix, ranked list, heatmap and dependency graph, for analysts who want every pair.
    const fold = el("details", { class: "rel-analysts" }, [
      el("summary", {}, ["All pairs and methods (for analysts)"]),
      host,
    ]);
    root.append(
      pageHead("Relationships", "How the columns move together: which ones repeat, predict or depend on another."),
      this.main,
      fold,
    );
    this.analysts = new OutliersPanel(host, {
      ...options,
      requestColumnNetwork: (respectFilters) => this.shared(`net:${respectFilters}`, () => options.requestColumnNetwork(respectFilters)),
      requestDependencies: (respectFilters) => this.shared(`deps:${respectFilters}`, () => options.requestDependencies(respectFilters)),
    }, "relationships", false);
  }

  private shared<T>(key: string, ask: () => Promise<T>): Promise<T> {
    let p = this.cache.get(key) as Promise<T> | undefined;
    if (p === undefined) { p = ask(); this.cache.set(key, p); }
    return p;
  }

  setData(metas: readonly ColumnMeta[], stats: DatasetStats, rowCount = 0, visibleRowCount = rowCount): void {
    const schema = metas.length !== this.metas.length || metas.some((m, i) => m.name !== this.metas[i]?.name || m.type !== this.metas[i]?.type);
    this.metas = metas;
    this.rowCount = rowCount;
    const rowsChanged = visibleRowCount !== this.visible;
    this.visible = visibleRowCount;
    // The new sections ask first: the worker answers in order, and the old views' text analysis can take seconds.
    if (schema || rowsChanged || !this.loaded) this.reload();
    this.analysts.setData(metas, stats, rowCount, visibleRowCount);
  }

  /** The app also calls this when nothing changed (on opening the page): only a new count means new rows. */
  setVisibleRowCount(count: number): void {
    if (count !== this.visible) { this.visible = count; this.reload(); }
    this.analysts.setVisibleRowCount(count);
  }

  invalidate(): void {
    this.reload();
    this.analysts.invalidate();
  }

  refresh(): void {
    this.analysts.refresh();
  }

  private reload(): void {
    const token = ++this.token;
    this.loaded = true;
    this.cache.clear();
    // The same rule the map's request uses: measured numbers and numeric scores, IDs left out.
    const { indexes, scores } = correlationColumns(this.metas, this.rowCount);
    this.corr.set(null, true, indexes.length, scores);
    this.net.set(null, true);
    this.tree.set(null, true);
    this.drivers.set(null, true);
    this.text.set(null, true);
    this.heads.clear();
    this.headCards.set([]);
    const fresh = (): boolean => token === this.token;
    const corr = this.options.requestCorrelationMap().catch(() => null);
    const deps = this.shared("deps:true", () => this.options.requestDependencies(true)).catch(() => null) as Promise<DependenciesMessage | null>;
    const net = this.shared("net:true", () => this.options.requestColumnNetwork(true)).catch(() => null) as Promise<ColumnNetworkMessage | null>;
    void corr.then((message) => { if (fresh()) this.corr.set(message, false, indexes.length, scores); });
    void Promise.all([corr, deps, net]).then(([c, d, n]) => {
      if (!fresh()) return;
      const model = buildLinks({ metas: this.metas, rowCount: this.rowCount, corr: c, deps: d, net: n, scores });
      this.net.set(c === null && d === null && n === null ? null : model, false);
      // Sized by rows unless a number column is chosen. Not worth summing: scores (a 1–5 rating), the second of
      // one number twice, and number codes with a name (Activity Period, a yyyymm month).
      const unsummable = new Set(model.links.flatMap((l) => (l.kind === "same" ? [l.a] : l.kind === "code" ? [l.a, l.b] : [])));
      const measures = indexes.filter((c) => !scores.includes(this.metas[c]?.name ?? "") && !unsummable.has(c));
      const chains = hierarchyChains(model.links, this.metas);
      this.tree.set(chains, false, this.metas, measures);
      this.headlines(model.links, chains);
      // Any measured number or score can be explained; a rating (wine quality) is often the very outcome.
      const isScore = (c: number): boolean => scores.includes(this.metas[c]?.name ?? "");
      const targets = indexes.filter((c) => !unsummable.has(c)).sort((p, q) => Number(isScore(q)) - Number(isScore(p)));
      const pairs = new Set(model.links.filter((l) => l.kind === "code" || l.kind === "rollup" || l.kind === "rule").map((l) => `${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}`));
      this.loadText(token, d, model.links);
      this.drivers.set({
        metas: this.metas,
        targets,
        candidates: (target) => this.driverCandidates(target, model.links, isScore),
        related: (a, b) => pairs.has(`${Math.min(a, b)}:${Math.max(a, b)}`),
      }, false);
    });
  }

  /** Headlines one and two: how the numbers move, and how the columns nest or what drives a number. */
  private headlines(links: readonly Link[], chains: readonly number[][]): void {
    // Latitude against longitude says where the places are, not how the business works: on the map, never the headline.
    const geo = (c: number): boolean => matchGeoName(this.metas[c]?.name ?? "") !== null;
    const moves = links.filter((l) => l.kind === "moves" && !(geo(l.a) && geo(l.b))).sort((p, q) => q.strength - p.strength);
    const numbers = links.find((l) => l.kind === "same") ?? moves[0];
    if (numbers !== undefined) this.setHead("numbers", { label: "Numbers", text: numbers.text, target: this.corr.element, ...(numbers.kind === "same" ? { tone: "warn" as const } : {}) });
    const name = (c: number): string => this.metas[c]?.name ?? "";
    const chain = chains[0];
    const drives = links.filter((l) => l.kind === "drives").sort((p, q) => q.strength - p.strength)[0];
    if (chain !== undefined) {
      this.setHead("structure", { label: "Structure", text: `${chain.map(name).join(" › ")}: every ${name(chain[chain.length - 1]!)} sits inside one ${name(chain[chain.length - 2]!)}.`, target: this.tree.element });
    } else if (drives !== undefined) {
      this.setHead("structure", { label: "Drivers", text: drives.text, target: this.drivers.element });
    }
  }

  private setHead(slot: "numbers" | "structure" | "text", h: Headline): void {
    this.heads.set(slot, h);
    this.headCards.set((["numbers", "structure", "text"] as const).flatMap((k) => (this.heads.has(k) ? [this.heads.get(k)!] : [])));
  }

  /** Text findings: every lookup rule into a text column, checked for typos, exceptions and fillable blanks. */
  private loadText(token: number, deps: DependenciesMessage | null, links: readonly Link[]): void {
    const text = (c: number): boolean => { const r = this.metas[c] === undefined ? "code" : roleOf(this.metas[c]!); return r === "category" || r === "text"; };
    const pairs = (deps?.pairs ?? [])
      .filter((p) => text(p.dependentColumn) && !leftOut(this.metas[p.determinantColumn], this.rowCount) && !leftOut(this.metas[p.dependentColumn], this.rowCount))
      .map((p) => ({ determinant: p.determinantColumn, dependent: p.dependentColumn }));
    const linked = links.filter((l) => l.kind === "linked");
    // A code and its name: their findings repeat each other.
    const codes = new Set(links.filter((l) => l.kind === "code").map((l) => `${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}`));
    const related = (a: number, b: number): boolean => codes.has(`${Math.min(a, b)}:${Math.max(a, b)}`);
    if (pairs.length === 0) { this.text.set(findingCards([], linked, this.metas, related), false); return; }
    void this.options.requestRuleFindings(pairs).then((message) => {
      if (token !== this.token) return;
      const cards = findingCards(message?.findings ?? [], linked, this.metas, related);
      this.text.set(cards, false);
      const top = cards.find((c) => c.kind !== "watch");
      if (top !== undefined) this.setHead("text", { label: top.kind === "fix" ? "To fix" : top.kind === "fill" ? "To fill" : "Worth knowing", text: `${top.title}.`, target: this.text.element, ...(top.kind === "fix" ? { tone: "warn" as const } : {}) });
    });
  }

  /**
   * The columns to rank against one number: numbers and scores as numbers, categories and short text as groups.
   * Left out: bookkeeping and free text, IDs and dates, and the target's own copy in other units (it explains all).
   */
  private driverCandidates(target: number, links: readonly Link[], isScore: (c: number) => boolean): DriverCandidate[] {
    const copies = new Set(links.filter((l) => l.kind === "same" && (l.a === target || l.b === target)).flatMap((l) => [l.a, l.b]));
    const out: DriverCandidate[] = [];
    this.metas.forEach((meta, c) => {
      if (c === target || copies.has(c) || leftOut(meta, this.rowCount)) return;
      const role = roleOf(meta);
      if (role === "number" || isScore(c)) out.push({ column: c, kind: "number" });
      else if ((role === "category" || role === "text") && meta.stats.distinct >= 2) out.push({ column: c, kind: "category" });
    });
    return out;
  }
}
