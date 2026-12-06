import type { FrameStep } from "../data/chart-frames.js";
import { readSettings } from "./settings.js";
import { waitedMs } from "./wait-time.js";
import type { GeoWorkerReply, GeoWorkerRequest } from "../worker/geo.worker.js";
import type { IntervalKind } from "../data/error-bars.js";
import type { QualityWorkbookInput } from "./quality-xlsx.js";
import type { CountOutsideMessage, CountOutsideRequest, LimitBinsMessage, ErrorBarsMessage, ErrorBarsProgressMessage, OutlierProgressMessage, ClusterProgressMessage, JoinSuggestionsMessage, RegionsLoadedMessage, RegionValuesMessage, RegionValuesRequestInput } from "../worker/protocol.js";
import type { TsConfig, TsMode } from "../data/timeseries/aggregate.js";
import type { ModelKey } from "../data/timeseries/models.js";
import type { HeaderLayout } from "../parse/header-detect.js";
import type { Delimiter } from "../parse/delimiter.js";
import type { CompareRules } from "../data/compare/types.js";
import type { DiffOp } from "../data/compare/diffs.js";
import type { ReportMeta } from "./compare/compare-xlsx.js";
import type { RowFilter } from "../data/compare/view.js";
import type { GroupMeasure } from "../data/compare/shift.js";
import type { ChartExclusion } from "../data/chart-exclusions.js";
import type { NumberLocale } from "../parse/numbers.js";
import type { ViewDef } from "../data/aggregate.js";
import type { PivotDef } from "../data/pivot.js";
import type { PairOperator } from "../data/pair-checks.js";
import type { Rule } from "../data/rules.js";
import type { ChartBinOptions } from "../data/chart-bins.js";
import type { SeriesMode } from "../data/chart-series.js";
import type { ColumnFilter } from "../search/query-engine.js";
import type { TransformOp } from "../data/transform-ops.js";
import type { ColumnType } from "../types.js";
import type {
  AggregateMessage,
  AnimationChart,
  AnimationMessage,
  BoxStatsMessage,
  GetSliceBreakdownRequest,
  SliceBreakdownMessage,
  ChartBinsMessage,
  GetRelLineRequest,
  DateAuditMessage,
  RelLineMessage,
  ChartSeriesMessage,
  CorrelationMessage,
  CrosstabMessage,
  CleanedMessage,
  CleanPreviewMessage,
  CleanUpdate,
  CoMissingnessMessage,
  ColumnMetaMessage,
  CsvChunkMessage,
  DatasetStatsMessage,
  DependenciesMessage,
  HierarchyMessage,
  DriversMessage,
  RuleFindingsMessage,
  DistributionChangesMessage,
  GridCountsMessage,
  KeyDuplicatesMessage,
  KeyDuplicateCountMessage,
  PairCheckMessage,
  PairCountMessage,
  RulesEvaluatedMessage,
  PivotMessage,
  SimilarClustersMessage,
  ExportOptions,
  ExportScope,
  ExportStartedMessage,
  XlsxMessage,
  ChartGroupsMessage,
  GroupAnomaliesMessage,
  OutlierAnalysisMessage,
  ClusterAnalysisMessage,
  GetClusterAnalysisRequest,
  OutlierMethod,
  OutlierMode,
  GroupedBinsMessage,
  HeadersRenamedMessage,
  LoadedMessage,
  MissingnessMessage,
  ProgressMessage,
  ColumnNetworkMessage,
  RelationshipsMessage,
  TimeSeriesMessage,
  TimeSeriesExampleMessage,
  ResultsMessage,
  CompareClearedMessage,
  CompareResultMessage,
  CompareSetupMessage,
  JoinBuildMessage,
  JoinBuildRequest,
  JoinProfileMessage,
  JoinTablesMessage,
  ListColumnsMessage,
  ListFixMessage,
  ListValuesMessage,
  CompareDiffsMessage,
  CompareRowsMessage,
  CompareShiftMessage,
  CompareGroupsMessage,
  CompareExportMessage,
  CompareReportXlsxMessage,
  CompareDifferencesMessage,
  MemoryMessage,
  DataClearedMessage,
  CompareFoundMessage,
  RowsMessage,
  RowIdsMessage,
  RowPositionMessage,
  OrderMessage,
  FormulaPreviewMessage,
  FormulaSuggestionsMessage,
  RowLimit,
  ShuffledMessage,
  SortedMessage,
  SpecialKind,
  StatsMessage,
  TextProfileMessage,
  ColumnSampleMessage,
  ValueSuggestionsMessage,
  SensitiveColumnMessage,
  RowsAffectedMessage,
  ExceptionsMessage,
  QualityReportXlsxMessage,
  SensitiveDoneMessage,
  TransformedMessage,
  TransformPreviewMessage,
  KnnPlanMessage,
  ExcludedRowsMessage,
  KnnEvaluationMessage,
  WorkerRequest,
  WorkerResponse,
} from "../worker/protocol.js";

