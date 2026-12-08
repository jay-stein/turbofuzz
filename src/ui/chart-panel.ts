import type { PivotChartShape } from "../data/pivot-chart.js";
import type { ChartSource } from "./chart-card-types.js";
import type { FrameStep } from "../data/chart-frames.js";
import type { ChartBinOptions } from "../data/chart-bins.js";
import {
  exclusionsFromNames,
  exclusionsToNames,
  type ChartExclusion,
  type NamedExclusion,
} from "../data/chart-exclusions.js";
import type { ViewDef } from "../data/aggregate.js";
import type { ColumnFilter } from "../search/query-engine.js";
import type { ColumnSuggestion } from "../data/suggestions.js";
import type {
  AggregateMessage,
  BoxStatsMessage,
  GetSliceBreakdownRequest,
  SliceBreakdownMessage,
  ChartBinsMessage,
  GetRelLineRequest,
  RelLineMessage,
  ChartSeriesMessage,
  ColumnMeta,
  CorrelationMessage,
  CrosstabMessage,
  GroupedBinsMessage,
  GridCountsMessage,
  AnimationMessage,
  TextProfileMessage,
  PivotMessage,
  CategoryMeta,
  ErrorBarsMessage,
  ErrorBarsProgressMessage,
  RowsMessage,
} from "../worker/protocol.js";
import type { IntervalKind } from "../data/error-bars.js";
import type { RegionRequests } from "./chart-card-types.js";
import { isGroupableColumn } from "../data/groupable.js";
import { type ChartCardConfig, type ChartCardOptions, type ChartSeriesTarget, type ChartTableFilter, type BrushRange, type MapBrushSelection, type SeriesRequestInput } from "./chart-card-types.js";
import { ChartCard } from "./chart-card.js";
import type { ExportTheme } from "./chart-card-export.js";
import {
  fitChartKind,
} from "./chart-gallery.js";
import { ChartAddPanel } from "./chart-add-panel.js";
import { ChartPeek } from "./chart-peek.js";
import { ChartFieldRail } from "./chart-field-rail.js";
import { openMenu } from "./menu.js";
import { openChartSetupDialog } from "./chart-setup.js";
import { nextFinerGrain, suggestedChartConfig } from "./chart-builder.js";
import { chartSpecToConfig } from "./chart-spec.js";
import { openConfirm } from "./dialog.js";
import {
  CHART_KIND_LABELS,
  DEFAULT_EXPORT_SIZE,
  EXPORT_SIZES,
  type ChartCardKind,
  isCategoryType,
  isGroupable,
  withChartGroups,
  isNumericType,
  isPairKind,
  pickDefaultCard,
} from "./chart-utils.js";
import { el } from "./dom.js";
import { showToast } from "./toast.js";

export interface ChartsPanelOptions {
  datasetName(): string;
  requestBins(
    column: number,
    options: ChartBinOptions,
    exclude?: ChartExclusion[],
    filter?: { column: number; code: number },
  ): Promise<ChartBinsMessage>;
  requestSeries(input: SeriesRequestInput): Promise<ChartSeriesMessage>;
  /** Value lists for groupable non-category columns, fetched only when charts need them. */
  requestChartGroups?(columns: number[]): Promise<Record<number, CategoryMeta>>;
  /** Per-mark share of a hovered slice (linked highlight across columns). */
  requestSliceBreakdown?(
    input: Omit<GetSliceBreakdownRequest, "type" | "requestId">,
  ): Promise<SliceBreakdownMessage>;
  requestBoxStats(input: {
    valueColumn: number;
    categoryColumn: number;
    topN: number;
    groupOther: boolean;
    chartFilter?: { column: number; code: number };
    chartExclude?: ChartExclusion[];
    respectFilters?: boolean;
  }): Promise<BoxStatsMessage>;
  requestCrosstab(input: {
    xColumn: number;
    yColumn: number;
    topX: number;
    topY: number;
    groupOther: boolean;
  }): Promise<CrosstabMessage>;
  requestCorrelation(
    columns: number[],
    scope?: {
      chartFilter?: { column: number; code: number };
      chartExclude?: ChartExclusion[];
      respectFilters?: boolean;
    },
  ): Promise<CorrelationMessage>;
  /** Bins split by a category column, for grouped time series. */
  requestGroupedBins?(input: {
    column: number;
    groupColumn: number;
    options: ChartBinOptions;
    topN: number;
    chartExclude?: ChartExclusion[];
    chartFilter?: { column: number; code: number };
  }): Promise<GroupedBinsMessage>;
  /** Aggregate result for a view-bound card (null when the view is gone). */
  requestViewAggregate?(source: string, shape?: PivotChartShape): Promise<AggregateMessage | null>;
  /** Go to the Pivot View a chart draws. */
  onOpenSource?(source: string): void;
  /** Pivot result for a pivot-heatmap card. */
  requestViewPivot?(source: string): Promise<PivotMessage | null>;
  /** Rows of the table as it stands, for a chart's Peek. */
  requestRows?(start: number, end: number): Promise<RowsMessage>;
  /** A seaborn-style line (y at each x with a band) for a Line whose x is not a date. */
  requestRelLine?(input: Omit<GetRelLineRequest, "type" | "requestId">): Promise<RelLineMessage>;
  /** Ad-hoc aggregation for the treemap measure. */
  requestAggregate(view: ViewDef): Promise<AggregateMessage>;
  /** Token frequencies for the top-terms chart. */
  requestTextProfile(column: number): Promise<TextProfileMessage>;
  /** Row counts (and optional per-cell measure) for the bubble chart. */
  requestGridCounts?(
    xColumn: number,
    yColumn: number,
    bins?: number,
    measure?: { column: number; agg: "sum" | "mean" | "min" | "max" },
    groupColumn?: number,
    scope?: {
      chartFilter?: { column: number; code: number };
      chartExclude?: ChartExclusion[];
      respectFilters?: boolean;
    },
  ): Promise<GridCountsMessage>;
  /** Per-time-bucket frames for animated bar, bubble, histogram and treemap charts. */
  requestRegions?: RegionRequests;
  requestErrorBars?(
    input: { view: ViewDef; kind: IntervalKind },
    onProgress: (message: ErrorBarsProgressMessage) => void,
  ): { done: Promise<ErrorBarsMessage>; cancel: () => void };
  requestAnimation?(input: {
    timeColumn: number;
    grain: FrameStep;
    chart: "bar" | "bubble" | "histogram" | "places";
    column: number;
    yColumn: number;
    bins?: number;
    topN?: number;
    measure?: { column: number; agg: "sum" | "mean" | "min" | "max" };
    groupColumn?: number;
    colorMeasure?: { column: number; agg: "sum" | "mean" | "min" | "max" };
    colorCategory?: { column: number; top: number };
    shapeColumn?: number;
    labelColumn?: number;
    chartFilter?: { column: number; code: number };
    chartExclude?: ChartExclusion[];
    respectFilters?: boolean;
  }): Promise<AnimationMessage>;
  /** Label for the filtered-table source: "Table" when no filters apply. */
  tableSourceLabel?(): string;
  /** Applied when a card lands in the grid (status feedback in the app). */
  /** `undo` removes the card that was just added. */
  onCardAdded?(label: string, undo?: () => void): void;
  /** Something a card did that the person should hear about, with an Undo when it can be taken back. */
  onNotice?(message: string, undo?: () => void): void;
  /** Applied when an existing card is edited or reset. */
  onCardEdited?(message: string): void;
  /** Applies a filter from a click on a chart region (bars, bins, cells). */
  onFilter?(column: number, filter: ColumnFilter | null, preview?: boolean): void;
  /** Reads the app's current filter for a column, so clicks can toggle. */
  currentFilter?(column: number): ColumnFilter | null;
  /** Apply visible table filters without leaving the chart lens. */
  onFilterTable?(filters: readonly ChartTableFilter[], label: string): void;
  /** Apply filters and switch to the table. */
  onShowRows?(filters: readonly ChartTableFilter[], label: string): void;
  onShowTable?(): void;
  /** Open a line card's series on the Time Series page. */
  onDeepDive?(series: ChartSeriesTarget): void;
  /** Open a map card full width on the Map page. */
  onOpenMap?(preset: Partial<ChartCardConfig>): void;
  /** Convert placeholder tokens through the existing null-policy path. */
  onConvertToken?(column: number, tokens: string[]): void;
  /** Apply an existing suggestion through the shared fix path. */
  onSuggestion?(column: number, suggestion: ColumnSuggestion): void;
  /** Map card rectangle brush: filter both coordinate columns to the area. */
  onMapBrush?(selection: MapBrushSelection): void;
  /** Shift+drag brush on a chart card: filter to the brushed column ranges. */
  onBrush?(ranges: BrushRange[]): void;
}

