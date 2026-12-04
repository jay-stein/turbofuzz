/**
 * The Relationships page. It is being rebuilt section by section (next_steps.md, "PLAN (owner, 2026-12-05): rebuild
 * the Relationships page"): the correlation map and the column network lead, hierarchies and "What drives a number?"
 * follow, then the text findings. Until each new section replaces its old counterpart, the previous panel lives on
 * below them as "All pairs and methods (for analysts)", which the last step closes by default.
 */

import type { DatasetStats } from "../data/stats.js";
import type { ColumnMeta, CorrelationMessage } from "../worker/protocol.js";
import { el } from "./dom.js";
import { OutliersPanel, type OutliersPanelOptions } from "./outliers-panel.js";
import { pageHead } from "./page-head.js";
import { CorrelationMap } from "./relationships-corr.js";
import { correlationColumns } from "./tab-availability.js";

export interface RelationshipsPageOptions extends OutliersPanelOptions {
  /** The number columns' correlations with their split-half and "same number" checks, on the current rows. */
  requestCorrelationMap(): Promise<CorrelationMessage | null>;
  /** Opens a scatter chart of two dataset columns. */
  onScatter(x: number, y: number): void;
}

export class RelationshipsPage {
  /** Where the new sections go, in the agreed order. */
  private readonly main = el("div", { class: "rel-main" });
  /** Today's matrix, ranked list, heatmap and dependency graph, for analysts. */
  private readonly analysts: OutliersPanel;
  private readonly corr: CorrelationMap;
  private metas: readonly ColumnMeta[] = [];
  private rowCount = 0;
  /** Bumped whenever the rows or the data change, so a late answer for old rows is dropped. */
  private token = 0;
  private loaded = false;

  constructor(root: HTMLElement, private readonly options: RelationshipsPageOptions) {
    root.classList.add("relationships-page");
    this.corr = new CorrelationMap({ onScatter: (x, y) => options.onScatter(x, y) });
    this.main.append(this.corr.element);
    const host = el("div", { class: "rel-analysts-body" });
    // Open for now: until the new sections land, the old views are still a working part of the page.
    const fold = el("details", { class: "rel-analysts", open: "" }, [
      el("summary", {}, ["All pairs and methods (for analysts)"]),
      host,
    ]);
    root.append(
      pageHead("Relationships", "How the columns move together: which ones repeat, predict or depend on another."),
      this.main,
      fold,
    );
    this.analysts = new OutliersPanel(host, options, "relationships", false);
  }

  setData(metas: readonly ColumnMeta[], stats: DatasetStats, rowCount = 0, visibleRowCount = rowCount): void {
    const schema = metas.length !== this.metas.length || metas.some((m, i) => m.name !== this.metas[i]?.name || m.type !== this.metas[i]?.type);
    this.metas = metas;
    this.rowCount = rowCount;
    // The map asks first: the worker answers in order, and the old views' text analysis can take seconds on big files.
    if (schema || !this.loaded) this.reload();
    this.analysts.setData(metas, stats, rowCount, visibleRowCount);
  }

  setVisibleRowCount(count: number): void {
    this.reload();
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
    // The same rule the map's request uses: measured numbers and numeric scores, IDs left out.
    const { indexes, scores } = correlationColumns(this.metas, this.rowCount);
    this.corr.set(null, true, indexes.length, scores);
    void this.options.requestCorrelationMap().then(
      (message) => { if (token === this.token) this.corr.set(message, false, indexes.length, scores); },
      () => { if (token === this.token) this.corr.set(null, false, indexes.length, scores); },
    );
  }
}