interface Pending {
  resolve: (message: WorkerResponse) => void;
  reject: (error: Error) => void;
  /** When the request left the main thread, so a printed time can be the wait, not just the worker's matching step. */
  sentAt?: number;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type WorkerRequestPayload = DistributiveOmit<WorkerRequest, "requestId">;

export interface LoadOptions {
  name: string;
  delimiter: Delimiter | "auto";
  hasHeaders: boolean;
  text?: string;
  buffer?: ArrayBuffer;
  table?: { rows: string[][]; hasHeaders: boolean };
  /** Several files concatenated with an `_input_filename` column. */
  files?: { name: string; text?: string; buffer?: ArrayBuffer }[];
  /** Parse only the first N rows (safe path for very large files). */
  maxRows?: number;
  /** Open the table first and finalize metrics separately. */
  deferStats?: boolean;
  /** User-chosen header layout replacing automatic detection. */
  headerLayout?: HeaderLayout;
  /** Conventions from Settings the parsers need; filled in from the saved settings when left out. */
  conventions?: { dateOrder: "dmy" | "mdy" | null; numberFormat?: string };
  /** Stack the file under the loaded data (Load more → Append rows). */
  append?: boolean;
}

/** The user cancelled an in-flight load; the dataset is unchanged. */
export class LoadCancelledError extends Error {
  constructor() {
    super("Import cancelled");
    this.name = "LoadCancelledError";
  }
}

export class SearchWorkerClient {
  private worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private progressHandler: ((message: ProgressMessage) => void) | null = null;
  private geoWorker: Worker | null = null;
  private crashHandler: (() => void) | null = null;
  /** The load whose progress the UI may show; prevents stale-load flicker. */
  private currentLoadId: number | null = null;

  constructor() {
    this.worker = this.spawn();
  }

