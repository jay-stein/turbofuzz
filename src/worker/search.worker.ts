import "../data/display-locale.js";
import { setNumberLocale } from "../data/display-locale.js";
import { setDateTieBreak } from "../parse/conventions.js";
import { createProgressThrottle } from "../parse/progress-throttle.js";
import { detectSuggestions } from "../data/suggestions.js";
import { matchGeoName } from "../data/geo.js";
import { reviewCoordinates } from "../data/coordinate-review.js";
import { ColumnData } from "../data/column.js";
import { isGroupableColumn } from "../data/groupable.js";
import { keepRows, type ChartExclusion } from "../data/chart-exclusions.js";
import { sliceBreakdown } from "../data/slice-breakdown.js";
import { computeAggregate, type ViewDef } from "../data/aggregate.js";
import type { GroupRows } from "../data/aggregate.js";
import { errorBarKey } from "../data/error-bar-key.js";
import type { GeoDataset, GeoFeature } from "../data/geo-file.js";
import { aggregateRegions, joinKey, RegionIndex, suggestJoins } from "../data/regions.js";
import { computePivot } from "../data/pivot.js";
import { coMissingness } from "../data/comissingness.js";
import { computeDependencies } from "../data/dependencies.js";
import { buildHierarchy } from "../data/hierarchy.js";
import { computeDrivers } from "../data/drivers.js";
import { computeRuleFindings } from "../data/rule-findings.js";
import { computeGroupAnomalies } from "../data/group-anomalies.js";
import { computeOutlierAnalysis } from "../data/outliers.js";
import { runClusterAnalysis } from "../data/cluster-run.js";
import { computeRelationships } from "../data/relationships.js";
import { computeColumnNetwork } from "../data/column-network.js";
import { embeddedShapes, textProfile } from "../data/text-profile.js";
import { scansForSensitivity } from "../data/sensitivity.js";
import { computeRowsAffected } from "../data/dq-rows.js";
import { collectExceptions, sampleExceptions } from "../data/dq-exceptions.js";
import { computeDistributionChanges } from "../data/distribution.js";
import { computeSimilarClusters } from "../data/similar-clusters.js";
import { computeAnomalies } from "../data/anomalies.js";
import { computeKeyDuplicates } from "../data/key-duplicates.js";
import { evaluateRule } from "../data/rules.js";
import { computePairViolations } from "../data/pair-checks.js";
import { buildDatasetAsync, datasetFromColumns, rebuildDataset, recomputeDatasetStats } from "../data/build.js";
import {
  applyCleanOps,
  applyCleanOpsIncremental,
  type CleanOp,
} from "../data/clean-ops.js";
import { castColumn } from "../data/cast-ops.js";
import type { Dataset } from "../data/dataset.js";
import { applyTransformOps, takeKnnFilled, type TransformOp } from "../data/transform-ops.js";
import { knnEvaluate, knnPredictorScores } from "../data/knn.js";
import { binValues, groupedBinValues } from "../data/chart-bins.js";
import { buildTable, type TsInput } from "../data/timeseries/base.js";
import { defaultConfig, sanitizeTsConfig, TsEngine } from "../data/timeseries/engine.js";
import { exampleRows, seriesShape, type SeriesShape, type ShapeCandidate, type EntityCandidate } from "../data/timeseries/shape.js";
import { timeDimension, viewSeriesInput } from "../data/timeseries/view-source.js";
import { compileFormula, evaluateFormula } from "../data/column-formula.js";
import { formulasFromExamples } from "../data/formula-examples.js";
import { missingnessGrid } from "../data/missingness.js";
import { categoryCodes, computeSeries, foldCategories, groupPlaces, MAP_SHAPE_COUNT } from "../data/chart-series.js";
import { computeRelLine, ROW_ORDER, ROW_ORDER_BINS, ROW_ORDER_EXACT } from "../data/rel-line.js";
import { auditDates } from "../data/date-audit.js";
import {
  computeBoxStats,
  computeCorrelation,
  computeCrossTab,
  computeGridCounts,
  type GridMeasure,
} from "../data/chart-stats.js";
import { correlationChecks, withoutCodes } from "../data/correlation-checks.js";
import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, bootstrapIntervals, formulaInterval, type GroupInterval } from "../data/error-bars.js";
import { computeBarFrames, computeBubbleFrames, computeHistogramFrames, computePlaceFrames } from "../data/chart-frames.js";
import type { FileEncoding } from "../parse/encoding.js";
import type { Delimiter } from "../parse/delimiter.js";
import {
  createNullPolicy,
  EMPTY_NULL_POLICY,
  isNullToken,
  type NullPolicy,
} from "../parse/null-tokens.js";
import { isParquetName, readParquetGrid } from "../parse/parquet.js";
import { buildJoin, clearLookup, loadLookup, profileJoin } from "./join.js";
import { listColumns, listValues, profileListFix } from "./list-fix.js";
import { columnNameKey, pairColumns } from "../data/compare/columns.js";
import { keyColumnStats, suggestKeys } from "../data/compare/keys.js";
import { suggestColumnPairs, type PairSuggestion } from "../data/compare/pair-suggest.js";
import { matchRows } from "../data/compare/match.js";
import { buildReport } from "../data/compare/report.js";
import { DEFAULT_RULES, compareColumn, type ColumnPair, type ColumnPairing, type CompareSide, type MatchResult } from "../data/compare/types.js";
import { filterPositions, findDifference, rowWindow, type RowFilter } from "../data/compare/view.js";
import { columnShifts, groupShift, type ShiftReport } from "../data/compare/shift.js";
import { diffColumns, diffWindow, mostChangedColumn, sortDiffPositions, summariseDiffs, type DiffOp, type DiffSummary } from "../data/compare/diffs.js";
import { changeTables, differencesTable } from "../data/compare/export.js";
import { estimateTableBytes } from "../data/memory.js";
import { parseNumber, type NumberLocale } from "../parse/numbers.js";
import { orderFormat, parseDate, type DateOrder } from "../parse/dates.js";
import { fuzzyScoreNormalized, normalizeForMatch } from "../search/fuzzy-match.js";
import { measureRagged, type RaggedInfo } from "../parse/parse.js";
import { filteredHistogram, filtersSignature, HistogramCache } from "../search/aggregates.js";
import { BitSet } from "../search/bitset.js";
import { preparationKey } from "../search/prepare-key.js";
import { buildRank, orderIds } from "../search/order.js";
import { clusterSimilar } from "../search/similar.js";
import { skipsSimilarity } from "../data/semantic-type.js";
import { columnVariants } from "../data/variants.js";
import {
  QueryEngine,
  type ColumnFilter,
  type ColumnSpecialKind,
  type SpecialFilter,
} from "../search/query-engine.js";
import { isNumericLikeType, type ColumnType } from "../types.js";
import { buildCsv } from "./csv.js";
import { compareReportWorkbook } from "../ui/compare/compare-xlsx.js";
import { EXCEPTIONS_PER_CHECK, qualityReportWorkbook } from "../ui/quality-xlsx.js";
import { buildXlsxWorkbook } from "./xlsx-export.js";
import {
  ingestDataset,
  ingestDatasetAsync,
  ingestFilesAsync,
  type IngestProgress,
  type IngestResult,
} from "./ingest.js";
import type { CleanColumnsRequest, ClearExcludedRowsRequest, ColumnDetail, ColumnMeta, FileImportMeta, DropRowsRequest, FinalizeStatsRequest, CompareLoadRequest, CompareRunRequest, CompareRowsRequest, CompareDiffsRequest, CompareFindRequest, CompareSetupRequest, CompareSideInfo, GetRowsRequest, GetRowIdsRequest, FindRowRequest, CountOutsideRequest, LimitBinsRequest, GetOrderRequest, PreviewFormulaRequest, RowLimit, GetStatsRequest, GetChartBinsRequest, GetRelLineRequest, GetGroupedBinsRequest, GetMissingnessRequest, GetChartSeriesRequest, GetBoxStatsRequest, GetSliceBreakdownRequest, GetCrosstabRequest, GetCorrelationRequest, GetAggregateRequest, GetPivotRequest, GetCoMissingnessRequest, GetGroupAnomaliesRequest, GetOutlierAnalysisRequest, GetClusterAnalysisRequest,GetDependenciesRequest, GetHierarchyRequest, GetDriversRequest, GetRelationshipsRequest, GetTimeSeriesRequest, GetTimeSeriesExampleRequest, GetColumnNetworkRequest, GetTextProfileRequest, GetColumnSampleRequest, GetDateAuditRequest, GetValueSuggestionsRequest, ScanSensitiveRequest, GetRowsAffectedRequest, GetExceptionsRequest, QualityReportXlsxRequest, GetDistributionChangesRequest, GetSimilarClustersRequest, GetGridCountsRequest, GetAnimationRequest, GetErrorBarsRequest, GetRegionValuesRequest, SuggestRegionJoinRequest, LoadRequest, PreviewCleanRequest, KnnEvaluateRequest, KnnPlanRequest, PreviewSample, PreviewTransformRequest, RenameHeadersRequest, ResolveNullsAllRequest, SetFilterRequest, SetFiltersRequest, SetNullPolicyRequest, SetNumberLocaleRequest, SetTypeRequest, CheckKeyDuplicatesRequest, CheckPairRequest, EvaluateRulesRequest, SortRequest, SpecialKind, TransformRequest, TransformPreviewNote, WorkerRequest, WorkerResponse } from "./protocol.js";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
};

let dataset: Dataset | null = null;
let engine: QueryEngine | null = null;
const filters = new Map<number, ColumnFilter>();
let sortedIds: Uint32Array = new Uint32Array(0);
let rankColumn = -1;
let rankAsc: Uint32Array | null = null;
let sortDir: 1 | -1 = 1;
/** The Table's order is reversed (file order or the sort); a shuffle or a new dataset clears it. */
let reversedOrder = false;
/** The current order is a shuffle; any re-sort (a filter, a sort) ends it. */
let shuffledOrder = false;
/** First / last N rows of the current order: a filter like any other (a new dataset clears it). */
let rowLimit: RowLimit | null = null;

function applyRowLimit(ids: Uint32Array): Uint32Array {
  if (rowLimit === null || rowLimit.n >= ids.length) return ids;
  return rowLimit.from === "head" ? ids.slice(0, rowLimit.n) : ids.slice(ids.length - rowLimit.n);
}
let exportIds: Uint32Array | null = null;
let duplicateRank: Uint32Array | null = null;
// Global specials only; "pattern" is column-only and never joins this set.
const specials = new Set<SpecialFilter>();
// Per-column specials (empties/outliers), carried across clean rebuilds too.
const columnSpecials = new Map<number, Set<ColumnSpecialKind>>();
// Rows removed via the delete actions, by original dataset row id.
const excludedIds = new Set<number>();
let excludedBits: BitSet | null = null;
const histogramCache = new HistogramCache();
// Cells whose current value differs from the first-seen value, by column,
// for the "changed cells" highlight. Masks are keyed by original row id.
const changeBase = new Map<number, readonly string[]>();
const changedMasks = new Map<number, BitSet>();
let changedTotalCells = 0;
/** Rows that failed the most recent cast for each column. */
const castFailureMasks = new Map<number, BitSet>();
let castFailureUnion: BitSet | null = null;

/** Records which cells of a column now differ from its first-seen values. */
function castFailureMask(
  source: ColumnData,
  ops: readonly CleanOp[],
): BitSet | null {
  let castIndex = -1;
  for (let index = ops.length - 1; index >= 0; index--) {
    if (ops[index]?.kind === "cast") {
      castIndex = index;
      break;
    }
  }
  if (castIndex < 0) return null;
  const cast = ops[castIndex] as Extract<CleanOp, { kind: "cast" }>;
  const before =
    castIndex === 0 ? source.raw : applyCleanOps(source.raw, ops.slice(0, castIndex));
  const result = castColumn(before, {
    target: cast.target,
    policy: cast.policy,
    locale: cast.locale,
    dateOrder: cast.order,
  });
  const mask = new BitSet(before.length);
  for (let row = 0; row < result.failures.length; row++) {
    if (result.failures[row] === 1) mask.set(row);
  }
  return mask;
}

function refreshCastFailureUnion(rowCount: number): void {
  const union = new BitSet(rowCount);
  for (const mask of castFailureMasks.values()) {
    mask.forEachRow((row) => union.set(row));
  }
  castFailureUnion = union;
}

function castFailureCounts(): { column: number; count: number }[] {
  return [...castFailureMasks]
    .map(([column, mask]) => ({ column, count: mask.count() }))
    .filter((entry) => entry.count > 0);
}
/** Records which cells of a column now differ from its first-seen values. */
function recordChange(column: number, before: readonly string[], after: readonly string[]): void {
  let base = changeBase.get(column);
  if (base === undefined || base.length !== after.length) {
    base = before.slice();
    changeBase.set(column, base);
  }
  const existing = changedMasks.get(column);
  if (existing !== undefined) changedTotalCells -= existing.count();
  const mask = new BitSet(after.length);
  let count = 0;
  const limit = Math.min(base.length, after.length);
  for (let i = 0; i < limit; i++) {
    if (base[i] !== after[i]) {
      mask.set(i);
      count++;
    }
  }
  changedMasks.set(column, mask);
  changedTotalCells += count;
}

function resetChangedCells(): void {
  changeBase.clear();
  changedMasks.clear();
  changedTotalCells = 0;
  castFailureMasks.clear();
  castFailureUnion = null;
}

/** Row-major change flags for a slice of the current result order, or null. */
function changedFlagsSlice(start: number, end: number): Uint8Array | null {
  if (changedMasks.size === 0 || dataset === null) return null;
  const columnCount = dataset.columnCount;
  const boundedStart = Math.max(0, start);
  const boundedEnd = Math.min(end, sortedIds.length);
  const flags = new Uint8Array((boundedEnd - boundedStart) * columnCount);
  let any = false;
  for (let position = boundedStart; position < boundedEnd; position++) {
    const id = sortedIds[position];
    for (let c = 0; c < columnCount; c++) {
      const mask = changedMasks.get(c);
      if (mask !== undefined && mask.get(id)) {
        flags[(position - boundedStart) * columnCount + c] = 1;
        any = true;
      }
    }
  }
  return any ? flags : null;
}
// Non-destructive clean state: the untouched source column per cleaned column.
const cleanSource = new Map<number, ColumnData>();
// The op prefix already represented by the current column raw values.
const cleanOpsApplied = new Map<number, CleanOp[]>();
// Per-column null overrides, persisted so value cleans and reverts re-apply them.
const nullPolicies = new Map<number, NullPolicy>();
// Explicit number-locale overrides, re-applied whenever a column is rebuilt.
const numberLocales = new Map<number, NumberLocale>();
// Explicit type overrides, so rebuilds keep the user's chosen interpretation.
const typeOverrides = new Map<number, ColumnType>();
// Non-destructive transform state: the base dataset captured before the first
// transform plus the ordered op list, re-derived from that base on every change.
let transformSource: Dataset | null = null;
let transformOps: TransformOp[] = [];
let datasetSource: "paste" | "file" | "multi" = "paste";
let datasetFiles: FileImportMeta[] = [];
let datasetEncoding: FileEncoding | null = null;
let datasetDelimiter: Delimiter | null = null;
let datasetRagged: RaggedInfo = { paddedRows: 0, extraCellRows: 0, extraCells: 0 };
// The in-flight load, so cancelLoad can flag it and the build loop can stop.
let activeLoad: { requestId: number; cancelled: boolean } | null = null;

const FIRST_PAGE_ROWS = 40;

const loadProgressGate = createProgressThrottle(250);

/** Progress tied to one load, so the client can drop messages from old loads. */
function postLoadProgress(requestId: number, progress: IngestProgress): void {
  // A few reports a second keep the main thread free; a new phase always goes out.
  const finished = progress.current !== undefined && progress.current === progress.total;
  if (!loadProgressGate(`${requestId}:${progress.phase}`, finished)) return;
  post({ ...progress, type: "progress", requestId });
}

function post(message: WorkerResponse, transfer?: Transferable[]): void {
  if (transfer !== undefined && transfer.length > 0) scope.postMessage(message, transfer);
  else scope.postMessage(message);
}

scope.onmessage = (event) => {
  void dispatch(event.data);
};

