import type { TsConfig, TsMode } from "../data/timeseries/aggregate.js";
import type { TsSnapshot } from "../data/timeseries/engine.js";
import type { ModelKey } from "../data/timeseries/models.js";
import type { SeriesShape } from "../data/timeseries/shape.js";
import type { LengthFence, ValueFence } from "../data/anomalies.js";
import type { ChartExclusion } from "../data/chart-exclusions.js";
import type { ForestCheck } from "../data/outliers.js";
import type { ClusterAnalysis, ClusterMethod, ClusterScaling } from "../data/cluster.js";
import type { ColumnSelection, SelectStage } from "../data/cluster-select.js";
import type { ViewDef } from "../data/aggregate.js";
import type { JoinKeySuggestion, JoinProfile } from "../data/join-plan.js";
import type { JoinMatchSettings } from "../data/join-match.js";
import type { ListFixProfile } from "../data/list-fix.js";
import type { LookupOp } from "../data/join-op.js";
import type { PivotDef, PivotResult } from "../data/pivot.js";
import type { PairOperator } from "../data/pair-checks.js";
import type { Rule, RuleResult } from "../data/rules.js";
import type { DependencyPair } from "../data/dependencies.js";
import type { DriversResult } from "../data/drivers.js";
import type { RuleFinding } from "../data/rule-findings.js";
import type { HierNode } from "../data/hierarchy.js";
import type { GroupAnomalyPair } from "../data/group-anomalies.js";
import type { ColumnNetworkResult } from "../data/column-network.js";
import type { RelationshipData } from "../data/relationships.js";
import type { TextProfile } from "../data/text-profile.js";
import type { DistributionChange } from "../data/distribution.js";
import type { ColumnPairing, CompareRules } from "../data/compare/types.js";
import type { KeyColumnStat, KeySuggestion } from "../data/compare/keys.js";
import type { PairSuggestion } from "../data/compare/pair-suggest.js";
import type { CompareReport } from "../data/compare/report.js";
import type { RowFilter, RowWindow } from "../data/compare/view.js";
import type { DiffColumn, DiffOp, DiffSummary } from "../data/compare/diffs.js";
import type { GroupMeasure, GroupShift, ShiftReport } from "../data/compare/shift.js";
import type { ChangeTables } from "../data/compare/export.js";
import type { ReportMeta } from "../ui/compare/compare-xlsx.js";
import type { QualityWorkbookInput } from "../ui/quality-xlsx.js";
import type { SimilarClusterEntry } from "../data/similar-clusters.js";
import type { AnimationResult, FrameStep } from "../data/chart-frames.js";
import type { BootstrapProgress, IntervalKind } from "../data/error-bars.js";
import type { GeoDataset, GeoFeature } from "../data/geo-file.js";
import type { JoinSuggestion, RegionAgg, RegionShape, RegionValues } from "../data/regions.js";
import type { GridCountsResult } from "../data/chart-stats.js";
import type { TimeGrain } from "../data/aggregate.js";
import type { ChartBinOptions, ChartBins } from "../data/chart-bins.js";
import type { RelLineBand, RelLineResult, RelLineStat } from "../data/rel-line.js";
import type { SeriesMode, SeriesResult } from "../data/chart-series.js";
import type { BoxStatsResult, CorrelationResult, CrossTabResult } from "../data/chart-stats.js";
import type { CorrelationChecks } from "../data/correlation-checks.js";
import type { CleanOp } from "../data/clean-ops.js";
import type { KnnEvaluation, KnnPredictorScore } from "../data/knn.js";
import type { HistogramData, NullTokenCount } from "../data/column.js";
import type { ColumnSuggestion } from "../data/suggestions.js";
import type { HeaderLayout } from "../parse/header-detect.js";
import type { Conformance } from "../data/conformance.js";
import type { DateConflict, DateFormatSummary } from "../data/date-formats.js";
import type { MojibakeSummary } from "../data/mojibake.js";
import type { NumberSymbolSummary } from "../data/number-symbols.js";
import type { RangeViolation } from "../data/plausibility.js";
import type { Semantic } from "../data/semantic-type.js";
import type { ColumnSensitivityInput } from "../data/sensitivity.js";
import type { VariantSummary } from "../data/variants.js";
import type { DatasetStats } from "../data/stats.js";
import type { ColumnSchema, TransformOp } from "../data/transform-ops.js";
import type { DateOrder } from "../parse/dates.js";
import type { DateAuditResult } from "../data/date-audit.js";
import type { Delimiter } from "../parse/delimiter.js";
import type { FileEncoding } from "../parse/encoding.js";
import type { ColumnStats, TypeDowngrade } from "../parse/infer.js";
import type { NumberLocale } from "../parse/numbers.js";
import type { RaggedInfo } from "../parse/parse.js";
import type { ColumnFilter } from "../search/query-engine.js";
import type { ColumnType } from "../types.js";

export interface CategoryMeta {
  labels: string[];
  counts: number[];
}

/** Dominant-format profile for a text-like column (format-validity check). */
export interface ColumnPatternMeta {
  mask: string;
  share: number;
  total: number;
  offCount: number;
  examples: string[];
}

export interface ColumnMeta {
  name: string;
  type: ColumnType;
  /** Non-data provenance columns are hidden from suggestions and quality checks. */
  role?: "provenance" | null;
  numberLocale: NumberLocale;
  dateOrder: DateOrder;
  /** Date column whose day and month could be either way round in every value: the order is a guess from the setting, or day-first. */
  dateAmbiguous?: boolean;
  /** Datetime column: at least one source value carried a zone offset. */
  timeZoneAware?: boolean;
  stats: ColumnStats;
  anomalyCounts: { values: number; lengths: number };
  /** Category columns: number of near-duplicate value clusters we can merge. */
  similarGroups: number;
  categories: CategoryMeta | null;
  /**
   * Value list for charting a non-category column (integer, text, date...) as
   * groups. Kept apart from `categories` so filters still treat it by type.
   */
  groups?: CategoryMeta | null;
  histogram: HistogramMeta | null;
  valueFence: ValueFence | null;
  lengthFence: LengthFence | null;
  nullPolicy: { extra: string[]; keep: string[] };
  nullTokens: NullTokenCount[];
  suggestions: ColumnSuggestion[];
  /** Text fallback blocked by a minority of values: the near-miss richer type. */
  typeDowngrade?: TypeDowngrade | null;
  /** Exact conformance against the majority-intended type (null when none). */
  conformance?: Conformance | null;
  /** Mixed text formats inside a date column (exact), or null. */
  dateFormats?: DateFormatSummary | null;
  /** Slashed dates read day-first in some rows and month-first in others (exact), or null. */
  dateConflict?: DateConflict | null;
  /** Text decoded with the wrong encoding in 2%+ of the values (exact), or null. */
  mojibake?: MojibakeSummary | null;
  /** Currency or grouping symbols on part of a numeric column (exact), or null. */
  numberSymbols?: NumberSymbolSummary | null;
  /** Values outside the plausible range the column name implies (exact), or null. */
  rangeViolation?: RangeViolation | null;
  /** Another column that decides this one (each country, one region): how its gaps are best filled. */
  fillFrom?: { column: number; name: string; fillable: number; groups: number } | null;
  /** Semantic type shared by every detector. */
  semantic?: Semantic | null;
  /** Case/space/accent spelling variants of one value (category columns). */
  variants?: VariantSummary | null;
  /** Dominant-format check: mask, off-pattern count and examples (null when none). */
  pattern?: ColumnPatternMeta | null;
}

export type HistogramMeta = HistogramData;

export interface ColumnDetail {
  name: string;
  type: ColumnType;
  distinct: number;
  nulls: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  stddev: number | null;
  minLength: number | null;
  maxLength: number | null;
  avgLength: number | null;
  median: number | null;
  topValues: { label: string; count: number }[] | null;
}

export type ProgressPhase =
  | "read"
  | "parse"
  | "infer"
  | "build"
  | "stats"
  | "index"
  | "sort"
  | "ready";

/** What a load has learned so far, for the load card: all of it real, none of it estimated. */
export interface LoadProgressFacts {
  /** Data rows read so far (parse), or in all (infer). */
  rows?: number;
  /** The column names, once the header is settled. */
  headers?: string[];
  /** The type of every column built so far, in order. */
  types?: ColumnType[];
}

export interface ProgressMessage extends LoadProgressFacts {
  type: "progress";
  phase: ProgressPhase;
  detail?: string;
  /** Steps done within the phase, for a determinate progress bar. */
  current?: number;
  total?: number;
  column?: number;
  active?: boolean;
  /** The load this progress belongs to; absent for non-load phases. */
  requestId?: number;
}

