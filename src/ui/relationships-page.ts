/**
 * The Relationships page. It is being rebuilt section by section (next_steps.md, "PLAN (owner, 2026-12-05): rebuild
 * the Relationships page"): the correlation map and the column network lead, hierarchies and "What drives a number?"
 * follow, then the text findings. Until each new section replaces its old counterpart, the previous panel lives on
 * below them as "All pairs and methods (for analysts)", which the last step closes by default.
 */

import type { DatasetStats } from "../data/stats.js";
import type { ColumnMeta } from "../worker/protocol.js";
import { el } from "./dom.js";
import { OutliersPanel, type OutliersPanelOptions } from "./outliers-panel.js";
import { pageHead } from "./page-head.js";

export class RelationshipsPage {
  /** Where the new sections go, in the agreed order. */
  private readonly main = el("div", { class: "rel-main" });
  /** Today's matrix, ranked list, heatmap and dependency graph, for analysts. */
  private readonly analysts: OutliersPanel;

  constructor(root: HTMLElement, options: OutliersPanelOptions) {
    root.classList.add("relationships-page");
    const host = el("div", { class: "rel-analysts-body" });
    // Open for now: until the new sections land, this is the whole page.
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
    this.analysts.setData(metas, stats, rowCount, visibleRowCount);
  }

  setVisibleRowCount(count: number): void {
    this.analysts.setVisibleRowCount(count);
  }

  invalidate(): void {
    this.analysts.invalidate();
  }

  refresh(): void {
    this.analysts.refresh();
  }
}