/** A card config with column references stored by name, for transform safety. */
export interface NamedChartCardConfig
  extends Omit<
    ChartCardConfig,
    | "column"
    | "x"
    | "y"
    | "colorColumn"
    | "sizeColumn"
    | "groupColumn"
    | "filterColumn"
    | "correlationColumns"
    | "excludes"
  > {
  excludes?: NamedExclusion[];
  column: string | null;
  x: string | null;
  y: string | null;
  colorColumn: string | null;
  sizeColumn: string | null;
  groupColumn: string | null;
  filterColumn: string | null;
  correlationColumns: string[];
  /** Required columns that no longer exist in the table. */
  missingColumns?: string[];
}

export type RestoredChartConfig = Partial<ChartCardConfig> & {
  missingColumns?: string[];
  /** Original named config, retained for orphaned entries. */
  namedConfig?: NamedChartCardConfig;
};

export function configToNames(
  config: ChartCardConfig,
  columns: readonly ColumnMeta[],
): NamedChartCardConfig {
  const nameOf = (index: number): string | null =>
    index >= 0 && index < columns.length ? columns[index].name : null;
  return {
    ...config,
    column: nameOf(config.column),
    x: nameOf(config.x),
    y: nameOf(config.y),
    colorColumn: nameOf(config.colorColumn),
    sizeColumn: nameOf(config.sizeColumn),
    groupColumn: nameOf(config.groupColumn),
    filterColumn: nameOf(config.filterColumn ?? -1),
    excludes: exclusionsToNames(config.excludes, nameOf),
    correlationColumns: config.correlationColumns
      .map((index) => columns[index]?.name)
      .filter((name): name is string => name !== undefined),
  };
}

function missingRequiredColumns(
  named: NamedChartCardConfig,
  indexOfName: ReadonlyMap<string, number>,
): string[] {
  const missing: string[] = [];
  const require = (name: string | null): void => {
    if (name !== null && !indexOfName.has(name)) missing.push(name);
  };
  if (isPairKind(named.kind)) {
    require(named.x);
    require(named.y);
  } else if (named.kind === "correlation") {
    const remaining = named.correlationColumns.filter((name) => indexOfName.has(name));
    if (remaining.length < 2) {
      const gone = named.correlationColumns.filter((name) => !indexOfName.has(name));
      if (gone.length > 0) missing.push(...gone);
    }
  } else {
    require(named.column);
  }
  return missing;
}

/**
 * Maps saved card configs onto new column indexes by name. Cards whose
 * required columns are gone become orphaned entries instead of disappearing;
 * a correlation card survives while at least two of its columns remain.
 */
export function remapChartConfigs(
  configs: readonly NamedChartCardConfig[],
  columns: readonly ColumnMeta[],
): {
  /** Successfully mapped configs only, retained for compatibility. */
  configs: Partial<ChartCardConfig>[];
  /** Successfully mapped configs by name. */
  kept: NamedChartCardConfig[];
  /** Configs that could not be mapped and need a rebind. */
  orphaned: NamedChartCardConfig[];
  /** All configs in original order, including orphaned entries. */
  entries: RestoredChartConfig[];
  /** All configs by name in original order, including orphaned entries. */
  named: NamedChartCardConfig[];
  /** Number of orphaned configs. */
  removed: number;
} {
  const indexOfName = new Map<string, number>();
  columns.forEach((meta, index) => indexOfName.set(meta.name, index));
  const out: Partial<ChartCardConfig>[] = [];
  const kept: NamedChartCardConfig[] = [];
  const orphaned: NamedChartCardConfig[] = [];
  const entries: RestoredChartConfig[] = [];
  const namedOut: NamedChartCardConfig[] = [];

  for (const named of configs) {
    const column = named.column === null ? -1 : indexOfName.get(named.column);
    const x = named.x === null ? -1 : indexOfName.get(named.x);
    const y = named.y === null ? -1 : indexOfName.get(named.y);
    const correlationColumns = named.correlationColumns
      .map((name) => indexOfName.get(name))
      .filter((index): index is number => index !== undefined);
    const missingColumns = missingRequiredColumns(named, indexOfName);
    if (missingColumns.length > 0) {
      const orphan = { ...named, missingColumns };
      orphaned.push(orphan);
      namedOut.push(orphan);
      entries.push({
        ...named,
        column: column ?? -1,
        x: x ?? -1,
        y: y ?? -1,
        colorColumn:
          named.colorColumn === null ? -1 : (indexOfName.get(named.colorColumn) ?? -1),
        sizeColumn:
          named.sizeColumn === null ? -1 : (indexOfName.get(named.sizeColumn) ?? -1),
        groupColumn:
          named.groupColumn === null ? -1 : (indexOfName.get(named.groupColumn) ?? -1),
        filterColumn:
          named.filterColumn === null ? -1 : (indexOfName.get(named.filterColumn) ?? -1),
        filterCode: named.filterCode,
        excludes: exclusionsFromNames(named.excludes, indexOfName),
        correlationColumns,
        missingColumns,
        namedConfig: orphan,
      });
      continue;
    }
    const clean = { ...named, missingColumns: undefined };
    kept.push(clean);
    namedOut.push(clean);
    const mapped = {
      ...clean,
      column: column ?? -1,
      x: x ?? -1,
      y: y ?? -1,
      colorColumn:
        clean.colorColumn === null ? -1 : (indexOfName.get(clean.colorColumn) ?? -1),
      sizeColumn: clean.sizeColumn === null ? -1 : (indexOfName.get(clean.sizeColumn) ?? -1),
      groupColumn:
        clean.groupColumn === null ? -1 : (indexOfName.get(clean.groupColumn) ?? -1),
      filterColumn:
        clean.filterColumn === null ? -1 : (indexOfName.get(clean.filterColumn) ?? -1),
      filterCode: clean.filterCode,
      excludes: exclusionsFromNames(clean.excludes, indexOfName),
      correlationColumns,
    };
    out.push(mapped);
    entries.push(mapped);
  }
  return {
    configs: out,
    kept,
    orphaned,
    entries,
    named: namedOut,
    removed: orphaned.length,
  };
}