  /** Creates (or recreates) the worker and wires its handlers. */
  private spawn(): Worker {
    const worker = new Worker(new URL("../worker/search.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.handle(event.data);
    worker.onerror = (event: ErrorEvent) => {
      const error = new Error(event.message === "" ? "Search worker crashed" : event.message);
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
      this.currentLoadId = null;
      // An out-of-memory file kills the worker with all its data. Restart it
      // so the next load works, and let the app explain what happened.
      worker.terminate();
      this.worker = this.spawn();
      this.crashHandler?.();
    };
    return worker;
  }

  /** Called once after a worker crash and restart (e.g. browser OOM). */
  onCrash(handler: () => void): void {
    this.crashHandler = handler;
  }

  onProgress(handler: (message: ProgressMessage) => void): void {
    this.progressHandler = handler;
  }

  load(options: LoadOptions): Promise<LoadedMessage> {
    const transfer: ArrayBuffer[] = [];
    if (options.buffer !== undefined) transfer.push(options.buffer);
    for (const file of options.files ?? []) {
      if (file.buffer !== undefined) transfer.push(file.buffer);
    }
    const requestId = this.nextId++;
    return new Promise<LoadedMessage>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (value: WorkerResponse) => void,
        reject,
      });
      this.currentLoadId = requestId;
      const settings = readSettings();
      this.worker.postMessage({ type: "load", conventions: { dateOrder: settings.dateOrder === "" ? null : settings.dateOrder, numberFormat: settings.numberFormat }, ...options, requestId } as WorkerRequest, transfer);
    });
  }

  /** Join two tables: reads the look-up table beside the loaded one and suggests the key pair. */
  joinLoad(options: { name: string; buffer: ArrayBuffer; source?: string; sheet?: string; delimiter: Delimiter | "auto"; hasHeaders: boolean }): Promise<JoinTablesMessage> {
    return this.request<JoinTablesMessage>({ type: "joinLoad", ...options }, [options.buffer]);
  }

  /** What a key pair would match at every setting. */
  joinProfile(mainKey: number, lookupKey: number): Promise<JoinProfileMessage> {
    return this.request<JoinProfileMessage>({ type: "joinProfile", mainKey, lookupKey });
  }

  /** The step for the join as set up, ready to apply as a transform. */
  joinBuild(options: Omit<JoinBuildRequest, "type" | "requestId">): Promise<JoinBuildMessage> {
    return this.request<JoinBuildMessage>({ type: "joinBuild", ...options });
  }

  /** A rule's master list, from the file joinLoad read: its columns, then one column's values. */
  listColumns(column: string): Promise<ListColumnsMessage> {
    return this.request<ListColumnsMessage>({ type: "listColumns", column });
  }

  listValues(column: number): Promise<ListValuesMessage> {
    return this.request<ListValuesMessage>({ type: "listValues", column });
  }

  /** Every value failing a list rule, with its closest listed value at each setting. */
  listFix(column: string, values: string[]): Promise<ListFixMessage> {
    return this.request<ListFixMessage>({ type: "listFix", column, values });
  }

  joinClear(): Promise<unknown> {
    return this.request({ type: "joinClear" });
  }

  /** Compare mode: reads B beside the loaded data, then pairs columns and suggests keys. */
  compareLoad(options: { name: string; buffer?: ArrayBuffer; text?: string; delimiter: Delimiter | "auto"; hasHeaders: boolean; headerLayout?: HeaderLayout }): Promise<CompareSetupMessage> {
    return this.request<CompareSetupMessage>({ type: "compareLoad", ...options }, options.buffer === undefined ? [] : [options.buffer]);
  }

  compareSetup(manual: { a: number; b: number }[], rules: CompareRules, ignore?: { a: number[]; b: number[] }, autoPair = true): Promise<CompareSetupMessage> {
    return this.request<CompareSetupMessage>({ type: "compareSetup", manual, ignore, rules, autoPair });
  }

  compareRun(manual: { a: number; b: number }[], keyPairs: number[] | null, rules: CompareRules, ignore?: { a: number[]; b: number[] }, byPosition = false, fuzzy: { threshold: number; rejected: string[] } | null = null): Promise<CompareResultMessage> {
    return this.request<CompareResultMessage>({ type: "compareRun", manual, ignore, keyPairs, byPosition, rules, fuzzy });
  }

  compareDiffs(op: DiffOp, start: number, end: number, changedOnly = false, sort?: { pair: number | null; dir: "desc" | "asc" }): Promise<CompareDiffsMessage> {
    return this.request<CompareDiffsMessage>({ type: "compareDiffs", op, start, end, changedOnly, sort });
  }

  compareRows(filter: RowFilter, start: number, end: number): Promise<CompareRowsMessage> {
    return this.request<CompareRowsMessage>({ type: "compareRows", filter, start, end });
  }

  compareFind(filter: RowFilter, from: number, dir: 1 | -1): Promise<CompareFoundMessage> {
    return this.request<CompareFoundMessage>({ type: "compareFind", filter, from, dir });
  }

  compareShift(): Promise<CompareShiftMessage> {
    return this.request<CompareShiftMessage>({ type: "compareShift" });
  }

  compareGroups(group: number, measure: number | null, agg: GroupMeasure): Promise<CompareGroupsMessage> {
    return this.request<CompareGroupsMessage>({ type: "compareGroups", group, measure, agg });
  }

  compareDifferences(): Promise<CompareDifferencesMessage> {
    return this.request<CompareDifferencesMessage>({ type: "compareDifferences" });
  }

  compareReportXlsx(meta: ReportMeta): Promise<CompareReportXlsxMessage> {
    return this.request<CompareReportXlsxMessage>({ type: "compareReportXlsx", meta });
  }

  compareExport(): Promise<CompareExportMessage> {
    return this.request<CompareExportMessage>({ type: "compareExport" });
  }

  /** Drops the loaded table and everything built on it in the worker. */
  clearData(): Promise<DataClearedMessage> {
    return this.request<DataClearedMessage>({ type: "clearData" });
  }

  /** The loaded data's (and B's) memory estimate. */
  memory(): Promise<MemoryMessage> {
    return this.request<MemoryMessage>({ type: "memory" });
  }

  compareClear(): Promise<CompareClearedMessage> {
    return this.request<CompareClearedMessage>({ type: "compareClear" });
  }

  /** Stops the in-flight load at its next checkpoint; the dataset is unchanged. */
  cancelLoad(): void {
    this.worker.postMessage({ type: "cancelLoad" } as WorkerRequest);
  }

  setFilter(
    column: number,
    filter: ColumnFilter | null,
    preview = false,
  ): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "setFilter", column, filter, preview });
  }

  setFilters(
    filters: { column: number; filter: ColumnFilter | null }[],
    preview = false,
  ): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "setFilters", filters, preview });
  }
  clearFilters(): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "clearFilters" });
  }

  finalizeStats(): Promise<DatasetStatsMessage> {
    return this.request<DatasetStatsMessage>({ type: "finalizeStats" });
  }

  setSpecial(kind: SpecialKind, active: boolean, column?: number): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "setSpecial", kind, active, column });
  }

  getExcludedRows(): Promise<ExcludedRowsMessage> {
    return this.request<ExcludedRowsMessage>({ type: "getExcludedRows" });
  }

  dropRows(positions: number[]): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "dropRows", positions });
  }

  /** Removes specific dataset rows (by id) from the working set. */
  dropRowsById(rowIds: number[]): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "dropRows", positions: [], rowIds });
  }

  clearExcludedRows(): Promise<ResultsMessage> {
    return this.request<ResultsMessage>({ type: "clearExcludedRows" });
  }

  shuffle(limit?: number): Promise<ShuffledMessage> {
    return this.request<ShuffledMessage>({ type: "shuffle", limit });
  }

  sort(column: number, dir: 1 | -1, reversed?: boolean, rowLimit?: RowLimit | null): Promise<SortedMessage> {
    return this.request<SortedMessage>({ type: "sort", column, dir, reversed, rowLimit });
  }

  /** Dataset row indexes of the rows at positions [start, end) in the current order. */
  getRowIds(start: number, end: number): Promise<RowIdsMessage> {
    return this.request<RowIdsMessage>({ type: "getRowIds", start, end });
  }

  /** Position of a dataset row in the current order (-1 when filtered out). */
  /** How many values fall outside each column's limits, over every row (for "Limit to a range"). */
  countOutside(limits: CountOutsideRequest["limits"]): Promise<CountOutsideMessage> {
    return this.request<CountOutsideMessage>({ type: "countOutside", limits });
  }

  /** Each column's values in equal bins over its whole range, for the limits list's histograms. */
  getLimitBins(columns: number[], bins = 40): Promise<LimitBinsMessage> {
    return this.request<LimitBinsMessage>({ type: "limitBins", columns, bins });
  }

  findRow(row: number): Promise<RowPositionMessage> {
    return this.request<RowPositionMessage>({ type: "findRow", row });
  }

  getOrder(): Promise<OrderMessage> {
    return this.request<OrderMessage>({ type: "getOrder" });
  }

  /** Formulas that give the typed results on these rows (positions in the current order). */
  suggestFormulas(examples: { position: number; output: string }[]): Promise<FormulaSuggestionsMessage> {
    return this.request<FormulaSuggestionsMessage>({ type: "suggestFormulas", examples });
  }

  /** Checks a new column's formula and evaluates it, without changing the data. */
  previewFormula(formula: string): Promise<FormulaPreviewMessage> {
    return this.request<FormulaPreviewMessage>({ type: "previewFormula", formula });
  }

  getRows(start: number, end: number): Promise<RowsMessage> {
    return this.request<RowsMessage>({ type: "getRows", start, end });
  }

  setType(column: number, columnType: ColumnType): Promise<ColumnMetaMessage> {
    return this.request<ColumnMetaMessage>({ type: "setType", column, columnType });
  }

  setNumberLocale(column: number, locale: NumberLocale): Promise<ColumnMetaMessage> {
    return this.request<ColumnMetaMessage>({ type: "setNumberLocale", column, locale });
  }

  getStats(): Promise<StatsMessage> {
    return this.request<StatsMessage>({ type: "getStats" });
  }

  getRelLine(input: Omit<GetRelLineRequest, "type" | "requestId">): Promise<RelLineMessage> {
    return this.request<RelLineMessage>({ type: "getRelLine", ...input });
  }

  getChartBins(
    column: number,
    options: ChartBinOptions,
    chartExclude?: ChartExclusion[],
    chartFilter?: { column: number; code: number },
  ): Promise<ChartBinsMessage> {
    return this.request<ChartBinsMessage>({
      type: "getChartBins",
      column,
      options,
      ...(chartExclude === undefined ? {} : { chartExclude }),
      ...(chartFilter === undefined ? {} : { chartFilter }),
    });
  }

  getGroupedBins(input: {
    column: number;
    groupColumn: number;
    options: ChartBinOptions;
    topN: number;
    chartExclude?: ChartExclusion[];
    chartFilter?: { column: number; code: number };
  }): Promise<GroupedBinsMessage> {
    return this.request<GroupedBinsMessage>({ type: "getGroupedBins", ...input });
  }

  getMissingness(buckets: number): Promise<MissingnessMessage> {
    return this.request<MissingnessMessage>({ type: "getMissingness", buckets });
  }

  getChartSeries(input: {
    xColumn: number;
    yColumn: number;
    colorColumn?: number;
    sizeColumn?: number;
    facetColumn?: number;
    mode: SeriesMode;
    limit?: number;
    clip?: boolean;
    chartFilter?: { column: number; code: number };
    chartExclude?: ChartExclusion[];
    respectFilters?: boolean;
  }): Promise<ChartSeriesMessage> {
    return this.request<ChartSeriesMessage>({ type: "getChartSeries", ...input });
  }

  getSliceBreakdown(input: Omit<GetSliceBreakdownRequest, "type" | "requestId">): Promise<SliceBreakdownMessage> {
    return this.request<SliceBreakdownMessage>({ type: "getSliceBreakdown", ...input });
  }

  getBoxStats(input: {
    valueColumn: number;
    categoryColumn: number;
    topN: number;
    groupOther: boolean;
    chartFilter?: { column: number; code: number };
    chartExclude?: ChartExclusion[];
    respectFilters?: boolean;
  }): Promise<BoxStatsMessage> {
    return this.request<BoxStatsMessage>({ type: "getBoxStats", ...input });
  }

  getCrosstab(input: {
    xColumn: number;
    yColumn: number;
    topX: number;
    topY: number;
    groupOther: boolean;
    chartFilter?: { column: number; code: number };
    chartExclude?: ChartExclusion[];
    respectFilters?: boolean;
  }): Promise<CrosstabMessage> {
    return this.request<CrosstabMessage>({ type: "getCrosstab", ...input });
  }

  getCorrelation(
    columns: number[],
    scope?: {
      chartFilter?: { column: number; code: number };
      chartExclude?: ChartExclusion[];
      respectFilters?: boolean;
      checks?: boolean;
    },
  ): Promise<CorrelationMessage> {
    return this.request<CorrelationMessage>({ type: "getCorrelation", columns, ...scope });
  }

  getAggregate(view: ViewDef): Promise<AggregateMessage> {
    return this.request<AggregateMessage>({ type: "getAggregate", view });
  }

  getPivot(pivot: PivotDef): Promise<PivotMessage> {
    return this.request<PivotMessage>({ type: "getPivot", pivot });
  }

  getCoMissingness(): Promise<CoMissingnessMessage> {
    return this.request<CoMissingnessMessage>({ type: "getCoMissingness" });
  }

  getGroupAnomalies(): Promise<GroupAnomaliesMessage> {
    return this.request<GroupAnomaliesMessage>({ type: "getGroupAnomalies" });
  }

  getOutlierAnalysis(input: {
    method: OutlierMethod;
    columns: number[];
    contamination: number;
    mode: OutlierMode;
    trees?: number;
    sampleSize?: number;
    neighbors?: number;
    components?: number;
    seed?: number;
    respectFilters?: boolean;
  }, onProgress?: (message: OutlierProgressMessage) => void): Promise<OutlierAnalysisMessage> {
    // request() takes the next id, so the progress stream is keyed to it before sending.
    const requestId = this.nextId;
    if (onProgress !== undefined) this.streams.set(requestId, (message) => onProgress(message as OutlierProgressMessage));
    return this.request<OutlierAnalysisMessage>({ type: "getOutlierAnalysis", ...input }).finally(() =>
      this.streams.delete(requestId),
    );
  }

  getClusterAnalysis(input: Omit<GetClusterAnalysisRequest, "type" | "requestId">, onProgress?: (message: ClusterProgressMessage) => void): Promise<ClusterAnalysisMessage> {
    const requestId = this.nextId;
    if (onProgress !== undefined) this.streams.set(requestId, (message) => onProgress(message as ClusterProgressMessage));
    return this.request<ClusterAnalysisMessage>({ type: "getClusterAnalysis", ...input }).finally(() => this.streams.delete(requestId));
  }

  getDependencies(respectFilters = true): Promise<DependenciesMessage> {
    return this.request<DependenciesMessage>({ type: "getDependencies", respectFilters });
  }

  /** Typo-like breaks, other breaks and fillable blanks for each lookup rule. */
  getRuleFindings(pairs: { determinant: number; dependent: number }[]): Promise<RuleFindingsMessage> {
    return this.request<RuleFindingsMessage>({ type: "getRuleFindings", pairs });
  }

  /** Each candidate column's share of a number column's variance, on all rows and on new rows. */
  getDrivers(target: number, candidates: { column: number; kind: "number" | "category" }[]): Promise<DriversMessage> {
    return this.request<DriversMessage>({ type: "getDrivers", target, candidates });
  }

  /** A chain of nested columns on the current rows, sized by rows or by the sum of `measure`. */
  getHierarchy(columns: number[], measure?: number): Promise<HierarchyMessage> {
    return this.request<HierarchyMessage>({ type: "getHierarchy", columns, ...(measure === undefined ? {} : { measure }) });
  }

  /** `blanksMatch`: the columns are a whole row minus its id, so blank matches blank. */
  countKeyDuplicates(columns: number[], blanksMatch = false, samples = 0): Promise<KeyDuplicateCountMessage> {
    return this.request<KeyDuplicateCountMessage>({ type: "countKeyDuplicates", columns, blanksMatch, ...(samples > 0 ? { samples } : {}) });
  }

  checkKeyDuplicates(columns: number[], blanksMatch = false): Promise<KeyDuplicatesMessage> {
    return this.request<KeyDuplicatesMessage>({ type: "checkKeyDuplicates", columns, blanksMatch });
  }

  evaluateRules(rules: Rule[]): Promise<RulesEvaluatedMessage> {
    return this.request<RulesEvaluatedMessage>({ type: "evaluateRules", rules });
  }

  countPair(columnA: number, columnB: number, operator: PairOperator): Promise<PairCountMessage> {
    return this.request<PairCountMessage>({ type: "countPair", columnA, columnB, operator });
  }

  checkPair(input: {
    columnA: number;
    columnB: number;
    operator: PairOperator;
    tolerance?: number;
  }): Promise<PairCheckMessage> {
    return this.request<PairCheckMessage>({ type: "checkPair", ...input });
  }

  getRelationships(respectFilters = true): Promise<RelationshipsMessage> {
    return this.request<RelationshipsMessage>({ type: "getRelationships", respectFilters });
  }

  getTimeSeries(input: {
    dateColumn: number;
    groupColumn: number;
    respectFilters?: boolean;
    config: TsConfig | null;
    mode: TsMode;
    view?: ViewDef;
    backtest?: boolean;
    flexCurve?: boolean;
    deep?: ModelKey;
  }): Promise<TimeSeriesMessage> {
    const weekStart = { mon: 0, sat: 5, sun: 6, "": undefined }[readSettings().weekStart];
    return this.request<TimeSeriesMessage>({ type: "getTimeSeries", ...(weekStart === undefined ? {} : { weekStart }), ...input });
  }

  /** Example rows behind the series last opened: whole moments that hold several rows, up to `limit`. */
  getTimeSeriesExample(input: { group: number; keyColumn: number; measure?: string; filterColumn?: number; limit?: number }): Promise<TimeSeriesExampleMessage> {
    return this.request<TimeSeriesExampleMessage>({ type: "getTimeSeriesExample", limit: 100, ...input });
  }

  getColumnNetwork(respectFilters = true): Promise<ColumnNetworkMessage> {
    return this.request<ColumnNetworkMessage>({ type: "getColumnNetwork", respectFilters });
  }

  /**
   * Scans text-like columns for sensitive content in one cancellable worker pass.
   * `onColumn` fires per column as results arrive; `done` settles when the pass
   * ends (or is cancelled). Call `cancel()` when the data changes.
   */
  scanSensitive(
    options: { columns?: number[]; exact?: boolean },
    onColumn: (message: SensitiveColumnMessage) => void,
  ): { done: Promise<SensitiveDoneMessage>; cancel: () => void } {
    const requestId = this.nextId++;
    this.streams.set(requestId, (message) => onColumn(message as SensitiveColumnMessage));
    const done = new Promise<SensitiveDoneMessage>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: (value) => {
          this.streams.delete(requestId);
          resolve(value as SensitiveDoneMessage);
        },
        reject: (error) => {
          this.streams.delete(requestId);
          reject(error);
        },
      });
    });
    this.worker.postMessage({ type: "scanSensitive", requestId, ...options } as WorkerRequest);
    return {
      done,
      cancel: () => this.worker.postMessage({ type: "cancelScan", scanId: requestId } as WorkerRequest),
    };
  }

  getExceptions(
    maskColumns: number[],
    includeRaw: boolean,
    optional: number[],
    checkId: string | null,
  ): Promise<ExceptionsMessage> {
    return this.request<ExceptionsMessage>({ type: "getExceptions", maskColumns, includeRaw, optional, checkId });
  }

  /** The formatted data-quality workbook (whole file), built in the worker. */
  qualityReportXlsx(input: QualityWorkbookInput, maskColumns: number[], includeRaw: boolean, optional: number[]): Promise<QualityReportXlsxMessage> {
    return this.request<QualityReportXlsxMessage>({ type: "qualityReportXlsx", input, maskColumns, includeRaw, optional });
  }

  getRowsAffected(setAside: readonly string[] = []): Promise<RowsAffectedMessage> {
    return this.request<RowsAffectedMessage>({ type: "getRowsAffected", setAside: [...setAside] });
  }

  /** The column's distinct values that best fit what was typed, best first. */
  getValueSuggestions(column: number, query: string, limit = 8): Promise<ValueSuggestionsMessage> {
    return this.request<ValueSuggestionsMessage>({ type: "getValueSuggestions", column, query, limit });
  }

  /** A spread of the column's non-empty values (up to limit). */
  getDateAudit(column: number, limit = 500): Promise<DateAuditMessage> {
    return this.request<DateAuditMessage>({ type: "getDateAudit", column, limit });
  }

  getColumnSample(column: number, limit = 1000): Promise<ColumnSampleMessage> {
    return this.request<ColumnSampleMessage>({ type: "getColumnSample", column, limit });
  }

  getTextProfile(
    column: number,
    limit?: number,
    terms = true,
  ): Promise<TextProfileMessage> {
    return this.request<TextProfileMessage>({ type: "getTextProfile", column, limit, terms });
  }

  getDistributionChanges(): Promise<DistributionChangesMessage> {
    return this.request<DistributionChangesMessage>({ type: "getDistributionChanges" });
  }

  getSimilarClusters(): Promise<SimilarClustersMessage> {
    return this.request<SimilarClustersMessage>({ type: "getSimilarClusters" });
  }

  getGridCounts(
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
  ): Promise<GridCountsMessage> {
    return this.request<GridCountsMessage>({
      type: "getGridCounts",
      xColumn,
      yColumn,
      bins,
      measure,
      groupColumn,
      ...scope,
    });
  }

  getAnimation(input: {
    timeColumn: number;
    grain: FrameStep;
    chart: AnimationChart;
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
  }): Promise<AnimationMessage> {
    return this.request<AnimationMessage>({ type: "getAnimation", ...input });
  }

  /**
   * A boundary file, read on its own thread, started the first time one is loaded. The page keeps the drawing levels; the
   * search worker gets the full shapes, for finding which region a row is in.
   */
  loadRegions(input: { buffer?: ArrayBuffer; fileName?: string; crs?: string; layer?: string }): Promise<RegionsLoadedMessage> {
    this.geoWorker ??= new Worker(new URL("../worker/geo.worker.ts", import.meta.url), { type: "module" });
    const geoWorker = this.geoWorker;
    const id = this.nextId++;
    return new Promise<RegionsLoadedMessage>((resolve, reject) => {
      const onMessage = (event: MessageEvent<GeoWorkerReply>): void => {
        const reply = event.data;
        if (reply.id !== id) return;
        geoWorker.removeEventListener("message", onMessage);
        if (!reply.ok) {
          if ("crsNeeded" in reply) {
            resolve({ fileName: reply.fileName, shapes: [], tolerances: [], bounds: { lonMin: 0, lonMax: 0, latMin: 0, latMax: 0 }, crs: { label: "", source: "file", converted: false }, layers: [], layer: "", labelProperty: null, points: 0, ms: 0, crsNeeded: reply.crsNeeded, crsGuesses: reply.guesses, crsStated: reply.stated, rawRange: reply.range });
          } else {
            reject(new Error(reply.error));
          }
          return;
        }
        const { geo } = reply;
        this.worker.postMessage(
          { type: "setRegions", requestId: this.nextId++, features: geo.features, bounds: geo.bounds } as WorkerRequest,
          geo.features.flatMap((feature) => feature.rings.map((ring) => ring.buffer as ArrayBuffer)),
        );
        resolve({ fileName: reply.fileName, shapes: reply.shapes, tolerances: reply.tolerances, bounds: geo.bounds, crs: geo.crs, layers: geo.layers, layer: geo.layer, labelProperty: reply.labelProperty, points: reply.points, ms: reply.ms });
      };
      geoWorker.addEventListener("message", onMessage);
      geoWorker.postMessage({ id, ...input } satisfies GeoWorkerRequest, input.buffer === undefined ? [] : [input.buffer]);
    });
  }

  clearRegions(): void {
    this.worker.postMessage({ type: "setRegions", requestId: this.nextId++, features: null, bounds: { lonMin: 0, lonMax: 0, latMin: 0, latMax: 0 } } as WorkerRequest);
  }

  suggestRegionJoin(): Promise<JoinSuggestionsMessage> {
    return this.request<JoinSuggestionsMessage>({ type: "suggestRegionJoin" });
  }

  getRegionValues(input: RegionValuesRequestInput): Promise<RegionValuesMessage> {
    return this.request<RegionValuesMessage>({ type: "getRegionValues", ...input });
  }

  /** Error bars for a chart's aggregate: the result, progress while resampling, and a way to stop. */
  getErrorBars(
    input: { view: ViewDef; kind: IntervalKind },
    onProgress: (message: ErrorBarsProgressMessage) => void,
  ): { done: Promise<ErrorBarsMessage>; cancel: () => void } {
    const requestId = this.nextId++;
    this.streams.set(requestId, (message) => onProgress(message as ErrorBarsProgressMessage));
    const done = new Promise<ErrorBarsMessage>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: (value) => {
          this.streams.delete(requestId);
          resolve(value as ErrorBarsMessage);
        },
        reject: (error) => {
          this.streams.delete(requestId);
          reject(error);
        },
      });
    });
    this.worker.postMessage({ type: "getErrorBars", requestId, ...input } as WorkerRequest);
    return {
      done,
      cancel: () => this.worker.postMessage({ type: "cancelScan", scanId: requestId } as WorkerRequest),
    };
  }

  renameHeaders(headers: string[]): Promise<HeadersRenamedMessage> {
    return this.request<HeadersRenamedMessage>({ type: "renameHeaders", headers });
  }

  cleanColumns(updates: CleanUpdate[]): Promise<CleanedMessage> {
    return this.request<CleanedMessage>({ type: "cleanColumns", updates });
  }

  setNullPolicy(column: number, extra: string[], keep: string[]): Promise<CleanedMessage> {
    return this.request<CleanedMessage>({ type: "setNullPolicy", column, extra, keep });
  }

  resolveNullsAll(extra: string[], keep: string[]): Promise<CleanedMessage> {
    return this.request<CleanedMessage>({ type: "resolveNullsAll", extra, keep });
  }

  transform(ops: TransformOp[]): Promise<TransformedMessage> {
    return this.request<TransformedMessage>({ type: "transform", ops });
  }

  knnPlan(target: number): Promise<KnnPlanMessage> {
    return this.request<KnnPlanMessage>({ type: "knnPlan", target });
  }

  knnEvaluate(target: number, predictors: number[], previewK: number): Promise<KnnEvaluationMessage> {
    return this.request<KnnEvaluationMessage>({ type: "knnEvaluate", target, predictors, previewK });
  }

  previewTransform(ops: TransformOp[], samples = 0): Promise<TransformPreviewMessage> {
    return this.request<TransformPreviewMessage>({ type: "previewTransform", ops, ...(samples > 0 ? { samples } : {}) });
  }

  previewClean(updates: CleanUpdate[], fromCurrent = false): Promise<CleanPreviewMessage> {
    return this.request<CleanPreviewMessage>({ type: "previewClean", updates, ...(fromCurrent ? { fromCurrent } : {}) });
  }

  startExport(scope: ExportScope = "filtered"): Promise<ExportStartedMessage> {
    return this.request<ExportStartedMessage>({ type: "startExport", scope });
  }

  getChartGroups(columns: number[]): Promise<ChartGroupsMessage> {
    return this.request<ChartGroupsMessage>({ type: "getChartGroups", columns });
  }

  getCsv(start: number, end: number, options?: ExportOptions): Promise<CsvChunkMessage> {
    return this.request<CsvChunkMessage>({ type: "getCsv", start, end, options });
  }

  getXlsx(start: number, end: number, title: string, options?: ExportOptions): Promise<XlsxMessage> {
    return this.request<XlsxMessage>({ type: "getXlsx", start, end, title, options });
  }

  dispose(): void {
    this.worker.terminate();
    this.pending.clear();
  }

  private request<T extends WorkerResponse>(
    message: WorkerRequestPayload,
    transfer?: Transferable[],
  ): Promise<T> {
    const requestId = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (value: WorkerResponse) => void,
        reject,
        sentAt: performance.now(),
      });
      this.worker.postMessage({ ...message, requestId } as WorkerRequest, transfer ?? []);
    });
  }

  /** Streamed per-column results, keyed by the request that asked for them. */
  private streams = new Map<number, (message: WorkerResponse) => void>();

  private handle(message: WorkerResponse): void {
    if (message.type === "sensitiveColumn" || message.type === "errorBarsProgress" || message.type === "outlierProgress" || message.type === "clusterProgress") {
      this.streams.get(message.requestId)?.(message);
      return;
    }
    if (message.type === "progress") {
      // Drop progress from an earlier load so a cancelled import cannot keep
      // painting the panel after the next one started.
      if (message.requestId !== undefined && message.requestId !== this.currentLoadId) return;
      this.progressHandler?.(message);
      return;
    }
    const pending = this.pending.get(message.requestId);
    if (pending === undefined) return;
    this.pending.delete(message.requestId);
    if (message.type === "loadCancelled") {
      if (this.currentLoadId === message.requestId) this.currentLoadId = null;
      pending.reject(new LoadCancelledError());
    } else if (message.type === "error") {
      if (this.currentLoadId === message.requestId) this.currentLoadId = null;
      pending.reject(new Error(message.message));
    } else {
      if (this.currentLoadId === message.requestId && message.type === "loaded") {
        this.currentLoadId = null;
      }
      // The status bar prints queryMs: make it the time the person waited (preparation, facets and messaging included).
      const timed = message as { queryMs?: unknown };
      if (pending.sentAt !== undefined && typeof timed.queryMs === "number") {
        timed.queryMs = waitedMs(pending.sentAt, performance.now(), timed.queryMs);
      }
      pending.resolve(message);
    }
  }
}