export type LoadRequest = {
  type: "load";
  requestId: number;
  name: string;
  delimiter: Delimiter | "auto";
  hasHeaders: boolean;
  text?: string;
  buffer?: ArrayBuffer;
  table?: { rows: string[][]; hasHeaders: boolean };
  /** Several files concatenated with an `_input_filename` column. */
  files?: { name: string; text?: string; buffer?: ArrayBuffer }[];
  /** Parse only the first N rows: the safe path offered for giant files. */
  maxRows?: number;
  /** Open the table first and compute heavy dataset metrics in a second request. */
  deferStats?: boolean;
  /** User-chosen header layout replacing automatic detection. */
  headerLayout?: HeaderLayout;
  /** Conventions from Settings the parsers need; null for "not set". */
  conventions?: { dateOrder: "dmy" | "mdy" | null; numberFormat?: string };
  /** Stack this file's rows under the loaded data as it is now, columns lined up by name, with `_input_filename`. */
  append?: boolean;
};

/** Stops the in-flight load at its next cancellation checkpoint. */
export type CancelLoadRequest = { type: "cancelLoad" };

export type SetFilterRequest = {
  type: "setFilter";
  requestId: number;
  column: number;
  filter: ColumnFilter | null;
  preview?: boolean;
};

export type SetFiltersRequest = {
  type: "setFilters";
  requestId: number;
  filters: { column: number; filter: ColumnFilter | null }[];
  preview?: boolean;
};

export type ClearFiltersRequest = { type: "clearFilters"; requestId: number };

export type FinalizeStatsRequest = { type: "finalizeStats"; requestId: number };

export interface DatasetStatsMessage {
  type: "datasetStats";
  requestId: number;
  stats: DatasetStats;
  columns: ColumnMeta[];
  count: number;
  queryMs: number;
  facets: Record<number, number[]>;
  histograms: Record<number, number[]>;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
}

export type SpecialKind =
  | "duplicates"
  | "nulls"
  | "blanks"
  | "junkText"
  | "valueAnomalies"
  | "lengthAnomalies"
  | "groupAnomalies"
  | "outliers"
  | "pattern"
  | "dateDayFirst"
  | "dateMonthFirst"
  | "mojibake"
  | "keyDuplicates"
  | "pairCheck"
  | "affectedRows"
  | "castFailures";

export type SetSpecialRequest = {
  type: "setSpecial";
  requestId: number;
  kind: SpecialKind;
  active: boolean;
  /** When set (and kind is not duplicates), scope the special to one column. */
  column?: number;
};

export type DropRowsRequest = {
  type: "dropRows";
  requestId: number;
  /** Positions in the current result order to remove from the working set. */
  positions: number[];
  /** Dataset row ids to remove, for callers that know the row rather than its position. */
  rowIds?: number[];
};

export type ClearExcludedRowsRequest = { type: "clearExcludedRows"; requestId: number };

export type ShuffleRequest = { type: "shuffle"; requestId: number; limit?: number };

/** Keep only the first or last N rows of the current order, like pandas head() and tail(). */
export interface RowLimit {
  from: "head" | "tail";
  n: number;
}

export type SortRequest = {
  type: "sort";
  requestId: number;
  column: number;
  dir: 1 | -1;
  /** Reverse the resulting order (file order or the sort); omitted keeps the current setting. */
  reversed?: boolean;
  /** First / last N rows (null for all); omitted keeps the current setting. */
  rowLimit?: RowLimit | null;
};

/** Dataset row indexes (0-based) of the rows at positions [start, end) in the current order. */
export type GetRowIdsRequest = { type: "getRowIds"; requestId: number; start: number; end: number };
export interface RowIdsMessage { type: "rowIds"; requestId: number; start: number; ids: Uint32Array }

/** Where a dataset row (0-based) sits in the current order; -1 when filters hide it. */
export type FindRowRequest = { type: "findRow"; requestId: number; row: number };

/** How many values of each column fall below `min` or above `max` (null: no limit that side), over every row. */
export type CountOutsideRequest = {
  type: "countOutside";
  requestId: number;
  limits: { column: number; min: number | null; max: number | null }[];
};
export interface CountOutsideMessage {
  type: "countOutside";
  requestId: number;
  counts: { column: number; below: number; above: number }[];
}

/** Each column's values in equal bins over its whole range (extremes included), for the limits list. */
export type LimitBinsRequest = { type: "limitBins"; requestId: number; columns: number[]; bins: number };
export interface LimitBinsMessage {
  type: "limitBins";
  requestId: number;
  columns: { column: number; min: number; max: number; counts: number[] }[];
}
export interface RowPositionMessage { type: "rowPosition"; requestId: number; position: number; exists: boolean }

/** A new column's formula, checked and evaluated without changing the data. */
export type PreviewFormulaRequest = { type: "previewFormula"; requestId: number; formula: string };
export interface FormulaPreviewMessage {
  type: "formulaPreview";
  requestId: number;
  ok: boolean;
  /** When not ok: what is wrong, and where in the formula (character offsets). */
  error?: string;
  at?: number;
  end?: number;
  /** The new column's type, e.g. "number". */
  columnType?: string;
  /** The first rows of the current order: the new value and the columns the formula reads. */
  rows?: { value: string; inputs: string[] }[];
  inputs?: string[];
  /** Over the rows checked: errors by reason, blanks, and how many rows were checked. */
  errors?: [string, number][];
  errorRows?: number;
  blanks?: number;
  checked?: number;
  total?: number;
  ms: number;
}

/** Formulas that give these results on these rows (positions in the current order). */
export type SuggestFormulasRequest = { type: "suggestFormulas"; requestId: number; examples: { position: number; output: string }[] };
export interface FormulaSuggestionsMessage { type: "formulaSuggestions"; requestId: number; formulas: string[]; ms: number }

/** How the current rows are ordered. */
export type GetOrderRequest = { type: "getOrder"; requestId: number };
export interface OrderMessage {
  type: "order";
  requestId: number;
  /** Sorted column, or -1 for file order. */
  column: number;
  dir: 1 | -1;
  reversed: boolean;
  shuffled: boolean;
  rowLimit: RowLimit | null;
  /** Shown rows whose sorted-by cell is empty (blank or junk text): they sit at the end. 0 when not sorted. */
  emptyAtEnd: number;
}

export type GetRowsRequest = {
  type: "getRows";
  requestId: number;
  start: number;
  end: number;
};

export type SetTypeRequest = {
  type: "setType";
  requestId: number;
  column: number;
  columnType: ColumnType;
};

export type SetNumberLocaleRequest = {
  type: "setNumberLocale";
  requestId: number;
  column: number;
  locale: NumberLocale;
};

export type GetStatsRequest = { type: "getStats"; requestId: number };