function indexesWhere(columns: ColumnMeta[], allow: (meta: ColumnMeta) => boolean): number[] {
  const out: number[] = [];
  columns.forEach((meta, index) => {
    if (allow(meta)) out.push(index);
  });
  return out;
}

/** Fresh card defaults, preferring columns no other card is using yet. */
function presetFor(
  columns: ColumnMeta[],
  used: Set<number>,
  kinds: Set<ChartCardKind>,
  rowCount: number,
): Partial<ChartCardConfig> {
  if (used.size > 0) {
    const axisAll = indexesWhere(
      columns,
      (meta) =>
        isNumericType(meta.type) ||
        meta.type === "date" ||
        meta.type === "datetime" ||
        meta.type === "duration",
    );
    const numeric = indexesWhere(columns, (meta) => isNumericType(meta.type));
    const categories = indexesWhere(columns, (meta) => isGroupable(meta)).sort(
      (a, b) => Number(isCategoryType(columns[b].type)) - Number(isCategoryType(columns[a].type)),
    );
    if (!kinds.has("scatter") && axisAll.length >= 2) {
      const pool = axisAll.filter((index) => !used.has(index));
      const source = pool.length >= 2 ? pool : axisAll;
      let pair: { x: number; y: number } | null = null;
      for (const x of source) {
        for (const y of source) {
          if (x === y) continue;
          // Never pair two date columns; a date against a date says nothing.
          const xDate = columns[x].type === "date" || columns[x].type === "datetime";
          const yDate = columns[y].type === "date" || columns[y].type === "datetime";
          if (xDate && yDate) continue;
          pair = { x, y };
          break;
        }
        if (pair !== null) break;
      }
      if (pair !== null) return { kind: "scatter", x: pair.x, y: pair.y };
    }
    if (!kinds.has("correlation") && numeric.length >= 3) {
      return { kind: "correlation", correlationColumns: numeric.slice(0, 8) };
    }
    if (!kinds.has("box") && numeric.length >= 1 && categories.length >= 1) {
      const x = numeric.find((index) => !used.has(index)) ?? numeric[0];
      const y = categories.find((index) => !used.has(index)) ?? categories[0];
      return { kind: "box", x, y };
    }
    if (!kinds.has("heatmap") && categories.length >= 2) {
      const x = categories[0];
      const y = categories.find((index) => index !== x) ?? x;
      return { kind: "heatmap", x, y };
    }
  }
  const pick = pickDefaultCard(columns, rowCount);
  return { kind: pick.kind, column: pick.column, suggested: pick.reason };
}

const SETTINGS_OPEN_KEY = "turbofuzz.charts.settingsOpen";