async function dispatch(message: WorkerRequest): Promise<void> {
  try {
    await handle(message);
  } catch (error) {
    // cancelLoad is fire-and-forget and has no requestId to answer.
    if (!("requestId" in message)) return;
    post({
      type: "error",
      requestId: message.requestId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

async function handle(message: WorkerRequest): Promise<void> {
  switch (message.type) {
    case "clearData":
      // Clear data: drop the table, everything built on it and anything being compared, so the memory is released.
      dataset = null;
      resetWorkingState();
      sortedIds = new Uint32Array(0);
      post({ type: "dataCleared", requestId: message.requestId });
      break;
    case "compareLoad":
      await handleCompareLoad(message);
      break;
    case "compareSetup":
      handleCompareSetup(message);
      break;
    case "compareRun":
      handleCompareRun(message);
      break;
    case "compareRows":
      handleCompareRows(message);
      break;
    case "compareFind":
      handleCompareFind(message);
      break;
    case "compareDiffs":
      handleCompareDiffs(message);
      break;
    case "compareShift": {
      const run = compareRun();
      const started = performance.now();
      run.shift ??= columnShifts(run.a, compare!.bSide, run.pairing, new Set(run.keyPairs));
      post({ type: "compareShift", requestId: message.requestId, shift: run.shift, ms: performance.now() - started });
      break;
    }
    case "memory":
      post({ type: "memory", requestId: message.requestId, ...memoryBreakdown() });
      break;
    case "compareExport": {
      const run = compareRun();
      const keyPairs = run.match.mode === "key" ? run.keyPairs : null;
      post({ type: "compareExport", requestId: message.requestId, tables: changeTables(run.a, compare!.bSide, run.pairing, run.match, keyPairs) });
      break;
    }
    case "compareGroups": {
      const run = compareRun();
      post({ type: "compareGroups", requestId: message.requestId, groups: groupShift(run.a, compare!.bSide, run.pairing, message.group, message.measure, message.agg) });
      break;
    }
    case "compareReportXlsx": {
      const run = compareRun();
      const keyPairs = run.match.mode === "key" ? run.keyPairs : null;
      const bSide = compare!.bSide;
      run.shift ??= columnShifts(run.a, bSide, run.pairing, new Set(run.keyPairs));
      const built = await compareReportWorkbook(run.a, bSide, run.pairing, run.match, keyPairs, buildReport(run.a, bSide, run.pairing, run.match), run.shift, message.meta);
      const bytes = built.bytes.buffer.slice(built.bytes.byteOffset, built.bytes.byteOffset + built.bytes.byteLength) as ArrayBuffer;
      post({ type: "compareReportXlsx", requestId: message.requestId, bytes, differences: built.differences, changes: built.changes }, [bytes]);
      break;
    }
    case "compareDifferences": {
      const run = compareRun();
      const keyPairs = run.match.mode === "key" ? run.keyPairs : null;
      post({ type: "compareDifferences", requestId: message.requestId, table: differencesTable(run.a, compare!.bSide, run.pairing, run.match, keyPairs) });
      break;
    }
    case "compareClear":
      compare = null;
      post({ type: "compareCleared", requestId: message.requestId });
      break;
    case "joinLoad": {
      const tables = await loadLookup(state().dataset, message);
      post({ type: "joinTables", requestId: message.requestId, ...tables });
      break;
    }
    case "joinProfile": {
      const started = performance.now();
      const profile = profileJoin(state().dataset, message.mainKey, message.lookupKey);
      post({ type: "joinProfile", requestId: message.requestId, profile, ms: performance.now() - started });
      break;
    }
    case "joinBuild":
      post({ type: "joinBuild", requestId: message.requestId, op: buildJoin(state().dataset, message) });
      break;
    case "listColumns":
      post({ type: "listColumns", requestId: message.requestId, ...listColumns(state().dataset, message.column) });
      break;
    case "listValues":
      post({ type: "listValues", requestId: message.requestId, ...listValues(message.column) });
      break;
    case "listFix": {
      const started = performance.now();
      const profile = profileListFix(state().dataset, message.column, message.values);
      post({ type: "listFix", requestId: message.requestId, profile, ms: performance.now() - started });
      break;
    }
    case "joinClear":
      clearLookup();
      post({ type: "compareCleared", requestId: message.requestId });
      break;
    case "load":
      await handleLoad(message);
      break;
    case "cancelLoad":
      handleCancelLoad();
      break;
    case "setFilter":
      handleSetFilter(message);
      break;
    case "setFilters":
      handleSetFilters(message);
      break;
    case "finalizeStats":
      handleFinalizeStats(message);
      break;
    case "clearFilters":
      handleClearFilters(message);
      break;
    case "setSpecial":
      handleSetSpecial(message);
      break;
    case "dropRows":
      handleDropRows(message);
      break;
    case "clearExcludedRows":
      handleClearExcludedRows(message);
      break;
    case "shuffle":
      handleShuffle(message);
      break;
    case "sort":
      handleSort(message);
      break;
    case "getRows":
      handleGetRows(message);
      break;
    case "getRowIds":
      handleGetRowIds(message);
      break;
    case "findRow":
      handleFindRow(message);
      break;
    case "countOutside":
      handleCountOutside(message);
      break;
    case "limitBins":
      handleLimitBins(message);
      break;
    case "getOrder":
      handleGetOrder(message);
      break;
    case "previewFormula":
      handlePreviewFormula(message);
      break;
    case "suggestFormulas": {
      const started = performance.now();
      const { dataset } = state();
      const examples = message.examples.flatMap((e) => (sortedIds[e.position] === undefined ? [] : [{ row: sortedIds[e.position]!, output: e.output }]));
      post({ type: "formulaSuggestions", requestId: message.requestId, formulas: formulasFromExamples(dataset.columns, dataset.rowCount, examples), ms: performance.now() - started });
      break;
    }
    case "setType":
      handleSetType(message);
      break;
    case "countKeyDuplicates": {
      const columns = state().dataset.columns;
      const result = computeKeyDuplicates(columns, message.columns, state().dataset.rowCount, message.blanksMatch === true, message.samples ?? 0);
      post({
        type: "keyDuplicateCount",
        requestId: message.requestId,
        duplicateRows: result.duplicateRows,
        duplicateGroups: result.duplicateGroups,
        counted: result.counted,
        ...(result.groups === undefined
          ? {}
          : { groups: result.groups.map((rows) => ({ rows, cells: rows.map((row) => columns.map((column) => column.raw[row] ?? "")) })) }),
      });
      break;
    }
    case "checkKeyDuplicates":
      handleCheckKeyDuplicates(message);
      break;
    case "checkPair":
      handleCheckPair(message);
      break;
    case "evaluateRules": {
      const { dataset } = state();
      const started = performance.now();
      const results = (message as EvaluateRulesRequest).rules.map((rule) => evaluateRule(rule, dataset.columns, dataset.rowCount));
      post({ type: "rulesEvaluated", requestId: message.requestId, results, ms: performance.now() - started });
      break;
    }
    case "countPair": {
      const { dataset } = state();
      const result = computePairViolations(dataset.columns, message.columnA, message.columnB, message.operator, 0, dataset.rowCount);
      post({ type: "pairCount", requestId: message.requestId, violations: result.violations, compared: result.compared });
      break;
    }
    case "setNumberLocale":
      handleSetNumberLocale(message);
      break;
    case "getStats":
      handleGetStats(message);
      break;
    case "getChartBins":
      handleGetChartBins(message);
      break;
    case "getRelLine":
      handleGetRelLine(message);
      break;
    case "getGroupedBins":
      handleGetGroupedBins(message);
      break;
    case "getMissingness":
      handleGetMissingness(message);
      break;
    case "getChartSeries":
      handleGetChartSeries(message);
      break;
    case "getBoxStats":
      handleGetBoxStats(message);
      break;
    case "getSliceBreakdown":
      handleGetSliceBreakdown(message);
      break;
    case "getCrosstab":
      handleGetCrosstab(message);
      break;
    case "getCorrelation":
      handleGetCorrelation(message);
      break;
    case "getAggregate":
      handleGetAggregate(message);
      break;
    case "getPivot":
      handleGetPivot(message);
      break;
    case "getCoMissingness":
      handleGetCoMissingness(message);
      break;
    case "getGroupAnomalies":
      handleGetGroupAnomalies(message);
      break;
    case "getOutlierAnalysis":
      handleGetOutlierAnalysis(message);
      break;
    case "getClusterAnalysis":
      handleGetClusterAnalysis(message);
      break;
    case "getDependencies":
      handleGetDependencies(message);
      break;
    case "getHierarchy":
      handleGetHierarchy(message);
      break;
    case "getDrivers":
      handleGetDrivers(message);
      break;
    case "getRuleFindings": {
      const started = performance.now();
      const findings = computeRuleFindings(state().dataset.columns, message.pairs, sortedIds);
      post({ type: "ruleFindings", requestId: message.requestId, findings, ms: performance.now() - started });
      break;
    }
    case "getRelationships":
      handleGetRelationships(message);
      break;
    case "getTimeSeries":
      handleGetTimeSeries(message);
      break;
    case "getTimeSeriesExample":
      handleGetTimeSeriesExample(message);
      break;
    case "getColumnNetwork":
      handleGetColumnNetwork(message);
      break;
    case "scanSensitive":
      await handleScanSensitive(message);
      break;
    case "getRowsAffected":
      handleGetRowsAffected(message);
      break;
    case "getExceptions":
      handleGetExceptions(message);
      break;
    case "qualityReportXlsx":
      await handleQualityReportXlsx(message);
      break;
    case "cancelScan":
      cancelledScans.add(message.scanId);
      break;
    case "getColumnSample":
      handleGetColumnSample(message);
      break;
    case "getDateAudit":
      handleGetDateAudit(message);
      break;
    case "getValueSuggestions":
      handleGetValueSuggestions(message);
      break;
    case "getTextProfile":
      handleGetTextProfile(message);
      break;
    case "getDistributionChanges":
      handleGetDistributionChanges(message);
      break;
    case "getSimilarClusters":
      handleGetSimilarClusters(message);
      break;
    case "getGridCounts":
      handleGetGridCounts(message);
      break;
    case "getAnimation":
      handleGetAnimation(message);
      break;
    case "getErrorBars":
      await handleGetErrorBars(message);
      break;
    case "setRegions":
      regionFile = message.features === null ? null : { features: message.features, bounds: message.bounds, index: null };
      break;
    case "suggestRegionJoin":
      handleSuggestRegionJoin(message);
      break;
    case "getRegionValues":
      handleGetRegionValues(message);
      break;
    case "renameHeaders":
      handleRenameHeaders(message);
      break;
    case "cleanColumns":
      handleCleanColumns(message);
      break;
    case "setNullPolicy":
      handleSetNullPolicy(message);
      break;
    case "resolveNullsAll":
      handleResolveNullsAll(message);
      break;
    case "transform":
      handleTransform(message);
      break;
    case "previewTransform":
      handlePreviewTransform(message);
      break;
    case "knnPlan":
      handleKnnPlan(message);
      break;
    case "getExcludedRows":
      post({ type: "excludedRows", requestId: message.requestId, ids: [...excludedIds] });
      break;
    case "knnEvaluate":
      handleKnnEvaluate(message);
      break;
    case "previewClean":
      handlePreviewClean(message);
      break;
    case "startExport":
      if (message.scope === "all") {
        const { dataset: current } = state();
        const all = new BitSet(current.rowCount);
        all.setAll();
        exportIds = withoutExcluded(all).toIndices();
      } else {
        exportIds = sortedIds.slice();
      }
      post({ type: "exportStarted", requestId: message.requestId, total: exportIds.length });
      break;
    case "getChartGroups": {
      const { dataset } = state();
      const groups: Record<number, { labels: string[]; counts: number[] }> = {};
      for (const index of message.columns) {
        const column = dataset.columns[index];
        if (column === undefined || column.role === "provenance") continue;
        if (isGroupableColumn(column.type, column.stats.distinct)) {
          groups[index] = column.categorySummary();
        }
      }
      post({ type: "chartGroups", requestId: message.requestId, groups });
      break;
    }
    case "getXlsx": {
      const { dataset } = state();
      const ids = exportIds ?? sortedIds;
      const start = Math.max(0, message.start);
      const end = Math.min(message.end, ids.length);
      const built = await buildXlsxWorkbook(dataset, ids, start, end, message.title, message.options);
      const bytes = built.bytes.buffer.slice(built.bytes.byteOffset, built.bytes.byteOffset + built.bytes.byteLength) as ArrayBuffer;
      post({ type: "xlsx", requestId: message.requestId, bytes, rows: built.rows, sheets: built.sheets, truncated: built.truncated }, [bytes]);
      break;
    }
    case "getCsv": {
      const { dataset } = state();
      const ids = exportIds ?? sortedIds;
      const start = Math.max(0, message.start);
      const end = Math.min(message.end, ids.length);
      post({
        type: "csv",
        requestId: message.requestId,
        start,
        text: buildCsv(dataset, ids, start, end, start === 0, message.options),
      });
      break;
    }
  }
}

function state(): { dataset: Dataset; engine: QueryEngine } {
  if (dataset === null || engine === null) throw new Error("No dataset loaded");
  return { dataset, engine };
}

/** Re-applies active specials (global and per-column) onto a rebuilt engine. */
function applySpecials(target: QueryEngine): void {
  for (const kind of specials) target.setSpecial(kind, true);
  for (const [column, kinds] of columnSpecials) {
    for (const kind of kinds) target.setColumnSpecial(column, kind, true);
  }
}

/**
 * Duplicates view: when the duplicates toggle is on and no explicit sort is
 * active, rows are ordered by content hash so identical rows sit together.
 */
function computeSortedIds(bits: BitSet): Uint32Array {
  const usable = withoutExcluded(bits);
  shuffledOrder = false;
  const ids = specials.has("duplicates") && rankAsc === null ? orderByDuplicates(usable) : orderIds(usable, rankAsc, sortDir);
  // Both orderings build a fresh array, so reversing in place is safe.
  return applyRowLimit(reversedOrder ? ids.reverse() : ids);
}

function orderByDuplicates(bits: BitSet): Uint32Array {
  const { dataset } = state();
  if (duplicateRank === null) {
    const rank = new Uint32Array(dataset.rowCount);
    for (let i = 0; i < rank.length; i++) rank[i] = i;
    const hashes = dataset.rowHashes;
    rank.sort((a, b) => {
      const ha = hashes[a];
      const hb = hashes[b];
      return ha === hb ? a - b : ha - hb;
    });
    duplicateRank = rank;
  }

  const out = new Uint32Array(bits.count());
  let k = 0;
  for (let i = 0; i < duplicateRank.length; i++) {
    const row = duplicateRank[i];
    if (bits.get(row)) out[k++] = row;
  }
  return out;
}

/** True where a row starts a new duplicate group (for separators). */
function groupFlags(start: number, end: number): boolean[] | undefined {
  if (!specials.has("duplicates") || rankAsc !== null || dataset === null) return undefined;
  const boundedEnd = Math.min(end, sortedIds.length);
  const flags: boolean[] = new Array(Math.max(0, boundedEnd - start));
  const hashes = dataset.rowHashes;
  for (let i = start; i < boundedEnd; i++) {
    flags[i - start] =
      i === 0 || hashes[sortedIds[i]] !== hashes[sortedIds[i - 1]];
  }
  return flags;
}

/** Bit 0 marks a row that belongs to a duplicate group. */
function rowFlagsSlice(start: number, end: number): Uint8Array {
  if (dataset === null) return new Uint8Array(0);
  const boundedEnd = Math.min(end, sortedIds.length);
  const flags = new Uint8Array(Math.max(0, boundedEnd - start));
  for (let i = start; i < boundedEnd; i++) {
    flags[i - start] = dataset.duplicateBits.get(sortedIds[i]) ? 1 : 0;
  }
  return flags;
}

/** xorshift32 Fisher–Yates over the current result ids; ~10ms at millions. */
function shuffleInPlace(ids: Uint32Array): void {
  let state = (Date.now() ^ Math.floor(Math.random() * 0x1_0000_0000)) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  for (let i = ids.length - 1; i > 0; i--) {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    const j = state % (i + 1);
    const swap = ids[i];
    ids[i] = ids[j];
    ids[j] = swap;
  }
}

function handleShuffle(message: { requestId: number; limit?: number }): void {
  const { engine } = state();
  rankColumn = -1;
  rankAsc = null;
  sortDir = 1;
  duplicateRank = null;
  reversedOrder = false;
  // Recompute from the filters so repeated shuffles always sample the full
  // current result set (a previous sample must not shrink the pool). First / last N
  // then reads the shuffle, so "first 100" is a random 100.
  const keepLimit = rowLimit;
  rowLimit = null;
  sortedIds = computeSortedIds(engine.evaluateBits(filters));
  rowLimit = keepLimit;
  shuffleInPlace(sortedIds);
  sortedIds = applyRowLimit(sortedIds);
  shuffledOrder = true;

  const limit = message.limit;
  if (
    limit !== undefined &&
    Number.isFinite(limit) &&
    limit > 0 &&
    limit < sortedIds.length
  ) {
    sortedIds = sortedIds.slice(0, Math.floor(limit));
  }

  post({
    type: "shuffled",
    requestId: message.requestId,
    count: sortedIds.length,
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

/** Flags the in-flight load; the build loop stops at its next checkpoint. */
function handleCancelLoad(): void {
  if (activeLoad !== null) activeLoad.cancelled = true;
}

async function handleLoad(message: LoadRequest): Promise<void> {
  setDateTieBreak(message.conventions?.dateOrder ?? null);
  setNumberLocale(message.conventions?.numberFormat ?? "");
  const started = performance.now();
  const active = { requestId: message.requestId, cancelled: false };
  activeLoad = active;
  const cancelled = (): boolean => active.cancelled;
  const cancelNow = (): void => {
    post({ type: "loadCancelled", requestId: message.requestId });
  };

  try {
    // Parquet is decoded lazily inside the worker; every other format goes
    // through the shared text/table ingest path.
    let ingested: IngestResult | null;
    if (message.files !== undefined && message.files.length > 1) {
      ingested = await ingestFilesAsync(
        message.files,
        {
          name: message.name,
          delimiter: message.delimiter,
          hasHeaders: message.hasHeaders,
          maxRows: message.maxRows,
          headerLayout: message.headerLayout,
          deferStats: message.deferStats,
          onProgress: (progress) => postLoadProgress(message.requestId, progress),
        },
        { cancelled },
      );
    } else if (message.buffer !== undefined && isParquetName(message.name)) {
      postLoadProgress(message.requestId, { phase: "read", detail: "Reading parquet…" });
      const grid = await readParquetGrid(message.buffer);
      if (cancelled()) {
        cancelNow();
        return;
      }
      postLoadProgress(message.requestId, { phase: "infer", detail: "Inferring schema…" });
      // Measured before the build: buildDatasetAsync clears each row once it is read, to free memory.
      const ragged = measureRagged(grid.rows, grid.headers.length);
      const dataset = await buildDatasetAsync(
        message.name,
        grid.headers,
        grid.rows,
        (progress) =>
          postLoadProgress(message.requestId, { ...progress, phase: progress.phase ?? "build" }),
        "dot",
        { shouldCancel: cancelled, deferStats: message.deferStats },
      );
      if (dataset === null) {
        cancelNow();
        return;
      }
      ingested = {
        dataset,
        encoding: null,
        delimiter: null,
        ragged,
        // A big file's metrics (duplicates, outliers) are left for the page to finalise; without this flag it never asks.
        deferredStats: message.deferStats === true,
      };
    } else {
      // Small synchronous loads complete before a cancel could ever arrive;
      // file buffers and large pastes/tables use the cancellable chunked path.
      const tableCells =
        message.table === undefined
          ? 0
          : message.table.rows.length * Math.max(1, message.table.rows[0]?.length ?? 1);
      const cancellable =
        message.buffer !== undefined ||
        tableCells > 50_000 ||
        (message.text !== undefined && message.text.length > 1_000_000);
      const options = {
        name: message.name,
        delimiter: message.delimiter,
        hasHeaders: message.hasHeaders,
        text: message.text,
        buffer: message.buffer,
        table: message.table,
        maxRows: message.maxRows,
        headerLayout: message.headerLayout,
        deferStats: message.deferStats,
        onProgress: (progress: IngestProgress) => postLoadProgress(message.requestId, progress),
      };
      ingested = cancellable
        ? await ingestDatasetAsync(options, { cancelled })
        : ingestDataset(options);
    }

    if (ingested === null || cancelled()) {
      cancelNow();
      return;
    }
    if (message.append === true && dataset !== null) {
      postLoadProgress(message.requestId, { phase: "build", detail: "Appending rows…" });
      const combined = await appendToCurrent(dataset, ingested.dataset, message.name, cancelled);
      if (combined === null) {
        cancelNow();
        return;
      }
      ingested = { ...ingested, dataset: combined };
    }

    const { dataset: next, encoding, ragged, delimiter } = ingested;
    dataset = next;
    resetWorkingState();
    engine = new QueryEngine(next);
    datasetSource =
      message.append === true || (message.files !== undefined && message.files.length > 1)
        ? "multi"
        : message.buffer !== undefined || (message.files !== undefined && message.files.length > 0)
          ? "file"
          : "paste";
    datasetFiles = ingested.files ?? [];
    datasetEncoding = encoding;
    datasetDelimiter = delimiter;
    datasetRagged = ragged;
    reversedOrder = false;
    shuffledOrder = false;
    rowLimit = null;
    sortedIds = engine.evaluate(filters);

    postLoadProgress(message.requestId, { phase: "ready", detail: "Ready" });
    post({
      type: "loaded",
      requestId: message.requestId,
      name: next.name,
      headers: next.columns.map((column) => column.name),
      rowCount: next.rowCount,
      columnCount: next.columnCount,
      columns: next.columns.map((column, index) => metaFor(next, column, index)),
      stats: next.stats,
      statsPending: ingested.deferredStats === true,
      ingestMs: performance.now() - started,
      source: datasetSource,
      files: datasetFiles.length > 0 ? datasetFiles : undefined,
      encoding: datasetEncoding,
      delimiter: datasetDelimiter,
      ragged: datasetRagged,
    });
  } finally {
    if (activeLoad === active) activeLoad = null;
  }
}

/**
 * Load more → Append: the loaded data as it is now (cleans and new columns
 * included, deleted rows left out) with the new file's rows under it. Columns
 * line up by name, exactly first, then ignoring case, spaces and punctuation;
 * a column only one side has is empty on the other. `_input_filename` says
 * where each row came from (the loaded data's name when it had none).
 */
async function appendToCurrent(current: Dataset, added: Dataset, addedName: string, cancelled: () => boolean): Promise<Dataset | null> {
  const isSource = (name: string): boolean => /^_input_filename$/i.test(name);
  const headers = current.columns.map((column) => column.name);
  const take = new Array<number>(headers.length).fill(-1);
  const extra: number[] = [];
  added.columns.forEach((column, index) => {
    if (isSource(column.name)) return;
    let at = headers.indexOf(column.name);
    if (at < 0 || take[at] >= 0) at = headers.findIndex((name, i) => take[i] < 0 && i < current.columns.length && columnNameKey(name) === columnNameKey(column.name));
    if (at >= 0 && take[at] < 0) take[at] = index;
    else extra.push(index);
  });
  for (const index of extra) {
    headers.push(added.columns[index]!.name);
    take.push(index);
  }
  let source = headers.findIndex(isSource);
  const hadSource = source >= 0;
  if (!hadSource) {
    headers.push("_input_filename");
    take.push(-1);
    source = headers.length - 1;
  }
  const width = headers.length;
  const rows: string[][] = [];
  const own = current.columns;
  for (let r = 0; r < current.rowCount; r++) {
    if (excludedIds.has(r)) continue;
    const row = new Array<string>(width).fill("");
    for (let c = 0; c < own.length; c++) row[c] = own[c]!.raw[r]!;
    if (!hadSource) row[source] = current.name;
    rows.push(row);
  }
  for (let r = 0; r < added.rowCount; r++) {
    const row = new Array<string>(width);
    for (let c = 0; c < width; c++) row[c] = c === source ? addedName : take[c]! >= 0 ? added.columns[take[c]!]!.raw[r]! : "";
    rows.push(row);
  }
  return buildDatasetAsync(`${current.name} + ${addedName}`, headers, rows, () => undefined, "dot", { shouldCancel: cancelled });
}

/** Each dataset's memory estimate, kept until the dataset is replaced (a clean or a transform makes a new one). */
const footprints = new WeakMap<Dataset, number>();

function datasetBytes(current: Dataset): number {
  let bytes = footprints.get(current);
  if (bytes === undefined) {
    bytes = estimateTableBytes(current.columns, current.rowCount);
    footprints.set(current, bytes);
  }
  return bytes;
}

/** A cleaned column's original, kept for undo: estimated once. */
const columnFootprints = new WeakMap<ColumnData, number>();

function columnBytes(column: ColumnData): number {
  let bytes = columnFootprints.get(column);
  if (bytes === undefined) {
    bytes = estimateTableBytes([column], column.raw.length);
    columnFootprints.set(column, bytes);
  }
  return bytes;
}

/** What the worker holds, in four parts, for the memory gauge. */
function memoryBreakdown(): { dataBytes: number; undoBytes: number; cacheBytes: number; compareBytes: number } {
  const typed = (array: { byteLength: number } | null | undefined): number => array?.byteLength ?? 0;
  const dataBytes = dataset === null ? 0 : datasetBytes(dataset);
  let undoBytes = transformSource === null || transformSource === dataset ? 0 : datasetBytes(transformSource);
  for (const source of cleanSource.values()) undoBytes += columnBytes(source);
  let cacheBytes = typed(sortedIds) + typed(rankAsc) + typed(exportIds) + typed(duplicateRank);
  if (dataset !== null) for (const column of dataset.columns) cacheBytes += column.cacheBytes();
  let compareBytes = 0;
  if (compare !== null) {
    compareBytes = datasetBytes(compare.b);
    for (const column of compare.b.columns) compareBytes += column.cacheBytes();
    const run = compare.run;
    if (run !== undefined) {
      compareBytes += typed(run.match.aRow) + typed(run.match.bRow) + typed(run.match.status);
      for (const bits of run.match.changed) compareBytes += bits.words.byteLength;
      for (const positions of run.filtered.values()) compareBytes += positions.byteLength;
    }
  }
  return { dataBytes, undoBytes, cacheBytes, compareBytes };
}

/** Compare mode: B beside the loaded data (A), and the last match with its filtered row lists. */
let compare: {
  b: Dataset;
  bSide: CompareSide;
  run?: { a: CompareSide; pairing: ColumnPairing; match: MatchResult; filtered: Map<string, Int32Array>; keyPairs: number[]; shift?: ShiftReport; diffs?: { op: DiffOp; summary: DiffSummary[]; sorted?: { key: string; positions: Int32Array } } };
} | null = null;

function compareRun(): NonNullable<NonNullable<typeof compare>["run"]> {
  const run = compare?.run;
  if (run === undefined) throw new Error("Nothing compared yet");
  return run;
}

function filteredRows(filter: RowFilter): Int32Array {
  const run = compareRun();
  const key = `${filter.show}:${filter.pairs.join(",")}`;
  let positions = run.filtered.get(key);
  if (positions === undefined) {
    positions = filterPositions(run.match, filter);
    run.filtered.set(key, positions);
  }
  return positions;
}

function handleCompareRows(message: CompareRowsRequest): void {
  const run = compareRun();
  const window = rowWindow(run.a, compare!.bSide, run.pairing, run.match, filteredRows(message.filter), message.start, message.end);
  post({ type: "compareRows", requestId: message.requestId, window });
}

function handleCompareDiffs(message: CompareDiffsRequest): void {
  const run = compareRun();
  const b = compare!.bSide;
  const matched = filteredRows({ show: "matched", pairs: [] });
  const columns = diffColumns(run.a, b, run.pairing);
  // The summaries (and so the colour scale) are worked out once per operation, over every matched row.
  if (run.diffs === undefined || run.diffs.op !== message.op) {
    run.diffs = { op: message.op, summary: summariseDiffs(run.a, b, run.pairing, columns, matched, run.match, message.op) };
  }
  // Only the rows that changed (the default), ordered by the size of the change in one column: the one with most changes unless another was chosen.
  const changed = filteredRows({ show: "changed", pairs: [] });
  const base = message.changedOnly === true ? changed : matched;
  const dir = message.sort?.dir ?? "desc";
  const sortPair = message.sort === undefined ? null : (message.sort.pair ?? mostChangedColumn(columns, run.match));
  let positions = base;
  if (sortPair !== null && columns.some((column) => column.pair === sortPair)) {
    const key = `${message.op}:${message.changedOnly === true}:${sortPair}:${dir}`;
    if (run.diffs.sorted?.key !== key) run.diffs.sorted = { key, positions: sortDiffPositions(run.a, b, run.pairing, run.match, sortPair, base, message.op, dir) };
    positions = run.diffs.sorted.positions;
  }
  const window = diffWindow(run.a, b, run.pairing, run.match, columns, run.match.mode === "key" ? run.keyPairs : [], positions, message.start, message.end, message.op);
  const labelName = run.match.mode === "key" ? run.keyPairs.map((index) => run.a.columns[run.pairing.pairs[index]!.a]!.name).join(" · ") : "Row";
  post(
    { type: "compareDiffs", requestId: message.requestId, columns, summary: run.diffs.summary, labelName, start: window.start, total: window.total, labels: window.labels, values: window.values, matchedTotal: matched.length, changedTotal: changed.length, sortPair, sortDir: dir },
    [window.values.buffer],
  );
}

function handleCompareFind(message: CompareFindRequest): void {
  const run = compareRun();
  post({ type: "compareFound", requestId: message.requestId, index: findDifference(run.match, filteredRows(message.filter), message.from, message.dir) });
}

/** A as compare mode sees it: the loaded data as it is now, without rows that were deleted. */
function compareSideA(current: Dataset): CompareSide {
  const columns = current.columns.map(compareColumn);
  if (excludedIds.size === 0) return { name: current.name, rowCount: current.rowCount, columns };
  const keep: number[] = [];
  for (let row = 0; row < current.rowCount; row++) if (!excludedIds.has(row)) keep.push(row);
  return {
    name: current.name,
    rowCount: keep.length,
    columns: columns.map((column) => {
      const raw = keep.map((row) => column.raw[row]);
      let nums: Float64Array | null = null;
      return {
        name: column.name,
        type: column.type,
        raw,
        isEmpty: (row: number) => column.isEmpty(keep[row]),
        numbers: () => {
          if (nums === null) {
            const all = column.numbers();
            nums = Float64Array.from(keep, (row) => all[row]);
          }
          return nums;
        },
      };
    }),
  };
}

function sideInfo(side: CompareSide): CompareSideInfo {
  return { name: side.name, rowCount: side.rowCount, columns: side.columns.map((column) => ({ name: column.name, type: column.type })) };
}

async function handleCompareLoad(message: CompareLoadRequest): Promise<void> {
  let b: Dataset | null;
  if (message.buffer !== undefined && isParquetName(message.name)) {
    const grid = await readParquetGrid(message.buffer);
    b = await buildDatasetAsync(message.name, grid.headers, grid.rows, () => undefined, "dot", {});
  } else {
    const ingested = await ingestDatasetAsync({
      name: message.name,
      delimiter: message.delimiter,
      hasHeaders: message.hasHeaders,
      text: message.text,
      buffer: message.buffer,
      ...(message.headerLayout === undefined ? {} : { headerLayout: message.headerLayout }),
    });
    b = ingested?.dataset ?? null;
  }
  if (b === null) throw new Error(`Could not read ${message.name}`);
  compare = { b, bSide: { name: b.name, rowCount: b.rowCount, columns: b.columns.map(compareColumn) } };
  handleCompareSetup({ type: "compareSetup", requestId: message.requestId, manual: [], rules: DEFAULT_RULES });
}

function handleCompareSetup(message: CompareSetupRequest): void {
  const started = performance.now();
  const { dataset: current } = state();
  if (compare === null) throw new Error("No dataset to compare with");
  const a = compareSideA(current);
  let pairing = pairColumns(a, compare.bSide, message.manual, message.ignore);
  let keys = suggestKeys(a, compare.bSide, pairing, message.rules);
  // A column only A has and one only B has, with the same values: the same column renamed. With one such pair, and no key until it is paired, it is paired here; otherwise it is only suggested.
  let suggestions = suggestColumnPairs(a, compare.bSide, pairing, message.rules);
  let autoPaired: PairSuggestion | null = null;
  const only = suggestions.length === 1 ? suggestions[0]! : null;
  if (only !== null && only.keyLike && keys.length === 0 && message.autoPair !== false) {
    const paired = pairColumns(a, compare.bSide, [...message.manual, { a: only.a, b: only.b }], message.ignore);
    const pairedKeys = suggestKeys(a, compare.bSide, paired, message.rules);
    const index = paired.pairs.findIndex((pair) => pair.a === only.a && pair.b === only.b);
    if (pairedKeys.some((key) => key.pairs.length === 1 && key.pairs[0] === index)) {
      pairing = paired;
      keys = pairedKeys;
      autoPaired = only;
      suggestions = [];
    }
  }
  post({
    type: "compareSetup",
    requestId: message.requestId,
    a: sideInfo(a),
    b: sideInfo(compare.bSide),
    pairing,
    keys,
    keyStats: keyColumnStats(a, compare.bSide, pairing, message.rules),
    pairSuggestions: suggestions,
    autoPaired,
    ms: performance.now() - started,
  });
}

function handleCompareRun(message: CompareRunRequest): void {
  const started = performance.now();
  const { dataset: current } = state();
  if (compare === null) throw new Error("No dataset to compare with");
  const a = compareSideA(current);
  const pairing = pairColumns(a, compare.bSide, message.manual, message.ignore);
  const keyPairs = message.keyPairs === null ? null : message.keyPairs.map((index) => pairing.pairs[index]).filter((pair): pair is ColumnPair => pair !== undefined);
  const match = matchRows(a, compare.bSide, pairing, keyPairs, message.rules, message.byPosition === true, message.fuzzy == null ? null : { threshold: message.fuzzy.threshold, rejected: new Set(message.fuzzy.rejected) });
  compare.run = { a, pairing, match, filtered: new Map(), keyPairs: message.keyPairs ?? [] };
  post({
    type: "compareResult",
    requestId: message.requestId,
    report: buildReport(a, compare.bSide, pairing, match),
    ms: performance.now() - started,
  });
}

/** Everything built on the loaded table, reset when a new one loads or the data is cleared. */
function resetWorkingState(): void {
  compare = null;
  engine = null;
  filters.clear();
  preparedColumns.clear();
  rankColumn = -1;
  rankAsc = null;
  sortDir = 1;
  exportIds = null;
  duplicateRank = null;
  specials.clear();
  columnSpecials.clear();
  clearExclusions();
  histogramCache.clear();
  cleanSource.clear();
  cleanOpsApplied.clear();
  resetChangedCells();
  nullPolicies.clear();
  numberLocales.clear();
  typeOverrides.clear();
  transformSource = null;
  transformOps = [];
}

function handleFinalizeStats(message: FinalizeStatsRequest): void {
  const { dataset: current } = state();
  const started = performance.now();
  const finalized = recomputeDatasetStats(current, (phase, currentStep, total) => {
    post({
      type: "progress",
      requestId: message.requestId,
      phase: "stats",
      detail: `${phase} (${currentStep}/${total}).`,
      current: currentStep,
      total,
    });
  });
  dataset = finalized.dataset;
  engine = new QueryEngine(finalized.dataset);
  applySpecials(engine);
  duplicateRank = null;
  histogramCache.clear();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  const queryMs = performance.now() - started;
  post({
    type: "datasetStats",
    requestId: message.requestId,
    stats: finalized.result.stats,
    columns: finalized.dataset.columns.map((column, index) =>
      metaFor(finalized.dataset, column, index),
    ),
    count: sortedIds.length,
    queryMs,
    facets: computeFacets(finalized.dataset, engine, bits),
    histograms: computeHistograms(finalized.dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}
/** Columns whose one-off preparation (see preparationKey) already ran for this table. */
const preparedColumns = new Set<string>();

/** On a first use of a column's filter kind, tells the page the preparation started; the caller posts the matching "active: false". */
function beginPreparation(column: number, filter: ColumnFilter | null): boolean {
  const key = preparationKey(filter);
  if (key === null || !preparedColumns.add(`${column}:${key}`)) return false;
  post({ type: "progress", phase: "index", column, active: true });
  return true;
}

function handleSetFilter(message: SetFilterRequest): void {
  const { dataset, engine } = state();

  const preparing = beginPreparation(message.column, message.filter);

  if (message.filter === null) filters.delete(message.column);
  else filters.set(message.column, message.filter);

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  if (preparing) post({ type: "progress", phase: "index", column: message.column, active: false });
  sortedIds = computeSortedIds(bits);
  const queryMs = performance.now() - started;
  const preview = message.preview === true;
  post({
    type: "results",
    requestId: message.requestId,
    count: sortedIds.length,
    queryMs,
    facets: preview ? {} : computeFacets(dataset, engine, bits),
    histograms: preview ? {} : computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

function handleSetFilters(message: SetFiltersRequest): void {
  const { dataset, engine } = state();
  const preparedNow: number[] = [];
  for (const entry of message.filters) {
    const filter = entry.filter;
    if (beginPreparation(entry.column, filter)) preparedNow.push(entry.column);
    if (filter === null) filters.delete(entry.column);
    else filters.set(entry.column, filter);
  }
  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  for (const column of preparedNow) post({ type: "progress", phase: "index", column, active: false });
  sortedIds = computeSortedIds(bits);
  const queryMs = performance.now() - started;
  const preview = message.preview === true;
  post({
    type: "results",
    requestId: message.requestId,
    count: sortedIds.length,
    queryMs,
    facets: preview ? {} : computeFacets(dataset, engine, bits),
    histograms: preview ? {} : computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}
function handleClearFilters(message: { requestId: number }): void {
  const { dataset, engine } = state();
  filters.clear();
  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  const queryMs = performance.now() - started;
  post({
    type: "results",
    requestId: message.requestId,
    count: sortedIds.length,
    queryMs,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

function handleSetSpecial(message: {
  requestId: number;
  kind: SpecialKind;
  active: boolean;
  column?: number;
}): void {
  const { dataset, engine } = state();
  if (message.column !== undefined && message.kind !== "duplicates") {
    const kind = message.kind as ColumnSpecialKind;
    engine.setColumnSpecial(message.column, kind, message.active);
    let kinds = columnSpecials.get(message.column);
    if (message.active) {
      if (kinds === undefined) {
        kinds = new Set();
        columnSpecials.set(message.column, kinds);
      }
      kinds.add(kind);
    } else if (kinds !== undefined) {
      kinds.delete(kind);
      if (kinds.size === 0) columnSpecials.delete(message.column);
    }
  } else {
    if (message.kind === "pattern" || message.kind === "dateDayFirst" || message.kind === "dateMonthFirst" || message.kind === "mojibake") {
      // Column-only special: without a column there is nothing to intersect.
      return;
    }
    engine.setSpecial(message.kind, message.active);
    if (message.active) specials.add(message.kind);
    else specials.delete(message.kind);
  }

  // Grouping takes over the ordering; drop any column sort so identical rows
  // are actually adjacent.
  if (message.kind === "duplicates" && message.active) {
    rankColumn = -1;
    rankAsc = null;
    sortDir = 1;
  }

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "results",
    requestId: message.requestId,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

function handleSort(message: SortRequest): void {
  const { dataset, engine } = state();

  if (message.column < 0) {
    rankColumn = -1;
    rankAsc = null;
    sortDir = 1;
  } else {
    if (message.column !== rankColumn) {
      post({ type: "progress", phase: "sort", column: message.column, active: true });
      rankAsc = buildRank(dataset, message.column);
      rankColumn = message.column;
      post({ type: "progress", phase: "sort", column: message.column, active: false });
    }
    sortDir = message.dir;
  }
  if (message.reversed !== undefined) reversedOrder = message.reversed;
  if (message.rowLimit !== undefined) rowLimit = message.rowLimit !== null && message.rowLimit.n > 0 ? { from: message.rowLimit.from, n: Math.floor(message.rowLimit.n) } : null;

  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "sorted",
    requestId: message.requestId,
    count: sortedIds.length,
    column: rankColumn,
    dir: sortDir,
    reversed: reversedOrder,
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

function rowsSlice(start: number, end: number): string[][] {
  if (dataset === null) return [];
  const boundedStart = Math.max(0, start);
  const boundedEnd = Math.min(end, sortedIds.length);
  const columns = dataset.columns;
  const rows: string[][] = [];
  for (let i = boundedStart; i < boundedEnd; i++) {
    const rowIndex = sortedIds[i];
    const row = new Array<string>(columns.length);
    for (let c = 0; c < columns.length; c++) row[c] = columns[c].raw[rowIndex];
    rows.push(row);
  }
  return rows;
}

function handleGetRowIds(message: GetRowIdsRequest): void {
  const start = Math.max(0, message.start);
  const ids = sortedIds.slice(start, Math.max(start, Math.min(message.end, sortedIds.length)));
  post({ type: "rowIds", requestId: message.requestId, start, ids }, [ids.buffer]);
}

/** Counts for "Limit to a range": every row, as the clip step applies to every row, not just the filtered ones. */
function handleCountOutside(message: CountOutsideRequest): void {
  const { dataset } = state();
  const counts = message.limits.map(({ column, min, max }) => {
    let below = 0;
    let above = 0;
    const numbers = dataset.columns[column]?.numbers();
    if (numbers !== undefined) {
      for (let row = 0; row < numbers.length; row++) {
        const value = numbers[row]!;
        if (!Number.isFinite(value)) continue;
        if (min !== null && value < min) below++;
        else if (max !== null && value > max) above++;
      }
    }
    return { column, below, above };
  });
  post({ type: "countOutside", requestId: message.requestId, counts });
}

/** Full-range bins (not the chart's p1–p99 range): the extremes are exactly what a limit cuts. */
function handleLimitBins(message: LimitBinsRequest): void {
  const { dataset } = state();
  const bins = Math.max(1, Math.min(200, Math.round(message.bins)));
  const columns = message.columns.flatMap((column) => {
    const numbers = dataset.columns[column]?.numbers();
    if (numbers === undefined) return [];
    let min = Infinity;
    let max = -Infinity;
    for (let row = 0; row < numbers.length; row++) {
      const value = numbers[row]!;
      if (!Number.isFinite(value)) continue;
      if (value < min) min = value;
      if (value > max) max = value;
    }
    if (!(max >= min)) return [];
    const counts = new Array<number>(bins).fill(0);
    const scale = max > min ? bins / (max - min) : 0;
    for (let row = 0; row < numbers.length; row++) {
      const value = numbers[row]!;
      if (Number.isFinite(value)) counts[Math.min(bins - 1, Math.floor((value - min) * scale))]!++;
    }
    return [{ column, min, max, counts }];
  });
  post({ type: "limitBins", requestId: message.requestId, columns });
}

function handleFindRow(message: FindRowRequest): void {
  const exists = dataset !== null && message.row >= 0 && message.row < dataset.rowCount;
  post({ type: "rowPosition", requestId: message.requestId, position: exists ? sortedIds.indexOf(message.row) : -1, exists });
}

/** Rows a formula preview checks: all of them up to this many, else an even sample. */
const FORMULA_PREVIEW_CHECK = 200_000;

function handlePreviewFormula(message: PreviewFormulaRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const columns = dataset.columns;
  const compiled = compileFormula(message.formula, columns.map((c) => ({ name: c.name, type: c.type })));
  if (!compiled.ok) {
    post({ type: "formulaPreview", requestId: message.requestId, ok: false, error: compiled.error, at: compiled.at, end: compiled.end, ms: performance.now() - started });
    return;
  }
  const shown = Array.from(sortedIds.subarray(0, 20));
  const head = evaluateFormula(compiled, columns, dataset.rowCount, shown);
  const total = dataset.rowCount;
  const step = Math.max(1, Math.ceil(total / FORMULA_PREVIEW_CHECK));
  const sample: number[] = [];
  for (let row = 0; row < total; row += step) sample.push(row);
  const all = evaluateFormula(compiled, columns, total, step === 1 ? null : sample);
  post({
    type: "formulaPreview",
    requestId: message.requestId,
    ok: true,
    columnType: all.type,
    inputs: compiled.refs.map((index) => columns[index]!.name),
    rows: shown.map((row, k) => ({ value: head.raw[k] ?? "", inputs: compiled.refs.map((index) => columns[index]!.raw[row] ?? "") })),
    errors: [...all.errors.entries()].sort((a, b) => b[1] - a[1]),
    errorRows: all.errorCount,
    blanks: all.blanks,
    checked: step === 1 ? total : sample.length,
    total,
    ms: performance.now() - started,
  });
}

function handleGetOrder(message: GetOrderRequest): void {
  // Empty cells in the sorted column sit at the end of the order; the Table offers to hide them.
  let emptyAtEnd = 0;
  const mask = rankColumn >= 0 ? dataset?.columns[rankColumn]?.nullMask : undefined;
  if (mask !== undefined && !shuffledOrder) for (let i = 0; i < sortedIds.length; i++) if (mask.get(sortedIds[i])) emptyAtEnd++;
  post({ type: "order", requestId: message.requestId, column: rankColumn, dir: sortDir, reversed: reversedOrder, shuffled: shuffledOrder, rowLimit, emptyAtEnd });
}

function handleGetRows(message: GetRowsRequest): void {
  const start = Math.max(0, message.start);
  post({
    type: "rows",
    requestId: message.requestId,
    start,
    rows: rowsSlice(start, message.end),
    groups: groupFlags(start, message.end),
    flags: rowFlagsSlice(start, message.end),
    changed: changedFlagsSlice(start, message.end) ?? undefined,
  });
}

function handleSetType(message: SetTypeRequest): void {
  const { dataset, engine } = state();
  const column = dataset.columns[message.column];
  column.setType(message.columnType, true);
  typeOverrides.set(message.column, message.columnType);
  dataset.applyAnomalies(computeAnomalies(dataset.columns, dataset.rowCount));
  filters.delete(message.column);
  engine.invalidate();
  histogramCache.delete(message.column);

  if (rankColumn === message.column) {
    rankColumn = -1;
    rankAsc = null;
    sortDir = 1;
  }

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "columnMeta",
    requestId: message.requestId,
    column: message.column,
    meta: metaFor(dataset, column, message.column),
    stats: dataset.stats,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
    nonParsing: countNonParsing(column, message.columnType),
  });
}

/** Composite-key duplicate check: stores bits and activates the special. */
function handleCheckKeyDuplicates(message: CheckKeyDuplicatesRequest): void {
  const { dataset, engine } = state();
  const result = computeKeyDuplicates(dataset.columns, message.columns, dataset.rowCount, message.blanksMatch === true);
  dataset.keyDuplicateBits = result.duplicateBits;
  engine.setSpecial("keyDuplicates", true);
  specials.add("keyDuplicates");

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "keyDuplicates",
    requestId: message.requestId,
    columns: message.columns,
    duplicateRows: result.duplicateRows,
    duplicateGroups: result.duplicateGroups,
    counted: result.counted,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

/** Pair/consistency check: stores violation bits and activates the special. */
function handleCheckPair(message: CheckPairRequest): void {
  const { dataset, engine } = state();
  const result = computePairViolations(
    dataset.columns,
    message.columnA,
    message.columnB,
    message.operator,
    message.tolerance ?? 0,
    dataset.rowCount,
  );
  dataset.pairCheckBits = result.violationBits;
  engine.setSpecial("pairCheck", true);
  specials.add("pairCheck");

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "pairCheck",
    requestId: message.requestId,
    columnA: message.columnA,
    columnB: message.columnB,
    operator: message.operator,
    violations: result.violations,
    compared: result.compared,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

/** Non-null cells that cannot be represented in the column's (new) type. */
function countNonParsing(column: ColumnData, type: ColumnType): number {
  const numeric = type === "integer" || type === "number";
  const temporal = type === "date" || type === "datetime";
  if (!numeric && !temporal) return 0;
  let failures = 0;
  for (let row = 0; row < column.raw.length; row++) {
    const value = column.raw[row];
    if (column.isNull(value)) continue;
    if (numeric) {
      const parsed = parseNumber(value, column.numberLocale);
      if (!Number.isFinite(parsed) || (type === "integer" && !Number.isInteger(parsed))) {
        failures++;
      }
    } else if (!Number.isFinite(parseDate(value, column.dateOrder))) {
      failures++;
    }
  }
  return failures;
}

/**
 * Switches a column's decimal-mark convention. Numeric values, stats,
 * histograms and anomalies all change, so the column's own range filter is
 * cleared and the engine is invalidated, mirroring the type-change path.
 */
function handleSetNumberLocale(message: SetNumberLocaleRequest): void {
  const { dataset, engine } = state();
  const column = dataset.columns[message.column];
  column.setNumberLocale(message.locale);
  numberLocales.set(message.column, message.locale);
  dataset.applyAnomalies(computeAnomalies(dataset.columns, dataset.rowCount));
  filters.delete(message.column);
  engine.invalidate();
  histogramCache.delete(message.column);

  if (rankColumn === message.column) {
    rankColumn = -1;
    rankAsc = null;
    sortDir = 1;
  }

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "columnMeta",
    requestId: message.requestId,
    column: message.column,
    meta: metaFor(dataset, column, message.column),
    stats: dataset.stats,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

/**
 * Per-value counts for category columns under the current filters, excluding
 * each column's own filter so unchecking always remains meaningful.
 */
function computeFacets(
  dataset: Dataset,
  engine: QueryEngine,
  resultBits: BitSet,
): Record<number, number[]> {
  const facets: Record<number, number[]> = {};
  for (let columnIndex = 0; columnIndex < dataset.columnCount; columnIndex++) {
    const column = dataset.columns[columnIndex];
    if (column.type !== "category" && column.type !== "boolean") continue;
    const categories = column.categories();
    let base = filters.has(columnIndex)
      ? engine.evaluateBits(filters, columnIndex)
      : resultBits;
    const excluded = excludedRowBits();
    if (excluded !== null) {
      base = base.clone();
      base.andNot(excluded);
    }
    const counts = new Array<number>(categories.bits.length);
    for (let value = 0; value < categories.bits.length; value++) {
      counts[value] = base.andCount(categories.bits[value]);
    }
    facets[columnIndex] = counts;
  }
  return facets;
}

function handleGetStats(message: GetStatsRequest): void {
  const { dataset } = state();
  post({
    type: "stats",
    requestId: message.requestId,
    rowCount: dataset.rowCount,
    columnCount: dataset.columnCount,
    stats: dataset.stats,
    columns: dataset.columns.map(detailsFor),
  });
}

/** Custom chart bins over the current result order (chart tab settings). */
function handleGetChartBins(message: GetChartBinsRequest): void {
  const { dataset } = state();
  const column = dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  const ids = chartScopedIds(undefined, message.chartFilter, message.chartExclude);
  const bins = binValues(column.numbers(), ids, message.options);
  const numeric = isNumericLikeType(column.type);
  post({
    type: "chartBins",
    requestId: message.requestId,
    column: message.column,
    // One small-multiples panel marks its own rows' median, not the whole column's.
    median: !numeric ? null : message.chartFilter === undefined ? column.medianSampled() : medianOf(column.numbers(), ids),
    ...bins,
  });
}

/** A seaborn-style line: y summarised at each x (numbers or categories), a band, one line per hue. */
function handleGetRelLine(message: GetRelLineRequest): void {
  const started = performance.now();
  const { dataset } = state();
  const rowOrder = message.xColumn === ROW_ORDER;
  const xColumn = dataset.columns[message.xColumn];
  if (xColumn === undefined && !rowOrder) throw new Error("Unknown column");
  const ids = chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude);
  let x: ArrayLike<number>;
  let xLabels: readonly string[] | null = null;
  if (rowOrder || xColumn === undefined) {
    // Row order: each row at its row number, as the table numbers it (file order, 1-based).
    x = Float64Array.from({ length: dataset.rowCount }, (_, id) => id + 1);
  } else if (isNumericLikeType(xColumn.type)) {
    x = xColumn.numbers();
  } else {
    const categories = xColumn.categories();
    const codes = categoryCodes(categories.bits, dataset.rowCount);
    x = Float64Array.from(codes, (code) => (code === 0xffff ? Number.NaN : code));
    xLabels = categories.labels;
  }
  const yColumn = message.yColumn >= 0 ? dataset.columns[message.yColumn] : undefined;
  const hueColumn = message.hueColumn >= 0 ? dataset.columns[message.hueColumn] : undefined;
  const hueCategories = hueColumn !== undefined && isGroupableColumn(hueColumn.type, hueColumn.stats.distinct) ? hueColumn.categories() : null;
  const result = computeRelLine({
    ids,
    x,
    xLabels,
    y: yColumn === undefined ? null : yColumn.numbers(),
    hue: hueCategories === null ? null : categoryCodes(hueCategories.bits, dataset.rowCount),
    hueLabels: hueCategories?.labels ?? [],
    maxHues: message.maxHues,
    stat: message.stat,
    band: message.band,
    ...(rowOrder ? { exact: ROW_ORDER_EXACT, bins: ROW_ORDER_BINS } : {}),
  });
  post({ type: "relLine", requestId: message.requestId, ms: performance.now() - started, ...result });
}

/** Median of the finite values at these rows (null when there are none). */
function medianOf(values: Float64Array, ids: Uint32Array): number | null {
  const kept: number[] = [];
  for (const id of ids) {
    const value = values[id]!;
    if (Number.isFinite(value)) kept.push(value);
  }
  if (kept.length === 0) return null;
  kept.sort((a, b) => a - b);
  const mid = kept.length >> 1;
  return kept.length % 2 === 1 ? kept[mid]! : (kept[mid - 1]! + kept[mid]!) / 2;
}

/** Downsampled null map of the working table for the Overview heatmap. */
function handleGetMissingness(message: GetMissingnessRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const grid = missingnessGrid(dataset.columns, dataset.rowCount, message.buckets);
  post(
    {
      type: "missingness",
      requestId: message.requestId,
      buckets: grid.buckets,
      columns: dataset.columnCount,
      cells: grid.cells,
      totalRows: dataset.rowCount,
      columnNames: dataset.columns.map((column) => column.name),
      ms: performance.now() - started,
    },
    [grid.cells.buffer],
  );
}

/**
 * Bins of one column split by a category column, for grouped time series.
 * The top N groups by filtered volume get their own series; the rest fold into
 * an Other bucket, so a high-cardinality grouping cannot explode the legend.
 */
function handleGetGroupedBins(message: GetGroupedBinsRequest): void {
  const { dataset } = state();
  const column = dataset.columns[message.column];
  const groupColumn = dataset.columns[message.groupColumn];
  if (column === undefined || groupColumn === undefined) throw new Error("Unknown column");
  const categories = groupColumn.categories();
  const codes = categoryCodes(categories.bits, dataset.rowCount);
  const started = performance.now();
  const result = groupedBinValues(
    column.numbers(),
    codes,
    categories.labels.length,
    chartScopedIds(undefined, message.chartFilter, message.chartExclude),
    message.options,
    message.topN,
  );
  const labels: string[] = [];
  const seriesCodes: number[] = [];
  const groups: number[][] = [];
  const totals: number[] = [];
  for (const series of result.groups) {
    labels.push(categories.labels[series.code] ?? "(blank)");
    seriesCodes.push(series.code);
    groups.push(series.bins);
    totals.push(series.total);
  }
  let otherIndex = -1;
  if (result.other !== null) {
    otherIndex = groups.length;
    labels.push("Other");
    seriesCodes.push(-1);
    groups.push(result.other.bins);
    totals.push(result.other.total);
  }
  post({
    type: "groupedBins",
    requestId: message.requestId,
    column: message.column,
    groupColumn: message.groupColumn,
    labels,
    codes: seriesCodes,
    groups,
    totals,
    otherIndex,
    bins: groups[0]?.length ?? 0,
    overflow: result.overflow,
    above: result.above,
    below: result.below,
    total: result.total,
    ms: performance.now() - started,
  });
}

/** Rows for a chart request: table scope, optionally narrowed by its own filter. */
function chartScopedIds(
  respectFilters?: boolean,
  filter?: { column: number; code: number },
  exclude?: ChartExclusion[],
): Uint32Array {
  const { dataset } = state();
  let ids: Uint32Array = sortedIds;
  if (respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = Uint32Array.from(withoutExcluded(all).toIndices());
  }
  if (filter !== undefined && filter.column >= 0 && filter.code >= 0) {
    const column = dataset.columns[filter.column];
    if (column !== undefined && isGroupableColumn(column.type, column.stats.distinct)) {
      const codes = categoryCodes(column.categories().bits, dataset.rowCount);
      ids = Uint32Array.from(ids.filter((id) => codes[id] === filter.code));
    }
  }
  return keepRows(ids, exclude, dataset.columns);
}

/**
 * Scatter sample (<= limit points) or exact density grid for two numeric
 * columns over the current result order, with optional colour and size
 * encodings. Numeric arrays are computed fresh inside `computeSeries`, so the
 * column caches are never transferred (which would detach them).
 */
/** A map folds a text column to its most common values plus Other (any text column, however many values it has). */
function textualType(type: string): boolean {
  return type === "category" || type === "boolean" || type === "string";
}

/** A map's colour by a text column: each row's code among the `top` most common values plus Other; null for other columns. */
function mapColorCodes(index: number, top: number): { codes: Uint16Array; labels: string[] } | null {
  const column = state().dataset.columns[index];
  if (column === undefined || !textualType(column.type)) return null;
  return foldCategories(column.raw, (value) => column.isNull(value), top, column.categorySummary());
}

/** A map's shape by a text column: every value its own shape when there are few enough; otherwise one fewer, and the last shape for Other. */
function mapShapeCodes(index: number | undefined): { codes: Uint16Array; labels: string[] } | null {
  const column = index === undefined || index < 0 ? undefined : state().dataset.columns[index];
  if (column === undefined || !textualType(column.type)) return null;
  const summary = column.categorySummary();
  const keep = summary.labels.length <= MAP_SHAPE_COUNT ? MAP_SHAPE_COUNT : MAP_SHAPE_COUNT - 1;
  return foldCategories(column.raw, (value) => column.isNull(value), keep, summary);
}

function handleGetChartSeries(message: GetChartSeriesRequest): void {
  const { dataset } = state();
  const xColumn = dataset.columns[message.xColumn];
  const yColumn = dataset.columns[message.yColumn];
  if (xColumn === undefined || yColumn === undefined) throw new Error("Unknown column");

  let colorValues: Float64Array | null = null;
  let colorCodes: Uint16Array | null = null;
  let colorLabels: string[] | null = null;
  const colorIndex = message.colorColumn ?? -1;
  if (colorIndex >= 0 && colorIndex < dataset.columnCount) {
    const column = dataset.columns[colorIndex];
    const folded = message.colorTop === undefined ? null : mapColorCodes(colorIndex, message.colorTop);
    if (folded !== null) {
      colorCodes = folded.codes;
      colorLabels = folded.labels;
    } else if (column.type === "category" || column.type === "boolean") {
      const categories = column.categories();
      colorCodes = categoryCodes(categories.bits, dataset.rowCount);
      colorLabels = categories.labels;
    } else {
      colorValues = column.numbers();
    }
  }

  const shapes = mapShapeCodes(message.shapeColumn);
  const shapeCodes = shapes?.codes ?? null;
  const shapeLabels = shapes?.labels;

  let size: Float64Array | null = null;
  const sizeIndex = message.sizeColumn ?? -1;
  if (sizeIndex >= 0 && sizeIndex < dataset.columnCount) {
    size = dataset.columns[sizeIndex].numbers();
  }

  // Small multiples: each row's panel, from a column with few enough values to give each its own plot.
  let facetCodes: Uint16Array | null = null;
  let facetLabels: string[] | undefined;
  const facetColumn = message.facetColumn === undefined || message.facetColumn < 0 ? undefined : dataset.columns[message.facetColumn];
  if (facetColumn !== undefined && message.mode !== "density" && isGroupableColumn(facetColumn.type, facetColumn.stats.distinct)) {
    const categories = facetColumn.categories();
    facetCodes = categoryCodes(categories.bits, dataset.rowCount);
    facetLabels = categories.labels;
  }

  const started = performance.now();
  const ids = chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude);
  const xNumbers = xColumn.numbers();
  const yNumbers = yColumn.numbers();
  const result = message.places
    ? groupPlaces(
      xNumbers,
      yNumbers,
      ids,
      size,
      message.places.agg,
      message.limit ?? 20_000,
      colorValues === null ? undefined : { values: colorValues, agg: message.places.colorAgg ?? "mean" },
      { color: colorCodes, shape: shapeCodes },
    )
    : computeSeries(
      xNumbers,
      yNumbers,
      ids,
      colorValues,
      colorCodes,
      size,
      {
        mode: message.mode,
        limit: message.limit ?? 20_000,
        gridCols: 128,
        gridRows: 72,
        clip: message.clip,
        facetCodes,
        shapeCodes,
      },
    );
  const correlation = computeCorrelation([xNumbers, yNumbers], ids).values[1] ?? Number.NaN;

  const transfer: Transferable[] = [];
  if (result.mode === "density") {
    transfer.push(result.counts.buffer);
  } else {
    transfer.push(result.x.buffer, result.y.buffer);
    if (result.colorValues !== null) transfer.push(result.colorValues.buffer);
    if (result.colorCodes !== null) transfer.push(result.colorCodes.buffer);
    if (result.facetCodes) transfer.push(result.facetCodes.buffer);
    if (result.shapeCodes) transfer.push(result.shapeCodes.buffer);
    if (result.colorMix) transfer.push(result.colorMix.offsets.buffer, result.colorMix.codes.buffer, result.colorMix.counts.buffer);
    if (result.size !== null) transfer.push(result.size.buffer);
    if (result.counts) transfer.push(result.counts.buffer);
  }

  post(
    {
      type: "chartSeries",
      ...(result.mode === "points" && result.firstRows !== undefined && message.places?.labelColumn !== undefined ? { placeLabels: namesOf(message.places.labelColumn, result.firstRows) } : {}),
      requestId: message.requestId,
      xColumn: message.xColumn,
      yColumn: message.yColumn,
      colorColumn: colorIndex,
      sizeColumn: sizeIndex,
      colorLabels,
      ...(shapeLabels === undefined ? {} : { shapeLabels }),
      ...(facetLabels === undefined || result.mode !== "points" || result.facetCodes === undefined ? {} : { facetLabels }),
      ms: performance.now() - started,
      correlation,
      result,
    },
    transfer,
  );
}

/** Per-mark share of one hovered slice, for linked highlight across columns. */
function handleGetSliceBreakdown(message: GetSliceBreakdownRequest): void {
  const { dataset } = state();
  const column = dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  const started = performance.now();
  const scoped = chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude);
  const inSlice = keepRows(
    scoped,
    message.slice.map((entry) => ({ ...entry, invert: true })),
    dataset.columns,
  );
  const measureColumn = message.measure === undefined ? undefined : dataset.columns[message.measure.column];
  const values = sliceBreakdown(
    inSlice,
    column,
    message.regions,
    message.measure === undefined || measureColumn === undefined
      ? null
      : { values: measureColumn.numbers(), agg: message.measure.agg },
    dataset.rowCount,
  );
  post(
    {
      type: "sliceBreakdown",
      requestId: message.requestId,
      values,
      ms: performance.now() - started,
    },
    [values.buffer],
  );
}

/** Tukey box summaries per category of a numeric column (filtered rows). */
function handleGetBoxStats(message: GetBoxStatsRequest): void {
  const { dataset } = state();
  const valueColumn = dataset.columns[message.valueColumn];
  const categoryColumn = dataset.columns[message.categoryColumn];
  if (valueColumn === undefined || categoryColumn === undefined) throw new Error("Unknown column");
  const categories = categoryColumn.categories();
  const codes = categoryCodes(categories.bits, dataset.rowCount);
  const started = performance.now();
  const result = computeBoxStats(
    valueColumn.numbers(),
    codes,
    categories.labels,
    chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude),
    {
      topN: message.topN,
      groupOther: message.groupOther,
    },
  );
  const transfer: Transferable[] = [];
  for (const group of result.groups) transfer.push(group.outliers.buffer);
  post(
    {
      type: "boxStats",
      requestId: message.requestId,
      valueColumn: message.valueColumn,
      categoryColumn: message.categoryColumn,
      ms: performance.now() - started,
      result,
    },
    transfer,
  );
}

/** Category × category counts for the heatmap card (filtered rows). */
function handleGetCrosstab(message: GetCrosstabRequest): void {
  const { dataset } = state();
  const xColumn = dataset.columns[message.xColumn];
  const yColumn = dataset.columns[message.yColumn];
  if (xColumn === undefined || yColumn === undefined) throw new Error("Unknown column");
  const xCategories = xColumn.categories();
  const yCategories = yColumn.categories();
  const started = performance.now();
  const result = computeCrossTab(
    categoryCodes(xCategories.bits, dataset.rowCount),
    categoryCodes(yCategories.bits, dataset.rowCount),
    xCategories.labels,
    yCategories.labels,
    chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude),
    { topX: message.topX, topY: message.topY, groupOther: message.groupOther },
  );
  post(
    {
      type: "crosstab",
      requestId: message.requestId,
      xColumn: message.xColumn,
      yColumn: message.yColumn,
      ms: performance.now() - started,
      result,
    },
    [result.counts.buffer],
  );
}

/** Aggregate view over the filtered rows (or every row after steps). */
/** The rows a view reads: the Table's filters (or every row) and its own category filter. */
function viewRowIds(view: ViewDef): Uint32Array {
  const { dataset } = state();
  let ids = sortedIds;
  if (!view.respectFilters) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const filterColumn = view.filterColumn ?? -1;
  const filterCode = view.filterCode ?? -1;
  if (filterColumn >= 0 && filterCode >= 0 && filterColumn < dataset.columnCount) {
    const column = dataset.columns[filterColumn];
    if (isGroupableColumn(column.type, column.stats.distinct)) {
      const codes = categoryCodes(column.categories().bits, dataset.rowCount);
      ids = ids.filter((id) => codes[id] === filterCode);
    }
  }
  return ids;
}

function handleGetAggregate(message: GetAggregateRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const ids = viewRowIds(message.view);
  const result = computeAggregate(message.view, dataset.columns, dataset.rowCount, ids);
  const transfer: Transferable[] = [result.totals.buffer];
  for (const values of result.measures) transfer.push(values.buffer);
  for (const values of result.dimensionTimes) transfer.push(values.buffer);
  post(
    {
      type: "aggregate",
      requestId: message.requestId,
      viewId: message.view.id,
      labels: result.labels,
      dimensions: result.dimensions,
      dimensionNames: result.dimensionNames,
      dimensionIsTime: result.dimensionIsTime,
      dimensionTimes: result.dimensionTimes,
      measures: result.measures,
      measureNames: result.measureNames,
      totals: result.totals,
      groupCount: result.groupCount,
      totalGroups: result.totalGroups,
      truncated: result.truncated,
      partials: result.partials,
      ms: performance.now() - started,
    },
    transfer,
  );
}

/** Worker-side pivot matrix over the filtered rows. */
function handleGetPivot(message: GetPivotRequest): void {
  const { dataset } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (!message.pivot.respectFilters) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const result = computePivot(message.pivot, dataset.columns, dataset.rowCount, ids);
  const transfer: Transferable[] = [];
  for (const measure of result.measures) {
    transfer.push(measure.values.buffer, measure.rowTotals.buffer, measure.colTotals.buffer);
  }
  for (const times of result.rowTimes) transfer.push(times.buffer);
  for (const times of result.colTimes) transfer.push(times.buffer);
  post(
    {
      type: "pivot",
      requestId: message.requestId,
      pivotId: message.pivot.id,
      ...result,
      ms: performance.now() - started,
    },
    transfer,
  );
}
/** Pairwise co-missingness across the filtered rows (Reports → Quality). */
function handleGetCoMissingness(message: GetCoMissingnessRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const candidates: number[] = [];
  dataset.columns.forEach((column, index) => {
    if (candidates.length < 20 && column.stats.nulls > 0) candidates.push(index);
  });
  const result = coMissingness(
    candidates.map((index) => dataset.columns[index].nullMask),
    dataset.rowCount,
    sortedIds,
  );
  post({
    type: "coMissingness",
    requestId: message.requestId,
    columns: candidates,
    labels: candidates.map((index) => dataset.columns[index].name),
    nullCells: result.nullCells,
    pairs: result.pairs,
    ms: performance.now() - started,
  });
}

/** Group-relative anomalies: values unusual next to their category peers. */
function handleGetGroupAnomalies(message: GetGroupAnomaliesRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const result = computeGroupAnomalies(dataset.columns, dataset.rowCount);
  dataset.applyGroupAnomalies(result.columnBits, result.combined);
  post({
    type: "groupAnomalies",
    requestId: message.requestId,
    pairs: result.pairs,
    totalFlagged: result.totalFlagged,
    ms: performance.now() - started,
  });
}

/**
 * Multivariate outliers (Isolation Forest, PCA reconstruction, LOF). The
 * worker stores the flagged rows as a BitSet so the table can filter to them
 * without returning every row to the UI.
 */
function handleGetOutlierAnalysis(message: GetOutlierAnalysisRequest): void {
  const { dataset, engine } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (message.respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const result = computeOutlierAnalysis(dataset.columns, ids, {
    method: message.method,
    columns: message.columns,
    contamination: message.contamination,
    mode: message.mode,
    trees: message.trees,
    sampleSize: message.sampleSize,
    neighbors: message.neighbors,
    components: message.components,
    seed: message.seed,
    onProgress: (progress) => post({ type: "outlierProgress", requestId: message.requestId, ...progress }),
  });
  const bits = new BitSet(dataset.rowCount);
  for (let i = 0; i < result.rowIndices.length; i++) {
    if ((result.scores[i] ?? Number.NEGATIVE_INFINITY) >= result.threshold) {
      bits.set(result.rowIndices[i] ?? 0);
    }
  }
  dataset.outlierBits = bits;
  engine.setSpecialBits("outliers", bits);
  post(
    {
      type: "outlierAnalysis",
      requestId: message.requestId,
      method: result.method,
      mode: result.mode,
      labels: result.labels,
      columns: result.columns,
      scores: result.scores,
      rowIndices: result.rowIndices,
      threshold: result.threshold,
      flagged: result.flagged,
      analyzed: result.analyzed,
      excluded: result.excluded,
      sampled: result.sampled,
      totalRows: result.totalRows,
      projected: result.projected,
      projectionComponents: result.projectionComponents,
      omittedFeatures: result.omittedFeatures,
      details: result.details,
      pointDetails: result.pointDetails,
      forestCheck: result.forestCheck,
      featureImportance: result.featureImportance,
      visualRows: result.visualRows,
      visualX: result.visualX,
      visualY: result.visualY,
      visualFlagged: result.visualFlagged,
      ms: performance.now() - started,
    },
    [
      result.scores.buffer,
      result.rowIndices.buffer,
      result.visualRows.buffer,
      result.visualX.buffer,
      result.visualY.buffer,
      result.visualFlagged.buffer,
    ],
  );
}

/** Clusters page: the model is fitted on the current rows and every row of the table is assigned. */
function handleGetClusterAnalysis(message: GetClusterAnalysisRequest): void {
  const { dataset } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (message.respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const read = (column: number): Float64Array => dataset.columns[column]?.numbers() ?? new Float64Array(dataset.rowCount).fill(NaN);
  const name = (column: number): string => dataset.columns[column]?.name ?? `Column ${column + 1}`;
  const result = runClusterAnalysis(message, read, name, ids, dataset.rowCount, (stage, done, total) =>
    post({ type: "clusterProgress", requestId: message.requestId, stage, done, total }),
  );
  post(
    {
      ...result,
      type: "clusterAnalysis",
      requestId: message.requestId,
      totalRows: dataset.rowCount,
      ms: performance.now() - started,
    },
    [result.visualRows.buffer, result.visualX.buffer, result.visualY.buffer, result.visualLabels.buffer, result.visualDistance.buffer, result.visualValues.buffer, ...(result.visualConfidence === null ? [] : [result.visualConfidence.buffer])],
  );
}

/** What drives a number column on the current rows (Relationships, "What drives a number?"). */
function handleGetDrivers(message: GetDriversRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const result = computeDrivers(dataset.columns, message.target, message.candidates, sortedIds);
  post({ type: "drivers", requestId: message.requestId, result, ms: performance.now() - started });
}

/** A chain of nested columns on the current rows, totalled down each branch (Relationships, hierarchy tree). */
function handleGetHierarchy(message: GetHierarchyRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const columns = message.columns.map((c) => dataset.columns[c]).filter((c): c is NonNullable<typeof c> => c !== undefined);
  const measure = message.measure === undefined ? null : (dataset.columns[message.measure]?.numbers() ?? null);
  post({ type: "hierarchy", requestId: message.requestId, root: buildHierarchy(columns, measure, sortedIds), ms: performance.now() - started });
}

/** Candidate keys and the columns they determine (data integrity/joins). */
function handleGetDependencies(message: GetDependenciesRequest): void {
  const { dataset } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (message.respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  // Wide enough to find hierarchies (region › country › province) and code-name pairs across a table, not only
  // around its few busiest columns: each pair is one pass that stops early once it clearly is no rule.
  const pairs = computeDependencies(dataset.columns, dataset.rowCount, { maxDeterminants: 12, maxDependents: 12, maxPairs: 40 }, ids);
  post({
    type: "dependencies",
    requestId: message.requestId,
    pairs,
    ms: performance.now() - started,
  });
}

/**
 * The Time Series page's series table, kept while the date and group columns, the rows
 * and the dataset stay the same, so its engine can reuse every cached stage.
 */
let timeSeriesCache: {
  key: string;
  ids: Uint32Array;
  dataset: Dataset;
  engine: TsEngine;
  /** Dataset rows behind the series, in the engine's row order. */
  keep: number[];
  input: TsInput;
  /** Shape of the rows per group shown (-1 = all), worked out on first ask. */
  shapes: Map<number, SeriesShape>;
  candidates: ShapeCandidate[] | null;
  entities: EntityCandidate[] | null;
} | null = null;

/** Category columns the Time Series page can split by (as its own list), coded per series row. */
const TS_SPLIT_LIMIT = 50;
/** Most distinct values a column may have to be suggested as the one that names a series (a station, a store, a sensor). */
const TS_ENTITY_LIMIT = 1000;
/**
 * First and last timestamp of a date column over the rows, and the usual gap between
 * its distinct timestamps (the median).
 */
function rawEdges(dataset: Dataset, ids: Uint32Array, column: number): { min: number; max: number; step: number } | undefined {
  if (column < 0 || column >= dataset.columnCount) return undefined;
  const values = dataset.columns[column].numbers();
  const sorted = Float64Array.from(ids, (id) => values[id]).filter(Number.isFinite).sort();
  if (sorted.length === 0) return undefined;
  const gaps: number[] = [];
  for (let k = 1; k < sorted.length; k++) if (sorted[k] > sorted[k - 1]) gaps.push(sorted[k] - sorted[k - 1]);
  const step = gaps.length ? Float64Array.from(gaps).sort()[gaps.length >> 1] : 0;
  return { min: sorted[0], max: sorted[sorted.length - 1], step };
}

/** Most view groups read as a series (periods times split values). */
const TS_VIEW_LIMIT = 200_000;
/** A category value that is a plain number, like the 3 in a column of quantities. */
const isNumberLabel = (label: string): boolean => label !== "" && Number.isFinite(Number(label));
function entityCandidates(dataset: Dataset, keep: readonly number[], dateColumn: number): EntityCandidate[] {
  const out: EntityCandidate[] = [];
  dataset.columns.forEach((column, index) => {
    if (index === dateColumn || column.role === "provenance") return;
    if (column.type !== "category" && column.type !== "string" && column.type !== "boolean") return;
    const distinct = column.categorySummary().labels.length;
    if (distinct < 2 || distinct > TS_ENTITY_LIMIT) return;
    const codeOf = new Map<string, number>();
    const labels: string[] = [];
    const codes = new Int32Array(keep.length);
    keep.forEach((id, i) => {
      if (column.nullMask.get(id)) { codes[i] = -1; return; }
      const value = (column.raw[id] ?? "").trim();
      let code = codeOf.get(value);
      if (code === undefined) { code = labels.length; codeOf.set(value, code); labels.push(value); }
      codes[i] = code;
    });
    out.push({ column: index, name: column.name, codes, labels, numeric: labels.every(isNumberLabel) });
  });
  return out;
}
function shapeCandidates(dataset: Dataset, keep: readonly number[], dateColumn: number): ShapeCandidate[] {
  const out: ShapeCandidate[] = [];
  dataset.columns.forEach((column, index) => {
    if (index === dateColumn || column.role === "provenance") return;
    if (column.type !== "category" && column.type !== "string" && column.type !== "boolean") return;
    const distinct = column.categorySummary().labels.length;
    if (distinct < 2 || distinct > TS_SPLIT_LIMIT) return;
    const codeOf = new Map<string, number>();
    const codes = new Int32Array(keep.length);
    keep.forEach((id, i) => {
      if (column.nullMask.get(id)) { codes[i] = -1; return; }
      const value = (column.raw[id] ?? "").trim();
      let code = codeOf.get(value);
      if (code === undefined) { code = codeOf.size; codeOf.set(value, code); }
      codes[i] = code;
    });
    out.push({ column: index, name: column.name, codes, numeric: [...codeOf.keys()].every(isNumberLabel) });
  });
  return out;
}

/** Rows with a readable date, their numeric columns and their group, for the engine. */
function timeSeriesInput(dataset: Dataset, ids: Uint32Array, dateColumn: number, groupColumn: number): { input: TsInput; keep: number[] } {
  const dates = dataset.columns[dateColumn].numbers();
  const keep: number[] = [];
  for (const id of ids) if (Number.isFinite(dates[id])) keep.push(id);
  const times = Float64Array.from(keep, (id) => dates[id]);
  const cols: Record<string, Float64Array> = {};
  const flags: Record<string, boolean> = {};
  dataset.columns.forEach((column, index) => {
    if (index === dateColumn || column.role === "provenance") return;
    if (column.type !== "integer" && column.type !== "number") return;
    const values = column.numbers();
    const out = Float64Array.from(keep, (id) => values[id]);
    let name = column.name;
    for (let k = 2; name in cols; k++) name = `${column.name} (${k})`;
    cols[name] = out;
    let zero = false, one = false, other = false;
    for (const v of out) { if (v === 0) zero = true; else if (v === 1) one = true; else if (v === v) { other = true; break; } }
    if (zero && one && !other) flags[name] = true;
  });
  let groups = ["all"];
  const rowGroup = new Uint16Array(keep.length);
  let groupCol: string | null = null;
  if (groupColumn >= 0) {
    const column = dataset.columns[groupColumn];
    const set = column.categories();
    const rowCode = categoryCodes(set.bits, dataset.rowCount);
    const used = new Map<number, number>();
    for (const id of keep) used.set(rowCode[id], 0);
    const codes = [...used.keys()].sort((a, b) => set.labels[a].localeCompare(set.labels[b]));
    codes.forEach((code, k) => used.set(code, k));
    groups = codes.map((code) => set.labels[code]);
    keep.forEach((id, i) => { rowGroup[i] = used.get(rowCode[id]) ?? 0; });
    groupCol = column.name;
  }
  return { input: { times, cols, flags, groups, rowGroup, groupCol, dateCol: dataset.columns[dateColumn].name, dropped: ids.length - keep.length }, keep };
}

/** Time Series page: one series over the current rows, through the cached engine. */
function handleGetTimeSeries(message: GetTimeSeriesRequest): void {
  const { dataset } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (message.respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const view = message.view;
  if (view !== undefined) ids = viewRowIds(view);
  const key = view !== undefined
    ? `view|${JSON.stringify(view)}|${message.groupColumn}`
    : `${message.dateColumn}|${message.groupColumn}|${message.respectFilters !== false}|${message.weekStart ?? ""}`;
  if (timeSeriesCache === null || timeSeriesCache.key !== key || timeSeriesCache.ids !== ids || timeSeriesCache.dataset !== dataset) {
    let built: { input: TsInput; keep: number[]; candidates?: ShapeCandidate[] } | null;
    if (view !== undefined) {
      // A Pivot View source: its own periods, every group, in time order; not aggregated again.
      const t = timeDimension(view);
      // Partial periods stay in and flagged: the page's own choice keeps or leaves them out.
      const whole: ViewDef = { ...view, limit: TS_VIEW_LIMIT, sort: { key: `dim${Math.max(0, t)}`, dir: "asc" }, partial: "show" };
      const fromView = viewSeriesInput(computeAggregate(whole, dataset.columns, dataset.rowCount, ids), message.groupColumn, rawEdges(dataset, ids, view.dimensions[t]?.column ?? -1));
      built = fromView === null ? null : { input: fromView.input, keep: [], candidates: fromView.candidates };
    } else {
      built = timeSeriesInput(dataset, ids, message.dateColumn, message.groupColumn);
    }
    const table = built === null ? null : buildTable(message.weekStart === undefined ? built.input : { ...built.input, weekStart: message.weekStart });
    if (built === null || table === null) {
      timeSeriesCache = null;
      const error = view !== undefined
        ? "This Pivot View has fewer than three periods with a date. Group it by a date column (a time grain such as Month) to read it as a series."
        : "Too few rows have a readable date in this column.";
      post({ type: "timeSeries", requestId: message.requestId, snapshot: null, error, ms: performance.now() - started });
      return;
    }
    timeSeriesCache = { key, ids, dataset, engine: new TsEngine(table), keep: built.keep, input: built.input, shapes: new Map(), candidates: built.candidates ?? null, entities: null };
  }
  const cache = timeSeriesCache;
  const engine = cache.engine;
  const config = sanitizeTsConfig(message.config ?? defaultConfig(engine.info()), engine.info());
  const snapshot = engine.compute(config, message.mode, { backtest: message.backtest === true, flexCurve: message.flexCurve === true, deep: message.deep });
  // Rows of the series shown: one group when one is picked, else all of them.
  let shape = cache.shapes.get(config.group);
  if (shape === undefined) {
    cache.candidates ??= shapeCandidates(dataset, cache.keep, message.dateColumn);
    const { rowGroup, times } = cache.input;
    const keep = config.group >= 0 ? Uint8Array.from(rowGroup, (g) => (g === config.group ? 1 : 0)) : null;
    // Suggestions are for the whole series; once one value is picked, the rows are already one series.
    // The many-valued columns also say what the rows are made of ("across 135 Operating Airline values"), picked or not.
    cache.entities ??= cache.keep.length === times.length ? entityCandidates(dataset, cache.keep, message.dateColumn) : [];
    shape = seriesShape(times, keep, cache.candidates, config.group < 0 ? cache.entities : [], cache.entities);
    cache.shapes.set(config.group, shape);
  }
  post({ type: "timeSeries", requestId: message.requestId, snapshot, shape, ms: performance.now() - started });
}

/**
 * Example rows behind the series last opened: whole moments that hold several rows, earliest first, every column,
 * with the date, the column that tells the series apart and the measure moved to the front.
 */
function handleGetTimeSeriesExample(message: GetTimeSeriesExampleRequest): void {
  const cache = timeSeriesCache;
  const empty = { type: "timeSeriesExample" as const, requestId: message.requestId, columns: [], rows: [], date: -1, key: -1, measure: -1, filter: -1, total: 0, moments: 0 };
  // A Pivot View's periods are not table rows: there are none to show.
  if (cache === null || cache.keep.length !== cache.input.times.length) {
    post(empty);
    return;
  }
  const columns = cache.dataset.columns;
  const { times, rowGroup } = cache.input;
  const keep = message.group >= 0 ? Uint8Array.from(rowGroup, (g) => (g === message.group ? 1 : 0)) : null;
  const picked = exampleRows(times, keep, Math.max(1, Math.min(500, message.limit)));
  const dateIndex = columns.findIndex((column) => column.name === cache.input.dateCol);
  const measureIndex = message.measure === undefined ? -1 : columns.findIndex((column) => column.name === message.measure);
  const filterIndex = message.group >= 0 ? (message.filterColumn ?? -1) : -1;
  const front = [dateIndex, filterIndex, message.keyColumn, measureIndex].filter((c, i, all) => c >= 0 && c < columns.length && all.indexOf(c) === i);
  const order = [...front, ...columns.map((_, c) => c).filter((c) => !front.includes(c) && columns[c]!.role !== "provenance")];
  const rows = picked.map((position) => {
    const id = cache.keep[position]!;
    return order.map((c) => columns[c]!.raw[id] ?? "");
  });
  let total = 0;
  for (let i = 0; i < times.length; i++) if ((keep === null || keep[i]) && Number.isFinite(times[i])) total++;
  post({
    type: "timeSeriesExample",
    requestId: message.requestId,
    columns: order.map((c) => columns[c]!.name),
    rows,
    date: order.indexOf(dateIndex),
    key: message.keyColumn >= 0 ? order.indexOf(message.keyColumn) : -1,
    measure: measureIndex >= 0 ? order.indexOf(measureIndex) : -1,
    filter: filterIndex >= 0 ? order.indexOf(filterIndex) : -1,
    total,
    moments: new Set(picked.map((position) => times[position])).size,
  });
}

/** Ranked relationship discovery over the current rows (Reports → Relationships). */
function handleGetRelationships(message: GetRelationshipsRequest): void {
  const { dataset } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (message.respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const relationships = computeRelationships(dataset.columns, dataset.rowCount, ids);
  post({
    type: "relationships",
    requestId: message.requestId,
    relationships,
    ms: performance.now() - started,
  });
}

/** Column-level associations including text columns. */
function handleGetColumnNetwork(message: GetColumnNetworkRequest): void {
  const { dataset } = state();
  const started = performance.now();
  let ids = sortedIds;
  if (message.respectFilters === false) {
    const all = new BitSet(dataset.rowCount);
    all.setAll();
    ids = withoutExcluded(all).toIndices();
  }
  const result = computeColumnNetwork(dataset.columns, ids, dataset.rowCount);
  post({
    type: "columnNetwork",
    requestId: message.requestId,
    ...result,
    ms: performance.now() - started,
  });
}

/** Token frequencies and value shapes for one text column. */
/** Distinct rows failing a deterministic check; the bits back the "Rows affected" filter. */
function handleGetRowsAffected(message: GetRowsAffectedRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const variantSources = variantSourcesFor(dataset.columns);
  const result = computeRowsAffected(
    dataset.columns,
    dataset.rowCount,
    dataset.patternColumnBits,
    variantSources,
    new Set(message.setAside ?? []),
  );
  dataset.affectedRowBits = result.bits;
  post({
    type: "rowsAffected",
    requestId: message.requestId,
    count: result.count,
    defects: result.defects,
    total: result.total,
    ms: performance.now() - started,
  });
}

/** exceptions.csv: one row per failing cell, sensitive columns masked unless asked for. */
function handleGetExceptions(message: GetExceptionsRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const result = collectExceptions(dataset.columns, dataset.rowCount, {
    maskColumns: new Set(message.maskColumns),
    includeRaw: message.includeRaw,
    optional: new Set(message.optional),
    checkId: message.checkId,
    variantSources: variantSourcesFor(dataset.columns),
  });
  post({
    type: "exceptions",
    requestId: message.requestId,
    csv: result.csv,
    count: result.count,
    ms: performance.now() - started,
  });
}

async function handleQualityReportXlsx(message: QualityReportXlsxRequest): Promise<void> {
  const { dataset } = state();
  const started = performance.now();
  const groups = sampleExceptions(dataset.columns, dataset.rowCount, {
    maskColumns: new Set(message.maskColumns),
    includeRaw: message.includeRaw,
    optional: new Set(message.optional),
    variantSources: variantSourcesFor(dataset.columns),
    perCheck: EXCEPTIONS_PER_CHECK,
    skipEmpty: true,
  });
  const built = await qualityReportWorkbook(message.input, groups);
  const bytes = built.bytes.buffer.slice(built.bytes.byteOffset, built.bytes.byteOffset + built.bytes.byteLength) as ArrayBuffer;
  post({ type: "qualityReportXlsx", requestId: message.requestId, bytes, exceptions: built.exceptions, ms: performance.now() - started }, [bytes]);
}

/** Per column, the values that are spelling variants of another value (null when none). */
function variantSourcesFor(columns: readonly ColumnData[]): (ReadonlySet<string> | null)[] {
  return columns.map((column) => {
    const variants = columnVariants(column);
    return variants === null || variants.mappings.length === 0
      ? null
      : new Set(variants.mappings.map((pair) => pair.from));
  });
}

/** Values per column the sensitive scan reads unless the user asks for all of them. */
const SENSITIVE_SAMPLE = 5000;
/** Scans the client asked to stop; checked between columns. */
const cancelledScans = new Set<number>();

/**
 * One pass over every text-like column: whole-value shapes on a bounded, evenly
 * spaced sample (or all values when `exact`), plus a search inside long text. Yields to
 * the event loop between columns so a cancel, or any other request, is never stuck
 * behind it, and stops early if the dataset was replaced meanwhile.
 */
async function handleScanSensitive(message: ScanSensitiveRequest): Promise<void> {
  const started = performance.now();
  const { dataset } = state();
  const wanted =
    message.columns ??
    dataset.columns.flatMap((column, index) =>
      column.role !== "provenance" && scansForSensitivity(column.type, column.name)
        ? [index]
        : [],
    );
  let scanned = 0;
  let cancelled = false;
  for (const index of wanted) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (cancelledScans.delete(message.requestId) || state().dataset !== dataset) {
      cancelled = true;
      break;
    }
    const column = dataset.columns[index];
    if (column === undefined) continue;
    const columnStarted = performance.now();
    const present = dataset.rowCount - column.stats.nulls;
    const exact = message.exact === true || present <= SENSITIVE_SAMPLE;
    // A sample is gathered into a small array so the profile reads only what it needs.
    const values: string[] = [];
    const step = exact ? 1 : present / SENSITIVE_SAMPLE;
    let next = 0;
    let seen = 0;
    for (let row = 0; row < column.raw.length; row++) {
      if (column.nullMask.get(row)) continue;
      if (exact || seen >= next) {
        values.push(column.raw[row]);
        next += step;
      }
      seen++;
    }
    const mask = new BitSet(values.length);
    const profile = textProfile(values, mask, 1, false);
    post({
      type: "sensitiveColumn",
      requestId: message.requestId,
      exact,
      ms: performance.now() - columnStarted,
      input: {
        column: index,
        name: column.name,
        type: column.type,
        semantic: column.semantic,
        shapes: profile.shapes,
        sampled: profile.rows,
        scanned: present,
        embedded: profile.avgLength > 40 ? embeddedShapes(values, mask) : null,
      },
    });
    scanned++;
  }
  cancelledScans.delete(message.requestId);
  post({
    type: "sensitiveDone",
    requestId: message.requestId,
    columnsScanned: scanned,
    cancelled,
    ms: performance.now() - started,
  });
}

/** Distinct values of a column with counts and match keys, built once per column. */
interface ValueIndex {
  labels: string[];
  keys: string[];
  counts: number[];
  truncated: boolean;
}
const valueIndexes = new WeakMap<ColumnData, ValueIndex>();
const MAX_SUGGEST_DISTINCT = 200_000;

function valueIndexFor(column: ColumnData): ValueIndex {
  const cached = valueIndexes.get(column);
  if (cached !== undefined) return cached;
  const counts = new Map<string, number>();
  let truncated = false;
  for (let row = 0; row < column.raw.length; row++) {
    if (column.nullMask.get(row)) continue;
    const value = column.raw[row] ?? "";
    if (value.trim() === "") continue;
    const seen = counts.get(value);
    if (seen !== undefined) counts.set(value, seen + 1);
    else if (counts.size < MAX_SUGGEST_DISTINCT) counts.set(value, 1);
    else truncated = true;
  }
  const labels = [...counts.keys()];
  const index: ValueIndex = {
    labels,
    keys: labels.map(normalizeForMatch),
    counts: labels.map((label) => counts.get(label) ?? 0),
    truncated,
  };
  valueIndexes.set(column, index);
  return index;
}

function handleGetValueSuggestions(message: GetValueSuggestionsRequest): void {
  const column = state().dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  const index = valueIndexFor(column);
  const q = normalizeForMatch(message.query);
  const limit = Math.max(1, Math.min(20, message.limit));
  type Hit = { i: number; score: number };
  const best: Hit[] = [];
  // Cheap tiers over every value first; the near-miss tier only when too few values fit.
  const scan = (typo: boolean): void => {
    best.length = 0;
    for (let i = 0; i < index.keys.length; i++) {
      const score = fuzzyScoreNormalized(q, index.keys[i]!, typo);
      if (score === null) continue;
      // Among equal fits the more common value comes first.
      const rank = score + Math.min(0.49, Math.log10(1 + index.counts[i]!) / 10);
      if (best.length === limit && rank <= best[limit - 1]!.score) continue;
      let at = best.length;
      while (at > 0 && best[at - 1]!.score < rank) at--;
      best.splice(at, 0, { i, score: rank });
      if (best.length > limit) best.pop();
    }
  };
  if (q !== "") {
    scan(false);
    if (best.length < limit) scan(true);
  }
  post({
    type: "valueSuggestions",
    requestId: message.requestId,
    column: message.column,
    query: message.query,
    values: best.map(({ i }) => ({ label: index.labels[i]!, count: index.counts[i]! })),
    truncated: index.truncated,
  });
}

function handleGetColumnSample(message: GetColumnSampleRequest): void {
  const column = state().dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  // Evenly spaced rows, so the sample spans the whole file without copying it.
  const limit = Math.max(1, Math.min(500, message.limit));
  const n = column.raw.length, values: string[] = [];
  const step = Math.max(1, Math.floor(n / (limit * 2)));
  for (let row = 0; row < n && values.length < limit; row += step) {
    const value = column.raw[row] ?? "";
    if (!column.nullMask.get(row) && value.trim() !== "") values.push(value);
  }
  post({ type: "columnSample", requestId: message.requestId, values });
}

/** A date column's text as in the file (before any cleaning) beside the date each became. */
function handleGetDateAudit(message: GetDateAuditRequest): void {
  const column = state().dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  const source = cleanSource.get(message.column) ?? column;
  const result = auditDates(source.raw, column.numbers(), (row) => source.nullMask.get(row), Math.max(1, Math.min(2000, message.limit)));
  post({ type: "dateAudit", requestId: message.requestId, columnType: column.type, dateOrder: column.dateOrder, cleaned: source !== column, ...result });
}

function handleGetTextProfile(message: GetTextProfileRequest): void {
  const { dataset } = state();
  const column = dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  const started = performance.now();
  const profile = textProfile(
    column.raw,
    column.nullMask,
    message.limit ?? 30,
    message.terms !== false,
  );
  post({
    type: "textProfile",
    requestId: message.requestId,
    column: message.column,
    label: column.name,
    profile,
    ms: performance.now() - started,
  });
}

/** PSI / Cramér's V between the first and second half of the current rows. */
function handleGetDistributionChanges(message: GetDistributionChangesRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const changes = computeDistributionChanges(dataset.columns, dataset.rowCount, sortedIds);
  post({
    type: "distributionChanges",
    requestId: message.requestId,
    changes,
    ms: performance.now() - started,
  });
}

/** Near-duplicate value clusters over the current rows (blocked, capped). */
function handleGetSimilarClusters(message: GetSimilarClustersRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const entries = computeSimilarClusters(dataset.columns, dataset.rowCount, sortedIds);
  post({
    type: "similarClusters",
    requestId: message.requestId,
    entries,
    ms: performance.now() - started,
  });
}

/** Resolves a wire measure into per-row values for grid aggregation. */
function gridMeasure(
  dataset: Dataset,
  measure?: { column: number; agg: "sum" | "mean" | "min" | "max" },
): GridMeasure | undefined {
  if (measure === undefined) return undefined;
  const column = dataset.columns[measure.column];
  if (column === undefined) return undefined;
  return { values: column.numbers(), agg: measure.agg };
}

/** Top category codes (plus Other) for overlaid bubble sets. */
function bubbleGroups(
  column: ColumnData,
  rowCount: number,
  limit = 10,
): { codes: Uint16Array; labels: string[] } {
  const { codes, labels } = categoryCodesFor(column, rowCount);
  if (labels.length <= limit) return { codes, labels };
  const counts = new Uint32Array(labels.length);
  for (const code of codes) counts[code]++;
  const order = [...labels.keys()].sort((a, b) => counts[b] - counts[a]);
  const map = new Uint16Array(labels.length).fill(limit);
  const outLabels: string[] = [];
  order.slice(0, limit).forEach((code, index) => {
    map[code] = index;
    outLabels.push(labels[code] ?? "?");
  });
  outLabels.push("Other");
  const outCodes = new Uint16Array(rowCount);
  for (let row = 0; row < rowCount; row++) outCodes[row] = map[codes[row]] ?? limit;
  return { codes: outCodes, labels: outLabels };
}

/** Row counts per x/y grid cell for the bubble chart. */
function handleGetGridCounts(message: GetGridCountsRequest): void {
  const { dataset } = state();
  const x = dataset.columns[message.xColumn];
  const y = dataset.columns[message.yColumn];
  if (x === undefined || y === undefined) throw new Error("Unknown column");
  const started = performance.now();
  const groupColumn =
    message.groupColumn === undefined ? undefined : dataset.columns[message.groupColumn];
  const result = computeGridCounts(
    x.numbers(),
    y.numbers(),
    chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude),
    message.bins ?? 40,
    gridMeasure(dataset, message.measure),
    groupColumn === undefined ? undefined : bubbleGroups(groupColumn, dataset.rowCount),
  );
  const transfer: Transferable[] = [result.counts.buffer];
  if (result.values !== null) transfer.push(result.values.buffer);
  for (const group of result.groups ?? []) {
    transfer.push(group.counts.buffer);
    if (group.values !== null) transfer.push(group.values.buffer);
  }
  post(
    { type: "gridCounts", requestId: message.requestId, result, ms: performance.now() - started },
    transfer,
  );
}

/** Compact category codes without the per-category bitsets. */
function categoryCodesFor(
  column: ColumnData,
  rowCount: number,
): { codes: Uint16Array; labels: string[] } {
  const index = new Map<string, number>();
  const labels: string[] = [];
  const codes = new Uint16Array(rowCount);
  for (let row = 0; row < rowCount; row++) {
    const value = column.nullMask.get(row) ? "(empty)" : (column.raw[row] ?? "").trim();
    let code = index.get(value);
    if (code === undefined) {
      code = labels.length;
      index.set(value, code);
      labels.push(value);
    }
    codes[row] = code;
  }
  return { codes, labels };
}

/** Per-time-bucket frames for animated bar and bubble charts. */
/**
 * Error bars for the first measure of an aggregate, by group. A bootstrap can take seconds, so it runs in slices: other
 * requests go ahead between them, and a cancel or a new file stops it.
 */
async function handleGetErrorBars(message: GetErrorBarsRequest): Promise<void> {
  const { dataset } = state();
  const started = performance.now();
  const measure = message.view.measures[0];
  const column = measure?.column === null || measure?.column === undefined ? undefined : dataset.columns[measure.column];
  if (measure === undefined || column === undefined) throw new Error("Error bars need a value column");
  const collect: GroupRows = { rows: [], labels: [] };
  const aggregate = computeAggregate(message.view, dataset.columns, dataset.rowCount, viewRowIds(message.view), collect);
  // Only the groups the chart has: a limit can leave some out.
  const shown = new Set(aggregate.labels.map((_, index) => errorBarKey(aggregate.dimensions.map((values) => values[index] ?? ""))));
  const numbers = column.numbers();
  const groups: { label: string; labels: string[]; values: Float64Array }[] = [];
  collect.rows.forEach((rows, index) => {
    const labels = collect.labels[index]!;
    const label = errorBarKey(labels);
    if (!shown.has(label)) return;
    const finite = rows.map((row) => numbers[row]!).filter((value) => Number.isFinite(value));
    groups.push({ label, labels, values: Float64Array.from(finite) });
  });
  const kind = message.kind;
  let intervals: GroupInterval[] | null;
  if (kind === "bootstrap") {
    intervals = await bootstrapIntervals(groups, measure.agg, async (progress) => {
      post({ type: "errorBarsProgress", requestId: message.requestId, ...progress });
      await new Promise((resolve) => setTimeout(resolve, 0));
      return !cancelledScans.delete(message.requestId) && state().dataset === dataset;
    });
  } else {
    intervals = groups.map((group) => formulaInterval(group.values, kind, measure.agg));
  }
  const list = intervals ?? [];
  post({
    type: "errorBars",
    requestId: message.requestId,
    cancelled: intervals === null,
    keys: intervals === null ? [] : groups.map((group) => group.label),
    labels: intervals === null ? [] : groups.map((group) => group.labels),
    n: Uint32Array.from(list, (interval) => interval.n),
    center: Float64Array.from(list, (interval) => interval.center),
    low: Float64Array.from(list, (interval) => interval.low),
    high: Float64Array.from(list, (interval) => interval.high),
    bootSe: kind === "bootstrap" ? Float64Array.from(list, (interval) => interval.bootSe) : null,
    resamples: kind === "bootstrap" ? BOOTSTRAP_RESAMPLES : 0,
    seed: BOOTSTRAP_SEED,
    ms: performance.now() - started,
  });
}

/** The boundaries in use, read elsewhere (geo.worker.ts). Not part of the table: they stay when the data changes. */
let regionFile: { features: GeoFeature[]; bounds: GeoDataset["bounds"]; index: RegionIndex | null } | null = null;

function handleSuggestRegionJoin(message: SuggestRegionJoinRequest): void {
  const { dataset } = state();
  const features = regionFile?.features ?? [];
  // Up to this many rows is plenty to see which values a column holds.
  const rows = Math.min(dataset.rowCount, 200_000);
  const columns: { index: number; values: Set<string> }[] = [];
  dataset.columns.forEach((column, index) => {
    if (column.role === "provenance" || column.stats.distinct > 50_000) return;
    const values = new Set<string>();
    for (let row = 0; row < rows; row++) {
      if (column.nullMask.get(row)) continue;
      const key = joinKey(column.raw[row]);
      if (key !== "") values.add(key);
    }
    columns.push({ index, values });
  });
  post({ type: "regionJoinSuggestions", requestId: message.requestId, suggestions: suggestJoins(features, columns).slice(0, 20) });
}

function handleGetRegionValues(message: GetRegionValuesRequest): void {
  const { dataset } = state();
  const started = performance.now();
  const geo = regionFile;
  if (geo === null) throw new Error("Load a boundary file first.");
  const ids = chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude);
  const none: readonly number[] = [];
  let regionsOf: (row: number) => readonly number[];
  let unmatchedName: ((row: number) => string | null) | undefined;
  if (message.mode === "location") {
    geo.index ??= new RegionIndex(geo.features, geo.bounds);
    const index = geo.index;
    const xs = dataset.columns[message.xColumn]?.numbers();
    const ys = dataset.columns[message.yColumn]?.numbers();
    if (xs === undefined || ys === undefined) throw new Error("Unknown coordinate column");
    // Many rows share a spot (trips from a station): each spot is only looked up once.
    const known = new Map<number, readonly number[]>();
    regionsOf = (row) => {
      const x = xs[row]!;
      const y = ys[row]!;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return none;
      const key = (Math.round(x * 1e5) + 2e7) * 4e7 + (Math.round(y * 1e5) + 1e7);
      let found = known.get(key);
      if (found === undefined) {
        const region = index.locate(x, y);
        found = region < 0 ? none : [region];
        known.set(key, found);
      }
      return found;
    };
  } else {
    const column = dataset.columns[message.column];
    if (column === undefined) throw new Error("Unknown column");
    const byKey = new Map<string, number[]>();
    geo.features.forEach((feature, region) => {
      const key = joinKey(feature.properties[message.property]);
      if (key === "") return;
      const list = byKey.get(key);
      if (list === undefined) byKey.set(key, [region]);
      else list.push(region);
    });
    const known = new Map<string, readonly number[]>();
    regionsOf = (row) => {
      if (column.nullMask.get(row)) return none;
      const raw = column.raw[row] ?? "";
      let found = known.get(raw);
      if (found === undefined) {
        found = byKey.get(joinKey(raw)) ?? none;
        known.set(raw, found);
      }
      return found;
    };
    unmatchedName = (row) => (column.nullMask.get(row) ? null : (column.raw[row] ?? null));
  }
  const measure = message.measure < 0 ? null : (dataset.columns[message.measure]?.numbers() ?? null);
  const times = message.timeColumn === undefined ? undefined : dataset.columns[message.timeColumn]?.numbers();
  const labelColumn = message.labelColumn === undefined ? undefined : dataset.columns[message.labelColumn];
  const result = aggregateRegions({
    regions: geo.features.length,
    ids,
    regionsOf,
    ...(unmatchedName === undefined ? {} : { unmatchedName }),
    ...(labelColumn === undefined ? {} : { labelOf: (row: number) => (labelColumn.nullMask.get(row) ? "" : (labelColumn.raw[row] ?? "").trim()) }),
    measure,
    agg: message.agg,
    ...(times === undefined || message.grain === undefined ? {} : { times, grain: message.grain }),
  });
  post({ type: "regionValues", requestId: message.requestId, ...result, ms: performance.now() - started }, [result.values.buffer, result.rows.buffer]);
}

/** What the label column says at each of these rows. */
function namesOf(column: number | undefined, rows: Uint32Array): string[] | undefined {
  if (column === undefined || column < 0) return undefined;
  const data = state().dataset.columns[column];
  if (data === undefined) return undefined;
  return Array.from(rows, (row) => (data.nullMask.get(row) ? "" : (data.raw[row] ?? "")));
}

function handleGetAnimation(message: GetAnimationRequest): void {
  const { dataset } = state();
  const timeColumn = dataset.columns[message.timeColumn];
  if (timeColumn === undefined) throw new Error("Unknown time column");
  const started = performance.now();
  const times = timeColumn.numbers();
  const ids = chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude);
  if (message.chart === "histogram") {
    const column = dataset.columns[message.column];
    if (column === undefined) throw new Error("Unknown column");
    const result = computeHistogramFrames(
      times,
      column.numbers(),
      ids,
      message.grain,
      message.bins ?? 32,
    );
    post(
      { type: "animation", requestId: message.requestId, result, ms: performance.now() - started },
      result.hist === undefined ? [] : [result.hist.counts.buffer],
    );
    return;
  }
  if (message.chart === "places") {
    const x = dataset.columns[message.column];
    const y = dataset.columns[message.yColumn];
    if (x === undefined || y === undefined) throw new Error("Unknown column");
    const colorColumn = message.colorMeasure === undefined ? undefined : dataset.columns[message.colorMeasure.column];
    const result = computePlaceFrames(
      times,
      x.numbers(),
      y.numbers(),
      ids,
      message.grain,
      message.bins ?? 20_000,
      gridMeasure(dataset, message.measure),
      colorColumn === undefined || message.colorMeasure === undefined ? undefined : { values: colorColumn.numbers(), agg: message.colorMeasure.agg },
      {
        color: message.colorCategory === undefined ? null : (mapColorCodes(message.colorCategory.column, message.colorCategory.top)?.codes ?? null),
        shape: mapShapeCodes(message.shapeColumn)?.codes ?? null,
      },
    );
    const places = result.places!;
    const named = namesOf(message.labelColumn, places.firstRows);
    if (named !== undefined) places.labels = named;
    const transfer: Transferable[] = [places.x.buffer, places.y.buffer, places.counts.buffer, places.size.buffer];
    if (places.color !== null) transfer.push(places.color.buffer);
    if (places.colorMix !== undefined) transfer.push(places.colorMix.offsets.buffer, places.colorMix.codes.buffer, places.colorMix.counts.buffer);
    if (places.shapeCodes !== undefined) transfer.push(places.shapeCodes.buffer);
    post(
      { type: "animation", requestId: message.requestId, result, ms: performance.now() - started },
      transfer,
    );
    return;
  }
  if (message.chart === "bubble") {
    const x = dataset.columns[message.column];
    const y = dataset.columns[message.yColumn];
    if (x === undefined || y === undefined) throw new Error("Unknown column");
    const groupColumn =
      message.groupColumn === undefined ? undefined : dataset.columns[message.groupColumn];
    const result = computeBubbleFrames(
      times,
      x.numbers(),
      y.numbers(),
      ids,
      message.grain,
      message.bins ?? 40,
      gridMeasure(dataset, message.measure),
      groupColumn === undefined ? undefined : bubbleGroups(groupColumn, dataset.rowCount),
    );
    const transfer: Transferable[] = [];
    if (result.bubble !== undefined) {
      transfer.push(result.bubble.grids.buffer);
      if (result.bubble.values !== null) transfer.push(result.bubble.values.buffer);
    }
    post(
      { type: "animation", requestId: message.requestId, result, ms: performance.now() - started },
      transfer,
    );
    return;
  }
  const column = dataset.columns[message.column];
  if (column === undefined) throw new Error("Unknown column");
  const { codes, labels } = categoryCodesFor(column, dataset.rowCount);
  if (labels.length > 60_000) {
    throw new Error("Too many distinct categories to animate — try a bubble chart instead");
  }
  const result = computeBarFrames(
    times,
    codes,
    labels,
    ids,
    message.grain,
    message.topN ?? 8,
  );
  post(
    { type: "animation", requestId: message.requestId, result, ms: performance.now() - started },
    result.bar === undefined ? [] : [result.bar.counts.buffer],
  );
}

/** Pearson correlation matrix for up to 12 numeric columns (filtered rows). */
function handleGetCorrelation(message: GetCorrelationRequest): void {
  const { dataset } = state();
  const seen = new Set<number>();
  const indexes: number[] = [];
  // Charts draw at most 12; the Relationships page's map takes every number column up to 40.
  const cap = message.checks === true ? 40 : 12;
  for (const index of message.columns) {
    if (index < 0 || index >= dataset.columnCount || seen.has(index)) continue;
    seen.add(index);
    indexes.push(index);
    if (indexes.length >= cap) break;
  }
  const started = performance.now();
  // On the Relationships page, the values Clean already calls missing-value codes (-999) are left out and said.
  const codes: { column: number; value: string; cells: number }[] = [];
  const columns = indexes.map((index, position) => {
    const column = dataset.columns[index];
    const numbers = column.numbers();
    if (message.checks !== true) return numbers;
    const flagged = column.suggestions.flatMap((s) => (s.kind === "sentinel" && Number.isFinite(Number(s.value)) ? [s.value] : []));
    const out = withoutCodes(numbers, flagged.map(Number));
    if (out.cells > 0) codes.push({ column: position, value: flagged.join(", "), cells: out.cells });
    return out.values;
  });
  const ids = chartScopedIds(message.respectFilters, message.chartFilter, message.chartExclude);
  const result = computeCorrelation(columns, ids);
  const checks = message.checks === true ? { ...correlationChecks(columns, ids, result), codes } : undefined;
  post(
    {
      type: "correlation",
      requestId: message.requestId,
      columns: indexes,
      labels: indexes.map((index) => dataset.columns[index].name),
      ms: performance.now() - started,
      result,
      ...(checks === undefined ? {} : { checks }),
    },
    [result.values.buffer, result.counts.buffer, ...(checks === undefined ? [] : [...checks.halves.map((h) => h.buffer), ...(checks.ranks === undefined ? [] : [checks.ranks.buffer])])],
  );
}

/**
 * Header-only rename: updates column names without touching raw data, indexes
 * or the query engine. Names do not participate in any bitset, so no
 * invalidation is required — export and every downstream message read
 * `column.name`, so this single mutation stays the source of truth.
 */
function handleRenameHeaders(message: RenameHeadersRequest): void {
  const { dataset } = state();
  const columns = dataset.columns;
  const count = Math.min(message.headers.length, columns.length);
  for (let i = 0; i < count; i++) {
    const next = message.headers[i].trim();
    if (next !== "") columns[i].name = next;
  }
  post({
    type: "headersRenamed",
    requestId: message.requestId,
    headers: columns.map((column) => column.name),
  });
}

function cleanTarget(
  ops: readonly CleanOp[],
  current: ColumnData,
): { type: ColumnType | undefined; dateOrder: ColumnData["dateOrder"]; numberLocale: NumberLocale } {
  let type: ColumnType | undefined = current.type;
  let dateOrder = current.dateOrder;
  let numberLocale = current.numberLocale;
  for (const op of ops) {
    switch (op.kind) {
      case "cast":
        // Blanking (or refusing) invalid values leaves only valid ones: the column is the type asked for. Read
        // again, long all-different whole numbers would come back an ID, and "Convert to Integer" would not stick.
        // Keeping invalid text leaves a mix, so inference decides.
        type = op.policy === "keep" ? undefined : op.target;
        if (op.locale !== undefined) numberLocale = op.locale;
        if (op.order !== undefined) dateOrder = readingOrder(op.order);
        break;
      case "toNumber":
        type = undefined;
        numberLocale = op.locale;
        break;
      case "repairDecimal":
        numberLocale = op.locale;
        break;
      case "mask":
      case "hash":
      case "keepText":
        type = undefined;
        break;
      case "keepNumbers":
        type = undefined;
        numberLocale = op.locale;
        break;
      case "recode":
      case "setCells":
        break;
      case "toDate":
        type = undefined;
        dateOrder = readingOrder(op.order);
        break;
      case "toDateTime":
        type = undefined;
        dateOrder = readingOrder(op.order);
        break;
      case "trim":
      case "case":
      case "replace":
      case "escapeFormulas":
        break;
    }
  }
  return { type, dateOrder, numberLocale };
}

/**
 * The order the column is read with after a date conversion. Converted values are
 * rewritten as ISO dates, so an explicit format ("fmt:YYYY-MM") no longer describes
 * them; day first reads ISO and anything left unconverted the usual way.
 */
function readingOrder(order: DateOrder): DateOrder {
  return orderFormat(order) === null ? order : "dmy";
}
/**
 * Applies (or reverts) non-destructive value cleans for one or more columns in
 * a single rebuild. An empty op list restores that column's untouched source
 * object; affected columns are recreated from the op list, then the shared
 * dataset stats/bitsets are recomputed once. This generalises the setType
 * invalidation pattern to N columns while keeping unaffected columns (and their
 * lazy caches) alive.
 */
function handleCleanColumns(message: CleanColumnsRequest): void {
  const { dataset: current } = state();
  const prepared = message.updates
    .filter((update) => update.column >= 0 && update.column < current.columns.length)
    .map((update) => {
      const source = cleanSource.get(update.column) ?? current.columns[update.column];
      const prior = cleanOpsApplied.get(update.column) ?? [];
      const application =
        update.ops.length === 0
          ? { values: source.raw, replayed: true }
          : applyCleanOpsIncremental(
              current.columns[update.column].raw,
              source.raw,
              prior,
              update.ops,
            );
      return {
        update,
        source,
        raw: application.values,
        replayed: application.replayed,
        failures: castFailureMask(source, update.ops),
      };
    });

  // A case/trim op that changes nothing should not pay for a full rebuild.
  // Bail out before touching transform state so the UI can simply report a no-op.
  // A conversion to another type is a change even when every value is already
  // written right (an ID column of plain numbers converted to Integer).
  const unchanged =
    prepared.length > 0 &&
    prepared.every(({ update, raw }) => {
      const column = current.columns[update.column];
      const retype = cleanTarget(update.ops, column).type;
      if (retype !== undefined && retype !== column.type) return false;
      const before = column.raw;
      if (raw.length !== before.length) return false;
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] !== before[i]) return false;
      }
      return true;
    });
  if (unchanged) {
    post({
      type: "cleaned",
      requestId: message.requestId,
      columns: prepared.map(({ update }) => ({
        column: update.column,
        meta: metaFor(current, current.columns[update.column], update.column),
      })),
      stats: current.stats,
      count: sortedIds.length,
      queryMs: 0,
      facets: {},
      histograms: {},
      firstRows: [],
      changedTotal: changedTotalCells,
      castFailures: castFailureCounts(),
      noop: true,
    });
    return;
  }

  // Cleaning after a transform bakes the transforms in: the current (already
  // transformed) column set becomes the new clean source.
  transformSource = null;
  transformOps = [];
  const columns = current.columns.slice();
  const affected: number[] = [];

  for (const { update, source, raw } of prepared) {
    const column = update.column;
    cleanSource.set(column, source);
    if (update.ops.length === 0) cleanOpsApplied.delete(column);
    else cleanOpsApplied.set(column, update.ops.map((op) => ({ ...op })));

    const policy = nullPolicies.get(column) ?? EMPTY_NULL_POLICY;
    const previous = current.columns[column];
    const target = cleanTarget(update.ops, previous);
    recordChange(column, previous.raw, raw);
    const explicitType = typeOverrides.get(column);
    const rebuilt = ColumnData.create(previous.name, raw, policy, target.numberLocale, {
      type: explicitType ?? target.type,
      skipSuggestions: true,
      dateOrder: target.dateOrder,
      numberLocale: target.numberLocale,
    });
    if (explicitType !== undefined) rebuilt.setType(explicitType, true);
    const locale = numberLocales.get(column);
    if (locale !== undefined) rebuilt.setNumberLocale(locale);
    // Suggestions are skipped on a rebuilt column so fixes the user has acted on
    // stop nagging, but a decision still open in it (decimal commas after a DR/CR
    // choice, or the reverse) must not vanish, or its values stay out of totals
    // with nothing pointing at them.
    if (rebuilt.type === "number" || rebuilt.type === "integer") {
      rebuilt.suggestions = detectSuggestions(raw, rebuilt.type, policy, rebuilt.numberLocale).filter(
        (suggestion) => suggestion.kind === "mixedNumber" || suggestion.kind === "signSuffix",
      );
    }
    columns[column] = rebuilt;

    filters.delete(column);
    affected.push(column);
  }

  for (const { update, failures } of prepared) {
    if (failures === null) castFailureMasks.delete(update.column);
    else castFailureMasks.set(update.column, failures);
  }
  refreshCastFailureUnion(current.rowCount);
  const next = rebuildDataset(current, columns, affected);
  const newEngine = new QueryEngine(next);
  newEngine.setSpecialBits(
    "castFailures",
    castFailureUnion ?? new BitSet(next.rowCount),
  );
  // Special toggles live on the engine, so carry them across the rebuild.
  applySpecials(newEngine);
  dataset = next;
  engine = newEngine;

  rankColumn = -1;
  rankAsc = null;
  sortDir = 1;
  duplicateRank = null;
  exportIds = null;
  histogramCache.clear();

  const started = performance.now();
  const bits = newEngine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "cleaned",
    requestId: message.requestId,
    columns: affected.map((column) => ({
      column,
      meta: metaFor(next, next.columns[column], column),
    })),
    stats: next.stats,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(next, newEngine, bits),
    histograms: computeHistograms(next, newEngine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
    changedTotal: changedTotalCells,
    castFailures: castFailureCounts(),
  });
}

/**
 * Rebuilds a column under a null policy: every distinct value that the
 * heuristic calls null (and every custom token) is replaced with an empty cell,
 * except values the user un-nulled. Kept values stay as real text.
 */
function blankAndRebuild(column: ColumnData, policy: NullPolicy): ColumnData {
  const blank = new Set<string>(policy.extra);
  const seen = new Set<string>();
  for (const value of column.raw) {
    if (seen.has(value)) continue;
    seen.add(value);
    if (!policy.keep.has(value) && isNullToken(value)) blank.add(value);
  }
  const raw =
    blank.size === 0
      ? column.raw.slice()
      : column.raw.map((value) => (blank.has(value) ? "" : value));
  const rebuilt = ColumnData.create(column.name, raw, policy);
  return rebuilt;
}

/**
 * Per-column null resolution: tokens the user left ticked (and any custom
 * tokens) are replaced with an empty cell, so nulls become proper blanks rather
 * than sentinel text; tokens the user un-nulled stay as real values. Shape is
 * unchanged, so this mirrors the clean path (carry specials, invalidate caches,
 * clear that column's filter). Re-applying re-derives from the current raw, so
 * un-nulling and re-nulling stay consistent.
 */
function handleSetNullPolicy(message: SetNullPolicyRequest): void {
  const { dataset: current } = state();
  const column = current.columns[message.column];
  if (column === undefined) throw new Error(`Unknown column ${message.column + 1}`);

  const policy = createNullPolicy(message.extra, message.keep);
  nullPolicies.set(message.column, policy);

  const columns = current.columns.slice();
  const rebuilt = blankAndRebuild(column, policy);
  recordChange(message.column, column.raw, rebuilt.raw);
  const typeOverride = typeOverrides.get(message.column);
  if (typeOverride !== undefined) rebuilt.setType(typeOverride, true);
  const locale = numberLocales.get(message.column);
  if (locale !== undefined) rebuilt.setNumberLocale(locale);
  columns[message.column] = rebuilt;

  const next = rebuildDataset(current, columns);
  const newEngine = new QueryEngine(next);
  applySpecials(newEngine);
  newEngine.setSpecialBits(
    "castFailures",
    castFailureUnion ?? new BitSet(next.rowCount),
  );
  dataset = next;
  engine = newEngine;

  filters.delete(message.column);
  rankColumn = -1;
  rankAsc = null;
  sortDir = 1;
  duplicateRank = null;
  exportIds = null;
  histogramCache.clear();

  const started = performance.now();
  const bits = newEngine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "cleaned",
    requestId: message.requestId,
    columns: [{ column: message.column, meta: metaFor(next, rebuilt, message.column) }],
    stats: next.stats,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(next, newEngine, bits),
    histograms: computeHistograms(next, newEngine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
    changedTotal: changedTotalCells,
    castFailures: castFailureCounts(),
  });
}

/**
 * Batch null resolution across every column: blanks the ticked tokens and
 * applies the same keep/extra policy everywhere in a single rebuild. Filters are
 * cleared because every column's values may have changed.
 */
function handleResolveNullsAll(message: ResolveNullsAllRequest): void {
  const { dataset: current } = state();
  const policy = createNullPolicy(message.extra, message.keep);
  const columns = current.columns.map((column, index) => {
    const next = blankAndRebuild(column, policy);
    recordChange(index, column.raw, next.raw);
    const typeOverride = typeOverrides.get(index);
    if (typeOverride !== undefined) next.setType(typeOverride, true);
    const locale = numberLocales.get(index);
    if (locale !== undefined) next.setNumberLocale(locale);
    return next;
  });

  nullPolicies.clear();
  for (let i = 0; i < columns.length; i++) nullPolicies.set(i, policy);

  const next = rebuildDataset(current, columns);
  const newEngine = new QueryEngine(next);
  applySpecials(newEngine);
  newEngine.setSpecialBits(
    "castFailures",
    castFailureUnion ?? new BitSet(next.rowCount),
  );
  dataset = next;
  engine = newEngine;

  filters.clear();
  rankColumn = -1;
  rankAsc = null;
  sortDir = 1;
  duplicateRank = null;
  exportIds = null;
  histogramCache.clear();

  const started = performance.now();
  const bits = newEngine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "cleaned",
    requestId: message.requestId,
    columns: columns.map((column, index) => ({
      column: index,
      meta: metaFor(next, column, index),
    })),
    stats: next.stats,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(next, newEngine, bits),
    histograms: computeHistograms(next, newEngine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
    changedTotal: changedTotalCells,
    castFailures: castFailureCounts(),
  });
}

/** Bitmask of deleted rows for the current dataset, built on demand. */
function excludedRowBits(): BitSet | null {
  if (excludedIds.size === 0) return null;
  if (excludedBits === null) {
    const { dataset: current } = state();
    excludedBits = new BitSet(current.rowCount);
    for (const id of excludedIds) excludedBits.set(id);
  }
  return excludedBits;
}

function clearExclusions(): void {
  excludedIds.clear();
  excludedBits = null;
}

/** Result bits with deleted rows removed; never mutates the input. */
function withoutExcluded(bits: BitSet): BitSet {
  const excluded = excludedRowBits();
  if (excluded === null) return bits;
  const out = bits.clone();
  out.andNot(excluded);
  return out;
}

/** A copy of the dataset with deleted rows physically removed. */
function datasetWithoutExcluded(current: Dataset): Dataset {
  const keep: number[] = [];
  for (let row = 0; row < current.rowCount; row++) {
    if (!excludedIds.has(row)) keep.push(row);
  }
  const columns = current.columns.map((column) => {
    const raw = keep.map((row) => column.raw[row]);
    return ColumnData.create(column.name, raw, column.nullPolicy);
  });
  return datasetFromColumns(current.name, columns);
}

/** Deleted rows become permanent when a transform pipeline is first applied. */
function materializeExcluded(current: Dataset): Dataset {
  if (excludedIds.size === 0) return current;
  const next = datasetWithoutExcluded(current);
  clearExclusions();
  return next;
}

function handleDropRows(message: DropRowsRequest): void {
  const { dataset, engine } = state();
  for (const position of message.positions) {
    if (position >= 0 && position < sortedIds.length) excludedIds.add(sortedIds[position]);
  }
  for (const id of message.rowIds ?? []) {
    if (Number.isInteger(id) && id >= 0 && id < dataset.rowCount) excludedIds.add(id);
  }
  excludedBits = null;

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "results",
    requestId: message.requestId,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

function handleClearExcludedRows(message: ClearExcludedRowsRequest): void {
  const { dataset, engine } = state();
  clearExclusions();

  const started = performance.now();
  const bits = engine.evaluateBits(filters);
  sortedIds = computeSortedIds(bits);
  post({
    type: "results",
    requestId: message.requestId,
    count: sortedIds.length,
    queryMs: performance.now() - started,
    facets: computeFacets(dataset, engine, bits),
    histograms: computeHistograms(dataset, engine),
    firstRows: rowsSlice(0, FIRST_PAGE_ROWS),
    firstGroups: groupFlags(0, FIRST_PAGE_ROWS),
    firstFlags: rowFlagsSlice(0, FIRST_PAGE_ROWS),
    firstChanged: changedFlagsSlice(0, FIRST_PAGE_ROWS) ?? undefined,
  });
}

/**
 * Applies an ordered transform pipeline to the captured base dataset. The op
 * list is always re-derived from the base, so removing steps is exact and
 * shape-changing transforms rebuild the whole dataset. Starting or changing a
 * transform bakes in any pending cleans and deleted rows.
 */
function handleTransform(message: TransformRequest): void {
  const { dataset: current } = state();
  cleanSource.clear();
  cleanOpsApplied.clear();
  numberLocales.clear();
  typeOverrides.clear();

  let next: Dataset;
  let baseColumns: readonly ColumnData[];
  if (message.ops.length === 0) {
    if (transformSource === null) {
      next = current;
    } else {
      next = transformSource;
      transformSource = null;
      clearExclusions();
    }
    transformOps = [];
    baseColumns = next.columns;
  } else {
    if (transformSource === null) {
      // First transform: deleted rows become permanent before the pipeline runs.
      transformSource = materializeExcluded(current);
    } else {
      clearExclusions();
    }
    baseColumns = transformSource.columns;
    takeKnnFilled();
    next = applyTransformOps(transformSource.name, transformSource.columns, message.ops);
    transformOps = message.ops;
  }

  const baseSchema = baseColumns.map((column) => ({
    name: column.name,
    numeric: column.type === "integer" || column.type === "number",
    type: column.type,
  }));

  dataset = next;
  engine = new QueryEngine(next);
  filters.clear();
  rankColumn = -1;
  rankAsc = null;
  sortDir = 1;
  duplicateRank = null;
  exportIds = null;
  specials.clear();
  columnSpecials.clear();
  histogramCache.clear();
  // Transforms change the row set, so previous cell-change positions are void.
  resetChangedCells();
  // A KNN fill as the last step leaves its cells highlighted: it never changes which rows exist.
  const knnFilled = takeKnnFilled();
  if (knnFilled !== null && message.ops[message.ops.length - 1]?.kind === "knn") {
    for (const [column, flags] of knnFilled) {
      const mask = new BitSet(flags.length);
      let count = 0;
      for (let row = 0; row < flags.length; row++) {
        if (flags[row] === 1) {
          mask.set(row);
          count++;
        }
      }
      if (count === 0) continue;
      changedMasks.set(column, mask);
      changedTotalCells += count;
    }
  }

  const started = performance.now();
  reversedOrder = false;
  shuffledOrder = false;
  rowLimit = null;
  sortedIds = engine.evaluate(filters);
  post({
    type: "transformed",
    requestId: message.requestId,
    name: next.name,
    headers: next.columns.map((column) => column.name),
    rowCount: next.rowCount,
    columnCount: next.columnCount,
    columns: next.columns.map((column, index) => metaFor(next, column, index)),
    stats: next.stats,
    ingestMs: performance.now() - started,
    source: datasetSource,
    files: datasetFiles.length > 0 ? datasetFiles : undefined,
    encoding: datasetEncoding,
    delimiter: datasetDelimiter,
    ragged: datasetRagged,
    ops: transformOps,
    baseSchema,
    changedTotal: changedTotalCells,
  });
}

/** What the person is looking at now, with removed rows left out: the data a fill would read. */
function knnBase(): Dataset {
  const { dataset: current } = state();
  return excludedIds.size > 0 ? datasetWithoutExcluded(current) : current;
}

/** Which other columns can help fill this one, and how strongly each goes with it. */
function handleKnnPlan(message: KnnPlanRequest): void {
  const base = knnBase();
  const target = base.columns[message.target];
  let missing = 0;
  if (target !== undefined) {
    for (let row = 0; row < target.raw.length; row++) if (target.isNull(target.raw[row])) missing++;
  }
  post({
    type: "knnPlan",
    requestId: message.requestId,
    missing,
    scores: knnPredictorScores(base.columns, message.target),
  });
}

/** Tests a fill on known values, and previews what it would write. */
function handleKnnEvaluate(message: KnnEvaluateRequest): void {
  const base = knnBase();
  post({
    type: "knnEvaluation",
    requestId: message.requestId,
    evaluation: knnEvaluate(base.columns, message.target, message.predictors, { previewK: message.previewK }),
  });
}

/**
 * Runs the staged transform pipeline against the base columns without
 * committing, so the panel can show before/after row and null counts.
 */
function handlePreviewTransform(message: PreviewTransformRequest): void {
  const { dataset: current } = state();
  const base =
    transformSource ?? (excludedIds.size > 0 ? datasetWithoutExcluded(current) : current);
  const next = message.ops.length === 0 ? base : applyTransformOps(base.name, base.columns, message.ops);
  const samples = message.samples ?? 0;
  const before = samples > 0 ? (message.ops.length > 1 ? applyTransformOps(base.name, base.columns, message.ops.slice(0, -1)) : base) : null;
  post({
    ...(samples > 0 && before !== null ? { before: sampleRowsOf(before, samples), after: sampleRowsOf(next, samples) } : {}),
    type: "transformPreview",
    requestId: message.requestId,
    baseRowCount: base.rowCount,
    rowCount: next.rowCount,
    baseNullCells: base.stats.totalNullCells,
    nullCells: next.stats.totalNullCells,
    columnCount: next.columnCount,
    columnNames: next.columns.map((column) => column.name),
    notes: transformPreviewNotes(base, message.ops),
  });
}

const MAX_PREVIEW_SAMPLES = 3;

/** Up to `count` rows spread evenly through the table (first and last included), so a long result shows more than its first rows. */
function sampleRowsOf(dataset: Dataset, count: number): PreviewSample {
  const total = dataset.rowCount;
  const take = Math.min(count, total);
  const picks: number[] = [];
  for (let i = 0; i < take; i++) picks.push(take === 1 ? 0 : Math.round((i * (total - 1)) / (take - 1)));
  const unique = [...new Set(picks)];
  return {
    columns: dataset.columns.map((column) => column.name),
    rows: unique.map((row) => dataset.columns.map((column) => column.raw[row] ?? "")),
    rowNumbers: unique.map((row) => row + 1),
    totalRows: total,
  };
}

/** Human label for an impute strategy, including its group column. */
function imputeStrategyLabel(
  op: TransformOp & { kind: "impute" },
  columns: readonly ColumnData[],
): string {
  const strategy =
    op.strategy.kind === "constant" ? `constant “${op.strategy.value}”` : op.strategy.kind;
  const group =
    op.groupColumn === null ? "" : ` within ${columns[op.groupColumn]?.name ?? "group"}`;
  return `${strategy}${group}`;
}

/**
 * Per-op impact notes with before → after samples, computed by applying each
 * staged op to the result of the previous one so the details describe the
 * step the user is looking at.
 */
function transformPreviewNotes(
  base: Dataset,
  ops: readonly TransformOp[],
): TransformPreviewNote[] {
  const notes: TransformPreviewNote[] = [];
  let running = base;
  for (let index = 0; index < ops.length; index++) {
    const op = ops[index];
    const after = applyTransformOps(base.name, running.columns, [op]);
    switch (op.kind) {
      case "dedupe": {
        const removed = running.rowCount - after.rowCount;
        notes.push({
          op: index,
          text:
            op.ignore !== undefined && op.ignore.length > 0
              ? `Removes ${removed.toLocaleString()} row${removed === 1 ? "" : "s"} that repeat another once ${op.ignore.map((column) => `“${running.columns[column]?.name ?? "?"}”`).join(", ")} is ignored`
              : `Removes ${removed.toLocaleString()} identical row${removed === 1 ? "" : "s"} — every column is the key`,
        });
        break;
      }
      case "drop": {
        const name = running.columns[op.column]?.name;
        notes.push({
          op: index,
          text: name === undefined ? "Column already gone" : `Drops “${name}” and its cells`,
        });
        break;
      }
      case "impute": {
        const before = running.columns[op.column];
        const filled = after.columns[op.column];
        if (before === undefined || filled === undefined) break;
        let replaced = 0;
        const samples: { before: string; after: string }[] = [];
        for (let row = 0; row < before.raw.length; row++) {
          if (!before.isNull(before.raw[row])) continue;
          if (filled.isNull(filled.raw[row])) continue;
          replaced++;
          if (samples.length < MAX_PREVIEW_SAMPLES) {
            samples.push({ before: "(empty)", after: filled.raw[row] });
          }
        }
        notes.push({
          op: index,
          text: `Fills ${replaced.toLocaleString()} missing cell${replaced === 1 ? "" : "s"} (${imputeStrategyLabel(op, running.columns)})`,
          samples,
        });
        break;
      }
      case "combineDate": {
        const output = after.columns[after.columnCount - 1];
        if (output === undefined) break;
        let failed = 0;
        const samples: { before: string; after: string }[] = [];
        for (let row = 0; row < output.raw.length; row++) {
          if (!output.isNull(output.raw[row])) continue;
          let before = "";
          let allPartsMissing = true;
          for (const part of op.parts) {
            const value = running.columns[part.column]?.raw[row] ?? "";
            before = before === "" ? value : `${before} · ${value}`;
            if (value !== "" && !running.columns[part.column]?.isNull(value)) allPartsMissing = false;
          }
          if (allPartsMissing) continue;
          failed++;
          if (samples.length < MAX_PREVIEW_SAMPLES) {
            samples.push({ before, after: "(could not combine)" });
          }
        }
        notes.push({
          op: index,
          text: `Joins ${op.parts.length} part${op.parts.length === 1 ? "" : "s"} into “${output.name}” (${op.output}, ${op.order === "auto" ? "order per column" : `${op.order} order`})` +
            (failed > 0 ? ` · ${failed.toLocaleString()} row${failed === 1 ? "" : "s"} could not be combined` : ""),
          samples,
        });
        break;
      }
      case "flagAnomalies": {
        const output = after.columns[after.columnCount - 1];
        if (output === undefined) break;
        let flagged = 0;
        for (const value of output.raw) if (value === "Yes") flagged++;
        notes.push({
          op: index,
          text: `Adds “${output.name}”: ${flagged.toLocaleString()} row${flagged === 1 ? "" : "s"} flagged`,
        });
        break;
      }
      case "splitColumn": {
        const created = after.columnCount - running.columnCount + (op.dropOriginal ? 1 : 0);
        notes.push({
          op: index,
          text: `Splits into ${created} new column${created === 1 ? "" : "s"}${op.dropEmpty ? " after dropping empty parts" : ""}`,
        });
        break;
      }
      case "explodeColumn": {
        const added = after.rowCount - running.rowCount;
        notes.push({
          op: index,
          text: `Explodes into ${after.rowCount.toLocaleString()} rows (+${added.toLocaleString()})`,
        });
        break;
      }
      case "flagOutliers": {
        // The flag is the first column the step adds.
        const flag = after.columns[running.columnCount];
        if (flag === undefined) {
          notes.push({ op: index, text: "Could not score the rows: pick at least two number columns with data" });
          break;
        }
        let flagged = 0;
        let empty = 0;
        for (const value of flag.raw) {
          if (value === "") empty++;
          else if (value === "true" || value === "1") flagged++;
        }
        notes.push({
          op: index,
          text: `Flags ${flagged.toLocaleString()} of ${after.rowCount.toLocaleString()} rows${empty > 0 ? `; ${empty.toLocaleString()} left empty (a missing value, or past the method's row limit)` : ""}`,
        });
        break;
      }
      case "melt": {
        const added = after.rowCount - running.rowCount;
        notes.push({
          op: index,
          text: `Unpivots to ${after.rowCount.toLocaleString()} rows (+${added.toLocaleString()})`,
        });
        break;
      }
      case "spread": {
        notes.push({
          op: index,
          text: `Spreads to ${after.rowCount.toLocaleString()} rows × ${after.columnCount.toLocaleString()} columns`,
        });
        break;
      }
      case "aggregate": {
        notes.push({
          op: index,
          text: `Aggregates to ${after.rowCount.toLocaleString()} group${after.rowCount === 1 ? "" : "s"} across ${after.columnCount} columns`,
        });
        break;
      }
      case "groupBy": {
        notes.push({
          op: index,
          text: `Aggregates to ${after.rowCount.toLocaleString()} row${after.rowCount === 1 ? "" : "s"}`,
        });
        break;
      }
      default:
        break;
    }
    running = after;
  }
  return notes;
}

/**
 * Counts how many cells an op list would change versus the untouched source,
 * so the clean panel can show an exact impact instead of sample rows.
 */
function handlePreviewClean(message: PreviewCleanRequest): void {
  const { dataset: current } = state();
  const columns = message.updates.map((update) => {
    const index = update.column;
    const column = current.columns[index];
    if (column === undefined) return { column: index, changed: 0, total: 0, failed: 0 };
    const source = message.fromCurrent === true ? column : (cleanSource.get(index) ?? column);
    const raw = update.ops.length === 0 ? source.raw : applyCleanOps(source.raw, update.ops);
    let changed = 0;
    for (let i = 0; i < raw.length; i++) if (raw[i] !== source.raw[i]) changed++;
    // For the last cast in the op list, count the cells that still do not
    // parse so the dialog can warn before committing ("12 can't be parsed").
    let castIndex = -1;
    for (let i = update.ops.length - 1; i >= 0; i--) {
      if (update.ops[i].kind === "cast") {
        castIndex = i;
        break;
      }
    }
    let failed = 0;
    let nonEmpty = 0;
    let digitLoss = 0;
    let examples: string[] | undefined;
    if (castIndex >= 0) {
      const cast = update.ops[castIndex] as Extract<CleanOp, { kind: "cast" }>;
      const before =
        castIndex === 0 ? source.raw : applyCleanOps(source.raw, update.ops.slice(0, castIndex));
      const result = castColumn(before, {
        target: cast.target,
        policy: cast.policy,
        locale: cast.locale,
        dateOrder: cast.order,
      });
      failed = result.failed;
      examples = result.examples;
      nonEmpty = result.nonEmpty;
      digitLoss = result.digitLoss;
    } else {
      const cast = [...update.ops].reverse().find(
        (op) => op.kind === "toNumber" || op.kind === "toDate",
      );
      if (cast !== undefined) {
        for (let i = 0; i < raw.length; i++) {
          if (source.isNull(source.raw[i])) continue;
          const parsed =
            cast.kind === "toDate" ? parseDate(raw[i], cast.order) : parseNumber(raw[i], cast.locale);
          if (!Number.isFinite(parsed)) failed++;
        }
      }
    }
    return {
      column: index,
      changed,
      total: raw.length,
      failed,
      ...(castIndex >= 0 ? { nonEmpty, digitLoss } : {}),
      ...(examples === undefined ? {} : { examples }),
    };
  });
  post({ type: "cleanPreview", requestId: message.requestId, columns });
}

/** A latitude column carries its (0,0) and swapped-pair counts against the named longitude column. */
function coordinateStats(dataset: Dataset, column: ColumnData): ColumnData["stats"] {
  if (!isNumericLikeType(column.type) || matchGeoName(column.name) !== "lat") return column.stats;
  const lonIndex = dataset.columns.findIndex((other) => isNumericLikeType(other.type) && matchGeoName(other.name) === "lon");
  if (lonIndex < 0) return column.stats;
  const review = reviewCoordinates(column.numbers(), dataset.columns[lonIndex].numbers(), lonIndex);
  return review === null ? column.stats : { ...column.stats, coordinates: review };
}

/** The column that decides this one's gaps, from the dataset stats; null when none does (or stats are still pending). */
function fillFromMeta(dataset: Dataset, index: number): ColumnMeta["fillFrom"] {
  const found = dataset.stats.fillSources?.find((source) => source.target === index);
  const name = found === undefined ? undefined : dataset.columns[found.column]?.name;
  return found === undefined || name === undefined ? null : { column: found.column, name, fillable: found.fillable, groups: found.groups };
}

function metaFor(dataset: Dataset, column: ColumnData, index: number): ColumnMeta {
  const role = column.role ?? undefined;
  if (isNumericLikeType(column.type)) {
    column.numbers();
  }
  const patternProfile = dataset.patternProfiles[index] ?? null;
  let categories: ColumnMeta["categories"] = null;
  let similarGroups = 0;
  // Free text is never "one spelling per value"; everything else is checked, spaces kept ("NSW " vs "NSW").
  const variants: ColumnMeta["variants"] = columnVariants(column);
  if (column.type === "category" || column.type === "boolean") {
    const built = column.categories();
    categories = { labels: built.labels, counts: built.counts };
    if (column.type === "category" && !skipsSimilarity(column.semantic)) {
      similarGroups = clusterSimilar(
        built.labels.map((label, i) => ({ value: label, count: built.counts[i] })),
      ).length;
    }
  }
  return {
    name: column.name,
    type: column.type,
    ...(role === undefined ? {} : { role }),
    numberLocale: column.numberLocale,
    dateOrder: column.dateOrder,
    ...(column.dateAmbiguous ? { dateAmbiguous: true } : {}),
    ...(column.type === "datetime" ? { timeZoneAware: column.timeZoneAware } : {}),
    stats: coordinateStats(dataset, column),
    anomalyCounts: {
      values: dataset.valueColumnBits[index]?.count() ?? 0,
      lengths: dataset.lengthColumnBits[index]?.count() ?? 0,
    },
    similarGroups,
    categories,
    histogram: column.histogram(),
    valueFence: dataset.valueFences[index] ?? null,
    lengthFence: dataset.lengthFences[index] ?? null,
    nullPolicy: { extra: [...column.nullPolicy.extra], keep: [...column.nullPolicy.keep] },
    nullTokens: [...column.nullTokens],
    suggestions: role === undefined ? column.suggestions : [],
    typeDowngrade: column.typeDowngrade,
    conformance: column.conformance,
    dateFormats: column.dateFormats,
    dateConflict: column.dateConflict,
    mojibake: column.mojibake,
    numberSymbols: column.numberSymbols,
    rangeViolation: column.rangeViolation,
    fillFrom: fillFromMeta(dataset, index),
    semantic: column.semantic,
    variants,
    pattern:
      patternProfile === null
        ? null
        : {
            mask: patternProfile.mask,
            share: patternProfile.share,
            total: patternProfile.total,
            offCount: patternProfile.offCount,
            examples: patternProfile.examples,
          },
  };
}

/**
 * Filtered histograms for range-filtered columns. The distribution excludes
 * the column's own filter, so dragging that column's range reuses the cached
 * histogram (its "other filters" signature did not change).
 */
function computeHistograms(dataset: Dataset, engine: QueryEngine): Record<number, number[]> {
  const histograms: Record<number, number[]> = {};
  for (const [columnIndex, filter] of filters) {
    if (filter.kind !== "range") continue;

    const signature = filtersSignature(filters, columnIndex);
    const cached = histogramCache.get(columnIndex, signature);
    if (cached !== null) {
      histograms[columnIndex] = cached;
      continue;
    }

    const baseBits = withoutExcluded(engine.evaluateBits(filters, columnIndex));
    const bins = filteredHistogram(dataset.columns[columnIndex], baseBits, dataset.rowCount);
    if (bins === null) continue;
    histogramCache.set(columnIndex, signature, bins);
    histograms[columnIndex] = bins;
  }
  return histograms;
}

function detailsFor(column: ColumnData): ColumnDetail {
  const numeric = isNumericLikeType(column.type);
  let median: number | null = null;
  if (numeric) {
    column.numbers();
    median = column.medianSampled();
  }

  let topValues: ColumnDetail["topValues"] = null;
  if (column.type === "category" || column.type === "boolean") {
    const built = column.categories();
    topValues = built.labels
      .map((label, index) => ({ label, count: built.counts[index] }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  } else if (column.stats.topValues.length > 0) {
    topValues = column.stats.topValues;
  }

  return {
    name: column.name,
    type: column.type,
    distinct: column.stats.distinct,
    nulls: column.stats.nulls,
    min: column.stats.min,
    max: column.stats.max,
    mean: column.stats.mean,
    stddev: column.stats.stddev,
    minLength: column.stats.minLength,
    maxLength: column.stats.maxLength,
    avgLength: column.stats.avgLength,
    median,
    topValues,
  };
}