/** A seaborn-style line: y summarised at each x, with an interval band and one line per hue. */
export type GetRelLineRequest = {
  type: "getRelLine";
  requestId: number;
  xColumn: number;
  /** -1 counts rows. */
  yColumn: number;
  /** -1 for one line. */
  hueColumn: number;
  stat: RelLineStat;
  band: RelLineBand;
  maxHues: number;
  chartFilter?: { column: number; code: number };
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface RelLineMessage extends RelLineResult {
  type: "relLine";
  requestId: number;
  ms: number;
}

export type GetChartBinsRequest = {
  type: "getChartBins";
  requestId: number;
  column: number;
  options: ChartBinOptions;
  chartExclude?: ChartExclusion[];
  /** Only rows with this category (one small-multiple panel). */
  chartFilter?: { column: number; code: number };
};

export interface ChartBinsMessage extends ChartBins {
  type: "chartBins";
  requestId: number;
  column: number;
  /** Sampled column median, drawn as an annotation (null when undefined). */
  median: number | null;
}

export type GetGroupedBinsRequest = {
  type: "getGroupedBins";
  requestId: number;
  column: number;
  groupColumn: number;
  options: ChartBinOptions;
  topN: number;
  chartExclude?: ChartExclusion[];
  chartFilter?: { column: number; code: number };
};

export interface GroupedBinsMessage {
  type: "groupedBins";
  requestId: number;
  column: number;
  groupColumn: number;
  /** Aligned with codes, groups and totals. */
  labels: string[];
  /** Category code per series; -1 marks the Other bucket. */
  codes: number[];
  /** Bin counts per series (length = bins). */
  groups: number[][];
  totals: number[];
  /** Index of the Other series, or -1. */
  otherIndex: number;
  bins: number;
  overflow: number;
  above: number;
  below: number;
  total: number;
  /** Worker compute time for this payload. */
  ms: number;
}

export type GetMissingnessRequest = {
  type: "getMissingness";
  requestId: number;
  /** Maximum row buckets for the missingness map (capped at 1024). */
  buckets: number;
};

export interface MissingnessMessage {
  type: "missingness";
  requestId: number;
  /** Row buckets actually used (top bucket = first rows). */
  buckets: number;
  columns: number;
  /** Row-major missing-cell counts per bucket × column (exact). */
  cells: Uint16Array;
  totalRows: number;
  columnNames: string[];
  /** Worker compute time for this payload. */
  ms: number;
}

export type GetChartSeriesRequest = {
  type: "getChartSeries";
  requestId: number;
  xColumn: number;
  yColumn: number;
  /** -1 (or omitted) draws every point in the chart colour. */
  colorColumn?: number;
  /**
   * Maps: a text colour column keeps its this-many most common values, the rest become "Other" (foldCategories), and any
   * text column can colour, not only a category. Unset keeps every category code, as the scatter has.
   */
  colorTop?: number;
  /** Maps: a text column drawn as marker shapes, folded to the shapes there are (MAP_SHAPES). -1 or omitted: one shape. */
  shapeColumn?: number;
  sizeColumn?: number;
  /** A category column to split the points into panels (small multiples); -1 or omitted for one plot. */
  facetColumn?: number;
  mode: SeriesMode;
  /** Map cards: one dot per distinct place, valued by the row count or this aggregate of the size column. */
  places?: { agg: "count" | "sum" | "mean" | "min" | "max"; colorAgg?: "sum" | "mean" | "min" | "max"; labelColumn?: number };
  limit?: number;
  /** false keeps the full data range; the map card sets this. */
  clip?: boolean;
  /** Chart-scoped category filter, applied to the request rows. */
  chartFilter?: { column: number; code: number };
  /** Chart-scoped exclusions applied after the filter above. */
  chartExclude?: ChartExclusion[];
  /** false ignores the table's active filters (default true). */
  respectFilters?: boolean;
};

export interface ChartSeriesMessage {
  type: "chartSeries";
  requestId: number;
  xColumn: number;
  yColumn: number;
  colorColumn: number;
  sizeColumn: number;
  colorLabels: string[] | null;
  /** The values `result.shapeCodes` index (the last is "Other" when the column had more values than shapes). */
  shapeLabels?: string[];
  /** One dot per place: what each is called, from the label column asked for. */
  placeLabels?: string[];
  /** The panel names when the points are split by a column; `result.facetCodes` indexes them. */
  facetLabels?: string[];
  /** Worker compute time for this payload. */
  ms: number;
  /** Pearson r of the two plotted columns over the filtered pairs (NaN if undefined). */
  correlation: number;
  result: SeriesResult;
}

/** One mark of a chart, as the slice of its column it stands for (null: not a slice). */
export type SliceRegion =
  | { kind: "values"; code: number }
  | { kind: "range"; min: number | null; max: number | null }
  | null;

/**
 * For linked highlight across columns: per mark of another chart, how much of
 * that mark comes from the hovered slice (rows, or an aggregate of a measure).
 */
export type GetSliceBreakdownRequest = {
  type: "getSliceBreakdown";
  requestId: number;
  /** Rows must match every entry (the hovered slice). */
  slice: ChartExclusion[];
  /** The column the chart's marks are drawn over, and what each mark stands for. */
  column: number;
  regions: SliceRegion[];
  measure?: { column: number; agg: "count" | "sum" | "mean" | "min" | "max" };
  chartFilter?: { column: number; code: number };
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface SliceBreakdownMessage {
  type: "sliceBreakdown";
  requestId: number;
  /** One value per region; NaN where the slice has no rows in that mark. */
  values: Float64Array;
  ms: number;
}

export type GetBoxStatsRequest = {
  type: "getBoxStats";
  requestId: number;
  valueColumn: number;
  categoryColumn: number;
  topN: number;
  groupOther: boolean;
  chartFilter?: { column: number; code: number };
  /** Chart-scoped exclusions applied after the filter above. */
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface BoxStatsMessage {
  type: "boxStats";
  requestId: number;
  valueColumn: number;
  categoryColumn: number;
  ms: number;
  result: BoxStatsResult;
}

export type GetCrosstabRequest = {
  type: "getCrosstab";
  requestId: number;
  xColumn: number;
  yColumn: number;
  topX: number;
  topY: number;
  groupOther: boolean;
  chartFilter?: { column: number; code: number };
  /** Chart-scoped exclusions applied after the filter above. */
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface CrosstabMessage {
  type: "crosstab";
  requestId: number;
  xColumn: number;
  yColumn: number;
  ms: number;
  result: CrossTabResult;
}

export type GetCorrelationRequest = {
  type: "getCorrelation";
  requestId: number;
  columns: number[];
  /** Also the split-half matrices and "same number" pairs (the Relationships page's correlation map). */
  checks?: boolean;
  chartFilter?: { column: number; code: number };
  /** Chart-scoped exclusions applied after the filter above. */
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface CorrelationMessage {
  type: "correlation";
  requestId: number;
  /** Dataset column indexes, aligned with the matrix rows/columns. */
  columns: number[];
  labels: string[];
  ms: number;
  result: CorrelationResult;
  /** With checks: the matrices on the even and the odd rows, and the pairs that are one number in two units. */
  checks?: CorrelationChecks;
}

export type ExportScope = "all" | "filtered";

export type StartExportRequest = {
  type: "startExport";
  requestId: number;
  /** "all" = every row after steps, ignoring filters (default "filtered"). */
  scope?: ExportScope;
};

export interface ExportOptions {
  /** Replace null/heuristic-missing cells with an empty string (default true). */
  nullAsBlank?: boolean;
  /** Prefix formula-like cells with ' so spreadsheets import them as text. */
  escapeFormulas?: boolean;
  /** Columns to mask or leave out of the file (possibly-sensitive columns). */
  columnHandling?: { column: number; mode: "mask" | "exclude" }[];
}

/** Value lists for charting non-category columns as groups; computed on demand. */
export type GetChartGroupsRequest = {
  type: "getChartGroups";
  requestId: number;
  columns: number[];
};

export type GetCsvRequest = {
  type: "getCsv";
  requestId: number;
  start: number;
  end: number;
  options?: ExportOptions;
};

/** A typed .xlsx workbook of rows start..end of the export started by startExport. */
export type GetXlsxRequest = {
  type: "getXlsx";
  requestId: number;
  start: number;
  end: number;
  /** Sheet name base (the dataset name). */
  title: string;
  options?: ExportOptions;
};

export type RenameHeadersRequest = {
  type: "renameHeaders";
  requestId: number;
  headers: string[];
};

export interface CleanUpdate {
  column: number;
  ops: CleanOp[];
}

export type CleanColumnsRequest = {
  type: "cleanColumns";
  requestId: number;
  updates: CleanUpdate[];
};

export type TransformRequest = {
  type: "transform";
  requestId: number;
  ops: TransformOp[];
};

export type GetExcludedRowsRequest = { type: "getExcludedRows"; requestId: number };

export interface ExcludedRowsMessage {
  type: "excludedRows";
  requestId: number;
  /** Dataset row ids removed from the working set. */
  ids: number[];
}

export type KnnPlanRequest = {
  type: "knnPlan";
  requestId: number;
  /** The column whose empty cells would be filled. */
  target: number;
};

export type KnnEvaluateRequest = {
  type: "knnEvaluate";
  requestId: number;
  target: number;
  predictors: number[];
  /** The k the preview rows are filled with. */
  previewK: number;
};

export type PreviewTransformRequest = {
  type: "previewTransform";
  requestId: number;
  ops: TransformOp[];
  /** Also return this many sample rows of the table before the last staged step and after it. */
  samples?: number;
};

/** A few rows of a table, for showing what a step does. Rows are spread through the table, first and last included. */
export interface PreviewSample {
  columns: string[];
  rows: string[][];
  /** The 1-based position of each sampled row in its table. */
  rowNumbers: number[];
  totalRows: number;
}

export type PreviewCleanRequest = {
  type: "previewClean";
  requestId: number;
  updates: CleanUpdate[];
  /** Apply the ops to the column as it is now (after earlier cleaning), not to its loaded values. */
  fromCurrent?: boolean;
};

export type SetNullPolicyRequest = {
  type: "setNullPolicy";
  requestId: number;
  column: number;
  extra: string[];
  keep: string[];
};

export type GetAggregateRequest = {
  type: "getAggregate";
  requestId: number;
  /** The saved view definition (dimensions, measures, sort, limit). */
  view: ViewDef;
};

export type GetPivotRequest = {
  type: "getPivot";
  requestId: number;
  pivot: PivotDef;
};

export interface PivotMessage extends PivotResult {
  type: "pivot";
  requestId: number;
  pivotId: string;
}

export interface AggregateMessage {
  type: "aggregate";
  requestId: number;
  viewId: string;
  labels: string[];
  dimensions: string[][];
  dimensionNames: string[];
  dimensionIsTime: boolean[];
  dimensionTimes: Float64Array[];
  measures: Float64Array[];
  measureNames: string[];
  totals: Float64Array;
  groupCount: number;
  totalGroups: number;
  truncated: boolean;
  /** Per shown group: the period is incomplete at a data edge. */
  partials: boolean[] | null;
  /** Worker compute time for this payload. */
  ms: number;
}

export type ResolveNullsAllRequest = {
  type: "resolveNullsAll";
  requestId: number;
  extra: string[];
  keep: string[];
};

export type GetCoMissingnessRequest = {
  type: "getCoMissingness";
  requestId: number;
};

export interface CoMissingnessMessage {
  type: "coMissingness";
  requestId: number;
  /** Dataset column indexes included (capped, only columns with nulls). */
  columns: number[];
  labels: string[];
  /** Missing cells per column. */
  nullCells: number[];
  /** Row-major K×K counts of rows missing in both columns. */
  pairs: number[];
  ms: number;
}

export type GetGroupAnomaliesRequest = {
  type: "getGroupAnomalies";
  requestId: number;
};

export interface GroupAnomaliesMessage {
  type: "groupAnomalies";
  requestId: number;
  pairs: GroupAnomalyPair[];
  /** Every flagged row across the analysed pairs. */
  totalFlagged: number;
  ms: number;
}

export type OutlierMethod = "isolationForest" | "pca" | "lof";
export type OutlierMode = "quick" | "deep";

export type GetOutlierAnalysisRequest = {
  type: "getOutlierAnalysis";
  requestId: number;
  method: OutlierMethod;
  /** Numeric feature columns; two or more. */
  columns: number[];
  /** Flag the top share of scored rows (0.01 = top 1%). */
  contamination: number;
  /** Quick pass or the explicit Deep compute route. */
  mode: OutlierMode;
  trees?: number;
  sampleSize?: number;
  neighbors?: number;
  components?: number;
  /** Deterministic seed; the same input must reproduce the same flags. */
  seed?: number;
  /** Fit/score the current filtered rows (default true). */
  respectFilters?: boolean;
};

export interface OutlierContributionMessage {
  column: number;
  label: string;
  value: number;
  /** Typical raw value for this column (sample median). */
  median: number;
  /** Robust z-score of the row's value (0 = typical). */
  z: number;
  contribution: number;
}

export interface OutlierRowDetailMessage {
  row: number;
  score: number;
  contributions: OutlierContributionMessage[];
  values: string[];
}

export interface OutlierFeatureImportanceMessage {
  column: number;
  label: string;
  weight: number;
}

export interface OutlierAnalysisMessage {
  type: "outlierAnalysis";
  requestId: number;
  method: OutlierMethod;
  mode: OutlierMode;
  labels: string[];
  columns: number[];
  /** One score per analysed row; rows with missing values are excluded. */
  scores: Float32Array;
  rowIndices: Uint32Array;
  threshold: number;
  flagged: number;
  analyzed: number;
  excluded: number;
  sampled: boolean;
  totalRows: number;
  projected: boolean;
  projectionComponents: number;
  omittedFeatures: number;
  details: OutlierRowDetailMessage[];
  /** Flagged rows drawn on the landscape beyond `details`, so every red dot can be explained. */
  pointDetails: OutlierRowDetailMessage[];
  /** Isolation Forest only: how settled the flags are, measured by splitting the forest in two. */
  forestCheck?: ForestCheck;
  featureImportance: OutlierFeatureImportanceMessage[];
  /** Sampled 2-D projection for the anomaly landscape. */
  visualRows: Uint32Array;
  visualX: Float32Array;
  visualY: Float32Array;
  visualFlagged: Uint8Array;
  ms: number;
}

/** Clusters page: fit, assign every row, and describe the clusters. */
export type GetClusterAnalysisRequest = {
  type: "getClusterAnalysis";
  requestId: number;
  /** Number columns to group on; two or more. */
  columns: number[];
  /** Columns profiled on the cards and the heatmap (the grouped ones first). */
  profileColumns: number[];
  method: ClusterMethod;
  k: number;
  /** DBSCAN neighbourhood; null starts from the suggested one. */
  eps: number | null;
  minPts: number;
  seed: number;
  scaling: ClusterScaling;
  autoLog: boolean;
  /** Also score k = 2..8 and compare the three methods (slower; the page asks once per column set). */
  withKCurve: boolean;
  withCompare: boolean;
  /** Fit on the current filtered rows (default true); every row of the table is still assigned. */
  respectFilters?: boolean;
  /**
   * columns: `columns` are the candidates, and the worker picks which to group on (screen, near-copies,
   * sparse k-means weights, stability guard); the cards profile the picked ones first, up to `profileLimit`.
   * k: score k = 2..8 on the grouped columns first and fit at the best (ties go to the larger k).
   */
  auto?: { columns: boolean; k: boolean; profileLimit: number };
};

export interface ClusterAnalysisMessage extends ClusterAnalysis {
  type: "clusterAnalysis";
  requestId: number;
  columns: number[];
  profileColumns: number[];
  totalRows: number;
  ms: number;
  /** When asked to pick the columns: each candidate's verdict, with table column indexes. */
  selection: ColumnSelection | null;
  /** When asked to pick k: the k fitted. */
  autoK: number | null;
}

/** The Clusters page's real progress while it picks columns and k, then fits. */
export interface ClusterProgressMessage {
  type: "clusterProgress";
  requestId: number;
  stage: SelectStage | "k" | "fit";
  done: number;
  total: number;
}

export type GetDependenciesRequest = {
  type: "getDependencies";
  requestId: number;
  /** Analyse the current rows (default true) or the whole dataset. */
  respectFilters?: boolean;
};

export interface DependenciesMessage {
  type: "dependencies";
  requestId: number;
  /** Candidate keys and the columns they determine (98%+ functional). */
  pairs: DependencyPair[];
  ms: number;
}

/** Text findings from lookup rules: typo-like breaks to fix, other breaks, and blanks the rule can fill. */
export type GetRuleFindingsRequest = {
  type: "getRuleFindings";
  requestId: number;
  pairs: { determinant: number; dependent: number }[];
};

export interface RuleFindingsMessage {
  type: "ruleFindings";
  requestId: number;
  findings: RuleFinding[];
  ms: number;
}

/** "What drives a number?": each candidate's share of the target's variance, on all rows and on new rows. */
export type GetDriversRequest = {
  type: "getDrivers";
  requestId: number;
  target: number;
  candidates: { column: number; kind: "number" | "category" }[];
};

export interface DriversMessage {
  type: "drivers";
  requestId: number;
  result: DriversResult;
  ms: number;
}

/** A chain of nested columns (top level first), totalled down each branch, for the hierarchy tree. */
export type GetHierarchyRequest = {
  type: "getHierarchy";
  requestId: number;
  columns: number[];
  /** Size branches by the sum of this number column; rows when absent. */
  measure?: number;
};

export interface HierarchyMessage {
  type: "hierarchy";
  requestId: number;
  root: HierNode;
  ms: number;
}

export type GetRelationshipsRequest = {
  type: "getRelationships";
  requestId: number;
  /** Analyse the current rows (default true) or the whole dataset. */
  respectFilters?: boolean;
};

export interface RelationshipsMessage {
  type: "relationships";
  requestId: number;
  /** Ranked associations by effect size (Pearson, Spearman, V, η²). */
  relationships: RelationshipData[];
  ms: number;
}

/** Time Series page: one series from the current rows, run through the engine. */
export type GetTimeSeriesRequest = {
  type: "getTimeSeries";
  requestId: number;
  dateColumn: number;
  /** A category column whose values split the series; -1 for none. With a view, a dimension index. */
  groupColumn: number;
  /** Read this Pivot View's periods instead of the table's rows (dateColumn is then ignored). */
  view?: ViewDef;
  /** Analyse the current rows (default true) or the whole dataset. */
  respectFilters?: boolean;
  /** null opens the series with the table's own defaults. */
  config: TsConfig | null;
  /** The day weeks start on (0 Monday, 5 Saturday, 6 Sunday) from Settings; unset leaves it to the data, then Monday. */
  weekStart?: number;
  mode: TsMode;
  /** Also send every model's backtest forecasts (for the backtest export). */
  backtest?: boolean;
  /** Also send the Trend flexibility validation curve. */
  flexCurve?: boolean;
  /** Also run the Deep check for this model. */
  deep?: ModelKey;
};

/** Time Series page: example rows behind a line made of several series, for the notice's "See the rows" window. */
export type GetTimeSeriesExampleRequest = {
  type: "getTimeSeriesExample";
  requestId: number;
  /** The series' group (-1 for all rows), as in the config. */
  group: number;
  limit: number;
  /** The column that tells the series apart (the notice's key or suggestion), shown second; -1 for none. */
  keyColumn: number;
  /** The measure's column name, shown third. */
  measure?: string;
  /** The column the series is narrowed on (when `group` picks one of its values), shown after the date and marked. */
  filterColumn?: number;
};

export interface TimeSeriesExampleMessage {
  type: "timeSeriesExample";
  requestId: number;
  /** Every column's name; the date column, the series column (when one tells them apart) and the measure come first. */
  columns: string[];
  rows: string[][];
  /** Positions in `columns` of the date, of the column that tells the series apart (-1 when none) and of the measure (-1). */
  date: number;
  key: number;
  measure: number;
  /** Position in `columns` of the column the series is narrowed on (-1 when it is not). */
  filter: number;
  /** Rows behind the line in all, and distinct moments among the examples. */
  total: number;
  moments: number;
}

export interface TimeSeriesMessage {
  type: "timeSeries";
  requestId: number;
  /** null when the date column has too few readable dates. */
  snapshot: TsSnapshot | null;
  /** How the rows behind the series sit in time: repeats per moment, the column behind them, spacing. */
  shape?: SeriesShape;
  error?: string;
  ms: number;
}

export type GetColumnNetworkRequest = {
  type: "getColumnNetwork";
  requestId: number;
  /** Analyse the current rows (default true) or the whole dataset. */
  respectFilters?: boolean;
};

export interface ColumnNetworkMessage extends ColumnNetworkResult {
  type: "columnNetwork";
  requestId: number;
  ms: number;
}

/** A spread of a column's non-empty values, e.g. to show which date formats fit. */
/** How a date column was read: the file's text beside the date it became. */
export type GetDateAuditRequest = {
  type: "getDateAudit";
  requestId: number;
  column: number;
  limit: number;
};

export interface DateAuditMessage extends DateAuditResult {
  type: "dateAudit";
  requestId: number;
  columnType: ColumnType;
  dateOrder: DateOrder;
  /** The column has been cleaned or converted since loading: the text is the file's, the dates are now. */
  cleaned: boolean;
}

export type GetColumnSampleRequest = {
  type: "getColumnSample";
  requestId: number;
  column: number;
  limit: number;
};

export interface ColumnSampleMessage {
  type: "columnSample";
  requestId: number;
  values: string[];
}

/** The column's distinct values that best fit what was typed, with their row counts. */
export type GetValueSuggestionsRequest = {
  type: "getValueSuggestions";
  requestId: number;
  column: number;
  query: string;
  limit: number;
};

export interface ValueSuggestionsMessage {
  type: "valueSuggestions";
  requestId: number;
  column: number;
  query: string;
  values: { label: string; count: number }[];
  /** More distinct values than were scanned (the very largest columns). */
  truncated: boolean;
}

export type GetTextProfileRequest = {
  type: "getTextProfile";
  requestId: number;
  column: number;
  /** Maximum ranked terms returned (default 30). */
  limit?: number;
  /** Set false for shape/sensitive scans that do not need term frequencies. */
  terms?: boolean;
};

export interface TextProfileMessage {
  type: "textProfile";
  requestId: number;
  column: number;
  label: string;
  profile: TextProfile;
  ms: number;
}

/**
 * Profiles text-like columns for possibly-sensitive content in one cancellable
 * pass. Results stream back one column at a time (`sensitiveColumn`), then a
 * single `sensitiveDone` answers the request.
 */
export type ScanSensitiveRequest = {
  type: "scanSensitive";
  requestId: number;
  /** Columns to scan; omitted means every string, category and identifier column. */
  columns?: number[];
  /** Scan every value instead of a bounded sample (the "Scan all values" action). */
  exact?: boolean;
};

/** Stops a running scan at its next column boundary. Fire-and-forget. */
/** Counts the distinct rows failing a deterministic check and arms the "affectedRows" filter. */
export type GetRowsAffectedRequest = {
  type: "getRowsAffected";
  requestId: number;
  /** Check ids the analyst reviewed and set aside; their rows stop counting. */
  setAside?: string[];
};

/** Builds exceptions.csv: one row per failing cell. */
export type GetExceptionsRequest = {
  type: "getExceptions";
  requestId: number;
  maskColumns: number[];
  includeRaw: boolean;
  optional: number[];
  /** One check id, or null for every check. */
  checkId: string | null;
};

export interface ExceptionsMessage {
  type: "exceptions";
  requestId: number;
  csv: string;
  count: number;
  ms: number;
}

export interface RowsAffectedMessage {
  type: "rowsAffected";
  requestId: number;
  count: number;
  /** Rows failing something other than a placeholder; caps the score band. */
  defects: number;
  total: number;
  ms: number;
}

export type CancelScanRequest = { type: "cancelScan"; scanId: number };

export interface SensitiveColumnMessage {
  type: "sensitiveColumn";
  requestId: number;
  input: ColumnSensitivityInput;
  /** True when every value was scanned; false when a bounded sample was. */
  exact: boolean;
  ms: number;
}

export interface SensitiveDoneMessage {
  type: "sensitiveDone";
  requestId: number;
  columnsScanned: number;
  cancelled: boolean;
  ms: number;
}

export type GetSimilarClustersRequest = {
  type: "getSimilarClusters";
  requestId: number;
};

export interface SimilarClustersMessage {
  type: "similarClusters";
  requestId: number;
  /** Near-duplicate value clusters per column (capped, approximate). */
  entries: SimilarClusterEntry[];
  ms: number;
}

export type GetGridCountsRequest = {
  type: "getGridCounts";
  requestId: number;
  xColumn: number;
  yColumn: number;
  /** Grid resolution per axis (4–120, default 40). */
  bins?: number;
  /** Optional per-cell measure driving the bubble sizes. */
  measure?: { column: number; agg: "sum" | "mean" | "min" | "max" };
  /** Optional category column splitting the bubbles into one set per group. */
  groupColumn?: number;
  chartFilter?: { column: number; code: number };
  /** Chart-scoped exclusions applied after the filter above. */
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface GridCountsMessage {
  type: "gridCounts";
  requestId: number;
  /** Row counts per cell of the x/y grid (bubble chart). */
  result: GridCountsResult;
  ms: number;
}

/** The boundaries to match rows against, or none. */
export type SetRegionsRequest = {
  type: "setRegions";
  requestId: number;
  features: GeoFeature[] | null;
  bounds: GeoDataset["bounds"];
};

/** A boundary file, as the page needs it. */
export interface RegionsLoadedMessage {
  fileName: string;
  shapes: RegionShape[];
  tolerances: number[];
  bounds: GeoDataset["bounds"];
  crs: GeoDataset["crs"];
  layers: GeoDataset["layers"];
  layer: string;
  labelProperty: string | null;
  points: number;
  ms: number;
  /** Set when the file could not be placed on the Earth without being told what its numbers are. */
  crsNeeded?: string;
  /** With it: the systems that would fit, what the file said, and what its numbers run over. */
  crsGuesses?: { code: number; name: string }[];
  crsStated?: string | null;
  rawRange?: { xMin: number; xMax: number; yMin: number; yMax: number } | null;
}

export type SuggestRegionJoinRequest = { type: "suggestRegionJoin"; requestId: number };

export interface JoinSuggestionsMessage {
  type: "regionJoinSuggestions";
  requestId: number;
  suggestions: JoinSuggestion[];
}

export interface RegionValuesRequestInput {
  mode: "name" | "location";
  property: string;
  column: number;
  xColumn: number;
  yColumn: number;
  /** -1 counts rows. */
  measure: number;
  agg: RegionAgg;
  timeColumn?: number;
  grain?: TimeGrain;
  /** A table column to label regions from. */
  labelColumn?: number;
  chartFilter?: { column: number; code: number };
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
}

export type GetRegionValuesRequest = RegionValuesRequestInput & { type: "getRegionValues"; requestId: number };

export interface RegionValuesMessage extends RegionValues {
  type: "regionValues";
  requestId: number;
  ms: number;
}

/** Error bars for the first measure of a chart's aggregate; progress streams back while resampling. */
export type GetErrorBarsRequest = {
  type: "getErrorBars";
  requestId: number;
  view: ViewDef;
  kind: IntervalKind;
};

/** Isolation Forest's real progress: trees built, then rows scored. */
export interface OutlierProgressMessage {
  type: "outlierProgress";
  requestId: number;
  stage: "trees" | "rows";
  done: number;
  total: number;
}

export interface ErrorBarsProgressMessage extends BootstrapProgress {
  type: "errorBarsProgress";
  requestId: number;
}

export interface ErrorBarsMessage {
  type: "errorBars";
  requestId: number;
  cancelled: boolean;
  /** Each group's labels, one per dimension, joined with errorBarKey. */
  keys: string[];
  labels: string[][];
  n: Uint32Array;
  center: Float64Array;
  low: Float64Array;
  high: Float64Array;
  /** Spread of the resampled statistic; null when no resampling was done. */
  bootSe: Float64Array | null;
  resamples: number;
  seed: number;
  ms: number;
}

export type AnimationChart = "bar" | "bubble" | "histogram" | "places";

export type GetAnimationRequest = {
  type: "getAnimation";
  requestId: number;
  /** The column the frames step through: a date column (by `grain` as a time grain) or a number column (each value or equal steps). */
  timeColumn: number;
  grain: FrameStep;
  chart: AnimationChart;
  /** bar/histogram: the value column; bubble: the x column. */
  column: number;
  /** bubble: the y column (ignored for bar). */
  yColumn: number;
  /** bubble grid resolution (default 40). */
  bins?: number;
  /** bar: categories kept before Other (default 8). */
  topN?: number;
  /** Optional per-cell measure driving the bubble sizes. */
  measure?: { column: number; agg: "sum" | "mean" | "min" | "max" };
  /** bubble: optional category column splitting the bubbles into sets. */
  groupColumn?: number;
  /** places: the column that names each place. */
  labelColumn?: number;
  /** places: what colours the dots, per place and frame. */
  colorMeasure?: { column: number; agg: "sum" | "mean" | "min" | "max" };
  /** places: a text column that colours the dots by its most common values plus Other, folded as the still map folds it. */
  colorCategory?: { column: number; top: number };
  /** places: a text column that gives each dot a shape, folded as the still map folds it. */
  shapeColumn?: number;
  chartFilter?: { column: number; code: number };
  /** Chart-scoped exclusions applied after the filter above. */
  chartExclude?: ChartExclusion[];
  respectFilters?: boolean;
};

export interface AnimationMessage {
  type: "animation";
  requestId: number;
  /** Frames plus the per-kind series (bars or bubble grids). */
  result: AnimationResult;
  ms: number;
}

export type GetDistributionChangesRequest = {
  type: "getDistributionChanges";
  requestId: number;
};

/** Counts repeats on a column subset without touching the table filter. */
export type CountKeyDuplicatesRequest = {
  type: "countKeyDuplicates";
  requestId: number;
  columns: number[];
  /** The columns are a whole row minus its id: blank matches blank instead of skipping the row. */
  blanksMatch?: boolean;
  /** Also return up to this many example groups with their rows' cells. */
  samples?: number;
};

export interface KeyDuplicateCountMessage {
  type: "keyDuplicateCount";
  requestId: number;
  duplicateRows: number;
  duplicateGroups: number;
  counted: number;
  /** With `samples`: example groups, each its row numbers (0-based, file order) and every cell of those rows. */
  groups?: { rows: number[]; cells: string[][] }[];
}

export type CheckKeyDuplicatesRequest = {
  type: "checkKeyDuplicates";
  requestId: number;
  columns: number[];
  /** As on CountKeyDuplicatesRequest. */
  blanksMatch?: boolean;
};

/** Counts pair failures without touching the table filter (for suggested checks). */
export type CountPairRequest = {
  type: "countPair";
  requestId: number;
  columnA: number;
  columnB: number;
  operator: PairOperator;
};

export interface PairCountMessage {
  type: "pairCount";
  requestId: number;
  violations: number;
  compared: number;
}

/** Runs saved rules over the loaded columns (pure; leaves the table filter alone). */
export type EvaluateRulesRequest = { type: "evaluateRules"; requestId: number; rules: Rule[] };

export interface RulesEvaluatedMessage {
  type: "rulesEvaluated";
  requestId: number;
  results: RuleResult[];
  ms: number;
}

export type CheckPairRequest = {
  type: "checkPair";
  requestId: number;
  columnA: number;
  columnB: number;
  operator: PairOperator;
  tolerance?: number;
};

export interface PairCheckMessage {
  type: "pairCheck";
  requestId: number;
  columnA: number;
  columnB: number;
  operator: PairOperator;
  /** Rows where both values are present and the comparison fails. */
  violations: number;
  /** Rows where both values are present (null on either side is N.A.). */
  compared: number;
  count: number;
  queryMs: number;
  facets: Record<number, number[]>;
  histograms: Record<number, number[]>;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
}

export interface KeyDuplicatesMessage {
  type: "keyDuplicates";
  requestId: number;
  columns: number[];
  /** Rows beyond the first copy of each duplicated key combination. */
  duplicateRows: number;
  duplicateGroups: number;
  /** Rows whose key is fully populated (null key parts are skipped as N.A.). */
  counted: number;
  count: number;
  queryMs: number;
  facets: Record<number, number[]>;
  histograms: Record<number, number[]>;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
}

export interface DistributionChangesMessage {
  type: "distributionChanges";
  requestId: number;
  /** PSI (numeric) or Cramér's V (category) between row halves. */
  changes: DistributionChange[];
  ms: number;
}

/** One side's columns, as compare mode's setup lists them. */
export interface CompareColumnInfo {
  name: string;
  type: ColumnType;
}

export interface CompareSideInfo {
  name: string;
  rowCount: number;
  columns: CompareColumnInfo[];
}

/** Reads B for compare mode; A is the data already loaded, which stays as it is. */
export interface CompareLoadRequest {
  type: "compareLoad";
  requestId: number;
  name: string;
  buffer?: ArrayBuffer;
  text?: string;
  delimiter: Delimiter | "auto";
  hasHeaders: boolean;
  /** The layout the person settled on when B's automatic read needed checking. */
  headerLayout?: HeaderLayout;
}

/** Join two tables: reads the look-up table beside the loaded one, and suggests the key pair. */
export interface JoinLoadRequest {
  type: "joinLoad";
  requestId: number;
  name: string;
  buffer: ArrayBuffer;
  /** The file the person chose, when `name` is a converted worksheet (for the Recipe and the exported script). */
  source?: string;
  /** The worksheet, when the look-up came from a workbook. */
  sheet?: string;
  delimiter: Delimiter | "auto";
  hasHeaders: boolean;
}

export interface JoinTableInfo {
  name: string;
  rows: number;
  columns: { name: string; type: string; distinct: number; filled: number }[];
}

export interface JoinTablesMessage {
  type: "joinTables";
  requestId: number;
  main: JoinTableInfo;
  lookup: JoinTableInfo;
  suggestions: JoinKeySuggestion[];
}

/** What a key pair would match at every setting. */
export interface JoinProfileRequest {
  type: "joinProfile";
  requestId: number;
  mainKey: number;
  lookupKey: number;
}

export interface JoinProfileMessage {
  type: "joinProfile";
  requestId: number;
  profile: JoinProfile;
  ms: number;
}

/** The step for the join as set up: applied by the page like any other transform. */
export interface JoinBuildRequest {
  type: "joinBuild";
  requestId: number;
  mainKey: number;
  lookupKey: number;
  columns: number[];
  settings: JoinMatchSettings;
  keepUnmatched: boolean;
}

export interface JoinBuildMessage {
  type: "joinBuild";
  requestId: number;
  op: LookupOp;
}

/** Forgets the look-up table. */
export interface JoinClearRequest {
  type: "joinClear";
  requestId: number;
}

/** A rule's master list: the columns of the file read by joinLoad, each with the share of the rule column it holds. */
export interface ListColumnsRequest {
  type: "listColumns";
  requestId: number;
  column: string;
}

export interface ListColumnsMessage {
  type: "listColumns";
  requestId: number;
  source: string;
  sheet?: string;
  rows: number;
  columns: { name: string; distinct: number; blank: number; share: number }[];
  /** The column picked for you. */
  best: number;
}

export interface ListValuesRequest {
  type: "listValues";
  requestId: number;
  column: number;
}

export interface ListValuesMessage {
  type: "listValues";
  requestId: number;
  values: string[];
  blanks: number;
  trimmed: number;
  repeats: number;
}

/** Every value failing a list rule, with its closest listed value at each setting. */
export interface ListFixRequest {
  type: "listFix";
  requestId: number;
  column: string;
  values: string[];
}

export interface ListFixMessage {
  type: "listFix";
  requestId: number;
  profile: ListFixProfile;
  ms: number;
}

/** Pairs the columns (with any made by hand) and suggests key columns. */
export interface CompareSetupRequest {
  type: "compareSetup";
  requestId: number;
  manual: { a: number; b: number }[];
  ignore?: { a: number[]; b: number[] };
  rules: CompareRules;
  /** False once the person has undone an automatic pairing: columns that look renamed are then only suggested. */
  autoPair?: boolean;
}

export interface CompareSetupMessage {
  type: "compareSetup";
  requestId: number;
  a: CompareSideInfo;
  b: CompareSideInfo;
  pairing: ColumnPairing;
  keys: KeySuggestion[];
  /** Every paired column judged as a key, for choosing one by hand. */
  keyStats?: KeyColumnStat[];
  /** Columns only one side has that look like the same column under two names. */
  pairSuggestions?: PairSuggestion[];
  /** The one such pair that was paired automatically (it is in `pairing` as a hand-made pair), or null. */
  autoPaired?: PairSuggestion | null;
  ms: number;
}

/** Matches the rows: on these column pairs (indexes into the pairing), or on whole rows when null. */
export interface CompareRunRequest {
  type: "compareRun";
  requestId: number;
  manual: { a: number; b: number }[];
  ignore?: { a: number[]; b: number[] };
  keyPairs: number[] | null;
  /** Match row n of A with row n of B (the files share a shape and only values change); keyPairs is then ignored. */
  byPosition?: boolean;
  /** Pair rows the exact key missed by similar key text: how close (0.70-0.97) and the pairs the person rejected as `aRow:bRow`. */
  fuzzy?: { threshold: number; rejected: string[] } | null;
  rules: CompareRules;
}

export interface CompareResultMessage {
  type: "compareResult";
  requestId: number;
  report: CompareReport;
  ms: number;
}

/** Rows [start, end) of the last match under a filter, for the side-by-side view. */
export interface CompareRowsRequest {
  type: "compareRows";
  requestId: number;
  filter: RowFilter;
  start: number;
  end: number;
}

export interface CompareRowsMessage {
  type: "compareRows";
  requestId: number;
  window: RowWindow;
}

/** A window of the matched rows' differences (B − A, % change, …) over the number columns both sides have. */
export interface CompareDiffsRequest {
  type: "compareDiffs";
  requestId: number;
  op: DiffOp;
  start: number;
  end: number;
  /** Only rows where something changed (on by default). */
  changedOnly?: boolean;
  /** Which column's difference orders the rows (an index into the pairing; null: the column with the most changes) and which way. */
  sort?: { pair: number | null; dir: "desc" | "asc" };
}

export interface CompareDiffsMessage {
  type: "compareDiffs";
  requestId: number;
  columns: DiffColumn[];
  summary: DiffSummary[];
  /** What names each row: the key columns, or "Row". */
  labelName: string;
  start: number;
  total: number;
  labels: string[];
  values: Float64Array;
  /** Matched rows, and how many of them changed. */
  matchedTotal?: number;
  changedTotal?: number;
  /** The column the rows are ordered by (an index into the pairing) and the direction, as chosen or defaulted. */
  sortPair?: number | null;
  sortDir?: "desc" | "asc";
}

/** The next or previous difference after `from` in the filtered rows (-1 when none). */
export interface CompareFindRequest {
  type: "compareFind";
  requestId: number;
  filter: RowFilter;
  from: number;
  dir: 1 | -1;
}

export interface CompareFoundMessage {
  type: "compareFound";
  requestId: number;
  index: number;
}

/** What shifted between A and B, column by column (computed once per comparison). */
export interface CompareShiftRequest {
  type: "compareShift";
  requestId: number;
}

export interface CompareShiftMessage {
  type: "compareShift";
  requestId: number;
  shift: ShiftReport;
  ms: number;
}

/** A measure per group on each side: `group` and `measure` are indexes into the pairing. */
export interface CompareGroupsRequest {
  type: "compareGroups";
  requestId: number;
  group: number;
  measure: number | null;
  agg: GroupMeasure;
}

export interface CompareGroupsMessage {
  type: "compareGroups";
  requestId: number;
  groups: GroupShift;
}

/** The differences as tables to save: changed cells, rows only in A, rows only in B. */
export interface CompareExportRequest {
  type: "compareExport";
  requestId: number;
}

export interface CompareExportMessage {
  type: "compareExport";
  requestId: number;
  tables: ChangeTables;
}

/** The formatted Excel report: Summary, Differences, Changed cells, Only in A, Only in B, Columns and Big Picture, built in the worker. */
export interface CompareReportXlsxRequest {
  type: "compareReportXlsx";
  requestId: number;
  meta: ReportMeta;
}

export interface CompareReportXlsxMessage {
  type: "compareReportXlsx";
  requestId: number;
  bytes: ArrayBuffer;
  /** Rows that differ (and how many the Differences sheet holds), and changed cells (and how many are listed). */
  differences: { total: number; written: number };
  changes: { total: number; written: number };
}

/** The single-table data-quality report as a formatted workbook, built in the worker (failing cells sampled there). */
export interface QualityReportXlsxRequest {
  type: "qualityReportXlsx";
  requestId: number;
  input: QualityWorkbookInput;
  maskColumns: number[];
  includeRaw: boolean;
  optional: number[];
}

export interface QualityReportXlsxMessage {
  type: "qualityReportXlsx";
  requestId: number;
  bytes: ArrayBuffer;
  /** Failing cells found, and how many the Exceptions sheet lists. */
  exceptions: { total: number; written: number };
  ms: number;
}

/** The rows that differ as one table to open in the workspace: `_change`, the key, then each column that changed. */
export interface CompareDifferencesRequest {
  type: "compareDifferences";
  requestId: number;
}

export interface CompareDifferencesMessage {
  type: "compareDifferences";
  requestId: number;
  table: { headers: string[]; rows: string[][] };
}

/** Clear data: the worker drops the table and everything built on it. */
export interface ClearDataRequest {
  type: "clearData";
  requestId: number;
}

export interface DataClearedMessage {
  type: "dataCleared";
  requestId: number;
}

/** What the loaded data (and B, while comparing) holds in memory: an estimate in bytes. */
export interface MemoryRequest {
  type: "memory";
  requestId: number;
}

export interface MemoryMessage {
  type: "memory";
  requestId: number;
  /** The loaded table as it is now. */
  dataBytes: number;
  /** Copies kept so cleans and transforms can be undone: original columns, the table before a transform. */
  undoBytes: number;
  /** Search text, fuzzy indexes, category bitsets, and sort, filter and export orders. */
  cacheBytes: number;
  /** B and the match, while comparing. */
  compareBytes: number;
}

/** Leaves compare mode: B and the match are dropped. */
export interface CompareClearRequest {
  type: "compareClear";
  requestId: number;
}

export interface CompareClearedMessage {
  type: "compareCleared";
  requestId: number;
}

export type WorkerRequest =
  | JoinLoadRequest
  | JoinProfileRequest
  | JoinBuildRequest
  | JoinClearRequest
  | ListColumnsRequest
  | ListValuesRequest
  | ListFixRequest
  | CompareLoadRequest
  | CompareSetupRequest
  | CompareRunRequest
  | CompareClearRequest
  | CompareRowsRequest
  | CompareDiffsRequest
  | CompareFindRequest
  | CompareShiftRequest
  | CompareGroupsRequest
  | CompareExportRequest
  | CompareDifferencesRequest
  | CompareReportXlsxRequest
  | QualityReportXlsxRequest
  | MemoryRequest
  | ClearDataRequest
  | LoadRequest
  | CancelLoadRequest
  | SetFilterRequest
  | SetFiltersRequest
  | ClearFiltersRequest
  | FinalizeStatsRequest
  | SetSpecialRequest
  | DropRowsRequest
  | ClearExcludedRowsRequest
  | ShuffleRequest
  | SortRequest
  | GetRowsRequest
  | GetRowIdsRequest
  | FindRowRequest
  | CountOutsideRequest
  | LimitBinsRequest
  | GetOrderRequest
  | PreviewFormulaRequest
  | SuggestFormulasRequest
  | SetTypeRequest
  | SetNumberLocaleRequest
  | GetStatsRequest
  | GetChartBinsRequest
  | GetRelLineRequest
  | GetGroupedBinsRequest
  | GetMissingnessRequest
  | GetChartSeriesRequest
  | GetBoxStatsRequest
  | GetSliceBreakdownRequest
  | GetCrosstabRequest
  | GetCorrelationRequest
  | StartExportRequest
  | GetChartGroupsRequest
  | GetCsvRequest
  | GetXlsxRequest
  | RenameHeadersRequest
  | CleanColumnsRequest
  | TransformRequest
  | GetExcludedRowsRequest
  | KnnPlanRequest
  | KnnEvaluateRequest
  | PreviewTransformRequest
  | PreviewCleanRequest
  | SetNullPolicyRequest
  | ResolveNullsAllRequest
  | GetAggregateRequest
  | GetPivotRequest
  | GetCoMissingnessRequest
  | GetGroupAnomaliesRequest
  | GetOutlierAnalysisRequest
  | GetClusterAnalysisRequest
  | GetDependenciesRequest
  | GetHierarchyRequest
  | GetDriversRequest
  | GetRuleFindingsRequest
  | GetRelationshipsRequest
  | GetTimeSeriesRequest
  | GetTimeSeriesExampleRequest
  | GetColumnNetworkRequest
  | GetTextProfileRequest
  | GetColumnSampleRequest
  | GetDateAuditRequest
  | GetValueSuggestionsRequest
  | ScanSensitiveRequest
  | GetRowsAffectedRequest
  | GetExceptionsRequest
  | CancelScanRequest
  | GetDistributionChangesRequest
  | GetSimilarClustersRequest
  | CheckKeyDuplicatesRequest
  | CountKeyDuplicatesRequest
  | CheckPairRequest
  | EvaluateRulesRequest
  | CountPairRequest
  | GetGridCountsRequest
  | GetAnimationRequest
  | GetErrorBarsRequest
  | SetRegionsRequest
  | SuggestRegionJoinRequest
  | GetRegionValuesRequest;

export interface FileImportMeta {
  name: string;
  rowCount: number;
  bytes: number;
  encoding: FileEncoding | null;
  delimiter: Delimiter | null;
  numberPrior: "dot" | "comma";
}

export interface DatasetMessage {
  requestId: number;
  name: string;
  headers: string[];
  rowCount: number;
  columnCount: number;
  columns: ColumnMeta[];
  stats: DatasetStats;
  ingestMs: number;
  source: "paste" | "file" | "multi";
  /** Source-file metadata for multi-file appends. */
  files?: FileImportMeta[];
  encoding: FileEncoding | null;
  /** Auto-detected delimiter for delimited files (null for JSON, Excel, data grids). */
  delimiter: Delimiter | null;
  /** Ragged rows seen at import time (padded or dropped extra cells). */
  ragged: RaggedInfo;
}

export interface LoadedMessage extends DatasetMessage {
  type: "loaded";
  /** True when health/DQ/anomaly metrics are still being computed. */
  statsPending?: boolean;
}

/** The in-flight load was cancelled before it swapped the dataset. */
export interface LoadCancelledMessage {
  type: "loadCancelled";
  requestId: number;
}

export interface TransformedMessage extends DatasetMessage {
  type: "transformed";
  ops: TransformOp[];
  baseSchema: ColumnSchema[];
  /** Cells a KNN fill just wrote and the table should highlight (when that was the last step). */
  changedTotal?: number;
}

export interface KnnPlanMessage {
  type: "knnPlan";
  requestId: number;
  /** Empty cells in the target column. */
  missing: number;
  scores: KnnPredictorScore[];
}

export interface KnnEvaluationMessage {
  type: "knnEvaluation";
  requestId: number;
  evaluation: KnnEvaluation | null;
}

export interface ResultsMessage {
  type: "results";
  requestId: number;
  count: number;
  queryMs: number;
  facets: Record<number, number[]>;
  histograms: Record<number, number[]>;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
}

export interface SortedMessage {
  type: "sorted";
  requestId: number;
  count: number;
  column: number;
  dir: 1 | -1;
  reversed: boolean;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
}

export interface ShuffledMessage {
  type: "shuffled";
  requestId: number;
  count: number;
  firstRows: string[][];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
}

export interface RowsMessage {
  type: "rows";
  requestId: number;
  start: number;
  rows: string[][];
  groups?: boolean[];
  flags?: Uint8Array;
  /** Row-major 1/0 flags: cell value differs from the original ingest value. */
  changed?: Uint8Array;
}

export interface ColumnMetaMessage {
  type: "columnMeta";
  requestId: number;
  column: number;
  meta: ColumnMeta;
  stats: DatasetStats;
  count: number;
  queryMs: number;
  facets: Record<number, number[]>;
  histograms: Record<number, number[]>;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
  /** Non-null values that fail to parse under the new column type (setType). */
  nonParsing?: number;
}

export interface StatsMessage {
  type: "stats";
  requestId: number;
  rowCount: number;
  columnCount: number;
  stats: DatasetStats;
  columns: ColumnDetail[];
}

export interface ChartGroupsMessage {
  type: "chartGroups";
  requestId: number;
  groups: Record<number, CategoryMeta>;
}

export interface ExportStartedMessage {
  type: "exportStarted";
  requestId: number;
  total: number;
}

export interface CsvChunkMessage {
  type: "csv";
  requestId: number;
  start: number;
  text: string;
}

export interface XlsxMessage {
  type: "xlsx";
  requestId: number;
  bytes: ArrayBuffer;
  rows: number;
  sheets: number;
  /** Cells cut to Excel's 32,767-character limit. */
  truncated: number;
}

export interface HeadersRenamedMessage {
  type: "headersRenamed";
  requestId: number;
  headers: string[];
}

export interface CleanedMessage {
  type: "cleaned";
  requestId: number;
  columns: { column: number; meta: ColumnMeta }[];
  stats: DatasetStats;
  count: number;
  queryMs: number;
  facets: Record<number, number[]>;
  histograms: Record<number, number[]>;
  firstRows: string[][];
  firstGroups?: boolean[];
  firstFlags?: Uint8Array;
  firstChanged?: Uint8Array;
  /** Cells changed since load, across every tracked column. */
  changedTotal: number;
  /** Per-column rows that failed the most recent cast. */
  castFailures: { column: number; count: number }[];
  /** Every requested operation was a no-op; the dataset was not mutated. */
  noop?: boolean;
}

export interface ErrorMessage {
  type: "error";
  requestId: number;
  message: string;
}

export interface TransformPreviewNote {
  /** Index in the staged op list. */
  op: number;
  text: string;
  /** Up to three before → after cells behind the summary. */
  samples?: { before: string; after: string }[];
}

export interface TransformPreviewMessage {
  type: "transformPreview";
  requestId: number;
  baseRowCount: number;
  rowCount: number;
  baseNullCells: number;
  nullCells: number;
  columnCount: number;
  /** Column names after the staged ops (needed when a split changes the count). */
  columnNames: string[];
  /** Per-op impact details: replacements, failures, samples. */
  notes: TransformPreviewNote[];
  /** The table before the last staged step, and after it (only when samples were asked for). */
  before?: PreviewSample;
  after?: PreviewSample;
}

export interface CleanPreviewMessage {
  type: "cleanPreview";
  requestId: number;
  columns: {
    column: number;
    changed: number;
    total: number;
    /** Non-null cells a cast op could not parse (0 when no cast is staged). */
    failed: number;
    /** Up to five distinct examples of values that did not parse. */
    examples?: string[];
    /** Non-empty cells in the column (base for loss percentages; 0 when no cast is staged). */
    nonEmpty?: number;
    /** Cells whose digits a number cast would change: leading zeros, 16+ digits. */
    digitLoss?: number;
  }[];
}

export type WorkerResponse =
  | ProgressMessage
  | LoadedMessage
  | LoadCancelledMessage
  | TransformedMessage
  | DatasetStatsMessage
  | ResultsMessage
  | SortedMessage
  | RowIdsMessage
  | RowPositionMessage
  | CountOutsideMessage
  | LimitBinsMessage
  | OrderMessage
  | FormulaPreviewMessage
  | FormulaSuggestionsMessage
  | ShuffledMessage
  | RowsMessage
  | ColumnMetaMessage
  | StatsMessage
  | ChartBinsMessage
  | RelLineMessage
  | GroupedBinsMessage
  | MissingnessMessage
  | ChartSeriesMessage
  | BoxStatsMessage
  | SliceBreakdownMessage
  | CrosstabMessage
  | CorrelationMessage
  | AggregateMessage
  | PivotMessage
  | CoMissingnessMessage
  | GroupAnomaliesMessage
  | OutlierAnalysisMessage
  | ClusterAnalysisMessage
  | DependenciesMessage
  | HierarchyMessage
  | DriversMessage
  | RuleFindingsMessage
  | RelationshipsMessage
  | TimeSeriesMessage
  | TimeSeriesExampleMessage
  | ColumnNetworkMessage
  | TextProfileMessage
  | ColumnSampleMessage
  | DateAuditMessage
  | ValueSuggestionsMessage
  | SensitiveColumnMessage
  | RowsAffectedMessage
  | ExceptionsMessage
  | SensitiveDoneMessage
  | DistributionChangesMessage
  | SimilarClustersMessage
  | KeyDuplicatesMessage
  | KeyDuplicateCountMessage
  | PairCheckMessage
  | RulesEvaluatedMessage
  | PairCountMessage
  | GridCountsMessage
  | AnimationMessage
  | ErrorBarsProgressMessage
  | OutlierProgressMessage
  | ClusterProgressMessage
  | ErrorBarsMessage
  | JoinSuggestionsMessage
  | RegionValuesMessage
  | ExportStartedMessage
  | ChartGroupsMessage
  | CsvChunkMessage
  | XlsxMessage
  | HeadersRenamedMessage
  | CleanedMessage
  | TransformPreviewMessage
  | KnnPlanMessage
  | KnnEvaluationMessage
  | ExcludedRowsMessage
  | CleanPreviewMessage
  | CompareSetupMessage
  | JoinTablesMessage
  | JoinProfileMessage
  | JoinBuildMessage
  | ListColumnsMessage
  | ListValuesMessage
  | ListFixMessage
  | CompareResultMessage
  | CompareClearedMessage
  | CompareRowsMessage
  | CompareDiffsMessage
  | CompareFoundMessage
  | CompareShiftMessage
  | CompareGroupsMessage
  | CompareExportMessage
  | CompareDifferencesMessage
  | CompareReportXlsxMessage
  | QualityReportXlsxMessage
  | MemoryMessage
  | DataClearedMessage
  | ErrorMessage;