/** Open unless the person closed it: every setting in view beats a tidy page. */
function readSettingsOpen(): boolean {
  try {
    return localStorage.getItem(SETTINGS_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeSettingsOpen(open: boolean): void {
  try {
    localStorage.setItem(SETTINGS_OPEN_KEY, open ? "1" : "0");
  } catch {
    // Remembering is a convenience; the panel still works.
  }
}

const EXPORT_THEME_KEY = "turbofuzz.charts.exportTheme";

/** Light unless the analyst chose otherwise: a chart for a report or a slide is usually on white. */
function readExportTheme(): ExportTheme {
  try {
    const stored = localStorage.getItem(EXPORT_THEME_KEY);
    return stored === "dark" || stored === "app" ? stored : "light";
  } catch {
    return "light";
  }
}

function writeExportTheme(theme: ExportTheme): void {
  try {
    localStorage.setItem(EXPORT_THEME_KEY, theme);
  } catch {
    // Remembering is a convenience; the export still uses the choice this time.
  }
}

type ChartEntry =
  | { type: "card"; card: ChartCard }
  | { type: "orphan"; root: HTMLElement; named: NamedChartCardConfig };

/**
 * The Chart view: a toolbar (add chart, guide, PNG export size), a row of tabs
 * and one ChartCard per tab, only the open tab's card in view. Every card keeps
 * its own type, columns, settings and canvas; the panel owns the tabs and
 * forwards the facet/histogram payloads from the worker to each card.
 */
export class ChartsPanel {
  private readonly grid: HTMLElement;
  private readonly addPanel: ChartAddPanel;
  /** The rows (or the open chart's Pivot View) under the tabs, for a look before and while charting. */
  private readonly peek: ChartPeek;
  /** The rows changed while the Chart page was away: the peek fetches again when it is shown. */
  private peekStale = true;
  /** The Guide drawer; its code and text load on first open. */
  private guide: import("./chart-guide.js").ChartGuide | null = null;
  private guideKey: ((event: KeyboardEvent) => void) | null = null;
  /** True when the builder opened itself because the grid was empty. */
  private addPanelAuto = false;
  private readonly empty: HTMLElement;
  private readonly body: HTMLElement;
  private readonly rail: ChartFieldRail;
  /** Hidden until a chart exists: the builder is already open on an empty page, so there is nothing to add yet. */
  private readonly addButton: HTMLButtonElement;
  private readonly tabStrip: HTMLElement;
  private entries: ChartEntry[] = [];
  /** The entry whose tab is open; null only while there are none. */
  private active: ChartEntry | null = null;
  /** The tab being dragged to a new place. */
  private dragging: ChartEntry | null = null;
  private detached: ChartCard[] = [];
  private columns: ColumnMeta[] = [];
  private sources: ChartSource[] = [];
  private facets: Record<number, number[]> = {};
  private histograms: Record<number, number[]> = {};
  private rowCount = 0;
  private totalRowCount = 0;
  private exportSizeIndex = DEFAULT_EXPORT_SIZE;
  /** The colours exports are drawn in: light unless the analyst picks otherwise; remembered. */
  private exportTheme: ExportTheme = readExportTheme();
  /** Whether the settings panel beside each chart is open; remembered, and the same on every tab. */
  private settingsOpen = readSettingsOpen();
  private undoKey: ((event: KeyboardEvent) => void) | null = null;
  /** True while the add-chart setup dialog is open (guards double adds). */
  private setupOpen = false;
  /** True once a dataset's columns have been seen; a cleared grid stays clear. */


  constructor(
    private readonly root: HTMLElement,
    private readonly options: ChartsPanelOptions,
  ) {
    const toolbar = el("div", { class: "charts-toolbar" });
    const add = el(
      "button",
      { class: "primary small", type: "button", title: "Add another chart of the current result set" },
      ["+ Add chart"],
    ) as HTMLButtonElement;
    this.addButton = add;
    this.addPanel = new ChartAddPanel({
      onCreate: (config, label) => this.placeNewCard(config, label),
      onOpenMap: (preset) => this.options.onOpenMap?.(preset),
      onShelfChange: () => this.guide?.refresh(),
      onVisibility: () => {
        if (this.body !== undefined) this.syncBody();
      },
    });
    this.peek = new ChartPeek({
      requestRows: this.options.requestRows,
      requestViewPivot: this.options.requestViewPivot,
      requestViewAggregate: this.options.requestViewAggregate === undefined ? undefined : (source) => this.options.requestViewAggregate!(source),
      columns: () => this.columns,
      rowCount: () => this.rowCount,
      sources: () => this.sources,
      activeCard: () => (this.addPanel.isOpen ? null : this.activeCard()),
      context: () => (this.addPanel.isOpen || this.activeCard() === null ? "drafting" : "chart"),
      onToggle: () => this.activeCard()?.scheduleRender(true),
      onShowTable: this.options.onShowTable,
      onOpenSource: this.options.onOpenSource,
    });
    this.rail = new ChartFieldRail({
      activeCard: () => this.activeCard(),
      onNewChart: (kind, column) => this.addChart({ kind, column }),
    });
    const guideButton = el(
      "button",
      { class: "small", type: "button", title: "What each chart is for, and what the selected fields need (G)", "aria-keyshortcuts": "G" },
      ["Guide"],
    ) as HTMLButtonElement;
    guideButton.addEventListener("click", () => void this.toggleGuide(guideButton));
    this.guideKey = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== "g" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
      if (target?.isContentEditable === true) return;
      if (this.root.offsetParent === null) return;
      event.preventDefault();
      void this.toggleGuide(guideButton);
    };
    document.addEventListener("keydown", this.guideKey);
    add.addEventListener("click", () => this.toggleAddPanel());

    this.undoKey = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target !== null && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      if (this.root.offsetParent === null) return;
      const card = this.activeCard();
      if (card === null || !card.canUndo) return;
      event.preventDefault();
      card.undo();
    };
    document.addEventListener("keydown", this.undoKey);

    this.tabStrip = el("div", { class: "charts-tabs hidden", role: "tablist", "aria-label": "Charts" });
    this.tabStrip.addEventListener("keydown", (event) => this.onTabKey(event));

    this.grid = el("div", { class: "charts-grid", role: "tabpanel" });
    this.empty = el("div", { class: "charts-empty" }, [
      "No charts yet — pick fields or a chart type to plot the current result set.",
    ]);

    this.root.classList.add("charts-panel");
    const credit = el("p", { class: "charts-credit" }, [
      "Chart design inspired by ",
      el("cite", {}, ["Storytelling with Data: A Data Visualization Guide for Business Professionals"]),
      " by Cole Nussbaumer Knaflic.",
    ]);
    toolbar.append(this.tabStrip, this.peek.toggle, add, el("span", { class: "grow" }), guideButton);
    const content = el("div", { class: "charts-content" }, [this.addPanel.root, this.grid, this.empty, credit]);
    this.body = el("div", { class: "charts-body" }, [this.rail.root, content]);
    const main = el("div", { class: "charts-main" }, [toolbar, this.peek.root, this.body]);
    this.root.append(el("div", { class: "charts-layout" }, [main]));
    // Each chart's own bar pins just under this one; it wraps on narrow windows, so measure it.
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => {
        const top = Number.parseFloat(getComputedStyle(toolbar).top) || 0;
        this.root.style.setProperty("--charts-toolbar-bottom", `${Math.round(top + toolbar.offsetHeight)}px`);
      }).observe(toolbar);
    }
    this.syncEmpty();
  }

  /** The builder, with the columns picked in the table already on its shelf. */
  startChartWith(columns: readonly number[]): void {
    this.addPanel.setColumns(this.columns, this.rowCount);
    this.addPanel.setSources(this.sources);
    this.addPanel.startWith(columns);
  }

  private toggleAddPanel(): void {
    this.addPanel.setColumns(this.columns, this.rowCount);
    this.addPanel.setSources(this.sources);
    // With no charts there is nothing to collapse back to, so it stays open.
    if (this.addPanel.isOpen && this.entries.length > 0) this.addPanel.close();
    else this.addPanel.open();
  }

  private entryRoot(entry: ChartEntry): HTMLElement {
    return entry.type === "orphan" ? entry.root : entry.card.root;
  }

  private entryLabel(entry: ChartEntry): string {
    return entry.type === "orphan" ? "Needs a column" : entry.card.displayTitle();
  }

  /** The chart whose tab is open, if it is a chart (not one waiting for a column). */
  activeCard(): ChartCard | null {
    return this.active?.type === "card" ? this.active.card : null;
  }

  /** Opens a tab: its chart comes into view and repaints at its real size. */
  private activate(entry: ChartEntry | null): void {
    this.active = entry;
    for (const other of this.entries) this.entryRoot(other).classList.toggle("hidden", other !== entry);
    this.syncTabs();
    this.rail.sync();
    this.refreshPeek();
    if (entry?.type === "card") {
      this.bringUpToDate(entry.card);
      entry.card.repaint();
    }
  }

  /** Redraws the tab row from the entries, in their order. */
  private syncTabs(): void {
    this.tabStrip.classList.toggle("hidden", this.entries.length === 0);
    const drafting = this.addPanel.isOpen;
    const tabs = this.entries.map((entry, index) => {
      const selected = entry === this.active && !drafting;
      const label = el("span", { class: "charts-tab-label" }, [this.entryLabel(entry)]);
      const tab = el("button", {
        class: `charts-tab${selected ? " active" : ""}${entry.type === "orphan" ? " orphan" : ""}`,
        type: "button",
        role: "tab",
        "aria-selected": String(selected),
        tabindex: selected ? "0" : "-1",
        draggable: "true",
        title: "Open this chart. Right-click to rename it (or double-click, or F2); drag to reorder",
        "data-index": String(index),
      }, [label]) as HTMLButtonElement;
      tab.addEventListener("click", () => {
        if (drafting) this.addPanel.close();
        if (entry !== this.active) this.activate(entry);
      });
      if (entry.type === "card") {
        tab.addEventListener("dblclick", () => this.renameTab(entry.card, label));
        // Right-click is where people look for Rename; the menu says what else the tab can do.
        tab.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          if (entry !== this.active) this.activate(entry);
          openMenu(tab, [
            { label: "Rename chart", title: "Give this chart its own name", action: () => {
              const current = this.tabStrip.querySelector<HTMLElement>(".charts-tab.active .charts-tab-label");
              if (current !== null) this.renameTab(entry.card, current);
            } },
            { label: "Remove chart", title: "Remove this chart (Undo brings it back)", action: () => entry.card.remove() },
          ], "context-menu", { x: event.clientX, y: event.clientY });
        });
      }
      tab.addEventListener("dragstart", (event) => {
        this.dragging = entry;
        event.dataTransfer?.setData("text/plain", String(index));
        if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = "move";
      });
      tab.addEventListener("dragover", (event) => {
        if (this.dragging === null || this.dragging === entry) return;
        event.preventDefault();
        tab.classList.add("drop-target");
      });
      tab.addEventListener("dragleave", () => tab.classList.remove("drop-target"));
      tab.addEventListener("drop", (event) => {
        event.preventDefault();
        const moved = this.dragging;
        this.dragging = null;
        if (moved !== null) this.moveEntry(moved, this.entries.indexOf(entry));
      });
      tab.addEventListener("dragend", () => { this.dragging = null; this.syncTabs(); });
      const close = el("button", {
        class: "charts-tab-close",
        type: "button",
        tabindex: "-1",
        "aria-label": `Remove ${this.entryLabel(entry)}`,
        title: "Remove this chart",
      }, ["×"]);
      close.addEventListener("click", () => {
        if (entry.type === "card") entry.card.remove();
        else void this.removeOrphan(entry.root);
      });
      return el("div", { class: `charts-tab-wrap${selected ? " active" : ""}` }, [tab, close]);
    });
    // While a chart is being set up, its tab is the open one.
    const draft = drafting && this.entries.length > 0
      ? [el("div", { class: "charts-tab-wrap active" }, [el("span", { class: "charts-tab active draft", role: "tab", "aria-selected": "true" }, ["New chart"])])]
      : [];
    this.tabStrip.replaceChildren(...tabs, ...draft);
  }

  /** The builder or the open chart, never one pushing the other down the page. */
  private syncBody(): void {
    const drafting = this.addPanel.isOpen;
    this.body.classList.toggle("drafting", drafting);
    this.grid.classList.toggle("hidden", drafting || this.entries.length === 0);
    this.empty.classList.toggle("hidden", this.entries.length > 0);
    this.rail.root.classList.toggle("hidden", drafting || this.entries.length === 0);
    this.syncTabs();
    this.rail.sync();
    this.refreshPeek();
    if (!drafting) this.activeCard()?.repaint();
  }

  /** Keeps a tab's text in step with its chart's title. */
  private syncTabLabel(card: ChartCard): void {
    if (card === this.activeCard()) {
      this.rail.sync();
      // The chart's columns may have changed: the peek marks the new ones (no fetch unless they did).
      this.refreshPeek();
    }
    const index = this.entries.findIndex((entry) => entry.type === "card" && entry.card === card);
    if (index < 0) return;
    const label = this.tabStrip.querySelector(`.charts-tab[data-index="${index}"] .charts-tab-label`);
    if (label === null || label.querySelector("input") !== null) return;
    const text = card.displayTitle();
    if (label.textContent !== text) label.textContent = text;
  }

  /** Renames in place: Enter or leaving keeps it, Esc puts it back, empty goes back to automatic. */
  private renameTab(card: ChartCard, label: HTMLElement): void {
    const input = el("input", {
      class: "text-input charts-tab-rename",
      type: "text",
      placeholder: card.displayTitle(),
      "aria-label": "Chart name",
      spellcheck: "false",
    }) as HTMLInputElement;
    input.value = card.getConfig().title;
    let done = false;
    const finish = (keep: boolean): void => {
      if (done) return;
      done = true;
      if (keep) card.setTitle(input.value.trim());
      this.syncTabs();
      this.tabStrip.querySelector<HTMLElement>(".charts-tab.active")?.focus();
    };
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") finish(true);
      else if (event.key === "Escape") finish(false);
    });
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("blur", () => finish(true));
    label.replaceChildren(input);
    input.focus();
    input.select();
  }

  /** Arrow keys move between tabs, Home and End go to the ends, F2 renames. */
  private onTabKey(event: KeyboardEvent): void {
    if ((event.target as HTMLElement).tagName === "INPUT" || this.entries.length === 0) return;
    const at = this.active === null ? 0 : this.entries.indexOf(this.active);
    const last = this.entries.length - 1;
    const next =
      event.key === "ArrowRight" ? (at + 1) % this.entries.length
      : event.key === "ArrowLeft" ? (at + last) % this.entries.length
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : event.key === "F2" ? at
      : -1;
    if (next < 0) return;
    event.preventDefault();
    const entry = this.entries[next]!;
    if (event.key === "F2") {
      const label = this.tabStrip.querySelector<HTMLElement>(".charts-tab.active .charts-tab-label");
      if (entry.type === "card" && label !== null) this.renameTab(entry.card, label);
      return;
    }
    this.activate(entry);
    this.tabStrip.querySelector<HTMLElement>(".charts-tab.active")?.focus();
  }

  /** Moves a tab to another place; the saved order follows the tabs. */
  private moveEntry(entry: ChartEntry, to: number): void {
    const from = this.entries.indexOf(entry);
    if (from < 0 || to < 0 || from === to) return;
    this.entries.splice(from, 1);
    this.entries.splice(to, 0, entry);
    this.syncTabs();
  }

  /** Adds an entry after `after` (or at the end); `open` brings its tab forward. */
  private insertEntry(entry: ChartEntry, after: ChartEntry | null, open: boolean): void {
    const at = after === null ? -1 : this.entries.indexOf(after);
    if (at >= 0) this.entries.splice(at + 1, 0, entry);
    else this.entries.push(entry);
    this.grid.append(this.entryRoot(entry));
    if (open || this.active === null) this.activate(entry);
    else {
      this.entryRoot(entry).classList.add("hidden");
      this.syncTabs();
    }
  }

  /** Takes an entry out and opens its neighbour (the one after, else the one before). */
  private dropEntry(entry: ChartEntry): void {
    const index = this.entries.indexOf(entry);
    if (index < 0) return;
    this.entries.splice(index, 1);
    this.entryRoot(entry).remove();
    if (this.active === entry) this.activate(this.entries[Math.min(index, this.entries.length - 1)] ?? null);
    else this.syncTabs();
    this.syncEmpty();
  }

  private async toggleGuide(opener: HTMLElement): Promise<void> {
    if (this.guide === null) {
      const { ChartGuide } = await import("./chart-guide.js");
      if (this.guide !== null) return;
      this.guide = new ChartGuide(() => ({
        columns: this.columns,
        rowCount: this.rowCount,
        picks: () => this.addPanel.picked(),
      }));
      this.root.append(this.guide.root);
    }
    this.guide.toggle(opener);
  }

  /**
   * Adds a card the user just asked for: in a new tab at the end, opened,
   * outlined briefly and announced with an Undo, so the new chart is never
   * added out of sight. Duplicate and drill open next to the chart they came from.
   */
  private placeNewCard(config: Partial<ChartCardConfig>, label: string): ChartCard {
    const card = this.addCard(config);
    card.root.classList.add("chart-card-new");
    window.setTimeout(() => card.root.classList.remove("chart-card-new"), 1500);
    this.options.onCardAdded?.(label, () => this.removeCard(card));
    this.addPanel.reset();
    this.addPanel.close();
    return card;
  }

  /** Public entry for "Chart this" and column actions: same placement as the builder. */
  addChart(config: Partial<ChartCardConfig>, label?: string): ChartCard {
    const kind = config.kind ?? "histogram";
    return this.placeNewCard(config, label ?? CHART_KIND_LABELS[kind]);
  }

  private cards(): ChartCard[] {
    return this.entries
      .filter((entry): entry is { type: "card"; card: ChartCard } => entry.type === "card")
      .map((entry) => entry.card);
  }

  /** A new chart in its own tab; `after` puts the tab beside that chart's, `open` brings it forward. */
  addCard(preset?: Partial<ChartCardConfig>, after?: ChartCard | null, open = true): ChartCard {
    const used = new Set<number>();
    const kinds = new Set<ChartCardKind>();
    for (const existing of this.cards()) {
      for (const index of existing.usedColumns()) used.add(index);
      kinds.add(existing.getConfig().kind);
    }
    const section = el("section", { class: "chart-card" });
    const card = new ChartCard(section, this.cardOptions(), preset ?? presetFor(this.columns, used, kinds, this.rowCount));
    const entry: ChartEntry = { type: "card", card };
    const beside = after == null ? null : this.entries.find((candidate) => candidate.type === "card" && candidate.card === after) ?? null;
    this.insertEntry(entry, beside, open);
    this.syncCard(card);
    this.syncEmpty();
    return card;
  }

  /**
   * A card outside the grid (the Map page's map): the same requests and data as the
   * grid's cards, kept in step with them, but never saved with the grid's charts.
   */
  createDetachedCard(root: HTMLElement, preset: Partial<ChartCardConfig>, overrides: Partial<ChartCardOptions> = {}): ChartCard {
    root.classList.add("chart-card");
    const card = new ChartCard(root, { ...this.cardOptions(), docked: false, sectionedSettings: false, ...overrides }, preset);
    this.detached.push(card);
    this.syncCard(card);
    return card;
  }

  /** Stops updating a detached card and frees it. */
  releaseDetachedCard(card: ChartCard): void {
    this.detached = this.detached.filter((other) => other !== card);
    card.dispose();
  }

  private syncCard(card: ChartCard): void {
    // The columns go in last: each of these asks the worker for the chart's data once it has
    // columns to ask about, so giving them first sent every request of a new chart twice.
    card.setFiltered(this.facets, this.histograms);
    card.setRowCount(this.rowCount);
    card.setTotalRowCount(this.totalRowCount);
    card.setSources(this.sources);
    card.setColumns(this.columns);
    if (card.getConfig().source !== "") card.refreshView();
  }

  /** Grid cards and detached ones: everything that follows the data. */
  private liveCards(): ChartCard[] {
    return [...this.cards(), ...this.detached];
  }

  private cardOptions(): ChartCardOptions {
    return {
        datasetName: this.options.datasetName,
        requestBins: this.options.requestBins,
        requestRelLine: this.options.requestRelLine,
        requestSeries: this.options.requestSeries,
        requestBoxStats: this.options.requestBoxStats,
        requestCrosstab: this.options.requestCrosstab,
        requestCorrelation: this.options.requestCorrelation,
        requestGroupedBins: this.options.requestGroupedBins,
        requestViewAggregate: this.options.requestViewAggregate,
        onOpenSource: this.options.onOpenSource,
        requestViewPivot: this.options.requestViewPivot,
        requestAggregate: this.options.requestAggregate,
        requestTextProfile: this.options.requestTextProfile,
        requestGridCounts: this.options.requestGridCounts,
        requestAnimation: this.options.requestAnimation,
        requestErrorBars: this.options.requestErrorBars,
        requestRegions: this.options.requestRegions,
        tableSourceLabel: this.options.tableSourceLabel,
        onFilter: this.options.onFilter,
        currentFilter: this.options.currentFilter,
        onMapBrush: this.options.onMapBrush,
        onBrush: this.options.onBrush,
        onHighlight: (source, actions, label) => {
          for (const card of this.liveCards()) if (card !== source) card.setLinkedHighlight(actions, label);
          // The hovered mark's rows light up in the peek, when the peek shows the table this chart draws.
          this.peek.highlight(source === this.activeCard() && source.config.source === "" ? actions : null);
        },
        requestSliceBreakdown: this.options.requestSliceBreakdown,
        onRemove: (target) => this.removeWithUndo(target),
        onDuplicate: (target) => this.duplicateCard(target),
        onTitleChange: (target) => this.syncTabLabel(target),
        onNotice: this.options.onNotice,
        docked: true,
        sectionedSettings: true,
        settingsOpen: this.settingsOpen,
        onSettingsToggle: (open) => {
          this.settingsOpen = open;
          writeSettingsOpen(open);
          for (const card of this.cards()) card.setSettingsOpen(open);
        },
        onEdit: (target) => void this.editCard(target),
        onResetSuggested: (target) => this.resetCard(target),
        onFilterTable: this.options.onFilterTable,
        onShowRows: this.options.onShowRows,
        onShowTable: this.options.onShowTable,
        onDrill: (target, filters, label) =>
          void this.drillCard(target, filters, label),
        onBreakDown: (target) => this.breakDownCard(target),
        onDeepDive: this.options.onDeepDive,
        onOpenMap: this.options.onOpenMap,
        onConvertToken: this.options.onConvertToken,
        onSuggestion: this.options.onSuggestion,
        // The size is asked at the moment of export, not kept on the page for the rare time it matters.
        onExport: (target, anchor) => this.openExportMenu(target, anchor ?? target.pngButton),
    };
  }

  /**
   * Exports, with the colours to draw them in first (light by default, whatever the app shows),
   * then the interactive web page and the PNG sizes. Picking colours reopens the menu.
   */
  private openExportMenu(target: ChartCard, anchor: HTMLElement): void {
    const size = EXPORT_SIZES[this.exportSizeIndex] ?? EXPORT_SIZES[0]!;
    const themes: { theme: ExportTheme; label: string; title: string }[] = [
      { theme: "light", label: "Light", title: "White background, dark text, whatever the app shows" },
      { theme: "dark", label: "Dark", title: "Dark background, light text, whatever the app shows" },
      { theme: "app", label: "Same as the app", title: "The colours the app shows right now" },
    ];
    openMenu(anchor, [
      { label: "Colours", heading: true, action: () => {} },
      ...themes.map((entry) => ({
        label: entry.label,
        title: entry.title,
        checked: entry.theme === this.exportTheme,
        action: () => {
          this.exportTheme = entry.theme;
          writeExportTheme(entry.theme);
          this.openExportMenu(target, anchor);
        },
      })),
      { label: "Interactive", heading: true, action: () => {} },
      target.isMap
        ? { label: "Interactive web page (.html)", title: target.mapHtmlBlock ?? "One file with zoom, pan, hover and any time slider, that opens in any browser with no internet", disabled: !target.canExportMapHtml, action: () => void target.exportMapHtml() }
        : {
            label: "Interactive web page (.html)…",
            title: `One file that shows each mark's details on hover, opens in any browser with no internet; choose what the hover shows (drawn at ${size.label})`,
            action: () => target.exportHtml(size.width, size.height, this.exportTheme),
          },
      { label: "Download PNG at", heading: true, action: () => {} },
      ...EXPORT_SIZES.map((entry, index) => ({
        label: entry.label,
        checked: index === this.exportSizeIndex,
        action: () => {
          this.exportSizeIndex = index;
          target.exportPng(entry.width, entry.height, this.exportTheme);
        },
      })),
    ]);
  }

  /** Sources every card can bind to: the filtered table plus each saved view. */
  setSources(sources: ChartSource[]): void {
    this.sources = sources;
    this.addPanel.setSources(sources);
    for (const card of this.liveCards()) card.setSources(sources);
  }

  /** Refetch every view-bound card after filters or underlying data change. */
  refreshBoundViews(): void {
    for (const card of this.cards()) {
      if (card.getConfig().source === "") continue;
      if (this.onScreen(card)) card.refreshView();
      else this.stale.add(card);
    }
  }

  /** "Chart this" from the Views lens: a card bound to the view's result. */
  addViewChart(view: ViewDef): void {
    this.addChart({ kind: "bar", source: view.id, title: view.name }, "Bar");
  }

  /** Create a pivot-matrix heatmap bound to a pivot view. */
  addPivotHeatmap(view: ViewDef): void {
    this.addChart({ kind: "pivotHeatmap", source: view.id, title: view.name });
  }

  removeCard(card: ChartCard): void {
    const entry = this.entries.find((candidate) => candidate.type === "card" && candidate.card === card);
    if (entry === undefined) return;
    this.stale.delete(card);
    card.dispose();
    this.dropEntry(entry);
  }

  /** Removed at once, no question; a toast's Undo puts the same chart back in the same place. */
  private removeWithUndo(card: ChartCard): void {
    const entry = this.entries.find((candidate) => candidate.type === "card" && candidate.card === card);
    if (entry === undefined) return;
    const at = this.entries.indexOf(entry);
    const name = this.entryLabel(entry);
    const config = chartSpecToConfig(card.getSpec(), this.columns).config ?? card.getConfig();
    this.removeCard(card);
    showToast(`Removed “${name}”`, () => {
      this.addCard(config);
      this.moveEntry(this.entries[this.entries.length - 1]!, Math.min(at, this.entries.length - 1));
    });
  }

  duplicateCard(card: ChartCard): void {
    const compiled = chartSpecToConfig(card.getSpec(), this.columns);
    const config = compiled.config ?? card.getConfig();
    this.addCard({ ...config, title: config.title === "" ? "" : `${config.title} (copy)` }, card);
  }

  /** Shared setup dialog in edit mode; Cancel is a true no-op. */
  private async editCard(card: ChartCard): Promise<void> {
    if (this.setupOpen) return;
    this.setupOpen = true;
    const config = card.getConfig();
    try {
      const next = await openChartSetupDialog(config.kind, this.columns, config, {
        mode: "edit",
      });
      if (next === null) return;
      card.applyConfig(next);
      this.options.onCardEdited?.("Chart updated");
    } finally {
      this.setupOpen = false;
    }
  }

  /** Rebuild the kind-specific fields while keeping the card's source/frame. */
  /** Drill an aggregate to the next finer time grain; otherwise break it down. */
  private async drillCard(
    card: ChartCard,
    _filters: readonly ChartTableFilter[],
    _label: string,
  ): Promise<void> {
    const config = card.getConfig();
    const grain = nextFinerGrain(config.valueGrain);
    if (
      grain !== null &&
      (config.valueColumn ?? -1) >= 0 &&
      (config.kind === "line" || config.kind === "bar" || config.kind === "barplot")
    ) {
      this.addCard({
        ...config,
        valueGrain: grain,
        title: config.title === "" ? "" : `${config.title} (${grain})`,
        suggested: "",
      }, card);
      this.options.onCardAdded?.(`${CHART_KIND_LABELS[config.kind]} drill`);
      return;
    }
    this.breakDownCard(card);
  }

  /** A breakdown starts from the same defaults as any other new chart. */
  private breakDownCard(card: ChartCard): void {
    const config = card.getConfig();
    const hasMeasure = config.valueColumn !== undefined && config.valueColumn >= 0;
    const kind: ChartCardKind = hasMeasure ? "barplot" : "bar";
    const fit = fitChartKind(kind, this.columns, this.rowCount);
    if (!fit.ok) {
      this.options.onCardEdited?.(`No breakdown fits: ${fit.reason}`);
      return;
    }
    this.placeNewCard(
      {
        ...fit.preset,
        kind,
        source: config.source,
        respectFilters: config.respectFilters,
        ...(hasMeasure ? { valueColumn: config.valueColumn, valueAgg: config.valueAgg ?? "mean" } : {}),
      },
      CHART_KIND_LABELS[kind],
    );
  }

  private resetCard(card: ChartCard): void {
    const next = suggestedChartConfig(card.getConfig(), this.columns, this.rowCount);
    if (next === null) {
      this.options.onCardEdited?.("No suggested configuration fits this chart type");
      return;
    }
    card.applyConfig(next);
    this.options.onCardEdited?.("Chart reset to suggested settings");
  }

  setColumns(columns: ColumnMeta[]): void {
    this.rawColumns = columns;
    this.columns = withChartGroups(this.withKnownGroups(columns));
    if (this.groupsWanted) this.fetchMissingGroups(columns);
    this.addPanel.setColumns(this.columns, this.rowCount);
    this.rail.setColumns(this.columns);
    for (const card of this.liveCards()) card.setColumns(this.columns);
    this.syncEmpty();
    this.peekStale = true;
    this.refreshPeek();
  }

  /** Column name → value list, kept across metadata refreshes until the data changes shape. */
  private groupCache = new Map<string, { distinct: number; groups: CategoryMeta }>();
  private groupsGeneration = 0;
  private groupsWanted = false;
  private rawColumns: ColumnMeta[] = [];

  /** Called when the Chart view opens; value lists are only built from then on. */
  ensureGroups(): void {
    this.groupsWanted = true;
    this.fetchMissingGroups(this.rawColumns);
  }

  private withKnownGroups(columns: ColumnMeta[]): ColumnMeta[] {
    return columns.map((meta) => {
      const hit = this.groupCache.get(meta.name);
      return meta.groups == null && hit !== undefined && hit.distinct === meta.stats.distinct
        ? { ...meta, groups: hit.groups }
        : meta;
    });
  }

  /**
   * Low-cardinality integer/text/date columns become chart groups, but their
   * value lists are built in the worker on demand so loading and editing never
   * pay for them. Only runs once a chart exists to use them.
   */
  private fetchMissingGroups(columns: ColumnMeta[]): void {
    const request = this.options.requestChartGroups;
    if (request === undefined) return;
    const missing: number[] = [];
    columns.forEach((meta, index) => {
      if (meta.categories !== null || (meta.groups ?? null) !== null) return;
      if (this.groupCache.get(meta.name)?.distinct === meta.stats.distinct) return;
      if (isGroupableColumn(meta.type, meta.stats.distinct) && meta.role !== "provenance") {
        missing.push(index);
      }
    });
    if (missing.length === 0) return;
    const generation = ++this.groupsGeneration;
    void request(missing).then((groups) => {
      if (generation !== this.groupsGeneration) return;
      for (const [key, value] of Object.entries(groups)) {
        const meta = columns[Number(key)];
        if (meta !== undefined) {
          this.groupCache.set(meta.name, { distinct: meta.stats.distinct, groups: value });
        }
      }
      this.columns = withChartGroups(this.withKnownGroups(columns));
      this.rail.setColumns(this.columns);
      for (const card of this.liveCards()) card.setColumns(this.columns);
      this.syncEmpty();
    });
  }

  /** Snapshots every entry with its columns stored by name. */
  captureConfigs(): NamedChartCardConfig[] {
    return this.entries.map((entry) =>
      entry.type === "orphan" ? entry.named : configToNames(entry.card.getConfig(), this.columns),
    );
  }

  /**
   * Rebuilds the grid from saved configs (already remapped to indexes). Unlike
   * setColumns this never adds a default card, so a grid the user emptied
   * stays empty. Entries with unresolved columns render as orphaned cards.
   */
  restore(configs: readonly RestoredChartConfig[], columns: ColumnMeta[]): void {
    this.rawColumns = columns;
    this.columns = withChartGroups(this.withKnownGroups(columns));
    this.rail.setColumns(this.columns);
    for (const config of configs) {
      if ((config.missingColumns?.length ?? 0) > 0) {
        this.addOrphan(config.namedConfig ?? (config as unknown as NamedChartCardConfig));
      } else {
        this.addCard(config, null, false);
      }
    }
    // A restored set opens on its first tab.
    this.activate(this.entries[0] ?? null);
    this.syncEmpty();
  }

  private addOrphan(named: NamedChartCardConfig): void {
    const missing = named.missingColumns ?? [];
    const section = el("section", { class: "chart-card chart-card-orphan" });
    const names =
      missing.length === 1
        ? `Column “${missing[0]}” is`
        : `Columns ${missing.map((name) => `“${name}”`).join(", ")} are`;
    const body = el("div", { class: "chart-card-orphan-body" }, [
      el("div", { class: "chart-card-orphan-title" }, ["Chart needs a column"]),
      el("p", {}, [`${names} no longer in this table.`]),
      el("p", { class: "chart-card-orphan-hint" }, [
        "Rebind it to another column or remove it. The card stays here until you choose.",
      ]),
    ]);
    const actions = el("div", { class: "chart-card-orphan-actions" });
    const rebind = el("button", { class: "primary small", type: "button" }, ["Rebind"]) as HTMLButtonElement;
    rebind.addEventListener("click", () => void this.rebindOrphan(section, named));
    const remove = el("button", { class: "ghost small", type: "button" }, ["Remove"]) as HTMLButtonElement;
    remove.addEventListener("click", () => void this.removeOrphan(section));
    actions.append(rebind, remove);
    body.append(actions);
    section.append(body);
    this.insertEntry({ type: "orphan", root: section, named }, null, false);
  }

  private async rebindOrphan(root: HTMLElement, named: NamedChartCardConfig): Promise<void> {
    if (this.setupOpen) return;
    this.setupOpen = true;
    const indexByName = new Map(this.columns.map((meta, index) => [meta.name, index]));
    const index = (name: string | null): number =>
      name === null ? -1 : (indexByName.get(name) ?? -1);
    const preset: Partial<ChartCardConfig> = {
      kind: named.kind,
      source: named.source,
      title: named.title,
      column: index(named.column),
      x: index(named.x),
      y: index(named.y),
      colorColumn: index(named.colorColumn),
      sizeColumn: index(named.sizeColumn),
      groupColumn: index(named.groupColumn),
      correlationColumns: named.correlationColumns
        .map((name) => indexByName.get(name))
        .filter((value): value is number => value !== undefined),
    };
    try {
      const config = await openChartSetupDialog(named.kind, this.columns, preset);
      if (config === null) return;
      const orphan = this.entries.find((entry) => entry.type === "orphan" && entry.root === root);
      if (orphan === undefined) return;
      // The chart opens in a tab beside the orphan's, which then goes.
      const card = this.addCard(config);
      this.moveEntry(this.entries[this.entries.length - 1]!, this.entries.indexOf(orphan));
      this.dropEntry(orphan);
      card.root.classList.add("chart-card-new");
      window.setTimeout(() => card.root.classList.remove("chart-card-new"), 1500);
      this.options.onCardAdded?.(CHART_KIND_LABELS[card.getConfig().kind]);
    } finally {
      this.setupOpen = false;
    }
  }

  private async removeOrphan(root: HTMLElement): Promise<void> {
    const confirmed = await openConfirm({
      title: "Remove this chart?",
      body: "The chart could not find its column. Removing it cannot be undone.",
      confirmLabel: "Remove chart",
      danger: true,
    });
    if (!confirmed) return;
    const entry = this.entries.find((candidate) => candidate.type === "orphan" && candidate.root === root);
    if (entry !== undefined) this.dropEntry(entry);
  }

  setFiltered(
    facets: Record<number, number[]>,
    histograms: Record<number, number[]>,
  ): void {
    this.facets = facets;
    this.histograms = histograms;
    for (const card of this.liveCards()) {
      if (this.onScreen(card)) card.setFiltered(facets, histograms);
      else this.stale.add(card);
    }
    this.peekStale = true;
    this.refreshPeek();
  }

  /** The peek shows the rows as they are now; while the page is away it waits to be shown. */
  private refreshPeek(): void {
    if (this.root.classList.contains("hidden")) return;
    this.peek.refresh(this.peekStale);
    this.peekStale = false;
  }

  /**
   * Charts nobody is looking at (another chart's tab, or the whole Chart page while Table is
   * open) do not recompute when the rows change: the worker is one queue, and their requests
   * stood in line with the table's own. They are marked here and catch up when shown.
   */
  private stale = new Set<ChartCard>();

  private onScreen(card: ChartCard): boolean {
    if (this.detached.includes(card)) return true;
    return !this.root.classList.contains("hidden") && card === this.activeCard();
  }

  /** A chart coming into view takes the rows as they are now, once, if they changed while it was away. */
  private bringUpToDate(card: ChartCard): void {
    if (!this.stale.delete(card)) return;
    card.setRowCount(this.rowCount);
    card.setTotalRowCount(this.totalRowCount);
    card.setFiltered(this.facets, this.histograms);
  }

  setRowCount(count: number): void {
    this.rowCount = count;
    this.addPanel.setColumns(this.columns, count);
    for (const card of this.liveCards()) {
      if (this.onScreen(card)) card.setRowCount(count);
      else this.stale.add(card);
    }
  }

  setTotalRowCount(count: number): void {
    this.totalRowCount = count;
    for (const card of this.liveCards()) {
      if (this.onScreen(card)) card.setTotalRowCount(count);
      else this.stale.add(card);
    }
  }

  refresh(): void {
    for (const card of this.liveCards()) {
      if (this.onScreen(card)) card.refresh();
      else this.stale.add(card);
    }
  }

  /**
   * The Chart page is being shown again: the open chart repaints, and first catches up if the
   * rows changed while the page was away. Hidden tabs do the same when opened.
   */
  repaint(): void {
    this.refreshPeek();
    const card = this.activeCard();
    if (card !== null) {
      this.bringUpToDate(card);
      card.repaint();
    }
    for (const other of this.detached) other.repaint();
  }

  dispose(): void {
    if (this.guideKey !== null) document.removeEventListener("keydown", this.guideKey);
    if (this.undoKey !== null) document.removeEventListener("keydown", this.undoKey);
    this.guide?.root.remove();
    for (const card of this.liveCards()) card.dispose();
    this.entries = [];
    this.active = null;
  }

  private syncEmpty(): void {
    const isEmpty = this.entries.length === 0;
    this.addButton.classList.toggle("hidden", isEmpty);
    if (!isEmpty) {
      // A builder opened for an empty tab folds away once any chart exists.
      if (this.addPanelAuto) this.addPanel.close();
      this.addPanelAuto = false;
      this.syncBody();
      return;
    }
    this.syncBody();
    this.empty.replaceChildren();
    if (this.columns.length === 0) {
      this.empty.append(
        el("p", {}, ["No charts yet — load data to see chart types that fit its columns."]),
      );
      return;
    }
    // An empty Chart tab starts in the builder: fields and quick starts, no extra click.
    this.addPanel.setColumns(this.columns, this.rowCount);
    this.addPanel.setSources(this.sources);
    this.addPanelAuto = !this.addPanel.isOpen;
    this.addPanel.open(false);
    // The builder can be closed (Escape, ×) while there are no charts; this
    // button is then the only way back, so it is always shown.
    const reopen = el("button", { type: "button", class: "primary charts-empty-add" }, [
      "+ Add a chart",
    ]) as HTMLButtonElement;
    reopen.addEventListener("click", () => {
      this.addPanel.open(true);
    });
    this.empty.append(
      el("div", { class: "charts-empty-title" }, [
        "No charts yet — pick your fields above, or choose a chart type, to start",
      ]),
      reopen,
    );
  }
}
