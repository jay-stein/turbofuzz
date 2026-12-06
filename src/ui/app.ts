import { fitPivotShape, pivotColumnIndexes, pivotChartDef, pivotToAggregate, type PivotChartShape } from "../data/pivot-chart.js";
import { openSettingsPanel } from "./settings-panel.js";
import { readSettings, updateSettings } from "./settings.js";
import type { DateOrder } from "../parse/dates.js";
import { clearReviewed, getReviewed, setReviewed } from "./reviewed-issues.js";
import { clearOptionalMark, getOptionalMarks, setOptionalMark } from "./optional-marks.js";
import { DELIMITER_LABELS, type Delimiter } from "../parse/delimiter.js";
import { describeHeader, preloadSplitting, renderReadNote, splitChoiceFor, splitNotes } from "./import-read.js";
import { openTextHammerDialog } from "./text-hammer-dialog.js";
import {
  listArchiveEntries,
  readArchiveEntry,
  readArchivePrefixes,
  type ArchiveEntry,
} from "../parse/archive.js";
import { decompressBzip2 } from "../parse/bz2.js";
import { decodeText } from "../parse/encoding.js";
import { parseDelimited } from "../parse/parse.js";
import { detectTable, statedMissingCodes, type HeaderLayout } from "../parse/header-detect.js";
import { combineSheets, type SheetGrid } from "../parse/combine-sheets.js";
import { announceSheetPicker, renderSheetPicker } from "./sheet-picker.js";
import { openHeaderRowDialog } from "./header-row-dialog.js";
import { bufferLayoutSource, checkLayoutBeforeLoad, type LayoutCheckSource } from "./layout-check.js";
import { LoadCard } from "./load-card.js";
import { QaNudge } from "./qa-nudge.js";
import { buildClearFiltersButton } from "./clear-filters.js";
import { missingViews } from "./missing-views.js";
import { openProtectDialog, type ProtectMode } from "./protect-dialog.js";
import { openFixPreview } from "./fix-preview-dialog.js";
import { fixReportText, planFixes, runFixPlan, type PlannedFix } from "./fix-apply.js";
import { SendQueue } from "./send-queue.js";
import {
  batchIsEmpty,
  dataWarnings,
  parseWorkspaceFile,
  WORKSPACE_KIND,
  WORKSPACE_VERSION,
  type PipelineBatch,
  type PipelinePhase,
  type WorkspaceFile,
} from "../data/workspace-file.js";
import { openKnnDialog, openKnnResult } from "./knn-dialog.js";
import { openWorkspaceProgress } from "./workspace-progress.js";
import {
  CLIPBOARD_ROW_LIMIT,
  DEFER_STATS_BYTES,
  EXPORT_CHUNK_ROWS,
  FILE_ACCEPT,
  MAX_SHEETS,
  MULTI_FILE_EXTENSIONS,
  PREFLIGHT_BYTES,
  UNSUPPORTED_COMPRESSION,
  UNSUPPORTED_FORMATS,
  WORKBOOK_EXTENSIONS,
  exportFileName,
  extensionOf,
  formatBytes,
  sameTokens,
  sheetGapNote,
  type FileHandleLike,
  type NullEdit,
  type PickerBulk,
  type PickerItem,
  type SavePicker,
  type TypeEdit,
} from "./app-files.js";
import { clearRecovery, describeRecovery, readRecovery, stashRecovery, type Recovery } from "./session-recovery.js";
import { showToast } from "./toast.js";
import { pickLookupFile, startJoin, type JoinFlowContext } from "./join/join-flow.js";
import { buildColumnHealth, buildIssues, type FixStep, type PageIssue } from "../data/dq-issues.js";
import { columnsIgnoring, idLikeColumns, nearDuplicateFinding } from "../data/near-duplicates.js";
import { maskValue } from "../data/mask-value.js";
import { getSensitiveMark, setSensitiveMark } from "./sensitive-marks.js";
import {
  scoreSensitivity,
  type ColumnSensitivityInput,
  type SensitiveFinding,
} from "../data/sensitivity.js";
import { listLegacySheets, readLegacySheet } from "../parse/xls.js";
import { listWorkbookSheets, readWorkbookSheet } from "../parse/xlsx.js";
import type { ColumnFilter } from "../search/query-engine.js";
import {
  detectArchetypes,
  type ArchetypeId,
} from "../data/archetype.js";
import type { ViewDef } from "../data/aggregate.js";
import { describeCleanOp, describeCleanOpDetail, type CleanOp } from "../data/clean-ops.js";
import type { CastOptions, CastTarget } from "../data/cast-ops.js";
import { openCastDialog } from "./cast-dialog.js";
import { openDateAudit } from "./date-audit-dialog.js";
import { tidyAllNames } from "./header-tidy.js";
import { openBatchCastDialog } from "./batch-cast-dialog.js";
import { formatBound } from "./range-prompt.js";
import { limitColumns, limitOps, openNumberLimitsDialog } from "./number-limits-dialog.js";
import { pandasRecipeScript, type RecipeInput, viewToPandas } from "../data/recipe.js";
import { polarsRecipeScript } from "../data/recipe-polars.js";
import { recipeSourceOf, supportHint, type RecipeScript, type RecipeTarget } from "../data/recipe-support.js";
import {
  matchColumns,
  parseRecipeFile,
  planReplay,
  type RecipeFile,
  type RecipeFileType,
  type ReplayPlan,
} from "../data/recipe-file.js";
import { suggestionLabel, type ColumnSuggestion } from "../data/suggestions.js";
import {
  analysisOutputNames,
  describeTransformOp,
  describeTransformOpDetail,
  schemaAfter,
  type ColumnSchema,
  type DedupeKeep,
  type ImputeStrategy,
  type TransformOp,
} from "../data/transform-ops.js";
import type { NumberLocale } from "../parse/numbers.js";
import type { WorkBook } from "xlsx";
import { TYPE_LABELS, isTemporalType, type ColumnType } from "../types.js";
import type { AggregateMessage, CleanUpdate, ColumnMeta, PivotMessage, CorrelationMessage, ExportScope, CompareSideInfo, LoadedMessage, ProgressMessage, ResultsMessage, SpecialKind, TransformedMessage, RowLimit } from "../worker/protocol.js";
import { clear, el, svgIcon } from "./dom.js";
import { checkIcon, diceIcon, lockIcon, tilesChartIcon, tilesIcon, uploadIcon } from "./app-icons.js";
import { openDedupeMenu } from "./dedupe-menu.js";
import { openMenu, type MenuItem } from "./menu.js";
import { openReshapeMenu, ReshapeBar, runExplode, runMelt, runSpread, type ReshapeActions, type ReshapeRunner } from "./reshape-tools.js";
import { cleanFillOptions, fillMenuItems, runFill, type FillMenuContext } from "./fill-menu.js";
import { listKey } from "./list-nav.js";
import { buildColumnCard } from "./summary-band.js";
import { Overview, STATS_ICON, delimiterLabel } from "./overview.js";
import type { DatasetStats } from "../data/stats.js";
import { FilterPanel } from "./filters.js";
import { ChartsPanel, remapChartConfigs, type NamedChartCardConfig } from "./chart-panel.js";
import type { BrushRange, ChartCardConfig, ChartSeriesTarget, MapBrushSelection } from "./chart-card.js";
import { openHelpDrawer } from "./help-drawer.js";
import { Hints } from "./hints.js";
import { sampleCsv } from "./sample.js";
import {
  applyThemePreference,
  nextThemePreference,
  readThemePreference,
  themeLabel,
  type ThemePreference,
} from "./theme.js";
import { ResultTable, autoGroups, type ColumnQaKind, type HighlightRule } from "./table.js";
import { openStatsModal } from "./stats.js";
import {
  buildMultiFilePreflight,
  openMultiFilePreflight,
  type FilePreflightSample,
  type MultiFileAppendMode,
  type MultiFilePreflight,
} from "./multi-file-preflight.js";
import { LoadCancelledError, SearchWorkerClient } from "./worker-client.js";
import { formatWait, PrepareNote } from "./wait-time.js";
import { openCleanPanel } from "./clean-panel.js";
import { openConfirm, openPrompt } from "./dialog.js";
import { openDedupePreview } from "./dedupe-preview.js";
import {
  estimateFromBuffer,
  estimateFromText,
  LARGE_LOAD_CELLS,
  openLargeLoadDialog,
  SAMPLE_ROWS,
} from "./load-guard.js";
import { loadDetailText, percentOf, type LoadReport } from "./load-indicator.js";
import { isParquetName } from "../parse/parquet.js";
import { NOT_A_TABLE_SAMPLE_BYTES, notATableMessage } from "../parse/not-a-table.js";
import { openRecipeMapping } from "./recipe-mapping.js";
import { openExportPanel } from "./export-panel.js";
import {
  EXPORT_COMPRESSIONS,
  encodeExport,
  formatInfo,
  XLSX_ROWS_PER_SHEET,
  xlsxSizeWarning,
  type TextExportFormat,
  type ExportCompression,
  type ExportFormat,
} from "./export-formats.js";
import { openMergePanel } from "./merge-panel.js";
import { normalize } from "../search/normalize.js";
import {
  DEFAULT_DQ_CONFIG,
  computeDQScore,
  type DQScore,
  type DQScoreConfig,
  type ScoreCheck,
} from "../data/score.js";
import { APP_BUILD, APP_BUILD_DATE, APP_VERSION, buildProvenance, fingerprintBytes, type Fingerprint, type ProvenanceFile, type ReportProvenance } from "../data/provenance.js";
import { builtInNullTokens } from "../parse/null-tokens.js";
import {
  SCORE_VERSION,
  buildDQReport,
  dqReportMarkdown,
  dqReportHtml,
  type DQReport,
  emitDQChecks,
} from "../data/dq-report.js";
import { isIdLikeColumn, safeFileName } from "./chart-utils.js";
import type { QualityWorkbookInput, WorkbookColumn, WorkbookIssue, WorkbookRelation, WorkbookVariants } from "./quality-xlsx.js";
import type { DQExportKind } from "./quality-panel.js";
import { advanceTrail, captureBaseline, trailLabel, type DQBaseline, type TrailEntry } from "../data/dq-baseline.js";
import { buildAdvancedSection, groupIssues } from "./quality-layout.js";
import {
  bandWord,
  QualityPage,
  type QualityPageCallbacks,
  type FreshnessColumn,
  type FixOutcome,
  type SensitiveCard,
  type SensitiveChange,
} from "./quality-page.js";
import { suggestPairs, type PairOperator } from "../data/pair-checks.js";
import {
  describeRule,
  parseRulesFile,
  recommendRules,
  ruleToCheck,
  schemaFingerprint,
  serialiseRules,
  type Rule,
  type RuleResult,
} from "../data/rules.js";
import {
  buildSnapshot,
  historyKey,
  isDuplicateLoad,
  openIndexedDbStore,
  type HistoryStore,
  type Snapshot,
} from "../data/history.js";
import { accuracyChecks, candidateKinds } from "../data/reference.js";
import { openStandardiseReview } from "./standardise-review-dialog.js";
import { buildRulesPanel } from "./rules-panel.js";
import { ruleListActions } from "./rules/list-fix-flow.js";
import { buildHistoryPanel } from "./history-panel.js";
import { DEFAULT_HEADER_OPTIONS, normalizeHeaders } from "../data/headers.js";
import { groupSteps, openStepsPanel, type StepsPanelEntry } from "./steps-panel.js";
import { openTransformPanel } from "./transform-panel.js";
import { RESEARCH_VIEWS, ViewTabs, viewSwitchHint, type ViewId } from "./view-tabs.js";
import { expandButton, setButtonLabel, showWhyDisabled } from "./toolbar-buttons.js";
import { ClustersPage } from "./clusters-page.js";
import { correlationColumns, researchGaps } from "./tab-availability.js";
import { TableNav } from "./table-nav.js";
import { openNewColumn } from "./new-column-dialog.js";
import { confirmCellEdit } from "./cell-edit-confirm.js";
import { parseGoTo, type GoTo } from "./table-goto.js";
import { remapViewDef, ViewsPanel, type ViewSource } from "./views-panel.js";
import { commandExample, openCommandBar, usageParts, type ParsedCommand } from "./command-bar.js";
import { openTriagePanel, type TriagePanelHandle } from "./triage-panel.js";
import { closeColumnInspector, openColumnInspector } from "./column-inspector.js";
import { CompareMode } from "./compare/compare-mode.js";
import { resolveSource, unreadableReason } from "./source-resolver.js";
import { MemoryMonitor, memoryGauge, usedBytes } from "./memory-gauge.js";
import { formatMemory, projectLoadBytes } from "../data/memory.js";
import { FILE_TYPES as COMPARE_FILE_TYPES } from "./compare/compare-setup.js";
import { columnActionSections } from "./column-actions.js";
import { openActionMenu } from "./action-menu.js";
import { TYPE_FAMILY, TYPE_GLYPHS } from "./type-glyphs.js";
import { openSlickTable } from "./slick-table.js";
import { chartKindFor } from "./chart-utils.js";
import {
  OutliersPanel,
  type OutliersPanelOptions,
} from "./outliers-panel.js";
import { RelationshipsPage } from "./relationships-page.js";
import { createTimeSeriesPage, type TimeSeriesPageHandle, type TsPreset } from "./timeseries-page.js";
import type { GrainId } from "../data/timeseries/base.js";
import { timeDimension, type TsViewSource } from "../data/timeseries/view-source.js";
import { fuzzyRank } from "../search/fuzzy-match.js";
import { createMapPage, type MapPageHandle } from "./map-page.js";
import { buildAbout, buildVersion } from "./about.js";
import { FRONT_COPY, FrontCompare, FrontSwitch, JOIN_COPY, type FrontMode } from "./front-page.js";
import { buildFileTypeIcons, buildFrontHero } from "./front-showcase.js";
import {
  coMissingnessFindings,
  distributionFindings,
  similarClusterFindings,
  reviewFindings,
  textProfileFindings,
  type Finding,
} from "../data/findings.js";

const LARGE_PASTE_ROWS = 300_000;
const SIDEBAR_COLLAPSED_KEY = "turbofuzz.filters.collapsed";
/** The Table's File row column, remembered in this browser. */
const FILE_ROW_KEY = "turbofuzz.table.fileRow";

/** Said in the edit confirm when a typed value does not read as the column's type. */
function cellTypeWarning(type: ColumnType, name: string, value: string): string | null {
  const v = value.trim();
  if (v === "") return null;
  if ((type === "integer" || type === "number") && !Number.isFinite(Number(v.replace(/[,\s]/g, "")))) {
    return `“${v}” is not a number, so ${name} will count it as a value that does not fit.`;
  }
  if ((type === "date" || type === "datetime") && Number.isNaN(Date.parse(v))) {
    return `“${v}” does not read as a date, so ${name} will count it as a value that does not fit.`;
  }
  return null;
}

function readFlag(key: string, fallback = false): boolean {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : stored === "1";
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // Not remembered; the setting still applies now.
  }
}
const COLUMN_TILES_KEY = "turbofuzz.table.tiles";

function readColumnTilesPreference(): boolean {
  try {
    return sessionStorage.getItem(COLUMN_TILES_KEY) === "true";
  } catch {
    return false;
  }
}
const DQ_CONFIG_KEY = "turbofuzz.dqConfig";

function loadDQConfig(): DQScoreConfig {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(DQ_CONFIG_KEY);
    if (raw === null) return {};
    return JSON.parse(raw) as DQScoreConfig;
  } catch {
    return {};
  }
}

function saveDQConfig(config: DQScoreConfig): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(DQ_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Storage is best-effort; the session still uses the in-memory config.
  }
}

async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText !== undefined) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to the legacy path
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  textarea.remove();
  return ok;
}

/** One delimited file to append: a loose file or an archive entry. */
interface AppendSource {
  name: string;
  size: number;
  /** Reads roughly the first `bytes` bytes (enough for header detection). */
  prefix: (bytes: number) => Promise<ArrayBuffer>;
  /** Reads the whole file; called again on reload, so it must return a fresh buffer. */
  all: () => Promise<ArrayBuffer>;
  /** The dropped file itself, when it is one, so two files can go to Compare instead. */
  file?: File;
}

interface ImportSource {
  name: string;
  /** The chosen header layout, or null while the automatic guess is in use. */
  layout: HeaderLayout | null;
  /** Shown in the header-row chooser, e.g. that one layout covers several files. */
  note?: string;
  /** First rows as parsed, before any header handling (every row, when `complete`). */
  readPreview: () => Promise<string[][]>;
  /** The preview is the whole source, so rows can be numbered to the end. */
  complete?: boolean;
  /** The last rows of a source too big to read whole, as parsed. */
  readTail?: () => Promise<string[][]>;
  /** The start of the source as text, exactly as written: delimited text only (not a sheet or a grid). */
  readText?: () => Promise<string>;
  /** Re-reads the source with a new layout (null = automatic) and rebuilds the table. */
  reload: (layout: HeaderLayout | null) => Promise<void>;
}

/** A file the person gave the app, kept so a report can fingerprint it and notice if it changed. */
interface SourceHandle {
  name: string;
  bytes: number | null;
  modified: number | null;
  /** Reads the original bytes again. */
  read: () => Promise<ArrayBuffer>;
  /** The SHA-256, worked out the first time a report needs it. */
  fingerprint: Promise<Fingerprint> | null;
}

interface UploadedSource {
  kind: ReportProvenance["source"]["kind"];
  handles: SourceHandle[];
}

/** How the load about to run reads its source; picked up when its table opens. */
interface LoadContext {
  name: string;
  /** Another read of the same source (a new header row): what is known of where it came from still holds. */
  reuse: boolean;
  header: string;
  sampled: string | null;
}

/** Where the table on screen was read from, for a report's provenance. */
interface SourceFacts {
  kind: ReportProvenance["source"]["kind"];
  handles: SourceHandle[];
  inside: string | null;
  encoding: string | null;
  delimiter: string | null;
  delimiterChosen: boolean;
  header: string;
  rows: number;
  columns: number;
  sampled: string | null;
}

const HEADER_PREVIEW_ROWS = 200;

/** Copies bytes into a standalone ArrayBuffer that can be transferred to the worker. */
function bytesToBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
function fileHandle(file: File): SourceHandle {
  return { name: file.name, bytes: file.size, modified: file.lastModified, read: () => file.arrayBuffer(), fingerprint: null };
}

/** Pasted text is fingerprinted straight away, so its bytes are not kept. */
function textHandle(text: string, name: string): SourceHandle {
  let bytes: ArrayBuffer | null = bytesToBuffer(new TextEncoder().encode(text));
  const size = bytes.byteLength;
  const fingerprint = fingerprintBytes(async () => bytes as ArrayBuffer, size).then((result) => {
    bytes = null;
    return result;
  });
  return {
    name,
    bytes: size,
    modified: null,
    read: async () => {
      throw new Error("Pasted text is not kept");
    },
    fingerprint,
  };
}

const MULTI_FILE_HEADER_NOTE =
  "Shown for the first file. The same rows to skip, header rows and end of data apply to every file, so they need a consistent layout.";
const HEADER_PREVIEW_BYTES = 1_000_000;

/** What a column means, in the words the Excel data-quality report uses. */
const SEMANTIC_WORDS: Record<string, string> = {
  identifier: "Identifier",
  phone: "Phone",
  email: "Email",
  person_name: "Person name",
  address: "Address",
  geo: "Location",
  url: "Web address",
  free_text: "Free text",
  code: "Code",
  date: "Date",
  duration: "Duration",
  category: "Category",
  measure: "Measure",
  unknown: "",
};

/** The kind of a multi-column finding, by the report that raised it (Excel Relationships sheet). */
const RELATION_KINDS: Record<string, string> = {
  "quality.missingness": "Blank together",
  "relationships.association": "Depends on",
  "relationships.explain": "Explains",
  "anomalies.groupRelative": "Unusual within its group",
  "quality.nearDuplicates": "Near-duplicate rows",
  "quality.duplicateAnalysis": "Duplicate rows",
  "quality.dataIntegrity": "Integrity",
  "quality.constraintViolations": "Rule across columns",
  "quality.joinReadiness": "Key readiness",
};

export class App {
  private readonly client = new SearchWorkerClient();
  /** The memory figures behind the gauges in the top bar and in compare mode. */
  private readonly memory = new MemoryMonitor(this.client);
  private metas: ColumnMeta[] = [];
  private rowCount = 0;
  private datasetName = "";
  private loading = false;
  private generation = 0;
  /** One worker request at a time: latest-wins for queries, in order for changes that must all land. */
  /** "Working…" while a change is still being applied; shown only when it takes long enough to notice (no fake latency). */
  private readonly workingPill = el("span", { class: "working-pill hidden", role: "status", "aria-live": "polite" }, ["Working…"]);
  private workingTimer = 0;
  private readonly sends = new SendQueue(
    () => this.generation,
    () => this.memory.soon(),
    (busy) => {
      window.clearTimeout(this.workingTimer);
      if (busy) this.workingTimer = window.setTimeout(() => this.workingPill.classList.remove("hidden"), 400);
      else this.workingPill.classList.add("hidden");
    },
  );
  private readonly prepareNote = new PrepareNote((text) => { this.countEl.textContent = text; });
  private filters = new Map<number, ColumnFilter>();
  private readonly cleanedColumns = new Map<number, CleanOp[]>();
  /** Clean steps applied as Data Quality fixes: each stays its own Recipe step, never folded into a batch. */
  private readonly fixOps = new WeakSet<CleanOp>();
  private readonly nullEdits: NullEdit[] = [];
  private readonly typeEdits: TypeEdit[] = [];
  private transformOps: TransformOp[] = [];
  private transformBaseSchema: ColumnSchema[] = [];
  /** Sizes of the transform commits, in op order, for Recipe batches. */
  private transformCommitSizes: number[] = [];
  private filterPanel: FilterPanel | null = null;
  private table: ResultTable | null = null;
  /** The status bar under the Table: position, Top/Bottom, Reverse, Shuffle, File row, order, Go to. */
  private tableNav: TableNav | null = null;
  /** The worker's current order, as last read (column -1 is file order). */
  private tableOrder: { column: number; dir: 1 | -1; reversed: boolean } = { column: -1, dir: 1, reversed: false };
  /** On unless the person switched it off (owner, 2026-12-05: the file's own row number is always shown). */
  private showFileRow = readFlag(FILE_ROW_KEY, true);
  /** First / last N rows, as the worker last reported it (a filter chip shows it). */
  private rowLimit: RowLimit | null = null;
  /** Columns hidden from the Table (display only); cleared with a new table. */
  private hiddenColumns = new Set<number>();
  private frozenThrough = -1;
  /** Cell edits ask first, until "Don't ask again for this session" (DEC-2026-10-31-02). */
  private askEditConfirm = true;
  /** A cell just edited: the cursor goes back to it once the cleaned rows arrive. */
  private pendingEditRestore: { row: number; column: number } | null = null;
  /** A column just added: scrolled to and flashed once the new table arrives. */
  private pendingFlashName: string | null = null;
  private pasteView!: HTMLElement;
  private readonly loadCard = new LoadCard(() => this.cancelLoad());
  private readonly qaNudge = new QaNudge(() => this.openCleanPage());
  private pasteCancel!: HTMLButtonElement;
  private workspace!: HTMLElement;
  private textarea!: HTMLTextAreaElement;
  private pendingWorkbook:
    | { kind: "xlsx"; buffer: ArrayBuffer }
    | { kind: "xls"; workbook: WorkBook }
    | null = null;
  private tablePickerEl!: HTMLElement;
  private tablePickerTitle!: HTMLElement;
  private tablePickerList!: HTMLElement;
  private delimiterSelect!: HTMLSelectElement;
  private headersCheckbox!: HTMLInputElement;
  private statusEl!: HTMLElement;
  private loadPanel!: HTMLElement;
  private loadTitle!: HTMLElement;
  private loadDetail!: HTMLElement;
  private loadBar!: HTMLElement;
  private loadStartedAt = 0;
  private loadReport: LoadReport = { detail: "" };
  private loadTicker: number | null = null;
  private loadCancel!: HTMLButtonElement;
  /** Banner note recorded when a large load is taken as a sample. */
  private sampleNote: string | null = null;
  private metaEl!: HTMLElement;
  private countEl!: HTMLElement;
  private actionEl!: HTMLElement;
  private copyButton!: HTMLButtonElement;
  private exportButton!: HTMLButtonElement;
  private newButton!: HTMLButtonElement;
  /** "Load more ▾" beside Clear data: compare the loaded data with another file. */
  private loadMoreButton!: HTMLButtonElement;
  /** Compare mode while it is open: everything else is locked until it closes. */
  private compareMode: CompareMode | null = null;
  private stepsButton!: HTMLButtonElement;
  private undoButton!: HTMLButtonElement;
  /**
   * Cleans, missing-value and type changes made before a transform. The transform builds on the cleaned data, so they are part of
   * it now; the record of them stays (in the Recipe and every export) instead of vanishing with the transform.
   */
  private bakedEntries: StepsPanelEntry[] = [];
  private bakedCleans: { name: string; ops: CleanOp[] }[] = [];
  private bakedTypes: { name: string; type: ColumnType }[] = [];
  private bakedRows = 0;
  /** Transforms a later clean folded into the data: kept for the Recipe export. */
  private bakedTransforms: TransformOp[] = [];
  private bakedBaseSchema: ColumnSchema[] = [];
  /** The columns of the data file as loaded, for a workspace file to check against. */
  private sourceColumns: string[] = [];
  /** The steps made before each transform, in order, so a workspace file replays them as they happened. */
  private pipelinePhases: PipelinePhase[] = [];
  /** A workspace opened before its data: applied as soon as the data loads. */
  private pendingWorkspace: WorkspaceFile | null = null;
  /** Steps applied since the last Save workspace: leaving the page asks first. */
  private unsavedSteps = false;
  private recoveryTimer = 0;
  /** The tab's copy from before a reload, offered back when the same file is loaded again (see session-recovery.ts). */
  private recovery: Recovery | null = readRecovery();
  /** Recipe steps in the order they were made, one list per action, so Undo can reverse the latest. */
  private stepActions: string[][] = [];
  private exportNullAsBlank = true;
  private exportEscapeFormulas = true;
  private exportLimit: number | null = null;
  private exportFormat: ExportFormat = "csv";
  private exportCompression: ExportCompression = "none";
  private exportDatePrefix = true;
  private bannerEl!: HTMLElement;
  private healthHost!: HTMLElement;
  private healthChipCount = 0;
  private moreButton!: HTMLButtonElement;
  private statsButton!: HTMLButtonElement;
  /** The Table toolbar's labelled Reshape menu, and its hints for shapes one reshape fixes. */
  private reshapeBar!: ReshapeBar;
  private convertTypesButton!: HTMLButtonElement;
  private meltButton!: HTMLButtonElement;
  private spreadButton!: HTMLButtonElement;
  private frontSwitch!: FrontSwitch;
  private frontCompare!: FrontCompare;
  private singlePane!: HTMLElement;
  private comparePane!: HTMLElement;
  private joinPane!: HTMLElement;
  private frontTitle!: HTMLElement;
  private frontSub!: HTMLElement;
  private explodeButton!: HTMLButtonElement;
  private headerRowButton!: HTMLButtonElement;
  /** How the current table was read, so the header row can be re-chosen and reloaded. */
  private importSource: ImportSource | null = null;
  /** What the importer saw of `importSource`, kept for the exported script's reader (see recipeInput). */
  private recipeRead: { source: ImportSource; preview: string[][]; tail: string[][]; whole: boolean; hasHeaders: boolean } | null = null;
  private readonly specials = new Set<SpecialKind>();
  private readonly castFailureCounts = new Map<number, number>();
  private readonly columnSpecials = new Map<number, Set<ColumnQaKind>>();
  private readonly pendingRowDeletes = new Set<number>();
  private readonly pendingColumnDeletes = new Set<number>();
  private excludedRowCount = 0;
  private resultCount = 0;
  private deleteBar!: HTMLElement;
  private deleteBarText!: HTMLElement;
  private shuffleButton!: HTMLButtonElement;
  private shuffleActive = false;
  private tilesButton!: HTMLButtonElement;
  private changesButton!: HTMLButtonElement;
  private changesTotal = 0;
  private showChanges = false;
  /** Display-only fixed decimals per column (not part of the data/Recipe). */
  private displayFormats = new Map<number, number>();
  /** Columns showing thousands separators (display only, data unchanged). */
  private displayGrouping = new Set<number>();
  /** The columns whose thousands separators were switched on by the Settings number format, not by the person, so a change of format can take them off again. */
  private groupingOff = new Set<number>();
  private columnsStrip!: HTMLElement;
  private tilesOn = readColumnTilesPreference();
  private filterHost!: HTMLElement;
  private filterSearch!: HTMLInputElement;
  private tableHost!: HTMLElement;
  /** Over the Table when the Clean or Report page sent the analyst there to see rows: a way back. */
  private returnBar!: HTMLElement;
  private returnButton!: HTMLButtonElement;
  /** The page "Show rows" came from, while the Table shows those rows; null otherwise. */
  private returnTo: "clean" | null = null;
  private chartHost!: HTMLElement;
  private chartsPanel: ChartsPanel | null = null;
  private chartActive = false;
  private chartRestore: NamedChartCardConfig[] | null = null;
  private chartRemoved = 0;
  private view: ViewId = "table";
  private lastLens: ViewId = "table";
  /** Where switching back to General lands when a research view is open. */
  private tabs: ViewTabs | null = null;
  private overviewHost!: HTMLElement;
  private overview: Overview | null = null;
  private latestStats: DatasetStats | null = null;
  /** Current weighted data-quality score (plan §3), or null before load. */
  private dqScore: DQScore | null = null;
  /** User-run checks that feed the score (pair, key, freshness). */
  private dqUserChecks: ScoreCheck[] = [];
  /** Persisted weights/bands overrides for the score. */
  private dqConfig: DQScoreConfig = loadDQConfig();
  /** Active freshness rule (column + max age in days), if the user set one. */
  private freshnessRule: { column: number; days: number } | null = null;
  private scoreTile!: HTMLButtonElement;
  /** Input size in bytes for the dataset line (file or pasted text). */
  private sourceBytes: number | null = null;
  /** The file or files just chosen, until the table they open is ready. */
  private pendingUpload: UploadedSource | null = null;
  private loadContext: LoadContext | null = null;
  private sourceFacts: SourceFacts | null = null;
  /** The sample button was pressed: the text about to load is the built-in sample. */
  private sampleRequested = false;
  private sidebarEl!: HTMLElement;
  private paletteLabel!: HTMLElement;
  private paletteExample = "";
  private filtersShowButton!: HTMLButtonElement;
  private sidebarToggle!: HTMLButtonElement;
  private sidebarCollapsed = false;
  private pivotPageOpen = false;
  /** How the Filters pane was before the Pivot View minimised it; null once set by hand. */
  private filtersBeforePivot: boolean | null = null;
  private filterChipsEl!: HTMLElement;
  private readonly clearFiltersButton = buildClearFiltersButton(() => this.clearFilters());
  private addFilterButton!: HTMLButtonElement;
  private latestFacets: Record<number, number[]> = {};
  private latestHistograms: Record<number, number[]> = {};
  private themeButton!: HTMLButtonElement;
  private themePreference: ThemePreference = readThemePreference();
  private viewsHost!: HTMLElement;
  private viewsPanel: ViewsPanel | null = null;
  private outliersHost!: HTMLElement;
  private relationshipsHost!: HTMLElement;
  private timeSeriesHost!: HTMLElement;
  private timeSeries: TimeSeriesPageHandle | null = null;
  private mapHost!: HTMLElement;
  private mapPage: MapPageHandle | null = null;
  private cleanHost!: HTMLElement;
  private cleanPage: QualityPage | null = null;
  /** The quality of the data as loaded, before any step; kept while the same file is open. */
  private dqBaseline: DQBaseline | null = null;
  /** The score after each step since the raw load. */
  private scoreTrail: TrailEntry[] = [];
  /** The same measures as the baseline, for the data now. */
  private dqCurrent: DQBaseline | null = null;
  /** Engine output for the current data: one finding per possibly-sensitive column. */
  private sensitiveFindings: SensitiveFinding[] = [];
  /** Worker-scanned shape counts per text-like column, filled as results stream in. */
  private sensitiveInputs = new Map<number, ColumnSensitivityInput>();
  private sensitiveScan: { cancel: () => void; done: Promise<unknown> } | null = null;
  private sensitiveRenderTimer: number | null = null;
  private sensitiveNotes = new Map<number, string>();
  /** Distinct rows failing a deterministic check; undefined while counting. */
  private rowsAffected: { count: number; defects: number; total: number } | null | undefined = undefined;
  private rowsAffectedKey = "";
  private rowsAffectedBase = "";
  private rowsAffectedTable = "";
  /** Bumps on every worker stats update, so a fix that changes no null or type still recounts the rows. */
  private statsVersion = 0;
  private nearDuplicate: Finding | null = null;
  /** The same count for the Uniqueness score; null until counted or when there is no id column. */
  private nearDuplicateCount: { rows: number; groups: number; ignored: string } | null = null;
  /** The count in flight, so an export can wait for it. */
  private nearDuplicateRun: Promise<void> | null = null;
  private nearDuplicateKey = "";
  private suggestedPairsKey = "";
  private accuracyKey = "";
  private rules: Rule[] = [];
  private ruleResults = new Map<string, RuleResult>();
  private ruleKey = "";
  private ruleSuggestions: Rule[] = [];
  private savedRulesOffered = false;
  private historyStore: HistoryStore | null | undefined = undefined;
  private historySnapshots: Snapshot[] = [];
  private historyKeyRecorded = "";
  private disabledSuggestions = new Set<string>();
  private sensitiveScanned = false;
  private sensitiveKey = "";
  private advancedFindings: Finding[] = [];
  private advancedKey = "";
  private advancedLoading = false;
  private advancedToken = 0;
  private outliersPanel: OutliersPanel | null = null;
  private relationshipsPanel: RelationshipsPage | null = null;
  private clusters: ClustersPage | null = null;
  private clustersHost!: HTMLElement;
  private triage: TriagePanelHandle | null = null;
  private archetypeOverride: ArchetypeId | null = null;
  private lastLoaded: LoadedMessage | TransformedMessage | null = null;
  /** The separator the source was split on at its last read (null for sheets, JSON and grids). */
  private readDelimiter: Delimiter | null = null;
  /** Table page note on how the file was read (see renderReadNote). */
  private readonly readNoteBar: HTMLElement = el("div", { class: "table-read-note", role: "note", hidden: "" });
  /** The source whose Table note was hidden with ×; a new file shows it again. */
  private readNoteHidden: ImportSource | null = null;
  private workspaceTitle!: HTMLElement;
  private tabHost!: HTMLElement;
  private hints: Hints | null = null;

  constructor(private readonly root: HTMLElement) {
    this.buildShell();
    this.bindEvents();
    this.client.onProgress((progress) => this.handleProgress(progress));
    this.hints = new Hints([
      {
        id: "tabs",
        text: `Each tab is a lens on the same table — ${viewSwitchHint()}. After the green divider are the deeper tools: Time Series, Map, Outliers, Clusters and Relationships.`,
        target: () => (this.workspace.classList.contains("hidden") ? null : this.tabHost),
      },
      {
        id: "command-bar",
        text: "“Enter a command” in the toolbar (or Ctrl/⌘ + K) opens the command bar — “upper amount”, “melt keep region”, “group region sum sales”.",
        target: () => (this.workspace.classList.contains("hidden") ? null : this.tabHost),
      },
      {
        id: "column-menu",
        text: "Click a column name to see its profile: distribution, common values and findings. Right-click a header for every action on that column.",
        target: () =>
          this.tableHost.classList.contains("hidden")
            ? null
            : this.tableHost.querySelector<HTMLElement>(".th"),
      },
      {
        id: "process-log",
        text: "Every clean and transform lands in the Recipe, where you can undo it.",
        target: () =>
          this.workspace.classList.contains("hidden") ? null : this.stepsButton,
      },
      {
        id: "column-tiles",
        text: "Miss the column summary? “Info Tiles” shows it above the table while you work.",
        target: () =>
          this.view === "table" && !this.tilesButton.classList.contains("hidden")
            ? this.tilesButton
            : null,
      },
      {
        id: "placeholder-action",
        text: "Junk text like “N/A” is counted as missing — Issues → “Blank junk text” turns those cells empty for real.",
        target: () =>
          this.healthHost.querySelector<HTMLElement>(".placeholder-action"),
      },
    ]);
  }

  private buildShell(): void {
    clear(this.root);

    const topbar = el("header", { class: "topbar" });
    topbar.append(el("div", { class: "brand" }, ["TurboFuzz"]));
    this.metaEl = el("div", { class: "meta" });
    topbar.append(this.metaEl);

    // Settings and Help sit in the toolbar row under the top bar once a table is open; before that they stay here, where a
    // setting such as the date order can still be chosen ahead of loading a file.
    const helpButton = this.makeHelpButton();
    const settingsButton = this.makeSettingsButton();
    helpButton.classList.add("topbar-pre");
    settingsButton.classList.add("topbar-pre");

    this.themeButton = el(
      "button",
      {
        class: "ghost small",
        type: "button",
        title: "Cycle Auto → Light → Dark. Auto follows your operating system.",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.themeButton, "theme", `Theme: ${themeLabel(this.themePreference)}`);
    this.themeButton.addEventListener("click", () => {
      this.themePreference = nextThemePreference(this.themePreference);
      applyThemePreference(this.themePreference);
      setButtonLabel(this.themeButton, `Theme: ${themeLabel(this.themePreference)}`);
    });
    if (typeof window.matchMedia === "function") {
      window
        .matchMedia("(prefers-color-scheme: dark)")
        .addEventListener("change", () => {
          if (this.themePreference === "auto") applyThemePreference("auto");
        });
    }
    this.scoreTile = el(
      "button",
      {
        class: "ghost small score-tile hidden",
        type: "button",
        title: "Data quality score — click to see it on the Overview",
      },
      [],
    ) as HTMLButtonElement;
    this.scoreTile.addEventListener("click", () => this.setView("overview"));

    this.paletteLabel = el("span", { class: "palette-button-label" }, ["Enter a command"]);
    const paletteButton = el(
      "button",
      {
        class: "ghost small palette-button",
        type: "button",
        title: "Type a command — e.g. “convert date_time to datetime”, “upper amount”, “group region sum sales”",
      },
      [this.paletteLabel, el("span", { class: "kbd" }, ["Ctrl/⌘ K"])],
    ) as HTMLButtonElement;
    paletteButton.addEventListener("click", () => this.openPalette());
    helpButton.classList.add("topbar-wide");
    settingsButton.classList.add("topbar-wide");
    this.themeButton.classList.add("topbar-wide");
    topbar.append(paletteButton, el("span", { class: "grow" }), this.workingPill, memoryGauge(this.memory), this.scoreTile, settingsButton, helpButton, this.themeButton);

    this.newButton = el("button", { class: "ghost small topbar-wide", type: "button" }, ["New data"]);
    this.newButton.title = "Load a CSV, Excel, JSON or Parquet file";
    this.newButton.addEventListener("click", () => this.onNewDataClick());
    this.loadMoreButton = el(
      "button",
      { class: "ghost small topbar-wide load-more-button hidden", type: "button", "aria-haspopup": "menu", title: "Add another dataset: append its rows, or compare it with this one" },
      [svgIcon('<path d="M12 5v14M5 12h14"/>', "new-data-icon"), el("span", {}, ["Load more ▾"])],
    ) as HTMLButtonElement;
    this.loadMoreButton.addEventListener("click", () =>
      openMenu(this.loadMoreButton, [
        {
          label: "Append rows from a file…",
          title: "Add another file's rows under these, columns lined up by name, with _input_filename saying where each row came from",
          action: () => this.pickAppendFile(),
        },
        {
          label: "Join a look-up table…",
          title: "Bring columns in from another table by a key, such as a customer list: you choose how keys match first",
          action: () => pickLookupFile(this.joinContext()),
        },
        {
          label: "Compare with a file…",
          title: "Line up this data with another file and see what changed (the data here stays as it is)",
          action: () => this.pickCompareFile(),
        },
      ]),
    );
    const overflowButton = el(
      "button",
      { class: "ghost small topbar-overflow", type: "button", title: "Theme, help and data", "aria-label": "More" },
      ["⋯"],
    ) as HTMLButtonElement;
    overflowButton.addEventListener("click", () =>
      openMenu(overflowButton, [
        { label: this.themeButton.textContent ?? "Theme", action: () => this.themeButton.click() },
        { label: "Settings", action: () => this.openSettings() },
        { label: "Help", action: () => openHelpDrawer() },
        ...(this.lastLoaded === null ? [] : [{ label: "Compare with a file…", action: () => this.pickCompareFile() }]),
        { label: this.newButton.textContent ?? "New data", action: () => this.newButton.click() },
      ]),
    );
    topbar.append(this.loadMoreButton, this.newButton, overflowButton);

    this.pasteView = this.buildPasteView();
    this.workspace = this.buildWorkspace();
    const main = el("main", { class: "app-main" });
    main.append(this.pasteView, this.workspace);
    this.root.append(topbar, main);
    // A browser OOM kills the worker with its dataset: restart cleanly and
    // tell the user what happened instead of leaving the app stuck.
    this.client.onCrash(() => this.handleWorkerCrash());
  }

  private openSettings(): void {
    openSettingsPanel({ onChange: (key) => this.onSettingChanged(key) });
  }

  private makeSettingsButton(): HTMLButtonElement {
    const button = el(
      "button",
      { class: "ghost small settings-button", type: "button", title: "Settings: date order, first day of the week, public holidays and number format, the conventions the app does not assume" },
      [],
    ) as HTMLButtonElement;
    expandButton(button, "settings", "Settings");
    button.addEventListener("click", () => this.openSettings());
    return button;
  }

  private makeHelpButton(): HTMLButtonElement {
    const button = el("button", { class: "ghost small", type: "button", title: "Open the user guide" }, []) as HTMLButtonElement;
    expandButton(button, "help", "Help");
    button.addEventListener("click", () => openHelpDrawer());
    return button;
  }

  private buildPasteView(): HTMLElement {
    const view = el("div", { class: "paste-view" });
    const card = el("div", { class: "paste-card" });
    // Analyse one table | Compare two tables: one table every time the front page opens.
    this.frontSwitch = new FrontSwitch((mode) => this.setFrontMode(mode));
    this.frontCompare = new FrontCompare({
      onCompare: (a, b) => void this.compareFromFront(a, b),
      onError: (message) => this.setStatusError(message),
    });
    const singlePane = el("div", { class: "front-pane" });
    this.singlePane = singlePane;
    this.comparePane = el("div", { class: "front-pane hidden" }, [this.frontCompare.element]);
    // Join two tables: your table, then the one to look values up in; the set-up page opens over everything.
    const frontJoin = new FrontCompare({ onCompare: (main, lookup, sources) => void startJoin(this.joinContext(), lookup, sources.b, main), onError: (message) => this.setStatusError(message) }, JOIN_COPY);
    this.joinPane = el("div", { class: "front-pane hidden" }, [frontJoin.element]);
    card.append(this.frontSwitch.element);

    this.pasteCancel = el(
      "button",
      { class: "icon-btn", type: "button", title: "Back to the table" },
      ["×"],
    );
    this.pasteCancel.classList.add("hidden");
    this.pasteCancel.addEventListener("click", () => this.hidePaste());
    this.frontTitle = el("h1", {}, [FRONT_COPY.single.title]);
    this.frontSub = el("p", { class: "sub" }, [FRONT_COPY.single.sub]);
    card.append(el("div", { class: "paste-head" }, [this.frontTitle, this.pasteCancel]), this.frontSub);

    const dropzone = el("div", {
      class: "dropzone",
      role: "button",
      tabindex: "0",
      title: "CSV, TSV, PSV, TXT, JSON, Excel, Parquet, ZIP, GZ or BZ2",
    });
    dropzone.append(
      uploadIcon(),
      el("span", { class: "dropzone-main" }, [
        "Drop a file here, or several to stack them",
      ]),
      el("span", { class: "dropzone-sub" }, ["or click to browse"]),
    );
    const privacy = el("div", { class: "privacy-badge" }, [
      lockIcon(),
      el("span", {}, [
        "0 bytes uploaded · 0 network requests — files are parsed in this browser",
      ]),
    ]);
    singlePane.append(dropzone, buildFileTypeIcons());
    card.append(singlePane, this.joinPane, this.comparePane, privacy);

    this.loadPanel = el("div", {
      class: "load-progress load-progress-floating hidden",
      role: "status",
      "aria-live": "polite",
    });
    this.loadTitle = el("span", { class: "load-progress-title" });
    this.loadDetail = el("span", { class: "load-progress-detail" });
    const loadHead = el("div", { class: "load-progress-head" });
    loadHead.append(
      el("span", { class: "load-spinner", "aria-hidden": "true" }),
      this.loadTitle,
      this.loadDetail,
    );
    const loadTrack = el("div", { class: "load-progress-track" });
    this.loadBar = el("div", { class: "load-progress-bar indeterminate" });
    loadTrack.append(this.loadBar);
    this.loadCancel = el(
      "button",
      { class: "ghost load-cancel", type: "button" },
      ["Cancel"],
    ) as HTMLButtonElement;
    this.loadCancel.title = "Stop this import — the current data stays loaded";
    this.loadCancel.addEventListener("click", () => this.cancelLoad());
    this.loadPanel.append(loadHead, loadTrack, this.loadCancel);
    // Floating on the app root, so it shows over a loaded table when data is replaced.
    this.root.append(this.loadPanel);

    const fileInput = el("input", {
      type: "file",
      accept: FILE_ACCEPT,
      class: "hidden",
      multiple: "multiple",
    }) as HTMLInputElement;
    const openPicker = (): void => fileInput.click();
    dropzone.addEventListener("click", openPicker);
    dropzone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openPicker();
      }
    });
    fileInput.addEventListener("change", () => {
      const files = [...(fileInput.files ?? [])];
      if (files.length > 0) void this.loadFiles(files);
      fileInput.value = "";
    });

    card.addEventListener("dragover", (event) => {
      // Compare mode's A and B areas take their own drops.
      if (event.dataTransfer === null || this.frontSwitch.selected === "compare") return;
      if (!Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      dropzone.classList.add("dragging");
    });
    card.addEventListener("dragleave", (event) => {
      if (event.relatedTarget !== null && card.contains(event.relatedTarget as Node)) return;
      dropzone.classList.remove("dragging");
    });
    card.addEventListener("drop", (event) => {
      if (this.frontSwitch.selected === "compare") return;
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length === 0) return;
      event.preventDefault();
      dropzone.classList.remove("dragging");
      void this.loadFiles(files);
    });
    singlePane.append(fileInput);

    const pasteDetails = el("details", { class: "paste-secondary" });
    pasteDetails.append(el("summary", {}, ["Paste rows instead"]));
    this.textarea = el("textarea", {
      placeholder: "Paste your data here (Ctrl+Enter to load)…",
      spellcheck: "false",
    }) as HTMLTextAreaElement;
    pasteDetails.append(this.textarea);

    const controls = el("div", { class: "paste-controls" });

    const delimiterLabel = el("label", { class: "control" });
    delimiterLabel.append("Delimiter");
    this.delimiterSelect = el("select") as HTMLSelectElement;
    for (const key of ["auto", ",", "\t", ";", "|"]) {
      this.delimiterSelect.append(
        el("option", { value: key }, [DELIMITER_LABELS[key]]) as HTMLOptionElement,
      );
    }
    delimiterLabel.append(this.delimiterSelect);

    const headerLabel = el("label", { class: "control check" });
    this.headersCheckbox = el("input", { type: "checkbox" }) as HTMLInputElement;
    this.headersCheckbox.checked = true;
    headerLabel.append(this.headersCheckbox, "First row is header");
    const loadButton = el("button", { class: "primary", type: "button" }, ["Load pasted data"]);
    loadButton.addEventListener("click", () => this.loadFromTextarea());

    controls.append(delimiterLabel, headerLabel, el("span", { class: "grow" }), loadButton);
    pasteDetails.append(controls);
    singlePane.append(pasteDetails);
    const openWorkspaceButton = el(
      "button",
      { class: "ghost small", type: "button", title: "Open a saved workspace file: it replays its steps, views and charts as soon as you load the same data" },
      ["Open a saved workspace…"],
    ) as HTMLButtonElement;
    openWorkspaceButton.addEventListener("click", () => this.pickWorkspaceFile());
    singlePane.append(openWorkspaceButton);

    const pickerHead = el("div", { class: "table-picker-head" });
    this.tablePickerTitle = el("span", { class: "table-picker-title" });
    const pickerCancel = el("button", { class: "link", type: "button" }, ["Cancel"]);
    pickerCancel.addEventListener("click", () => this.hideTablePicker());
    pickerHead.append(this.tablePickerTitle, pickerCancel);
    this.tablePickerList = el("div", { class: "table-picker-list" });
    this.tablePickerEl = el("div", { class: "table-picker hidden" }, [pickerHead, this.tablePickerList]);
    singlePane.append(this.tablePickerEl);

    this.statusEl = el("div", { class: "status" });
    card.append(this.statusEl);

    const sampleButton = el("button", { class: "ghost small", type: "button" }, [
      "Try sample data",
    ]);
    sampleButton.addEventListener("click", () => {
      this.textarea.value = sampleCsv();
      this.sampleRequested = true;
      void this.loadFromTextarea();
    });
    singlePane.append(sampleButton);

    // The main show is the card; the Swiss Army knife (About) and Version sit quietly beneath it.
    view.append(buildFrontHero(card), buildAbout(), buildVersion(), this.loadCard.element);
    return view;
  }

  private buildWorkspace(): HTMLElement {
    const workspace = el("div", { class: "workspace hidden" });
    this.workspaceTitle = el("h1", { class: "sr-only" }, ["TurboFuzz workspace"]);
    workspace.append(this.workspaceTitle);

    const tabHost = el("div");
    this.tabHost = tabHost;
    this.tabs = new ViewTabs(tabHost, { onChange: (view) => this.setView(view) });

    this.stepsButton = el(
      "button",
      { class: "ghost small nav-action", type: "button", title: "Review, undo or export the applied changes" },
      [],
    ) as HTMLButtonElement;
    expandButton(this.stepsButton, "recipe", "Recipe");
    this.stepsButton.addEventListener("click", () => this.openSteps());
    this.undoButton = el(
      "button",
      { class: "ghost small nav-action", type: "button", title: "Nothing to undo yet" },
      [],
    ) as HTMLButtonElement;
    expandButton(this.undoButton, "undo", "Undo");
    this.undoButton.disabled = true;
    this.undoButton.addEventListener("click", () => this.undoLastStep());

    this.exportButton = el(
      "button",
      {
        class: "ghost small nav-action",
        type: "button",
        title: "Choose a file name and format, then export",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.exportButton, "export", "Export…");
    this.exportButton.addEventListener("click", () => this.openExportDialog());

    // Lives in the top bar so it is reachable on every page, including
    // Overview (which has no filter sidebar) and with the sidebar collapsed.
    this.convertTypesButton = el(
      "button",
      {
        class: "ghost small nav-action convert-types-button",
        type: "button",
        title: "Change how columns are read: integer, number, date, text, identifier…",
        "aria-label": "Convert column types",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.convertTypesButton, "convert", "Convert types");
    this.convertTypesButton.addEventListener("click", () => this.openBatchTypes());

    this.meltButton = el(
      "button",
      {
        class: "ghost small nav-action melt-button",
        type: "button",
        title: "Melt, or pivot longer: turn columns (one per year, month or measure) into rows",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.meltButton, "melt", "Melt (pivot longer)…");
    this.meltButton.addEventListener("click", () => void this.openMelt());

    this.spreadButton = el(
      "button",
      {
        class: "ghost small nav-action spread-button",
        type: "button",
        title: "Spread, or pivot wider: turn the values of one column into new columns (the opposite of Melt)",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.spreadButton, "spread", "Spread (pivot wider)…");
    this.spreadButton.addEventListener("click", () => void this.openSpread());

    this.explodeButton = el(
      "button",
      {
        class: "ghost small nav-action explode-button",
        type: "button",
        title: "Explode: a cell holding several values (soccer;tennis;golf) becomes one row per value",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.explodeButton, "explode", "Explode to rows…");
    this.explodeButton.addEventListener("click", () => void this.openExplode());

    this.headerRowButton = el(
      "button",
      {
        class: "ghost small nav-action header-row-button",
        type: "button",
        title: "Override where the table starts and ends: header row, rows to skip, footnotes to leave out",
        "aria-label": "Import settings",
      },
      [],
    ) as HTMLButtonElement;
    expandButton(this.headerRowButton, "importSettings", "Import settings…");
    this.headerRowButton.disabled = true;
    this.headerRowButton.addEventListener("click", () => void this.openHeaderRowOverride());

    const workspaceButton = el(
      "button",
      { class: "ghost small nav-action", type: "button", title: "Save everything on this page in one file, or open one you saved" },
      [],
    ) as HTMLButtonElement;
    expandButton(workspaceButton, "workspace", "Workspace ▾");
    workspaceButton.addEventListener("click", () =>
      openMenu(workspaceButton, [
        { label: "Save workspace…", title: "Every step, view, chart and filter in one file that rebuilds this page beside the same data", action: () => void this.saveWorkspace() },
        { label: "Open workspace…", title: "Replay a saved workspace file on this data", action: () => this.pickWorkspaceFile() },
      ]),
    );
    // The ways of reshaping the data sit in one menu: they are used once in a while, and six icons
    // for them crowded the page tabs. The buttons stay (the menu and the column menu click them).
    const reshapeButton = el(
      "button",
      { class: "ghost small nav-action reshape-button", type: "button", title: "Convert types, melt, spread, explode and import settings", "aria-haspopup": "menu" },
      [],
    ) as HTMLButtonElement;
    expandButton(reshapeButton, "convert", "Reshape data ▾");
    // Reshaping is a key feature, so this one icon names itself all the time, not only on hover.
    reshapeButton.insertBefore(el("span", { class: "reshape-word", "aria-hidden": "true" }, ["Reshape"]), reshapeButton.querySelector(".xbtn-label"));
    // The Table toolbar's Reshape menu, with the table-setup items this one has always had.
    reshapeButton.addEventListener("click", () => openReshapeMenu(reshapeButton, this.reshapeActions(), {
      convertTypes: { title: this.convertTypesButton.title, run: () => this.convertTypesButton.click() },
      importSettings: { title: this.headerRowButton.title, disabled: this.headerRowButton.disabled, run: () => this.headerRowButton.click() },
    }));
    const actionsMenu = el(
      "button",
      { class: "ghost small nav-actions-menu", type: "button", title: "Convert types, recipe and export" },
      ["Actions ▾"],
    ) as HTMLButtonElement;
    actionsMenu.addEventListener("click", () =>
      openMenu(actionsMenu, [
        { label: "Convert types", action: () => this.convertTypesButton.click() },
        { label: "Melt: pivot longer (wide → long)…", action: () => this.meltButton.click() },
        { label: "Spread: pivot wider (long → wide)…", action: () => this.spreadButton.click() },
        { label: "Explode: one row per value in a cell…", action: () => this.explodeButton.click() },
        {
          label: "Import settings…",
          title: this.headerRowButton.title,
          disabled: this.headerRowButton.disabled,
          action: () => this.headerRowButton.click(),
        },
        {
          label: "Undo",
          title: this.undoButton.title,
          disabled: this.undoButton.disabled,
          action: () => this.undoButton.click(),
        },
        {
          label: this.stepsButton.textContent ?? "Recipe",
          title: this.stepsButton.title,
          disabled: this.stepsButton.disabled,
          action: () => this.stepsButton.click(),
        },
        { label: "Export…", title: this.exportButton.title, disabled: this.exportButton.disabled, action: () => this.exportButton.click() },
        { label: "Save workspace…", title: "Save every step, view, chart and filter in one file that rebuilds this page beside the same data", action: () => void this.saveWorkspace() },
        { label: "Open workspace…", title: "Open a saved workspace file: its steps, views and charts are replayed on this data", action: () => this.pickWorkspaceFile() },
        { label: "Settings", action: () => this.openSettings() },
        { label: "Help", action: () => openHelpDrawer() },
      ]),
    );
    const navSettings = this.makeSettingsButton();
    const navHelp = this.makeHelpButton();
    for (const button of [navSettings, navHelp]) button.classList.add("nav-action");
    const navActions = el("div", { class: "nav-actions" }, [
      reshapeButton,
      this.undoButton,
      this.stepsButton,
      workspaceButton,
      this.exportButton,
      navSettings,
      navHelp,
      actionsMenu,
    ]);
    const syncWhy = (): void => {
      for (const button of navActions.querySelectorAll<HTMLButtonElement>("button.xbtn")) showWhyDisabled(button);
    };
    new MutationObserver(syncWhy).observe(navActions, { subtree: true, attributes: true, attributeFilter: ["disabled", "title"] });
    syncWhy();
    const navRow = el("div", { class: "nav-row" }, [
      tabHost,
      el("span", { class: "grow" }),
      navActions,
    ]);

    const sidebar = el("aside", { class: "sidebar hidden" });
    this.sidebarEl = sidebar;
    const sidebarHead = el("div", { class: "sidebar-head" });
    this.sidebarToggle = el(
      "button",
      { class: "icon-btn sidebar-toggle", type: "button", title: "Collapse filters" },
      ["«"],
    ) as HTMLButtonElement;
    this.sidebarToggle.addEventListener("click", () => {
      this.setSidebarCollapsed(!this.sidebarCollapsed);
      // The pane's own toggle goes with it; the toolbar's Filters button takes over.
      if (this.sidebarCollapsed) (document.querySelector<HTMLElement>(".table-host:not(.hidden) .filters-toggle") ?? this.filtersShowButton).focus();
    });
    // With the Filters pane collapsed, it is gone altogether and this toolbar button brings it back.
    this.filtersShowButton = el(
      "button",
      { class: "ghost small filters-show", type: "button", title: "Show the Filters pane" },
      ["» Filters"],
    ) as HTMLButtonElement;
    this.filtersShowButton.addEventListener("click", () => {
      this.setSidebarCollapsed(false);
      this.sidebarToggle.focus();
    });
    sidebarHead.append(
      this.sidebarToggle,
      el("span", { class: "sidebar-title" }, ["Filters"]),
    );
    const typesButton = el(
      "button",
      { class: "ghost small", type: "button", title: "Convert column types" },
      ["Types"],
    ) as HTMLButtonElement;
    typesButton.addEventListener("click", () => this.openBatchTypes());
    sidebarHead.append(typesButton);
    const clearAll = el("button", { class: "ghost small", type: "button" }, ["Clear all"]);
    clearAll.addEventListener("click", () => this.clearFilters());
    sidebarHead.append(clearAll);
    this.filterSearch = el("input", {
      class: "text-input filter-search",
      type: "search",
      placeholder: "Find a column…",
      spellcheck: "false",
      "aria-label": "Find a column to filter",
    }) as HTMLInputElement;
    this.filterSearch.addEventListener("input", () =>
      this.filterPanel?.search(this.filterSearch.value),
    );
    this.filterHost = el("div", { class: "filter-host" });
    sidebar.append(sidebarHead, this.filterSearch, this.filterHost);

    const results = el("main", { class: "results" });
    const resultsBar = el("div", { class: "results-bar" });
    const resultsRow = el("div", { class: "results-row" });

    this.countEl = el("span", { class: "count" });
    this.actionEl = el("span", { class: "action-status" });

    this.copyButton = el(
      "button",
      { class: "ghost small", type: "button", title: "Copy filtered rows as CSV" },
      ["Copy"],
    ) as HTMLButtonElement;
    this.copyButton.addEventListener("click", () => void this.copyResults());

    this.shuffleButton = el(
      "button",
      {
        class: "ghost small shuffle-button",
        type: "button",
        title: "Show every row in a random order",
        "aria-label": "Shuffle data",
      },
      [],
    ) as HTMLButtonElement;
    this.shuffleButton.append(
      diceIcon(),
      el("span", { class: "shuffle-label" }, ["Shuffle data"]),
    );
    this.shuffleButton.addEventListener("click", () => this.shuffleRows());

    this.healthHost = el("span", { class: "health-host hidden" });
    this.tilesButton = el(
      "button",
      {
        class: "ghost small tiles-toggle",
        type: "button",
        title: "Show a column summary strip above the table while you work (T)",
        "aria-pressed": "false",
      },
      [],
    ) as HTMLButtonElement;
    this.tilesButton.classList.add("hidden");
    this.tilesButton.append(
      tilesIcon(),
      tilesChartIcon(),
      checkIcon(),
      el("span", { class: "tiles-label" }, ["Info Tiles"]),
    );
    this.tilesButton.addEventListener("click", () => this.toggleColumnTiles());
    this.changesButton = el(
      "button",
      {
        class: "ghost small changes-toggle hidden",
        type: "button",
        title: "Highlight cells whose value changed since load",
        "aria-pressed": "false",
      },
      ["Show changes"],
    ) as HTMLButtonElement;
    this.changesButton.addEventListener("click", () => {
      this.showChanges = !this.showChanges;
      this.table?.setShowChanges(this.showChanges);
      this.syncChangesButton();
    });
    this.filterChipsEl = el("span", { class: "filter-chips hidden" });
    this.addFilterButton = el(
      "button",
      {
        class: "ghost small add-filter",
        type: "button",
        title: "Search for a column to filter",
      },
      ["+ Add filter"],
    ) as HTMLButtonElement;
    this.addFilterButton.addEventListener("click", () => this.openAddFilter(this.addFilterButton));
    this.moreButton = el(
      "button",
      {
        class: "icon-btn",
        type: "button",
        title: "More actions",
        "aria-label": "More actions",
      },
      ["⋯"],
    ) as HTMLButtonElement;
    this.moreButton.addEventListener("click", () => this.openMoreMenu(this.moreButton));

    this.statsButton = el(
      "button",
      {
        class: "ghost small stats-toolbar-button",
        type: "button",
        title: "Open the full per-column Stats Report",
      },
      [svgIcon(STATS_ICON, "stats-report-icon"), "Stats report"],
    ) as HTMLButtonElement;
    this.statsButton.addEventListener("click", () => this.openStats());

    this.reshapeBar = new ReshapeBar(this.reshapeActions());
    resultsRow.append(
      this.countEl,
      this.clearFiltersButton,
      this.filtersShowButton,
      this.filterChipsEl,
      this.addFilterButton,
      this.reshapeBar.button,
      this.reshapeBar.hints,
      this.healthHost,
      this.tilesButton,
      this.statsButton,
      this.changesButton,
      el("span", { class: "grow" }),
      this.actionEl,
      this.shuffleButton,
      this.copyButton,
      this.moreButton,
    );

    this.deleteBar = el("div", { class: "delete-bar hidden" });
    this.deleteBarText = el("span", { class: "delete-bar-text" });
    const deleteConfirm = el("button", { class: "ghost small danger", type: "button" }, [
      "Delete selected",
    ]);
    deleteConfirm.addEventListener("click", () => void this.confirmDeletes());
    const deleteCancel = el("button", { class: "link", type: "button" }, ["Cancel"]);
    deleteCancel.addEventListener("click", () => this.clearPendingDeletes());
    this.deleteBar.append(this.deleteBarText, el("span", { class: "grow" }), deleteCancel, deleteConfirm);

    this.bannerEl = el("div", { class: "banner hidden" });
    resultsBar.append(resultsRow, this.deleteBar, this.bannerEl);
    this.tableHost = el("div", { class: "table-host" });
    this.returnButton = el("button", { class: "small table-return-button", type: "button", title: "Return to the Clean page" }, ["← Back to Clean"]) as HTMLButtonElement;
    this.returnButton.addEventListener("click", () => {
      if (this.returnTo !== null) this.setView(this.returnTo);
    });
    this.returnBar = el("div", { class: "table-return hidden", role: "region", "aria-label": "Return" }, [
      this.returnButton,
      el("span", { class: "table-return-note" }, ["Showing the rows you asked for. The filter stays until you clear it."]),
    ]);
    // First in the host: the table and its bar are appended after it.
    this.tableHost.append(this.returnBar, this.readNoteBar);
    this.chartHost = el("div", { class: "chart-host hidden" });
    this.viewsHost = el("div", { class: "views-host hidden" });
    this.outliersHost = el("div", { class: "outliers-host hidden" });
    this.relationshipsHost = el("div", { class: "outliers-host hidden" });
    this.clustersHost = el("div", { class: "outliers-host clu-host hidden" });
    this.timeSeriesHost = el("div", { class: "timeseries-host hidden" });
    this.mapHost = el("div", { class: "map-host hidden" });
    this.cleanHost = el("div", { class: "quality-host clean-host hidden" });
    this.columnsStrip = el("div", { class: "column-strip hidden" });
    results.append(
      resultsBar,
      this.columnsStrip,
      this.cleanHost,
      this.qaNudge.element,
      this.tableHost,
      this.chartHost,
      this.viewsHost,
      this.outliersHost,
      this.clustersHost,
      this.relationshipsHost,
      this.timeSeriesHost,
      this.mapHost,
    );

    this.overviewHost = el("div", { class: "overview-host hidden" });
    this.overview = new Overview(this.overviewHost, {
      onImportSettings: () => void this.openHeaderRowOverride(),
      onChooseDateOrder: (anchor) =>
        openMenu(anchor, [
          { label: "Day first (31/12/2025)", title: "Save this in Settings and read the file again with it", action: () => void this.chooseDateOrder("dmy") },
          { label: "Month first (12/31/2025)", title: "Save this in Settings and read the file again with it", action: () => void this.chooseDateOrder("mdy") },
        ]),
      onOpenOutliers: () => this.setView("outliers"),
      onOpenTable: () => this.setView("table"),
      onOpenChart: () => this.setView("chart"),
      onFilterColumn: (column) => this.focusFilterColumn(column),
      onCleanColumn: (column) => this.openClean(column, "values"),
      onOpenCleanNulls: () => this.openClean(undefined, "nulls"),
      onDedupe: (anchor) => {
        const stats = this.latestStats;
        if (stats !== null) openDedupeMenu(anchor, stats, (keep) => this.dropDuplicates(keep));
      },
      onOpenMerge: (column) => this.openMerge(column),
      onReviewColumn: (column) => this.focusFilterColumn(column),
      onDropColumn: (column) => this.dropEmptyColumns([column]),
      onDropColumns: (columns) => this.dropEmptyColumns(columns),
      onOpenStats: () => this.openStats(),
      onCombineDate: (op) =>
        this.applyTransform([...this.transformOps, op], "Combined the date columns"),
      onBlankTokens: (tokens) => {
        const examples = tokens.slice(0, 3).map((token) => `“${token}”`).join(", ");
        this.confirmFix(
          `Blank junk text ${examples}?`,
          "Matching junk text becomes empty cells in every affected column. This is recorded in the Recipe and can be undone.",
          "Blank junk text",
          () => this.applyNullPolicyAll(tokens, []),
        );
      },
      onArchetypeChange: (id) => {
        this.archetypeOverride = id;
        this.rerenderOverview();
      },
      onOpenTriage: () => this.openTriage(),
      onOpenQuality: () => this.setView("clean"),
      issueSummary: () => this.issueSummary(),
      onExcelReport: (includeRaw) => this.downloadQualityWorkbook(includeRaw),
      maskedColumnCount: () => this.maskedColumns().length,
      onScoreDetails: () => this.openScoreDetails(),
    });
    const body = el("div", { class: "workspace-body" }, [sidebar, results]);
    workspace.append(navRow, this.overviewHost, body);
    return workspace;
  }

  /** Opens the fuzzy command palette (Ctrl/⌘+K or the "Enter a command" button). */
  private openPalette(initial?: string): void {
    if (this.workspace.classList.contains("hidden")) return;
    openCommandBar({
      ...(initial === undefined ? {} : { initial }),
      columns: () => this.metas,
      cursorColumn: () => (this.view === "table" ? (this.table?.cursorColumn() ?? null) : null),
      onRun: (command) => this.runCommand(command),
    });
  }

  private bindEvents(): void {
    // Steps not yet in a saved workspace: the browser asks before a refresh or close throws them away.
    window.addEventListener("beforeunload", (event) => {
      if (!this.unsavedSteps || this.datasetName === "") return;
      event.preventDefault();
      event.returnValue = "";
    });
    this.textarea.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        this.loadFromTextarea();
      }
    });
    document.addEventListener("keydown", (event) => {
      // Compare mode locks the rest of the app, its shortcuts included.
      if (this.compareMode !== null) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (this.workspace.classList.contains("hidden")) return;
        event.preventDefault();
        this.openPalette();
        return;
      }
      // Table navigation: Ctrl+G opens Go to; Ctrl+Home / Ctrl+End jump to the first or last row.
      if ((event.ctrlKey || event.metaKey) && this.view === "table" && !this.workspace.classList.contains("hidden")) {
        const target = event.target as HTMLElement | null;
        const typing = target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        if (event.key.toLowerCase() === "g") {
          event.preventDefault();
          this.tableNav?.openGoTo();
          return;
        }
        if (!typing && (event.key === "Home" || event.key === "End")) {
          event.preventDefault();
          if (event.key === "Home") this.table?.scrollToTop();
          else this.table?.scrollToBottom();
          return;
        }
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z") {
        const target = event.target as HTMLElement | null;
        const typing = target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
        if (!typing && !this.workspace.classList.contains("hidden") && document.querySelector(".modal-overlay") === null && this.stepActions.length > 0) {
          event.preventDefault();
          this.undoLastStep();
        }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.workspace.classList.contains("hidden")) return;
      const target = event.target as HTMLElement | null;
      if (
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      // Number keys follow the tabs, 1 to 9 and then 0 for the tenth.
      const numbered = /^[0-9]$/.test(event.key) ? this.tabs?.visibleViews()[(Number(event.key) + 9) % 10] : undefined;
      if (numbered !== undefined) this.setView(numbered);
      else if (
        (event.key === "t" || event.key === "T") &&
        this.view === "table"
      ) {
        this.toggleColumnTiles();
      }
    });
  }

  private async loadFromTextarea(): Promise<void> {
    const text = this.textarea.value;
    if (text.trim() === "") {
      this.statusEl.textContent = "Paste some data first.";
      this.statusEl.classList.add("error");
      return;
    }
    const bytes = new TextEncoder().encode(text).byteLength;
    const sample = this.sampleRequested;
    this.sampleRequested = false;
    this.pendingUpload = sample ? { kind: "built-in sample", handles: [] } : { kind: "pasted text", handles: [textHandle(text, "Pasted data")] };
    this.showLoadProgress("Pasted data", bytes);
    this.sampleNote = null;
    let maxRows: number | undefined;
    const estimate = estimateFromText(bytes, text);
    if (estimate !== null && estimate.cells > LARGE_LOAD_CELLS) {
      const choice = await openLargeLoadDialog(estimate, "Pasted data");
      if (choice === null) {
        this.hideLoadProgress();
        this.statusEl.classList.remove("error");
        this.statusEl.textContent = "Import cancelled — nothing was loaded.";
        return;
      }
      if (choice === "sample") {
        maxRows = SAMPLE_ROWS;
        this.sampleNote = `sample: first ${SAMPLE_ROWS.toLocaleString()} rows of ≈${estimate.rows.toLocaleString()}`;
      }
    }
    const importSource = (layout: HeaderLayout | null): ImportSource => ({
      name: "Pasted data",
      layout,
      readPreview: async () =>
        parseDelimited(text.slice(0, HEADER_PREVIEW_BYTES), {
          delimiter: this.delimiterSelect.value as Delimiter | "auto",
          hasHeaders: false,
          normalizeRows: false,
          preview: HEADER_PREVIEW_ROWS,
        }).rows,
      readTail: async () => this.tailOf(text.slice(-HEADER_PREVIEW_BYTES), text.length > HEADER_PREVIEW_BYTES),
      readText: async () => text.slice(0, HEADER_PREVIEW_BYTES),
      reload: (next) =>
        this.load({
          text,
          name: "Pasted data",
          source: "paste",
          reuseSource: true,
          maxRows,
          headerLayout: next ?? undefined,
          importSource: importSource(next),
        }),
    });
    void this.load({
      text,
      name: "Pasted data",
      source: "paste",
      maxRows,
      importSource: importSource(null),
    });
  }

  private async load(options: {
    text?: string;
    buffer?: ArrayBuffer;
    files?: { name: string; buffer?: ArrayBuffer }[];
    name: string;
    source: "paste" | "file";
    maxRows?: number;
    deferStats?: boolean;
    headerLayout?: HeaderLayout;
    importSource?: ImportSource;
    /** A re-read of the source already loaded, so its provenance carries over. */
    reuseSource?: boolean;
    /** Load more → Append: stack this file under the loaded data. */
    append?: boolean;
  }): Promise<void> {
    if (this.loading) return;
    // Parquet carries its own columns: there is no header row or separator to check, and its bytes read
    // as text are binary noise (the check dialog showed garbage and its settings broke the load).
    if (options.importSource !== undefined && isParquetName(options.name)) {
      const { importSource: _text, ...rest } = options;
      options = rest;
    }
    // A first read of one source with no layout chosen yet: an unusual table is checked before it loads.
    const source = options.importSource;
    const firstRead = options.reuseSource !== true && options.append !== true && (options.files?.length ?? 1) <= 1;
    const checked =
      source !== undefined && source.layout === null && options.headerLayout === undefined && firstRead
        ? await this.checkLayoutBeforeLoad({ ...source, ...(await preloadSplitting(source, this.delimiterSelect, HEADER_PREVIEW_ROWS)) })
        : null;
    if (checked === "cancel" || this.loading) return;
    if (checked !== null && source !== undefined) options = { ...options, headerLayout: checked, importSource: { ...source, layout: checked } };
    this.loading = true;
    this.generation++;
    this.sends.clear();
    this.hideTablePicker();
    // Reloads and appends start here without a pick step: the panel must show on every path.
    if (this.loadPanel.classList.contains("hidden")) this.showLoadProgress(options.name, null);
    this.loadCancel.disabled = false;
    this.setLoadingText(
      options.files !== undefined && options.files.length > 1
        ? `Parsing ${options.files.length} files.`
        : "Parsing.",
    );
    this.sourceBytes =
      options.text !== undefined
        ? new TextEncoder().encode(options.text).byteLength
        : options.files !== undefined
          ? options.files.reduce((sum, file) => sum + (file.buffer?.byteLength ?? 0), 0)
          : (options.buffer?.byteLength ?? null);

    try {
      this.loadContext = {
        name: options.name,
        reuse: options.reuseSource === true,
        header: this.headerText(options.headerLayout),
        sampled: this.sampleNote === null ? null : this.sampleNote.replace(/^sample: /, ""),
      };
      const loaded = await this.client.load({
        name: options.name,
        delimiter: this.delimiterSelect.value as Delimiter | "auto",
        hasHeaders: this.headersCheckbox.checked,
        text: options.text,
        buffer: options.buffer,
        files: options.files,
        maxRows: options.maxRows,
        headerLayout: options.headerLayout,
        append: options.append,
        deferStats:
          options.deferStats ??
          ((options.buffer !== undefined || options.files !== undefined) &&
            (this.sourceBytes ?? 0) >= DEFER_STATS_BYTES),
      });
      this.statusEl.textContent = "";
      this.hideLoadProgress();
      this.openWorkspace(loaded);
      this.setImportSource(options.importSource ?? null);
      if (loaded.statsPending === true) void this.finalizeDatasetMetrics(loaded);
      if (options.files !== undefined && options.files.length > 1) {
        this.setAction(
          `${options.files.length} files appended - ${loaded.rowCount.toLocaleString()} rows with _input_filename.`,
        );
      }
      if (options.append === true) {
        this.setAction(`Appended ${options.name}: ${loaded.rowCount.toLocaleString()} rows now, with _input_filename saying where each came from.`);
      }
    } catch (error) {
      if (error instanceof LoadCancelledError) {
        this.hideLoadProgress();
        this.statusEl.classList.remove("error");
        this.statusEl.textContent = this.lastLoaded
          ? "Import cancelled — the loaded data is unchanged."
          : "Import cancelled — nothing was loaded.";
      } else {
        const reason = error instanceof Error ? error.message : "unknown error";
        this.setStatusError(
          `Could not read ${options.name}: ${reason}. ${
            this.lastLoaded
              ? "The previous dataset is unchanged — fix the file or choose another."
              : "Try another file or check the format."
          }`,
        );
      }
    } finally {
      this.loading = false;
    }
  }

  private hideTablePicker(): void {
    this.tablePickerEl.classList.add("hidden");
  }

  private showPicker(title: string, items: PickerItem[], bulk?: PickerBulk): void {
    this.hideLoadProgress();
    clear(this.tablePickerList);
    this.tablePickerList.classList.remove("sheet-mode");
    this.tablePickerTitle.textContent = title;

    if (bulk !== undefined) {
      const option = el("button", {
        class: "table-option table-option-bulk",
        type: "button",
        title: bulk.title,
      }) as HTMLButtonElement;
      option.disabled = bulk.disabled === true;
      option.append(el("span", { class: "table-option-name" }, [bulk.label]));
      if (bulk.note !== undefined) {
        option.append(el("span", { class: "table-option-size" }, [bulk.note]));
      }
      option.addEventListener("click", () => {
        if (!option.disabled) bulk.onSelect();
      });
      this.tablePickerList.append(option);
    }

    items.forEach((item) => {
      const option = el("button", { class: "table-option", type: "button" });
      option.append(el("span", { class: "table-option-name" }, [item.label]));
      option.append(
        el("span", { class: "table-option-size" }, [
          item.detail ??
            `${item.rows.toLocaleString()} rows × ${item.columns} column${item.columns === 1 ? "" : "s"}`,
        ]),
      );
      option.addEventListener("click", item.onSelect);
      this.tablePickerList.append(option);
    });

    this.tablePickerEl.classList.remove("hidden");
    this.tablePickerEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  private async loadFiles(files: File[]): Promise<void> {
    if (files.length === 1) {
      await this.loadFile(files[0]);
      return;
    }
    const unsupported = files.find(
      (file) => !MULTI_FILE_EXTENSIONS.includes(extensionOf(file.name)),
    );
    if (unsupported !== undefined) {
      this.setStatusError(
        "Multiple-file import supports CSV, TSV, PSV, TXT and DAT files. Select one file for other formats.",
      );
      return;
    }
    this.pendingUpload = { kind: "files", handles: files.map(fileHandle) };
    await this.appendSources(
      files.map((file) => ({
        name: file.name,
        size: file.size,
        prefix: (bytes) => file.slice(0, bytes).arrayBuffer(),
        all: () => file.arrayBuffer(),
        file,
      })),
      `${files.length} files`,
    );
  }

  /**
   * Appends several delimited sources (loose files or archive entries) into one
   * table: preflight with a shared header-row choice, then one worker load that
   * aligns columns by name. Every source gets the same layout.
   */
  private async appendSources(unsorted: readonly AppendSource[], label: string): Promise<void> {
    const sorted = [...unsorted].sort((a, b) => a.name.localeCompare(b.name));
    // One header layout for every file: appended files must share a format.
    let layout: HeaderLayout | null = null;
    let preflight: MultiFilePreflight;
    let mode: MultiFileAppendMode;
    for (;;) {
      const samples: FilePreflightSample[] = [];
      for (const file of sorted) {
        const buffer = await file.prefix(PREFLIGHT_BYTES);
        const decoded = decodeText(buffer);
        const delimiter = this.delimiterSelect.value as Delimiter | "auto";
        const detect = layout !== null || this.headersCheckbox.checked;
        const parsed = parseDelimited(decoded.text, {
          delimiter,
          hasHeaders: false,
          normalizeRows: false,
          preview: 500,
        });
        // Same header handling as the real load, so the preview matches it.
        const table = detect ? detectTable(parsed.rows, layout ?? undefined) : null;
        const fallback = table === null ? parseDelimited(decoded.text, { delimiter, hasHeaders: false, preview: 500 }) : null;
        samples.push({
          name: file.name,
          size: file.size,
          headers: table?.headers ?? fallback?.headers ?? [],
          sampleRows: table?.rows.length ?? fallback?.rows.length ?? 0,
          sampleBytes: buffer.byteLength,
          encoding: decoded.encoding,
          delimiter: parsed.delimiter,
        });
      }
      preflight = buildMultiFilePreflight(samples);
      const choice = await openMultiFilePreflight(preflight, { canCompare: sorted.every((source) => source.file !== undefined) });
      if (choice === null) return;
      if (choice === "compare") {
        const [a, b] = sorted;
        if (a?.file !== undefined && b?.file !== undefined) await this.compareFromFront(a.file, b.file);
        return;
      }
      if (choice !== "headerRow") {
        mode = choice;
        break;
      }
      const picked = await this.chooseMultiFileHeader(sorted, layout);
      if (picked !== undefined) layout = picked;
    }
    if (mode === "identical" && !preflight.identicalColumns) {
      this.setStatusError("The files do not have identical columns.");
      return;
    }
    this.sampleNote = null;
    let maxRows: number | undefined;
    if (preflight.totalCells > LARGE_LOAD_CELLS) {
      const choice = await openLargeLoadDialog(
        {
          rows: preflight.totalRows,
          cells: preflight.totalCells,
          columns: preflight.commonColumns.length,
        },
        label,
      );
      if (choice === null) return;
      if (choice === "sample") {
        maxRows = SAMPLE_ROWS;
        this.sampleNote = `sample: ~${SAMPLE_ROWS.toLocaleString()} rows across ${sorted.length} files`;
      }
    }
    this.showLoadProgress(
      label,
      sorted.reduce((sum, file) => sum + file.size, 0),
    );
    try {
      const payload: { name: string; buffer: ArrayBuffer }[] = [];
      for (const file of sorted) {
        payload.push({ name: file.name, buffer: await file.all() });
      }
      const importSource = (current: HeaderLayout | null): ImportSource => ({
        name: label,
        layout: current,
        note: MULTI_FILE_HEADER_NOTE,
        readPreview: () => this.readFilePreview(sorted[0]),
        readText: async () => decodeText(await sorted[0].prefix(HEADER_PREVIEW_BYTES)).text,
        reload: async (next) => {
          const again: { name: string; buffer: ArrayBuffer }[] = [];
          for (const file of sorted) again.push({ name: file.name, buffer: await file.all() });
          await this.load({
            files: again,
            name: label,
            source: "file",
            reuseSource: true,
            maxRows,
            headerLayout: next ?? undefined,
            importSource: importSource(next),
          });
        },
      });
      await this.load({
        files: payload,
        name: label,
        source: "file",
        maxRows,
        headerLayout: layout ?? undefined,
        importSource: importSource(layout),
      });
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not read files");
    }
  }

  /** First rows of a delimited file exactly as parsed, for the header-row chooser. */
  private async readFilePreview(file: AppendSource): Promise<string[][]> {
    return parseDelimited(decodeText(await file.prefix(HEADER_PREVIEW_BYTES)).text, {
      delimiter: this.delimiterSelect.value as Delimiter | "auto",
      hasHeaders: false,
      normalizeRows: false,
      preview: HEADER_PREVIEW_ROWS,
    }).rows;
  }

  /**
   * Asks for the header layout using the first file as the example. The result
   * applies to every file; undefined means the user cancelled, null means
   * "back to the automatic guess".
   */
  private async chooseMultiFileHeader(
    files: readonly AppendSource[],
    current: HeaderLayout | null,
  ): Promise<HeaderLayout | null | undefined> {
    const preview = await this.readFilePreview(files[0]);
    if (preview.length === 0) return undefined;
    const auto = detectTable(preview);
    const result = await openHeaderRowDialog({
      name: files[0].name,
      preview,
      current: current ?? { skipRows: auto.skipRows, headerRows: auto.headerRows, skipAfter: auto.skipAfter },
      overridden: current !== null,
      note: MULTI_FILE_HEADER_NOTE,
    });
    if (result === null) return undefined;
    return result.kind === "auto" ? null : result.layout;
  }

  private async loadFile(file: File): Promise<void> {
    this.pendingUpload = { kind: "file", handles: [fileHandle(file)] };
    try {
      this.showLoadProgress(file.name, file.size);
      const extension = extensionOf(file.name);
      const unsupported = UNSUPPORTED_FORMATS.find((entry) =>
        entry.extensions.includes(extension),
      );
      if (unsupported !== undefined) {
        this.setStatusError(unsupported.message);
        return;
      }
      if (UNSUPPORTED_COMPRESSION.includes(extension)) {
        this.setStatusError(
          `${extension} archives aren't supported — try .zip, .gz or .bz2`,
        );
        return;
      }
      if (extension === ".zip") {
        await this.openArchive(await file.arrayBuffer(), file.name);
        return;
      }
      if (extension === ".gz") {
        await this.openGzip(await file.arrayBuffer(), file.name);
        return;
      }
      if (extension === ".bz2") {
        await this.openBzip2(await file.arrayBuffer(), file.name);
        return;
      }
      if (WORKBOOK_EXTENSIONS.includes(extension)) {
        const buffer = await file.arrayBuffer();
        await this.openWorkbook(buffer, file.name);
        return;
      }
      const notTable = isParquetName(file.name) ? null : notATableMessage(file.name, new Uint8Array(await file.slice(0, NOT_A_TABLE_SAMPLE_BYTES).arrayBuffer()));
      if (notTable !== null) {
        this.setStatusError(notTable);
        return;
      }
      const buffer = await file.arrayBuffer();
      const maxRows = await this.confirmLargeBuffer(buffer, file.name);
      if (maxRows === "cancel") return;
      const sampleRows = maxRows === "sample" ? SAMPLE_ROWS : undefined;
      // The buffer is handed to the worker, so a reload re-reads the file.
      const importSource = (layout: HeaderLayout | null): ImportSource => ({
        name: file.name,
        layout,
        readPreview: async () =>
          parseDelimited(decodeText(await file.slice(0, HEADER_PREVIEW_BYTES).arrayBuffer()).text, {
            delimiter: this.delimiterSelect.value as Delimiter | "auto",
            hasHeaders: false,
            normalizeRows: false,
            preview: HEADER_PREVIEW_ROWS,
          }).rows,
        readTail: async () =>
          this.tailOf(decodeText(await file.slice(Math.max(0, file.size - HEADER_PREVIEW_BYTES)).arrayBuffer()).text, file.size > HEADER_PREVIEW_BYTES),
        readText: async () => decodeText(await file.slice(0, HEADER_PREVIEW_BYTES).arrayBuffer()).text,
        reload: async (next) =>
          this.load({
            buffer: await file.arrayBuffer(),
            name: file.name,
            source: "file",
            reuseSource: true,
            maxRows: sampleRows,
            headerLayout: next ?? undefined,
            importSource: importSource(next),
          }),
      });
      await this.load({
        buffer,
        name: file.name,
        source: "file",
        maxRows: sampleRows,
        importSource: importSource(null),
      });
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not read file");
    }
  }

  /**
   * Pre-flight guard for very large files: estimates rows × columns from the
   * first 256 KB and asks how to proceed. Returns "all", "sample" or
   * "cancel" (also updating the sample banner note).
   */
  private async confirmLargeBuffer(
    buffer: ArrayBuffer,
    fileName: string,
  ): Promise<"all" | "sample" | "cancel"> {
    this.sampleNote = null;
    if (isParquetName(fileName)) return "all";
    const estimate = estimateFromBuffer(buffer.byteLength, buffer);
    if (estimate === null) return "all";
    // Large by cells, or likely to need most of what the browser allows one tab.
    const need = projectLoadBytes(buffer.byteLength, estimate.cells);
    const limit = this.memory.state.limit.bytes;
    if (estimate.cells <= LARGE_LOAD_CELLS && need <= limit * 0.75) return "all";
    const choice = await openLargeLoadDialog(estimate, fileName, { need, limit });
    if (choice === null) {
      this.hideLoadProgress();
      this.statusEl.classList.remove("error");
      this.statusEl.textContent = "Import cancelled — nothing was loaded.";
      return "cancel";
    }
    if (choice === "sample") {
      this.sampleNote = `sample: first ${SAMPLE_ROWS.toLocaleString()} rows of ≈${estimate.rows.toLocaleString()}`;
    }
    return choice;
  }

  /** Lists data files inside a ZIP and loads the only one or shows a picker. */
  private async openArchive(buffer: ArrayBuffer, fileName: string): Promise<void> {
    this.hideTablePicker();
    this.setLoadingText("Reading archive…");
    try {
      const entries = await listArchiveEntries(buffer);
      if (entries.length === 0) {
        throw new Error("No CSV, TSV, PSV, TXT, XLSX or XLS files found in that archive");
      }
      if (entries.length === 1) {
        await this.openArchiveEntry(entries[0], fileName, buffer);
        return;
      }

      this.setLoadingText("");
      const pickItems = entries.map((entry) => ({
        label: entry.path,
        rows: 0,
        columns: 0,
        detail: formatBytes(entry.size),
        onSelect: () => {
          this.hideTablePicker();
          void this.openArchiveEntry(entry, fileName, buffer);
        },
      }));
      // Delimited files can be appended into one table. The preflight shows how
      // well the columns line up and lets the user choose one header row for all.
      const allDelimited = entries.every(
        (entry) => !WORKBOOK_EXTENSIONS.includes(extensionOf(entry.name)),
      );
      if (allDelimited) {
        const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0);
        this.showPicker(
          `${entries.length} files in ${fileName} — pick one, or append them all`,
          pickItems,
          {
            label: `Import all ${entries.length} files (append rows)`,
            title: "Append every file into one table. You can check the columns and choose the header row first.",
            note: `${formatBytes(totalBytes)} · header row can be chosen`,
            onSelect: () => {
              this.hideTablePicker();
              void this.appendSources(
                entries.map((entry) => this.archiveSource(entry, buffer)),
                `${fileName.replace(/\.zip$/i, "")} — ${entries.length} files`,
              );
            },
          },
        );
        return;
      }
      this.showPicker(`${entries.length} files in ${fileName} — pick one`, pickItems);
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not read archive");
    }
  }

  private async openArchiveEntry(
    entry: ArchiveEntry,
    fileName: string,
    archive: ArrayBuffer,
  ): Promise<void> {
    this.setLoadingText(`Extracting “${entry.name}”…`);
    try {
      const bytes = await readArchiveEntry(archive, entry.path);
      const data = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      if (WORKBOOK_EXTENSIONS.includes(extensionOf(entry.name))) {
        await this.openWorkbook(data, entry.name);
        return;
      }
      this.setLoadingText("");
      await this.loadWithHeaderSource(
        data,
        `${fileName.replace(/\.zip$/i, "")}/${entry.path}`,
        async () => bytesToBuffer(await readArchiveEntry(archive, entry.path)),
      );
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not extract file");
    }
  }

  /** An archive entry as an append source; reads only the bytes asked for. */
  private archiveSource(entry: ArchiveEntry, archive: ArrayBuffer): AppendSource {
    return {
      name: entry.name,
      size: entry.size,
      prefix: async (bytes) => {
        const prefixes = await readArchivePrefixes(archive, [entry.path], bytes);
        const data = prefixes.get(entry.path);
        if (data === undefined) throw new Error(`“${entry.name}” could not be read`);
        return bytesToBuffer(data);
      },
      all: async () => bytesToBuffer(await readArchiveEntry(archive, entry.path)),
    };
  }

  /** Decompresses a .gz and routes the inner file (data, workbook or zip). */
  private async openGzip(buffer: ArrayBuffer, fileName: string): Promise<void> {
    this.hideTablePicker();
    this.setLoadingText("Decompressing…");
    try {
      const { gunzipSync } = await import("fflate");
      const inner = gunzipSync(new Uint8Array(buffer));
      await this.routeDecompressed(inner, fileName.replace(/\.gz$/i, ""), async () =>
        bytesToBuffer(gunzipSync(new Uint8Array(buffer))),
      );
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not decompress file");
    }
  }

  /** Decompresses a .bz2 and routes the inner file. */
  private async openBzip2(buffer: ArrayBuffer, fileName: string): Promise<void> {
    this.hideTablePicker();
    this.setLoadingText("Decompressing bzip2…");
    try {
      // Let the status paint before the synchronous decode blocks the thread.
      await new Promise((resolve) => setTimeout(resolve, 30));
      const inner = await decompressBzip2(buffer);
      await this.routeDecompressed(inner, fileName.replace(/\.bz2$/i, ""), async () =>
        bytesToBuffer(await decompressBzip2(buffer)),
      );
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not decompress file");
    }
  }

  /** Routes a freshly decompressed buffer to the right loader. */
  private async routeDecompressed(
    inner: Uint8Array,
    innerName: string,
    /** Produces the decompressed bytes again, so the header row can be re-chosen. */
    reopen?: () => Promise<ArrayBuffer>,
  ): Promise<void> {
    const data = inner.buffer.slice(
      inner.byteOffset,
      inner.byteOffset + inner.byteLength,
    ) as ArrayBuffer;
    const extension = extensionOf(innerName);
    if (extension === ".zip") {
      await this.openArchive(data, innerName);
      return;
    }
    if (extension === ".gz") {
      await this.openGzip(data, innerName);
      return;
    }
    if (extension === ".bz2") {
      await this.openBzip2(data, innerName);
      return;
    }
    if (WORKBOOK_EXTENSIONS.includes(extension)) {
      await this.openWorkbook(data, innerName);
      return;
    }
    this.setLoadingText("");
    if (reopen === undefined) {
      await this.load({ buffer: data, name: innerName, source: "file" });
      return;
    }
    await this.loadWithHeaderSource(data, innerName, reopen);
  }

  /**
   * Loads a delimited buffer that came out of an archive or compressed file and
   * remembers how to re-extract it, so the header row can be chosen afterwards.
   */
  private async loadWithHeaderSource(
    data: ArrayBuffer,
    name: string,
    reopen: () => Promise<ArrayBuffer>,
  ): Promise<void> {
    const importSource = (layout: HeaderLayout | null): ImportSource => ({
      name,
      layout,
      readPreview: async () =>
        parseDelimited(decodeText((await reopen()).slice(0, HEADER_PREVIEW_BYTES)).text, {
          delimiter: this.delimiterSelect.value as Delimiter | "auto",
          hasHeaders: false,
          normalizeRows: false,
          preview: HEADER_PREVIEW_ROWS,
        }).rows,
      readTail: async () => {
        const all = await reopen();
        return this.tailOf(decodeText(all.slice(Math.max(0, all.byteLength - HEADER_PREVIEW_BYTES))).text, all.byteLength > HEADER_PREVIEW_BYTES);
      },
      readText: async () => decodeText((await reopen()).slice(0, HEADER_PREVIEW_BYTES)).text,
      reload: async (next) =>
        this.load({
          buffer: await reopen(),
          name,
          source: "file",
          reuseSource: true,
          headerLayout: next ?? undefined,
          importSource: importSource(next),
        }),
    });
    await this.load({ buffer: data, name, source: "file", importSource: importSource(null) });
  }

  /** Lists worksheets (biggest first) and either loads the only one or shows a picker. */
  private async openWorkbook(buffer: ArrayBuffer, fileName: string): Promise<void> {
    this.hideTablePicker();
    this.setLoadingText("Reading workbook…");
    this.sourceBytes = buffer.byteLength;
    try {
      let sheets;
      let total: number;
      if (extensionOf(fileName) === ".xls") {
        const legacy = await listLegacySheets(buffer, MAX_SHEETS);
        this.pendingWorkbook = { kind: "xls", workbook: legacy.workbook };
        sheets = legacy.sheets;
        total = legacy.total;
      } else {
        const listing = await listWorkbookSheets(buffer, MAX_SHEETS);
        this.pendingWorkbook = { kind: "xlsx", buffer };
        sheets = listing.sheets;
        total = listing.total;
      }

      if (sheets.length === 0) throw new Error("No worksheets with data found in that file");
      if (sheets.length === 1) {
        await this.loadSheet(sheets[0].name, fileName);
        return;
      }

      this.setLoadingText("");
      // Every worksheet ticked: untick what is not wanted (a contents page, say), then load one or combine several.
      this.hideLoadProgress();
      this.tablePickerTitle.textContent =
        total > sheets.length ? `${total} worksheets: the first ${sheets.length} are listed` : `${sheets.length} worksheets in ${fileName}`;
      renderSheetPicker(this.tablePickerList, sheets, this.headersCheckbox.checked, {
        loadOne: (sheet) => {
          this.hideTablePicker();
          void this.loadSheet(sheet, fileName);
        },
        combine: (names, sheetColumn) => {
          this.hideTablePicker();
          void this.loadAllSheets(names, fileName, sheetColumn);
        },
      });
      this.tablePickerEl.classList.remove("hidden");
      announceSheetPicker(this.tablePickerEl, sheets.length, (message, action, label) => this.showToast(message, action, label));
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not read workbook");
    }
  }

  /** Combine all worksheets: read each, check they share their columns, and load them as one table. */
  private async loadAllSheets(names: readonly string[], fileName: string, sheetColumn: boolean): Promise<void> {
    const pending = this.pendingWorkbook;
    if (pending === null) return;
    try {
      const sheets: SheetGrid[] = [];
      for (const name of names) {
        this.setLoadingText(`Reading “${name}”…`);
        const grid = pending.kind === "xlsx" ? await readWorkbookSheet(pending.buffer, name) : await readLegacySheet(pending.workbook, name);
        if (grid.length > 0) sheets.push({ name, grid });
      }
      const result = combineSheets(sheets, { hasHeaders: this.headersCheckbox.checked, sheetColumn });
      if (!result.ok) throw new Error(`These worksheets can't be combined: ${result.reason} Load one at a time instead.`);
      const gapNote = sheetGapNote(result.gaps);
      this.setLoadingText("");
      const base = fileName.replace(/\.[^.]+$/, "");
      await this.loadTable(result.table, `${base} — ${sheets.length} sheets`, result.hasHeaders, {
        reuse: false,
        header: `found in each of ${sheets.length} worksheets`,
      });
      this.setAction(
        `Combined ${sheets.length} worksheets: ${result.rows.toLocaleString()} rows${result.sheetColumn === null ? "" : `, with ${result.sheetColumn} saying which sheet each came from`}.${gapNote}`,
      );
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not combine the worksheets");
    }
  }

  private async loadSheet(sheetName: string, fileName: string): Promise<void> {
    const pending = this.pendingWorkbook;
    if (pending === null) return;
    this.setLoadingText(`Reading “${sheetName}”…`);
    try {
      const rows =
        pending.kind === "xlsx"
          ? await readWorkbookSheet(pending.buffer, sheetName)
          : await readLegacySheet(pending.workbook, sheetName);
      if (rows.length === 0) throw new Error("That worksheet has no data");
      this.setLoadingText("");
      const base = fileName.replace(/\.[^.]+$/, "");
      await this.loadGrid(rows, `${base} — ${sheetName}`);
    } catch (error) {
      this.setStatusError(error instanceof Error ? error.message : "Could not read worksheet");
    }
  }

  /**
   * Applies header detection to a raw grid (skipping title rows and merging
   * multi-level headers) when "first row is header" is enabled.
   */
  private async loadGrid(grid: string[][], name: string, layout?: HeaderLayout, reuse = false): Promise<void> {
    // A first read of the sheet: an unusual layout is checked before it loads.
    const checked = layout === undefined && !reuse ? await this.checkLayoutBeforeLoad({ name, readPreview: async () => grid, complete: true }) : null;
    if (checked === "cancel") return;
    if (checked !== null) layout = checked;
    const source: ImportSource = {
      name,
      layout: layout ?? null,
      readPreview: async () => grid,
      complete: true,
      reload: (next) => this.loadGrid(grid, name, next ?? undefined, true),
    };
    if (layout === undefined && !this.headersCheckbox.checked) {
      await this.loadTable(grid, name, false, { reuse, header: this.headerText(undefined) });
      this.setImportSource(source);
      return;
    }

    const detected = detectTable(grid, layout);
    const combined =
      detected.headerRows > 0 ? [detected.headers, ...detected.rows] : detected.rows;
    if (combined.length === 0) throw new Error("That table has no data");

    const found = [
      detected.skipRows > 0 ? `${detected.skipRows} title row${detected.skipRows === 1 ? "" : "s"} skipped` : "",
      detected.headerRows > 1 ? `${detected.headerRows} header rows` : "",
    ].filter(Boolean);
    await this.loadTable(combined, name, detected.headerRows > 0, {
      reuse,
      header: layout !== undefined ? this.headerText(layout) : `found automatically${found.length > 0 ? `: ${found.join(", ")}` : ""}`,
    });
    this.setImportSource(source);

    if (detected.skipRows > 0 || detected.headerRows > 1) {
      const skipped =
        detected.skipRows > 0
          ? `skipped ${detected.skipRows} row${detected.skipRows === 1 ? "" : "s"}`
          : "";
      const levels = detected.headerRows > 1 ? `${detected.headerRows} header rows` : "";
      this.setAction([skipped, levels].filter(Boolean).join(" · "));
    }
  }

  private async loadTable(
    rows: string[][],
    name: string,
    hasHeadersOverride?: boolean,
    context: { reuse: boolean; header: string } = { reuse: false, header: "found automatically" },
  ): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    this.generation++;
    this.sends.clear();
    if (this.loadPanel.classList.contains("hidden")) this.showLoadProgress(name, null);
    this.loadCancel.disabled = false;
    this.setLoadingText("Building table…");
    this.setImportSource(null);

    try {
      this.loadContext = {
        name,
        reuse: context.reuse,
        header: context.header,
        sampled: this.sampleNote === null ? null : this.sampleNote.replace(/^sample: /, ""),
      };
      const hasHeaders = hasHeadersOverride ?? this.headersCheckbox.checked;
      const loaded = await this.client.load({
        name,
        delimiter: "auto",
        hasHeaders,
        table: { rows, hasHeaders },
      });
      this.statusEl.textContent = "";
      this.hideLoadProgress();
      this.openWorkspace(loaded);
    } catch (error) {
      if (error instanceof LoadCancelledError) {
        this.hideLoadProgress();
        this.statusEl.classList.remove("error");
        this.statusEl.textContent = this.lastLoaded
          ? "Import cancelled — the loaded data is unchanged."
          : "Import cancelled — nothing was loaded.";
      } else {
        const reason = error instanceof Error ? error.message : "unknown error";
        this.setStatusError(
          `Could not build the table: ${reason}. ${
            this.lastLoaded ? "The previous dataset is unchanged." : "Nothing was loaded."
          }`,
        );
      }
    } finally {
      this.loading = false;
    }
  }

  private setStatusError(message: string): void {
    this.hideLoadProgress();
    this.statusEl.textContent = message;
    this.statusEl.classList.add("error");
  }

  /** Prominent feedback from the moment a file is picked. */
  private showLoadProgress(name: string, bytes: number | null): void {
    this.loadTitle.textContent = `Processing ${name}${
      bytes === null ? "" : ` · ${formatBytes(bytes)}`
    }`;
    this.loadStartedAt = performance.now();
    this.loadPanel.classList.remove("hidden");
    this.setLoadDetail("Reading file…", null, null);
    // Cancel works once the worker has the load; before that the file is only being read here.
    this.loadCancel.disabled = !this.loading;
    this.statusEl.textContent = "";
    this.statusEl.classList.remove("error");
    // The table underneath is about to be replaced: show it as such, not live and idle.
    this.workspace.classList.add("is-replacing");
    this.loadTicker ??= window.setInterval(() => this.renderLoadDetail(), 500);
    if (!this.pasteView.classList.contains("hidden")) this.loadCard.start(name, bytes); // A front-page load gets the card, if still running a moment later.
  }

  /** Stops the in-flight import at the worker's next checkpoint. */
  private cancelLoad(): void {
    if (!this.loading) return;
    this.loadCancel.disabled = true;
    this.setLoadDetail("Cancelling…", null, null);
    this.client.cancelLoad();
  }

  private hideLoadProgress(): void {
    const wasShown = !this.loadPanel.classList.contains("hidden");
    this.loadPanel.classList.add("hidden");
    this.loadCard.stop();
    this.workspace.classList.remove("is-replacing");
    if (this.loadTicker !== null) window.clearInterval(this.loadTicker);
    this.loadTicker = null;
    // The worker let go of a cancelled parse; show the memory as it is now.
    if (wasShown) void this.memory.refresh();
  }

  private setLoadDetail(text: string, current: number | null, total: number | null): void {
    this.loadReport = { detail: text, current: current ?? undefined, total: total ?? undefined };
    this.renderLoadDetail();
  }

  private renderLoadDetail(): void {
    const percent = percentOf(this.loadReport);
    this.loadDetail.textContent = loadDetailText(this.loadReport, this.loadStartedAt, performance.now());
    this.loadBar.classList.toggle("indeterminate", percent === null);
    this.loadBar.style.width = percent === null ? "" : `${percent}%`;
  }

  /** Routes load-flow text to the panel while it is visible, else the status line. */
  private setLoadingText(text: string): void {
    if (this.loadPanel.classList.contains("hidden")) {
      this.statusEl.textContent = text;
      this.statusEl.classList.remove("error");
      return;
    }
    this.setLoadDetail(text, null, null);
  }

  private setLoadingProgress(text: string, current?: number, total?: number): void {
    if (this.loadPanel.classList.contains("hidden")) return;
    this.setLoadDetail(text, current ?? null, total ?? null);
  }

  private handleProgress(progress: ProgressMessage): void {
    this.loadCard.update(progress);
    if (progress.phase === "read" || progress.phase === "parse" || progress.phase === "infer") {
      const fallback =
        progress.phase === "read"
          ? "Reading file…"
          : progress.phase === "parse"
            ? "Parsing…"
            : "Inferring schema…";
      this.setLoadingProgress(progress.detail ?? fallback, progress.current, progress.total);
    } else if (progress.phase === "build" || progress.phase === "stats") {
      const fallback = progress.phase === "stats" ? "Computing statistics…" : "Building…";
      this.setLoadingProgress(
        progress.detail ?? fallback,
        progress.current,
        progress.total,
      );
    } else if (progress.phase === "ready") {
      this.setLoadingProgress(progress.detail ?? "Ready");
    } else if (progress.phase === "index" && progress.column !== undefined) {
      this.filterPanel?.setStatus(progress.column, progress.active === true ? "Building index…" : "");
      // A first use of a column can take seconds: say so when it is still running after a moment, never for fast work.
      if (progress.active === true) this.prepareNote.start(this.metas[progress.column]?.name ?? "selected");
      else this.prepareNote.stop();
    } else if (progress.phase === "sort") {
      if (progress.active === true) this.countEl.textContent = "Sorting…";
    }
  }

  /** Moves the clean, missing-value, type and row steps into the kept record, before a transform's data replaces the table. */
  /** The cleans, missing-value changes and type changes made since the last transform, with columns by name. */
  private currentBatch(): PipelineBatch {
    const name = (column: number): string => this.metas[column]?.name ?? `Column ${column + 1}`;
    const nullColumns = new Set<number>();
    for (const edit of this.nullEdits) {
      if (edit.all === true) this.metas.forEach((meta, index) => meta.nullPolicy.extra.length + meta.nullPolicy.keep.length > 0 && nullColumns.add(index));
      else nullColumns.add(edit.column);
    }
    return {
      cleans: [...this.cleanedColumns.entries()]
        .filter(([, ops]) => ops.length > 0)
        .map(([column, ops]) => ({ name: name(column), ops: JSON.parse(JSON.stringify(ops)) as CleanOp[] })),
      nulls: [...nullColumns]
        .filter((column) => this.metas[column] !== undefined)
        .map((column) => ({ name: name(column), extra: [...this.metas[column].nullPolicy.extra], keep: [...this.metas[column].nullPolicy.keep] })),
      types: this.typeEdits.filter((edit) => this.metas[edit.column] !== undefined).map((edit) => ({ name: name(edit.column), type: this.metas[edit.column].type })),
    };
  }

  /** A clean after a transform folds the transforms into the data (the worker does the same): their record moves to the earlier steps. */
  private bakeTransformsAfterClean(): void {
    if (this.transformOps.length === 0) return;
    const entries = this.stepEntries().filter((entry) => entry.kind === "transform" && entry.baked !== true);
    this.bakedEntries.push(...entries.map((entry) => ({ ...entry, baked: true })));
    if (this.bakedBaseSchema.length === 0) this.bakedBaseSchema = [...this.transformBaseSchema];
    this.bakedTransforms.push(...this.transformOps);
    this.transformOps = [];
    this.transformBaseSchema = [];
    this.transformCommitSizes = [];
  }

  private bakeSteps(ops: readonly TransformOp[]): void {
    // For a workspace file: the steps before a transform and the transforms on top of them are one phase. A transform added on
    // top of earlier ones (no clean between) extends the same phase.
    const open = this.transformOps.length > 0 ? this.pipelinePhases[this.pipelinePhases.length - 1] : undefined;
    const batch = this.currentBatch();
    if (open !== undefined && batchIsEmpty(batch)) {
      open.transforms = JSON.parse(JSON.stringify(ops)) as TransformOp[];
    } else {
      this.pipelinePhases.push({ ...batch, transforms: JSON.parse(JSON.stringify(ops)) as TransformOp[] });
    }
    const entries = this.stepEntries().filter((entry) => entry.baked !== true && entry.kind !== "transform" && entry.kind !== "review");
    for (const [column, ops] of this.cleanedColumns) {
      if (ops.length > 0) this.bakedCleans.push({ name: this.metas[column]?.name ?? `Column ${column + 1}`, ops: [...ops] });
    }
    for (const edit of this.typeEdits) {
      const meta = this.metas[edit.column];
      if (meta !== undefined) this.bakedTypes.push({ name: meta.name, type: meta.type });
    }
    this.bakedRows += this.excludedRowCount;
    this.bakedEntries.push(...entries.map((entry) => ({ ...entry, baked: true })));
  }

  private openWorkspace(loaded: LoadedMessage | TransformedMessage): void {
    void this.memory.refresh();
    if (loaded.type === "transformed") {
      this.bakeSteps(loaded.ops);
    } else {
      this.sourceColumns = loaded.type === "loaded" ? loaded.columns.map((meta) => meta.name) : this.sourceColumns;
      this.bakedTransforms = [];
      this.bakedBaseSchema = [];
      this.pipelinePhases = [];
      this.bakedEntries = [];
      this.bakedCleans = [];
      this.bakedTypes = [];
      this.bakedRows = 0;
      this.reshapeBar.forget();
    }
    // A new table shows every column, none frozen.
    this.hiddenColumns = new Set();
    this.frozenThrough = -1;
    const captured = this.chartsPanel?.captureConfigs() ?? this.chartRestore;
    const hadOrphans =
      (captured ?? []).some((config) => (config.missingColumns?.length ?? 0) > 0) ||
      (this.chartRestore ?? []).some((config) => (config.missingColumns?.length ?? 0) > 0);
    if (captured !== null) {
      const remapped = remapChartConfigs(captured, loaded.columns);
      this.chartRestore = remapped.named;
      this.chartRemoved = remapped.removed;
    } else {
      this.chartRestore = null;
      this.chartRemoved = 0;
    }
    if (loaded.type === "loaded" && !hadOrphans) {
      this.chartRestore = null;
      this.chartRemoved = 0;
    }
    this.metas = loaded.columns;
    this.rowCount = loaded.rowCount;
    this.lastLoaded = loaded;
    void this.reshapeBar.refresh(this.metas, this.rowCount);
    if (loaded.type === "loaded") this.archetypeOverride = null;
    // A new dataset starts with a fresh change history and display formats.
    this.changesTotal = 0;
    this.showChanges = false;
    this.displayFormats.clear();
    this.displayGrouping.clear();
    this.groupingOff.clear();
    this.applyNumberFormatToTable(false);
    // User-run checks reference filter bits that reset with the data.
    this.dqUserChecks = [];
    this.freshnessRule = null;
    this.sensitiveScan?.cancel();
    this.sensitiveScan = null;
    this.sensitiveInputs.clear();
    this.sensitiveFindings = [];
    this.sensitiveScanned = false;
    this.sensitiveKey = "";
    this.syncChangesButton();
    // Views are definitions over column indexes; a load or transform can change
    // the schema, so start fresh rather than risk stale references.
    this.resetViews();
    const scoreBaselineReset = this.datasetName !== loaded.name;
    if (scoreBaselineReset) {
      // Rules, history and the raw-load "before" belong to one file; a different file starts clean.
      // The Clusters page names its columns, so it survives a step that adds a column, not a new file.
      this.clusters = null;
      clear(this.clustersHost);
      this.dqBaseline = null;
      this.scoreTrail = [];
      this.rules = [];
      this.ruleResults = new Map();
      this.ruleKey = "";
      this.savedRulesOffered = false;
      this.historyKeyRecorded = "";
      this.historySnapshots = [];
    }
    this.datasetName = loaded.name;
    if (loaded.type === "loaded") this.recordSource(loaded);
    this.workspaceTitle.textContent = `${loaded.name} — ${loaded.rowCount.toLocaleString()} rows`;
    this.filters.clear();
    this.renderFilterChips();
    this.cleanedColumns.clear();
    this.nullEdits.length = 0;
    this.typeEdits.length = 0;
    if (loaded.type === "transformed") {
      this.transformOps = loaded.ops;
      this.transformBaseSchema = loaded.baseSchema;
      this.syncTransformBatches();
    } else {
      this.transformOps = [];
      this.transformBaseSchema = [];
      this.transformCommitSizes = [];
    }
    this.specials.clear();
    this.castFailureCounts.clear();
    this.columnSpecials.clear();
    this.excludedRowCount = 0;
    this.clearPendingDeletes();
    this.shuffleActive = false;
    this.updateStepsButton();

    this.pasteView.classList.add("hidden");
    this.workspace.classList.remove("hidden");
    if (loaded.type === "loaded" && this.pendingWorkspace !== null) {
      const pending = this.pendingWorkspace;
      this.pendingWorkspace = null;
      this.recovery = null;
      window.setTimeout(() => void this.applyWorkspace(pending), 60);
    } else if (loaded.type === "loaded") {
      this.offerRecovery();
    }
    this.updateNewButton();

    const columnsWithNulls = loaded.columns.filter((column) => column.stats.nulls > 0).length;
    const emptyText =
      columnsWithNulls === 0
        ? "no missing values"
        : `${columnsWithNulls} of ${loaded.columnCount} columns have missing values`;
    const duplicateText =
      loaded.stats.duplicateGroups > 0
        ? ` · ${loaded.stats.duplicateGroups.toLocaleString()} duplicate groups (${loaded.stats.duplicateRows.toLocaleString()} redundant rows)`
        : "";
    const encodingText =
      loaded.encoding === null
        ? ""
        : ` · ${loaded.encoding === "utf-8" ? "UTF-8" : loaded.encoding}`;
    const delimiter = delimiterLabel(loaded.delimiter);
    const delimiterText = delimiter === null ? "" : ` · ${delimiter}-separated`;
    const sizeText = this.sourceBytes === null ? "" : ` · ${formatBytes(this.sourceBytes)}`;
    this.actionEl.textContent = "";
    this.metaEl.textContent =
      `${loaded.name} · ${loaded.rowCount.toLocaleString()} × ${loaded.columnCount.toLocaleString()}`;
    this.metaEl.title =
      `${loaded.rowCount.toLocaleString()} rows × ${loaded.columnCount.toLocaleString()} columns` +
      `${sizeText}${delimiterText}${encodingText}${duplicateText} · ${emptyText} · ${Math.round(loaded.ingestMs)} ms`;

    this.table?.dispose();
    this.table = null;
    clear(this.tableHost);
    // The way back to Clean stays first in the host, over the new table, then the note on how it was read.
    this.tableHost.append(this.returnBar, this.readNoteBar);

    this.chartsPanel?.dispose();
    this.chartsPanel = null;
    clear(this.chartHost);
    // The map card is fed by the chart panel: a new panel needs a new map page.
    this.mapPage = null;
    clear(this.mapHost);

    clear(this.filterHost);
    this.filterSearch.value = "";
    this.filterPanel = null;
    this.sidebarEl.classList.add("hidden");
    this.latestFacets = {};
    this.latestHistograms = {};

    this.latestStats = loaded.stats;
    this.refreshScore(scoreBaselineReset);
    this.overview?.render(
      loaded,
      {
        sizeLabel: this.sourceBytes === null ? null : formatBytes(this.sourceBytes),
      },
      this.archetypeOverride,
    );
    this.refreshMissingness();
    this.renderHealthGroup();
    this.updateCount(loaded.rowCount, 0);
    this.updateGuardrail(loaded, loaded.source === "file" || loaded.type === "transformed");
    if (this.chartRemoved > 0) {
      const count = this.chartRemoved;
      this.showWarning(
        `${count} chart${count === 1 ? "" : "s"} need${count === 1 ? "s" : ""} a column that is no longer in this table. Open Chart to rebind or remove ${count === 1 ? "it" : "them"}.`,
      );
    }
    if (loaded.type === "loaded") {
      this.view = "table";
      const sidebarPreference = this.readSidebarCollapsed();
      this.setSidebarCollapsed(
        sidebarPreference ?? (loaded.columnCount > 8 || window.innerWidth < 1100),
      );
    }
    this.setView(this.view);
  }

  /** Finish heavy metrics after the table is already interactive. */
  private async finalizeDatasetMetrics(loaded: LoadedMessage): Promise<void> {
    const name = loaded.name;
    this.setAction("Updating dataset metrics in the background.");
    try {
      const message = await this.client.finalizeStats();
      if (this.datasetName !== name) return;
      this.metas = message.columns;
      this.latestStats = message.stats;
      void this.reshapeBar.refresh(this.metas, this.rowCount); // distinct counts are exact now
      if (this.lastLoaded !== null) {
        this.lastLoaded = {
          ...this.lastLoaded,
          columns: message.columns,
          stats: message.stats,
        };
      }
      this.table?.setColumns(this.metas);
      this.table?.setCount(message.count);
      this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
      for (let index = 0; index < this.metas.length; index++) {
        this.filterPanel?.updateMeta(index, this.metas[index] as ColumnMeta);
      }
      this.applyDatasetStats(message.stats);
      this.updateCount(message.count, message.queryMs);
      this.chartsPanel?.setColumns(this.metas);
      this.setAction("Dataset metrics ready.");
    } catch (error) {
      this.setAction(
        error instanceof Error
          ? `Dataset metrics could not be completed: ${error.message}`
          : "Dataset metrics could not be completed.",
      );
    }
  }
  private ensureTable(): void {
    if (this.table !== null) return;
    // The bar first: the new table reports its first rows on screen as soon as it draws.
    this.tableNav = new TableNav({
      columns: () => this.metas.map((meta) => meta.name),
      count: () => this.resultCount,
      onGoTo: (target) => this.goToInTable(target),
      onTop: () => this.table?.scrollToTop(),
      onBottom: () => this.table?.scrollToBottom(),
      onReverse: (on) => this.reverseTable(on),
      onShuffle: () => this.shuffleRows(),
      onRowLimit: (limit) => this.setRowLimit(limit),
      onAddColumn: () => void this.openNewColumn(),
      onShowAllColumns: () => this.setHiddenColumns(new Set()),
      currentRowLimit: () => this.rowLimit,
      onHideEmpty: () => { if (this.tableOrder.column >= 0) this.changeFilter(this.tableOrder.column, { kind: "blank", negate: true }); },
      onFileOrder: () => {
        this.changeSort(-1, 0);
        this.table?.scrollToTop();
        this.setAction("Back to the file's own order");
      },
      onShowFileRow: (on) => {
        this.showFileRow = on;
        writeFlag(FILE_ROW_KEY, on);
        this.table?.setShowFileRow(on);
      },
    });
    this.table = new ResultTable(this.tableHost, {
      onSort: (column, dir) => this.changeSort(column, dir),
      onFileOrder: () => this.changeSort(-1, 0),
      onToggleFilters: () => this.setSidebarCollapsed(!this.sidebarCollapsed),
      filtersOpen: () => !this.sidebarCollapsed,
      onColumnInspect: (column, anchor, hover) => this.openColumnInspector(column, anchor, hover),
      onColumnRename: (column, name) => this.renameColumnTo(column, name),
      onTypeChange: (column, type) => this.changeType(column, type),
      quickFilterFor: (column) => {
        const filter = this.filters.get(column);
        return filter?.kind === "text" && filter.mode === "contains" ? filter.query : "";
      },
      columnFilterFor: (column) => this.filters.get(column) ?? null,
      onColumnFilter: (column, filter) => this.changeFilter(column, filter),
      onQuickFilter: (column, query) =>
        this.changeFilter(
          column,
          query === "" ? null : { kind: "text", mode: "contains", query },
        ),
      onColumnSpecial: (column, kind) => this.viewColumnSpecial(column, kind),
      onMergeSimilar: (column) => this.openMerge(column),
      onColumnContext: (column, x, y, anchor) => this.openColumnMenu(column, x, y, anchor),
      onToggleColumnDelete: (column) => this.toggleColumnDelete(column),
      onToggleRowDelete: (position) => this.toggleRowDelete(position),
      onSuggestion: (column, suggestion) => this.applySuggestion(column, suggestion),
      requestValueSuggestions: (column, query) =>
        this.client.getValueSuggestions(column, query).then((message) => message.values),
      onConvertToken: (column, tokens) => this.convertToken(column, tokens),
      onWinsorize: (column, percent) => this.winsorizeColumn(column, percent),
      onFlagAnomalies: (column) => this.flagAnomaliesColumn(column),
      onOpenClean: (column, tab) => this.openClean(column, tab),
      onFillMenu: (anchor, column) => openMenu(anchor, this.fillMenuItems([column])),
      onOutlierMenu: (anchor, column) => openMenu(anchor, this.outlierMenuItems([column])),
      onRequestRows: (start, end, done) => {
        void this.client
          .getRows(start, end)
          .then((message) =>
            done(message.start, message.rows, message.groups, message.flags, message.changed),
          )
          .catch(() => done(start, []));
      },
      onRequestRowIds: (start, end, done) => {
        void this.client.getRowIds(start, end).then((message) => done(message.start, message.ids)).catch(() => undefined);
      },
      onViewport: (first, last, count) => this.tableNav?.setViewport(first, last, count),
      onAddColumn: (at) => void this.openNewColumn(at),
      onEditCell: (edit) => void this.editCell(edit),
      onCursor: (cell) => this.tableNav?.setPeek(cell),
      onPasteCells: (paste) => void this.pasteCells(paste),
      onClearFilters: () => this.clearFilters(),
    });
    this.tableNav.setShowFileRow(this.showFileRow);
    this.tableHost.append(this.tableNav.element);
    this.table.setShowFileRow(this.showFileRow);
    this.refreshTableOrder();
    this.table.setColumns(this.metas);
    this.table.setSensitive(this.sensitiveNotes);
    this.table.setSort(-1, 1);
    this.table.setCount(this.resultCount);
    this.table.setFormats(this.displayFormats);
    this.table.setGrouping(this.displayGrouping, this.groupingOff);
    this.table.setLocaleNumbers(readSettings().numberFormat !== "");
    this.table.setShowChanges(this.showChanges);
    this.syncColumnQa();
    this.syncPendingDeletes();
  }

  private ensureCharts(): void {
    if (this.chartsPanel !== null) {
      this.chartsPanel.ensureGroups();
      return;
    }
    this.chartsPanel = new ChartsPanel(this.chartHost, {
      datasetName: () => this.datasetName,
      requestRelLine: (input) => this.client.getRelLine(input),
      requestBins: (column, options, exclude, filter) =>
        this.client.getChartBins(column, options, exclude, filter),
      requestSeries: (input) => this.client.getChartSeries(input),
      requestBoxStats: (input) => this.client.getBoxStats(input),
      requestSliceBreakdown: (input) => this.client.getSliceBreakdown(input),
      requestChartGroups: async (columns) => (await this.client.getChartGroups(columns)).groups,
      requestCrosstab: (input) => this.client.getCrosstab(input),
      requestCorrelation: (columns, scope) => this.client.getCorrelation(columns, scope),
      requestGroupedBins: (input) => this.client.getGroupedBins(input),
      requestViewAggregate: (source, shape) => this.aggregateForSource(source, shape),
      onOpenSource: (source) => {
        this.ensureViews();
        if (this.viewsPanel?.openViewById(source) === true) this.setView("views");
      },
      requestViewPivot: (source) => this.pivotForSource(source),
      requestRows: (start, end) => this.client.getRows(start, end),
      requestAggregate: (view) => this.client.getAggregate(view),
      requestTextProfile: (column) => this.client.getTextProfile(column),
      requestGridCounts: (xColumn, yColumn, bins, measure, groupColumn, scope) =>
        this.client.getGridCounts(xColumn, yColumn, bins, measure, groupColumn, scope),
      requestAnimation: (input) => this.client.getAnimation(input),
      requestErrorBars: (input, onProgress) => this.client.getErrorBars(input, onProgress),
      requestRegions: {
        load: (input) => this.client.loadRegions(input),
        suggest: () => this.client.suggestRegionJoin(),
        values: (input) => this.client.getRegionValues(input),
        clear: () => this.client.clearRegions(),
        preview: () => this.client.getRows(0, 100),
      },
      tableSourceLabel: () =>
        this.filters.size === 0 &&
        this.specials.size === 0 &&
        this.columnSpecials.size === 0
          ? "Table"
          : "Table (filtered)",
      onCardAdded: (label, undo) => {
        const message = `Added a ${label} chart in a new tab`;
        this.setAction(message);
        if (undo !== undefined) this.showToast(message, undo);
      },
      onCardEdited: (message) => this.setAction(message),
      onNotice: (message, undo) => {
        this.setAction(message);
        this.showToast(message, undo);
      },
      onFilter: (column, filter, preview) =>
        this.changeFilter(column, filter, preview ?? false),
      currentFilter: (column) => this.filters.get(column) ?? null,
      onFilterTable: (filters, label) => this.applyChartFilters(filters, label, false),
      onShowRows: (filters, label) => this.applyChartFilters(filters, label, true),
      onShowTable: () => {
        this.setView("table");
        this.table?.scrollToTop();
      },
      onDeepDive: (series) => this.openSeries(series),
      onOpenMap: (config) => this.openMap(config),
      onConvertToken: (column, tokens) => this.convertToken(column, tokens),
      onSuggestion: (column, suggestion) => this.applySuggestion(column, suggestion),
      onMapBrush: (selection) => this.filterToMapArea(selection),
      onBrush: (ranges) => this.filterToBrush(ranges),
    });
    if (this.chartRestore !== null) {
      const remapped = remapChartConfigs(this.chartRestore, this.metas);
      this.chartsPanel.restore(remapped.entries, this.metas);
      this.chartRestore = null;
      this.chartRemoved = 0;
    } else {
      this.chartsPanel.setColumns(this.metas);
    }
    this.chartsPanel.setSources(this.viewSources());
    this.chartsPanel.setFiltered(this.latestFacets, this.latestHistograms);
    this.chartsPanel.setRowCount(this.resultCount);
    this.chartsPanel.setTotalRowCount(this.rowCount);
    this.chartsPanel.ensureGroups();
  }

  /** The view list every Source selector offers, alongside the table. */
  private viewSources(): ViewSource[] {
    return this.viewsPanel?.sources() ?? [];
  }

  /** Pivot Views the Time Series page can read: grouped by a time grain, with a measure. */
  private timeSeriesViewSources(): TsViewSource[] {
    const out: TsViewSource[] = [];
    for (const source of this.viewSources()) {
      const def = this.viewsPanel?.viewDef(source.id);
      if (def === undefined || def.measures.length === 0) continue;
      const t = timeDimension(def);
      const time = def.dimensions[t];
      if (time === undefined || typeof time.by !== "object" || !("time" in time.by)) continue;
      const name = (column: number): string => this.metas[column]?.name ?? `Column ${column + 1}`;
      out.push({
        id: def.id,
        name: def.name,
        timeName: `${name(time.column)} (${time.by.time})`,
        timeColumn: time.column,
        splits: def.dimensions.flatMap((d, index) => (index === t ? [] : [{ index, name: name(d.column) }])),
      });
    }
    return out;
  }

  /** Requests still on their way, so two cards (or one card asked twice) share one computation. */
  private viewChartRequests = new Map<string, Promise<AggregateMessage | null>>();

  /**
   * The numbers a chart of a Pivot View draws: the pivot's own computation, asked for with the
   * chart's axis field as rows and its series field as columns, so the pivot's filters apply and
   * every bar equals the pivot's cell.
   */
  private aggregateForSource(source: string, shape?: PivotChartShape): Promise<AggregateMessage | null> {
    const def = this.viewsPanel?.viewDef(source);
    if (def === undefined) return Promise.resolve(null);
    const fitted = fitPivotShape(def, shape);
    const pivot = pivotChartDef(def, fitted);
    if (pivot === null) return Promise.resolve(null);
    // A hand-set order is a list of label paths: it carries over when the field is the only one on its side.
    const columns = pivotColumnIndexes(def);
    const rowFields = def.dimensions.map((_, index) => index).filter((index) => !columns.includes(index));
    const saved = {
      rows: rowFields.length === 1 && rowFields[0] === fitted.axis ? def.pivotRowOrder : undefined,
      cols: columns.length === 1 && columns[0] === fitted.series ? def.pivotColOrder : undefined,
    };
    const key = JSON.stringify([pivot, saved]);
    const pending = this.viewChartRequests.get(key);
    if (pending !== undefined) return pending;
    const request = this.client
      .getPivot(pivot)
      .then((message): AggregateMessage => ({
        ...pivotToAggregate(message, saved),
        type: "aggregate",
        requestId: message.requestId,
        viewId: source,
        ms: message.ms,
      }))
      .finally(() => this.viewChartRequests.delete(key));
    this.viewChartRequests.set(key, request);
    return request;
  }

  private pivotForSource(source: string): Promise<PivotMessage | null> {
    const def = this.viewsPanel?.pivotDef(source);
    if (def === undefined) return Promise.resolve(null);
    return this.client.getPivot(def).then((message) => this.viewsPanel?.orderPivot(source, message) ?? message);
  }

  private ensureFilters(): void {
    if (this.filterPanel !== null) return;
    this.filterPanel = new FilterPanel(this.filterHost, this.metas, this.filters, {
      onFilter: (column, filter, preview) => this.changeFilter(column, filter, preview ?? false),
      onSuggestion: (column, suggestion) => this.applySuggestion(column, suggestion),
      requestSuggestions: (column, query) =>
        this.client.getValueSuggestions(column, query).then((message) => message.values),
    });
    this.sidebarEl.classList.remove("hidden");
  }

  private toggleColumnSpecial(column: number, kind: ColumnQaKind): void {
    const active = !(this.columnSpecials.get(column)?.has(kind) ?? false);
    let kinds = this.columnSpecials.get(column);
    if (active) {
      if (kinds === undefined) {
        kinds = new Set();
        this.columnSpecials.set(column, kinds);
      }
      kinds.add(kind);
    } else if (kinds !== undefined) {
      kinds.delete(kind);
      if (kinds.size === 0) this.columnSpecials.delete(column);
    }
    this.syncColumnQa();

    this.queueSend(() =>
      this.client
        .setSpecial(kind, active, column)
        .then((message) => {
          this.updateCount(message.count, message.queryMs);
          this.applyFacets(message.facets, message.histograms);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /** Marks the active per-column QA chips in the header. */
  private syncColumnQa(): void {
    const active = new Set<string>();
    for (const [column, kinds] of this.columnSpecials) {
      for (const kind of kinds) active.add(`${column}:${kind}`);
    }
    this.table?.setColumnQa(active);
  }

  private toggleRowDelete(position: number): void {
    if (this.pendingRowDeletes.has(position)) this.pendingRowDeletes.delete(position);
    else this.pendingRowDeletes.add(position);
    this.syncPendingDeletes();
  }

  private toggleColumnDelete(column: number): void {
    if (this.pendingColumnDeletes.has(column)) this.pendingColumnDeletes.delete(column);
    else this.pendingColumnDeletes.add(column);
    this.syncPendingDeletes();
  }

  private clearPendingDeletes(): void {
    this.pendingRowDeletes.clear();
    this.pendingColumnDeletes.clear();
    this.syncPendingDeletes();
  }

  private syncPendingDeletes(): void {
    this.table?.setPendingDeletes(this.pendingRowDeletes, this.pendingColumnDeletes);
    const labels: string[] = [];
    const rows = this.pendingRowDeletes.size;
    const columns = this.pendingColumnDeletes.size;
    if (rows > 0) labels.push(`${rows.toLocaleString()} row${rows === 1 ? "" : "s"}`);
    if (columns > 0) labels.push(`${columns.toLocaleString()} column${columns === 1 ? "" : "s"}`);
    this.deleteBarText.textContent =
      labels.length === 0 ? "" : `${labels.join(" and ")} selected for deletion`;
    this.deleteBar.classList.toggle("hidden", labels.length === 0);
  }

  private async confirmDeletes(): Promise<void> {
    const positions = [...this.pendingRowDeletes];
    const columns = [...this.pendingColumnDeletes].sort((a, b) => b - a);
    if (positions.length === 0 && columns.length === 0) return;

    const labels: string[] = [];
    if (positions.length > 0) {
      labels.push(`${positions.length} row${positions.length === 1 ? "" : "s"}`);
    }
    if (columns.length > 0) {
      labels.push(`${columns.length} column${columns.length === 1 ? "" : "s"}`);
    }
    const confirmed = await openConfirm({
      title: `Delete ${labels.join(" and ")}?`,
      body:
        positions.length > 0
          ? "Rows are removed from the working set — counts and exports exclude them, and the deletion is undoable from the Recipe. Columns are removed as tracked transform steps."
          : "Columns are removed as tracked transform steps, undoable from the Recipe.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;
    this.clearPendingDeletes();

    if (positions.length > 0) {
      try {
        const message = await this.client.dropRows(positions);
        this.excludedRowCount += positions.length;
        this.applyDropResult(message);
      } catch (error) {
        this.showError(error);
      }
    }
    if (columns.length > 0) {
      this.applyTransform([
        ...this.transformOps,
        ...columns.map((column) => ({ kind: "drop" as const, column })),
      ]);
    }
  }

  private applyDropResult(message: ResultsMessage): void {
    this.updateCount(message.count, message.queryMs);
    this.applyFacets(message.facets, message.histograms);
    this.table?.setCount(message.count);
    this.table?.setFirstRows(
      message.firstRows,
      message.firstGroups,
      message.firstFlags,
      message.firstChanged,
    );
    this.updateStepsButton();
  }

  /** Removes outlier rows picked on the Outliers page; returns whether anything was removed. */
  private async removeRowsById(rows: number[]): Promise<boolean> {
    if (rows.length === 0) return false;
    const confirmed = await openConfirm({
      title: rows.length === 1 ? `Remove row ${(rows[0] ?? 0) + 1}?` : `Remove ${rows.length} rows?`,
      body: "The row is removed from the working set — counts and exports exclude it. This is recorded and undoable from the Recipe (Restore removed rows).",
      confirmLabel: rows.length === 1 ? "Remove row" : "Remove rows",
      danger: true,
    });
    if (!confirmed) return false;
    try {
      const message = await this.client.dropRowsById(rows);
      this.excludedRowCount += rows.length;
      this.applyDropResult(message);
      this.setAction(`Removed ${rows.length.toLocaleString()} row${rows.length === 1 ? "" : "s"}`);
      return true;
    } catch (error) {
      this.showError(error);
      return false;
    }
  }

  private async restoreExcludedRows(): Promise<void> {
    try {
      const message = await this.client.clearExcludedRows();
      this.excludedRowCount = 0;
      this.updateCount(message.count, message.queryMs);
      this.applyFacets(message.facets, message.histograms);
      this.table?.setCount(message.count);
      this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
      this.updateStepsButton();
    } catch (error) {
      this.showError(error);
    }
  }

  /**
   * A View chip shows one issue in isolation: clear every other filter and
   * special first so the result is exactly the rows the chip describes.
   */
  private viewSpecial(kind: SpecialKind): void {
    if (this.specials.has(kind)) {
      this.toggleSpecial(kind);
      return;
    }
    const activeSpecials = [...this.specials];
    const activeColumns = [...this.columnSpecials.entries()].map(
      ([column, kinds]) => [column, [...kinds]] as const,
    );
    this.shuffleActive = false;
    this.filters.clear();
    this.specials.clear();
    this.columnSpecials.clear();
    this.specials.add(kind);
    this.syncHealthChips();
    this.renderFilterChips();
    this.syncColumnQa();
    this.filterPanel?.rebuild();
    this.table?.setHighlights([]);
    if (kind === "duplicates") this.table?.setSort(-1, 1);
    this.queueSend(() =>
      this.runIsolatedSpecial(activeSpecials, activeColumns, () =>
        this.client.setSpecial(kind, true),
      ),
    );
  }

  private viewColumnSpecial(column: number, kind: ColumnQaKind): void {
    if (this.columnSpecials.get(column)?.has(kind) === true) {
      this.toggleColumnSpecial(column, kind);
      return;
    }
    const activeSpecials = [...this.specials];
    const activeColumns = [...this.columnSpecials.entries()].map(
      ([index, kinds]) => [index, [...kinds]] as const,
    );
    this.shuffleActive = false;
    this.filters.clear();
    this.specials.clear();
    this.columnSpecials.clear();
    this.columnSpecials.set(column, new Set([kind]));
    this.syncHealthChips();
    this.renderFilterChips();
    this.syncColumnQa();
    this.filterPanel?.rebuild();
    this.table?.setHighlights([]);
    this.queueSend(() =>
      this.runIsolatedSpecial(activeSpecials, activeColumns, () =>
        this.client.setSpecial(kind, true, column),
      ),
    );
  }

  private async runIsolatedSpecial(
    activeSpecials: readonly SpecialKind[],
    activeColumns: readonly (readonly [number, readonly ColumnQaKind[]])[],
    apply: () => Promise<ResultsMessage>,
  ): Promise<void> {
    try {
      await this.client.clearFilters();
      for (const active of activeSpecials) {
        await this.client.setSpecial(active, false);
      }
      for (const [column, kinds] of activeColumns) {
        for (const active of kinds) {
          await this.client.setSpecial(active, false, column);
        }
      }
      const result = await apply();
      this.updateCount(result.count, result.queryMs);
      this.applyFacets(result.facets, result.histograms);
      this.table?.setCount(result.count);
      this.table?.setFirstRows(
        result.firstRows,
        result.firstGroups,
        result.firstFlags,
        result.firstChanged,
      );
    } catch (error) {
      this.showError(error);
    }
  }

  private toggleSpecial(kind: SpecialKind): void {
    this.shuffleActive = false;
    const active = !this.specials.has(kind);
    if (active) this.specials.add(kind);
    else this.specials.delete(kind);
    this.syncHealthChips();

    // Grouping takes over ordering in the worker, so clear the sort indicator.
    if (kind === "duplicates" && active) this.table?.setSort(-1, 1);
    this.renderFilterChips();

    this.queueSend(() =>
      this.client
        .setSpecial(kind, active)
        .then((message) => {
          this.updateCount(message.count, message.queryMs);
          this.applyFacets(message.facets, message.histograms);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /**
   * The worker switches these two on itself (checkKeyDuplicates, checkPair);
   * record them here too, or Clear all sees no filter and does nothing.
   */
  private markWorkerSpecial(kind: "keyDuplicates" | "pairCheck"): void {
    this.shuffleActive = false;
    this.specials.add(kind);
    this.syncHealthChips();
    this.renderFilterChips();
  }

  private shuffleRows(): void {
    if (this.datasetName === "" || this.loading) return;
    this.queueSend(() =>
      this.client
        .shuffle()
        .then((message) => {
          this.table?.setSort(-1, 1);
          this.shuffleActive = false;
          this.table?.setCount(message.count);
          this.table?.setFirstRows(message.firstRows, undefined, message.firstFlags, message.firstChanged);
          this.table?.scrollToTop();
          this.updateCount(message.count, 0);
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /**
   * Keeps at most one query in flight; a newer interaction replaces the
   * pending one instead of queueing behind a slow index build or sort.
   */
  /** Latest wins: a send queued behind a newer one never runs. Use `sendInOrder` for changes that must all land. */
  private queueSend(send: () => Promise<void>): void {
    this.sends.latest(send);
  }

  /** Runs after everything queued before it and is never replaced; resolves once it has run. */
  private sendInOrder(send: () => Promise<void>): Promise<void> {
    return this.sends.inOrder(send);
  }

  /**
   * Chart actions apply ordinary, removable filters; only "show rows" navigates. `ordered`: never replaced by a later
   * send (a finding's "see the rows" right after an edit, when the table may queue its own update).
   */
  private applyChartFilters(
    filters: readonly { column: number; filter: ColumnFilter }[],
    label: string,
    showRows: boolean,
    ordered = false,
  ): void {
    if (filters.length === 0) return;
    for (const item of filters) this.filters.set(item.column, item.filter);
    this.renderFilterChips();
    this.table?.refreshFilters();
    this.table?.setHighlights(this.highlightRules());
    void (ordered ? this.sendInOrder.bind(this) : this.queueSend.bind(this))(() =>
      this.client
        .setFilters([...filters])
        .then((message) => {
          this.updateCount(message.count, message.queryMs);
          this.applyFacets(message.facets, message.histograms);
          this.chartsPanel?.refreshBoundViews();
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
            message.firstRows,
            message.firstGroups,
            message.firstFlags,
            message.firstChanged,
          );
        })
        .catch((error: unknown) => this.showError(error)),
    );
    if (showRows) {
      this.setView("table");
      this.table?.scrollToTop();
      const column = filters[0]?.column;
      if (column !== undefined) this.table?.flashColumn(column);
    }
    this.setAction(
      `${showRows ? "Showing rows for" : "Filtered table to"} ${label} (${filters.length} filter${filters.length === 1 ? "" : "s"})`,
    );
  }
  /** Shift+drag on a chart: range-filter each brushed column and say what was kept. */
  private filterToBrush(ranges: BrushRange[]): void {
    const parts: string[] = [];
    for (const range of ranges) {
      this.changeFilter(range.column, { kind: "range", min: range.min, max: range.max });
      const meta = this.metas[range.column];
      const fmt = (value: number): string =>
        meta?.type === "date" || meta?.type === "datetime"
          ? new Date(value).toISOString().slice(0, meta.type === "date" ? 10 : 16).replace("T", " ")
          : Number(value.toPrecision(6)).toLocaleString();
      parts.push(`${meta?.name ?? "column"} ${fmt(range.min)} to ${fmt(range.max)}`);
    }
    this.setAction(`Chart selection: ${parts.join(", ")}`);
  }

  /** Map rectangle brush: range-filter both coordinate columns to the area. */
  private filterToMapArea(selection: MapBrushSelection): void {
    const lat = this.metas[selection.latColumn]?.name ?? "latitude";
    const lon = this.metas[selection.lonColumn]?.name ?? "longitude";
    this.changeFilter(selection.lonColumn, {
      kind: "range",
      min: selection.lonMin,
      max: selection.lonMax,
    });
    this.changeFilter(selection.latColumn, {
      kind: "range",
      min: selection.latMin,
      max: selection.latMax,
    });
    this.setAction(
      `Map area: ${lon} ${selection.lonMin.toFixed(3)} to ${selection.lonMax.toFixed(3)}, ${lat} ${selection.latMin.toFixed(3)} to ${selection.latMax.toFixed(3)}`,
    );
  }

  private changeFilter(column: number, filter: ColumnFilter | null, preview = false): void {
    this.shuffleActive = false;
    if (filter === null) this.filters.delete(column);
    else this.filters.set(column, filter);
    this.renderFilterChips();
    this.table?.refreshFilters();

    this.table?.setHighlights(this.highlightRules());

    this.queueSend(() =>
      this.client
        .setFilter(column, filter, preview)
        .then((message) => {
          this.updateCount(message.count, message.queryMs);
          if (!preview) {
            this.applyFacets(message.facets, message.histograms);
            this.chartsPanel?.refreshBoundViews();
          }
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  private changeType(
    column: number,
    type: ColumnType,
    record = true,
  ): boolean | Promise<boolean> {
    if (record && this.castTargetFor(type) !== null) {
      return this.confirmCast(column, type);
    }
    this.setColumnType(column, type, record);
    return true;
  }

  private castTargetFor(type: ColumnType): CastTarget | null {
    switch (type) {
      case "integer":
      case "number":
      case "date":
      case "datetime":
      case "time":
      case "duration":
      case "boolean":
        return type;
      default:
        return null;
    }
  }

  /** Batch conversion queue shared by all filter/sidebar entry points. */
  private async openBatchTypes(): Promise<void> {
    if (this.metas.length === 0) return;
    const columns = this.metas.map((meta, index) => ({
      index,
      name: meta.name,
      type: meta.type,
      suggested:
        meta.typeDowngrade?.candidate ??
        (this.castTargetFor(meta.type) !== null ? null : null),
      locale: meta.numberLocale,
      order: meta.dateOrder,
      existing: this.cleanedColumns.get(index) ?? [],
    }));
    const result = await openBatchCastDialog({
      columns,
      preview: (updates) => this.client.previewClean(updates),
    }).catch(() => null);
    if (result === null || result.updates.length === 0) return;
    this.applyClean(result.updates);
    this.showToast(
      `Converted ${result.count} column${result.count === 1 ? "" : "s"}`,
      () => this.applyClean(result.previous),
    );
  }
  /** Confirms a value-rewriting type change before touching the dataset. */
  private async confirmCast(column: number, type: ColumnType): Promise<boolean> {
    const meta = this.metas[column];
    const target = this.castTargetFor(type);
    if (meta === undefined || target === null || meta.type === type) return false;
    const name = meta.name;
    const existing = this.cleanedColumns.get(column) ?? [];
    const initial: CastOptions = {
      target,
      policy: "coerce",
      locale: meta.numberLocale,
      dateOrder: meta.dateOrder,
    };
    const castOp = (options: CastOptions): CleanOp => ({
      kind: "cast",
      target: options.target,
      policy: options.policy,
      locale: options.locale,
      order: options.dateOrder,
    });
    const samples =
      target === "date" || target === "datetime"
        ? ((await this.client.getColumnSample(column).catch(() => null))?.values ?? [])
        : [];
    const result = await openCastDialog({
      name,
      fromType: meta.type,
      target,
      initial,
      samples,
      ...(isTemporalType(meta.type) ? { audit: () => this.client.getDateAudit(column) } : {}),
      preview: async (options) => {
        const preview = await this.client.previewClean([
          { column, ops: [...existing, castOp(options)] },
        ]);
        const counts = preview.columns[0];
        return {
          changed: counts?.changed ?? 0,
          total: counts?.total ?? 0,
          failed: counts?.failed ?? 0,
          examples: counts?.examples,
          nonEmpty: counts?.nonEmpty,
          digitLoss: counts?.digitLoss,
        };
      },
    }).catch(() => null);
    if (result === null) {
      this.table?.updateColumn(column, meta);
      return false;
    }
    if (result.kind === "reinterpret") {
      this.setColumnType(column, type);
      return true;
    }
    const op = castOp(result.options);
    this.applyClean([{ column, ops: [...existing, op] }]);
    const key = JSON.stringify(op);
    this.showToast(`Converted "${name}" to ${TYPE_LABELS[type]}`, () => {
      const current = this.cleanedColumns.get(column) ?? [];
      let index = -1;
      for (let i = current.length - 1; i >= 0; i--) {
        if (JSON.stringify(current[i]) === key) {
          index = i;
          break;
        }
      }
      if (index < 0) return;
      this.applyClean([{ column, ops: current.filter((_, i) => i !== index) }]);
    });
    return true;
  }

  private setColumnType(column: number, type: ColumnType, record = true): void {
    const hadFilter = this.filters.has(column);
    const name = this.metas[column]?.name ?? `Column ${column + 1}`;
    const previous = this.metas[column]?.type;
    // A Recipe step: runs in order, never replaced by a filter or sort typed straight after it.
    void this.sendInOrder(() =>
      this.client
        .setType(column, type)
        .then((message) => {
          this.metas[column] = message.meta;
          this.filters.delete(column);
          this.renderFilterChips();
          this.refreshCharts();
          if (hadFilter) {
            this.showWarning(
              `Type changed to ${TYPE_LABELS[type]} — the previous filter on “${name}” was cleared.`,
            );
          }
          if (record && previous !== undefined && previous !== type) {
            this.typeEdits.push({
              column,
              label: `${message.meta.name}: type → ${TYPE_LABELS[type]}`,
              detail: `type → ${TYPE_LABELS[previous]} → ${TYPE_LABELS[type]}`,
              previous,
            });
            this.updateStepsButton();
          }
          // Decimal display options target real-number columns; a stale
          // preference must not survive a change to integer (or text/date).
          if (type !== "number" && this.displayFormats.has(column)) {
            this.displayFormats.delete(column);
            this.table?.setFormats(this.displayFormats);
          }
          // Tell the user what happened — and when values cannot be
          // represented in the new type, say how many instead of pretending.
          if (previous !== undefined && previous !== type) {
            const nonParsing = message.nonParsing ?? 0;
            if (nonParsing > 0) {
              this.showWarning(
                `“${name}” is now ${TYPE_LABELS[type]} — ${nonParsing.toLocaleString()} value${
                  nonParsing === 1 ? "" : "s"
                } don't parse as ${TYPE_LABELS[type].toLowerCase()} and stay as text.`,
              );
            } else {
              this.showToast(
                `“${name}” is now ${TYPE_LABELS[type]} — display and stats updated.`,
              );
            }
          }
          this.overview?.updateColumn(column, message.meta);
          this.filterPanel?.updateMeta(column, message.meta);
          this.table?.updateColumn(column, message.meta);
          this.applyFacets(message.facets, message.histograms);
          this.updateCount(message.count, message.queryMs);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  private confirmFix(
    title: string,
    body: string,
    confirmLabel: string,
    run: () => void,
  ): void {
    void openConfirm({ title, body, confirmLabel }).then((confirmed) => {
      if (confirmed) run();
    });
  }

  private winsorizeColumn(column: number, percent: number, switchToTable = false): void {
    const meta = this.metas[column];
    const name = meta?.name ?? "?";
    const count = meta?.anomalyCounts.values ?? 0;
    this.confirmFix(
      `Clip “${name}” at ${percent}% / ${100 - percent}%?`,
      `${count.toLocaleString()} extreme value${count === 1 ? "" : "s"} outside the ${percent}% / ${
        100 - percent
      }% fences will move to the boundary. This is recorded in the Recipe and can be undone.`,
      "Clip values",
      () => {
        if (switchToTable) this.setView("table");
        this.applyTransform(
          [...this.transformOps, { kind: "winsorize", column, percent }],
          `Winsorised "${name}" at ${percent}% / ${100 - percent}%`,
        );
      },
    );
  }

  private flagAnomaliesColumn(column: number, switchToTable = false): void {
    const meta = this.metas[column];
    const name = meta?.name ?? "?";
    const count = meta?.anomalyCounts.values ?? 0;
    this.confirmFix(
      `Flag unusual values in “${name}”?`,
      `${count.toLocaleString()} value${count === 1 ? "" : "s"} outside the column fence will be marked in a new Yes/No column. This is recorded in the Recipe and can be undone.`,
      "Add flag column",
      () => {
        if (switchToTable) this.setView("table");
        this.applyTransform(
          [...this.transformOps, { kind: "flagAnomalies", column }],
          `Flagged unusual cells in "${name}" (new Yes/No column)`,
        );
      },
    );
  }

  private applySuggestion(column: number, suggestion: ColumnSuggestion): void {
    const name = this.metas[column]?.name ?? `Column ${column + 1}`;
    if (suggestion.kind === "mixedNumber") {
      void this.confirmDecimalRepair(column, name, suggestion);
      return;
    }
    if (suggestion.kind === "signSuffix") {
      void this.confirmSignSuffix(column, name, suggestion);
      return;
    }
    if (suggestion.kind === "numericDate") {
      void this.confirmNumericDate(column, name, suggestion);
      return;
    }
    // The same window as Change type → Date: the suggested format, every other one, your own, and a preview.
    if (suggestion.kind === "date") {
      void this.changeType(column, "date");
      return;
    }
    this.confirmFix(
      `Apply this fix to “${name}”?`,
      `${suggestionLabel(suggestion)}. The change is recorded in the Recipe and can be undone.`,
      "Apply fix",
      () => this.applySuggestionNow(column, suggestion),
    );
  }

  /**
   * Reading comma-decimals is the user's decision (owner decision 2026-11-13), so
   * the dialog states the exact number of values it will rewrite, counted over
   * the whole column rather than the sample behind the chip, and what happens to
   * them if the user declines.
   */
  private async confirmDecimalRepair(
    column: number,
    name: string,
    suggestion: Extract<ColumnSuggestion, { kind: "mixedNumber" }>,
  ): Promise<void> {
    const existing = this.cleanedColumns.get(column) ?? [];
    const preview = await this.client
      .previewClean([{ column, ops: [...existing, { kind: "repairDecimal", locale: suggestion.locale }] }])
      .catch(() => null);
    const changed = preview?.columns[0]?.changed;
    const count = changed === undefined ? "Some" : changed.toLocaleString();
    const other = suggestion.locale === "dot" ? "a decimal comma (55348,13)" : "a decimal point (55348.13)";
    const reading = suggestion.locale === "dot" ? "55348.13" : "55348,13";
    this.confirmFix(
      `Read decimal commas in “${name}”?`,
      `${count} value${changed === 1 ? " is" : "s are"} written with ${other}, unlike the rest of this column. ` +
        `Until you decide they are left out of totals and charts. Apply to read every one of them as a decimal (→ ${reading}); ` +
        "Cancel to leave them as they are. The change is recorded in the Recipe and can be undone.",
      changed === undefined ? "Apply fix" : `Read ${count} as decimals`,
      () => this.applySuggestionNow(column, suggestion),
    );
  }

  /** Numbers that look like dates are converted only after the dialog shows the count and one example. */
  private async confirmNumericDate(
    column: number,
    name: string,
    suggestion: Extract<ColumnSuggestion, { kind: "numericDate" }>,
  ): Promise<void> {
    const existing = this.cleanedColumns.get(column) ?? [];
    const preview = await this.client
      .previewClean([{ column, ops: [...existing, { kind: "numberToDate", format: suggestion.format }] }])
      .catch(() => null);
    const changed = preview?.columns[0]?.changed;
    const count = changed === undefined ? "Some" : changed.toLocaleString();
    this.confirmFix(
      `Read “${name}” as dates?`,
      `${count} value${changed === 1 ? "" : "s"} would change. ${suggestionLabel(suggestion)}: ${suggestion.example} becomes ${suggestion.result}. ` +
        "Check that this matches what the column means before applying; values outside the date range stay as they are. The change is recorded in the Recipe and can be undone.",
      changed === undefined ? "Apply fix" : `Convert ${count} to dates`,
      () => this.applySuggestionNow(column, suggestion),
    );
  }

  /**
   * Which accounting suffix is money out depends on whose books the file comes
   * from, so the user picks; the dialog states the exact count over the column
   * and what each suffix will become.
   */
  private async confirmSignSuffix(
    column: number,
    name: string,
    suggestion: Extract<ColumnSuggestion, { kind: "signSuffix" }>,
  ): Promise<void> {
    const existing = this.cleanedColumns.get(column) ?? [];
    const preview = await this.client
      .previewClean([{ column, ops: [...existing, { kind: "signSuffix", negative: suggestion.negative }] }])
      .catch(() => null);
    const changed = preview?.columns[0]?.changed;
    const count = changed === undefined ? "Some" : changed.toLocaleString();
    const positive = suggestion.negative === "DR" ? "CR" : "DR";
    this.confirmFix(
      `Read ${suggestion.negative} amounts as negative in “${name}”?`,
      `${count} amount${changed === 1 ? " ends" : "s end"} in DR or CR. Until you decide they are left out of totals and charts. ` +
        `Apply to read ${suggestion.negative} as negative (19215.35 ${suggestion.negative} → -19215.35) and ${positive} as positive ` +
        `(19215.35 ${positive} → 19215.35). If ${suggestion.negative} is money in for these books, cancel and pick the other reading. ` +
        "The change is recorded in the Recipe and can be undone.",
      `Read ${suggestion.negative} as negative`,
      () => this.applySuggestionNow(column, suggestion),
    );
  }

  private applySuggestionNow(column: number, suggestion: ColumnSuggestion): void {
    const meta = this.metas[column];
    switch (suggestion.kind) {
      case "sentinel": {
        const extra = [...new Set([...(meta?.nullPolicy.extra ?? []), suggestion.value])];
        const name = meta?.name ?? `Column ${column + 1}`;
        this.applyNullPolicy(column, extra, meta?.nullPolicy.keep ?? [], {
          label: `${name}: treat “${suggestion.value}” as missing`,
        });
        break;
      }
      case "boolean": {
        const ops: CleanOp[] = [];
        for (const value of suggestion.truthy) {
          ops.push({ kind: "replace", find: value, replacement: "true", ignoreCase: false });
        }
        for (const value of suggestion.falsy) {
          ops.push({ kind: "replace", find: value, replacement: "false", ignoreCase: false });
        }
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([{ column, ops: [...existing, ...ops] }]);
        break;
      }
      case "number": {
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([
          { column, ops: [...existing, { kind: "toNumber", locale: suggestion.locale }] },
        ]);
        break;
      }
      case "date": {
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([
          { column, ops: [...existing, { kind: "toDate", order: meta?.dateOrder ?? "dmy" }] },
        ]);
        break;
      }
      case "numericDate": {
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([{ column, ops: [...existing, { kind: "numberToDate", format: suggestion.format }] }]);
        break;
      }
      case "time":
      case "duration": {
        // The ambiguous value text stays as-is; the column type decides how
        // ranges, sorting, histograms and exports read it.
        this.changeType(column, suggestion.kind);
        break;
      }
      case "signSuffix": {
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([
          { column, ops: [...existing, { kind: "signSuffix", negative: suggestion.negative }] },
        ]);
        break;
      }
      case "mixedNumber": {
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([
          { column, ops: [...existing, { kind: "repairDecimal", locale: suggestion.locale }] },
        ]);
        break;
      }
      case "typeConflict": {
        this.changeType(column, "string");
        break;
      }
      case "formula": {
        const existing = this.cleanedColumns.get(column) ?? [];
        this.applyClean([
          { column, ops: [...existing, { kind: "escapeFormulas" }] },
        ]);
        break;
      }
    }
  }

  private changeNumberLocale(column: number, locale: NumberLocale): void {
    void this.sendInOrder(() =>
      this.client
        .setNumberLocale(column, locale)
        .then((message) => {
          this.metas[column] = message.meta;
          this.filters.delete(column);
          this.renderFilterChips();
          this.refreshCharts();
          this.overview?.updateColumn(column, message.meta);
          this.filterPanel?.updateMeta(column, message.meta);
          this.table?.updateColumn(column, message.meta);
          this.applyFacets(message.facets, message.histograms);
          this.updateCount(message.count, message.queryMs);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  private changeSort(column: number, dir: 1 | -1 | 0): void {
    this.shuffleActive = false;
    const sortColumn = dir === 0 ? -1 : column;
    const sortDir: 1 | -1 = dir === 0 ? 1 : dir;
    this.queueSend(() =>
      this.client
        .sort(sortColumn, sortDir, false)
        .then((message) => {
          this.table?.setSort(message.column, message.dir);
          this.updateCount(message.count, 0);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /** Reverses the Table's current order (file order or the sort); a shuffle ends. */
  private reverseTable(on: boolean): void {
    const { column, dir } = this.tableOrder;
    this.queueSend(() =>
      this.client
        .sort(column, dir, on)
        .then((message) => {
          this.table?.setSort(message.column, message.dir);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(message.firstRows, message.firstGroups, message.firstFlags, message.firstChanged);
          this.table?.scrollToTop();
          this.updateCount(message.count, 0);
          this.setAction(on ? "Reversed the order: the last row comes first" : "Order no longer reversed");
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /**
   * The New column window, inserting at `at` (default: at the end). The column is one
   * Recipe step, computed once from its formula.
   */
  private async openNewColumn(at = this.metas.length, formula?: string, name?: string): Promise<void> {
    if (this.datasetName === "") return;
    const result = await openNewColumn({
      columns: this.metas.map((meta) => ({ name: meta.name, type: meta.type })),
      at,
      preview: (text) => this.client.previewFormula(text),
      sampleRows: async () => {
        const rows = await this.client.getRows(0, 6);
        return { columns: this.metas.map((m) => m.name), rows: rows.rows };
      },
      suggest: async (examples) => (await this.client.suggestFormulas(examples)).formulas,
      formula,
      name,
    });
    if (result === null) return;
    this.setView("table");
    this.pendingFlashName = result.name;
    this.applyTransform(
      [...this.transformOps, { kind: "derive", name: result.name, at: result.at, formula: result.formula }],
      `Added column "${result.name}" = ${result.formula}`,
    );
  }

  /**
   * A cell edited in place: confirmed (unless the person turned that off for the
   * session), then recorded as a setCells clean step on the file row, so it stays with
   * its row through sorting and filtering and is undone from the Recipe.
   */
  private async editCell(edit: { position: number; column: number; from: string; to: string; anchor: DOMRect }): Promise<void> {
    const meta = this.metas[edit.column];
    if (meta === undefined) return;
    const ids = await this.client.getRowIds(edit.position, edit.position + 1).catch(() => null);
    const row = ids?.ids[0];
    if (row === undefined) return;
    if (this.askEditConfirm) {
      const answer = await confirmCellEdit({
        column: meta.name,
        row: edit.position + 1,
        fileRow: row + 1,
        from: edit.from,
        to: edit.to,
        warning: cellTypeWarning(meta.type, meta.name, edit.to),
        anchor: edit.anchor,
      });
      if (!answer.ok) {
        this.setAction("Edit cancelled");
        return;
      }
      if (answer.dontAsk) this.askEditConfirm = false;
    }
    const before = this.cleanedColumns.get(edit.column) ?? [];
    const last = before[before.length - 1];
    // Edits in a row on one column are one step; each keeps the cell's value before the first edit.
    const next: CleanOp[] =
      last?.kind === "setCells"
        ? [
            ...before.slice(0, -1),
            {
              kind: "setCells",
              edits: [
                ...last.edits.filter((e) => e.row !== row),
                { row, from: last.edits.find((e) => e.row === row)?.from ?? edit.from, to: edit.to },
              ],
            },
          ]
        : [...before, { kind: "setCells", edits: [{ row, from: edit.from, to: edit.to }] }];
    this.pendingEditRestore = { row, column: edit.column };
    this.applyClean([{ column: edit.column, ops: next }]);
  }

  private setHiddenColumns(columns: Set<number>): void {
    this.hiddenColumns = columns;
    this.table?.setHidden(columns);
    this.tableNav?.setHiddenCount(columns.size);
    this.setAction(columns.size === 0 ? "Every column is shown" : `${columns.size} column${columns.size === 1 ? "" : "s"} hidden (still in filters, charts and exports)`);
  }

  /**
   * Cells pasted at the cursor (from a spreadsheet): one confirm for the block, then a
   * setCells step per column on the rows' file numbers.
   */
  private async pasteCells(paste: { position: number; columns: number[]; rows: string[][] }): Promise<void> {
    const rows = paste.rows.slice(0, Math.max(0, this.resultCount - paste.position));
    const cells = rows.reduce((n, r) => n + Math.min(r.length, paste.columns.length), 0);
    if (cells === 0) return;
    if (cells > 5000) { this.setAction("Paste up to 5,000 cells at a time"); return; }
    const ok = await openConfirm({
      title: `Change ${cells.toLocaleString()} cell${cells === 1 ? "" : "s"}?`,
      body: `Pasting ${rows.length.toLocaleString()} row${rows.length === 1 ? "" : "s"} × ${Math.min(paste.columns.length, Math.max(...rows.map((r) => r.length)))} column${paste.columns.length === 1 ? "" : "s"} from row ${(paste.position + 1).toLocaleString()}. Each column's edits are one Recipe step, undone from the Recipe.`,
      confirmLabel: "Paste",
    });
    if (!ok) return;
    const ids = await this.client.getRowIds(paste.position, paste.position + rows.length).catch(() => null);
    if (ids === null) return;
    const current = await this.client.getRows(paste.position, paste.position + rows.length).catch(() => null);
    const updates: CleanUpdate[] = [];
    paste.columns.forEach((column, k) => {
      const edits = rows.flatMap((r, i) => (k < r.length && ids.ids[i] !== undefined ? [{ row: ids.ids[i]!, from: current?.rows[i]?.[column] ?? "", to: r[k]! }] : []));
      if (edits.length === 0) return;
      const before = this.cleanedColumns.get(column) ?? [];
      const last = before[before.length - 1];
      const merged = last?.kind === "setCells"
        ? [...last.edits.filter((e) => !edits.some((x) => x.row === e.row)), ...edits.map((x) => ({ ...x, from: last.edits.find((e) => e.row === x.row)?.from ?? x.from }))]
        : edits;
      updates.push({ column, ops: last?.kind === "setCells" ? [...before.slice(0, -1), { kind: "setCells", edits: merged }] : [...before, { kind: "setCells", edits: merged }] });
    });
    this.applyClean(updates);
  }

  /** Keeps only the first or last N rows of the current order (null for all rows). */
  private setRowLimit(limit: RowLimit | null): void {
    const { column, dir } = this.tableOrder;
    this.queueSend(() =>
      this.client
        .sort(column, dir, undefined, limit)
        .then((message) => {
          this.table?.setSort(message.column, message.dir);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(message.firstRows, message.firstGroups, message.firstFlags, message.firstChanged);
          this.table?.scrollToTop();
          this.updateCount(message.count, 0);
          // Cards read the rows the worker keeps, so they follow the new row set.
          this.chartsPanel?.refresh();
          this.chartsPanel?.refreshBoundViews();
          this.setAction(limit === null ? "Showing all rows again" : `Showing the ${limit.from === "head" ? "first" : "last"} ${limit.n.toLocaleString()} rows; Copy, Chart and Export use the same rows`);
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /** Reads the worker's order for the Table's status bar and the first / last N chip. */
  private refreshTableOrder(): void {
    void this.client
      .getOrder()
      .then((order) => {
        const before = JSON.stringify(this.rowLimit);
        this.rowLimit = order.rowLimit;
        if (JSON.stringify(order.rowLimit) !== before) this.renderFilterChips();
        this.tableOrder = { column: order.column, dir: order.dir, reversed: order.reversed };
        this.table?.setOrderState(order.reversed, order.column < 0 && !order.reversed && !order.shuffled);
        this.tableNav?.setRowLimit(order.rowLimit);
        this.tableNav?.setOrder({
          column: order.column >= 0 ? this.metas[order.column]?.name ?? null : null,
          dir: order.dir,
          reversed: order.reversed,
          shuffled: order.shuffled,
          emptyAtEnd: order.emptyAtEnd,
        });
      })
      .catch(() => undefined);
  }

  /** Go to (Ctrl+G): resolves to an error to show in the box, or null when done. */
  private async goToInTable(target: Exclude<GoTo, { kind: "error" }>): Promise<string | null> {
    if (target.kind === "row") {
      this.table?.scrollToRow(target.position);
      return null;
    }
    if (target.kind === "column") {
      this.table?.flashColumn(target.index);
      this.setAction(`Went to column ${this.metas[target.index]?.name ?? ""}`);
      return null;
    }
    const found = await this.client.findRow(target.row).catch(() => null);
    if (found === null) return "Could not look that row up.";
    if (!found.exists) return `There is no file row ${(target.row + 1).toLocaleString()}: the data has ${this.rowCount.toLocaleString()} rows.`;
    if (found.position < 0) return `File row ${(target.row + 1).toLocaleString()} is hidden by the current filters.`;
    this.table?.scrollToRow(found.position);
    if (!this.showFileRow) this.setAction(`File row ${(target.row + 1).toLocaleString()} is row ${(found.position + 1).toLocaleString()} in this order`);
    return null;
  }

  private clearFilters(): void {
    if (this.rowLimit !== null) this.setRowLimit(null);
    if (
      this.filters.size === 0 &&
      this.specials.size === 0 &&
      this.columnSpecials.size === 0 &&
      !this.shuffleActive
    ) {
      return;
    }
    const activeSpecials = [...this.specials];
    const activeColumnSpecials = [...this.columnSpecials.entries()].map(([column, kinds]) => [
      column,
      [...kinds],
    ] as const);
    this.shuffleActive = false;

    this.filters.clear();
    this.specials.clear();
    this.castFailureCounts.clear();
    this.columnSpecials.clear();
    this.syncColumnQa();
    this.syncHealthChips();
    this.renderFilterChips();
    this.filterPanel?.rebuild();
    this.table?.setHighlights([]);

    this.queueSend(async () => {
      for (const kind of activeSpecials) await this.client.setSpecial(kind, false);
      for (const [column, kinds] of activeColumnSpecials) {
        for (const kind of kinds) await this.client.setSpecial(kind, false, column);
      }
      const message = await this.client.clearFilters();
      this.updateCount(message.count, message.queryMs);
      this.applyFacets(message.facets, message.histograms);
      this.table?.setCount(message.count);
      this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
    });
  }

  private openStats(): void {
    if (this.datasetName === "" || this.loading) return;
    const modal = openStatsModal(this.datasetName);
    void this.client
      .getStats()
      .then((message) => modal.fill(message))
      .catch((error: unknown) => this.showError(error));
  }

  private highlightRules(): HighlightRule[] {
    const rules: HighlightRule[] = [];
    for (const [column, filter] of this.filters) {
      if (
        filter.kind === "text" &&
        filter.query.trim() !== "" &&
        (filter.mode === "contains" || filter.mode === "exact")
      ) {
        rules.push({ column, query: filter.query, mode: filter.mode });
      }
    }
    return rules;
  }

  private async copyResults(): Promise<void> {
    if (this.datasetName === "" || this.loading) return;
    try {
      const { total } = await this.client.startExport();
      if (total === 0) return;

      const take = Math.min(total, CLIPBOARD_ROW_LIMIT);
      const parts: string[] = [];
      for (let start = 0; start < take; start += EXPORT_CHUNK_ROWS) {
        const chunk = await this.client.getCsv(start, Math.min(start + EXPORT_CHUNK_ROWS, take), {
          nullAsBlank: this.exportNullAsBlank,
        });
        parts.push(chunk.text);
      }

      const copied = await copyText(parts.join(""));
      if (!copied) {
        this.setAction("Clipboard blocked — use Export CSV");
      } else if (take < total) {
        this.setAction(`Copied first ${take.toLocaleString()} of ${total.toLocaleString()} rows`);
      } else {
        this.setAction(`Copied ${total.toLocaleString()} rows`);
      }
    } catch (error) {
      this.showError(error);
    }
  }

  private openExportDialog(): void {
    if (this.datasetName === "" || this.loading) return;
    openExportPanel(
      this.defaultExportName(),
      {
        nullAsBlank: this.exportNullAsBlank,
        escapeFormulas: this.exportEscapeFormulas,
        scope: "all",
        limit: this.exportLimit,
        format: this.exportFormat,
        compression: this.exportCompression,
        datePrefix: this.exportDatePrefix,
      },
      {
        allRows: Math.max(0, this.rowCount - this.excludedRowCount),
        filteredRows: this.resultCount,
        filtersActive: this.filtersActive(),
      },
      {
        onSave: (fileName, settings) => {
          this.exportNullAsBlank = settings.nullAsBlank;
          this.exportEscapeFormulas = settings.escapeFormulas;
          this.exportLimit = settings.limit;
          this.exportFormat = settings.format ?? "csv";
          this.exportCompression = settings.compression ?? "none";
          this.exportDatePrefix = settings.datePrefix ?? true;
          void this.runExport(
            fileName,
            settings.nullAsBlank,
            settings.escapeFormulas,
            settings.scope,
            settings.limit,
            this.exportFormat,
            this.exportCompression,
            settings.sensitiveMode ?? "include",
          );
        },
        onClose: () => undefined,
      },
      this.exportSensitiveColumns().map((card) => card.name),
    );
  }

  /**
   * Possibly-sensitive columns worth a heads-up at export: likely or possible
   * (High or Medium) and not dismissed, or any column the user marked sensitive.
   * Weak signals are ignored so the notice stays rare.
   */
  private exportSensitiveColumns(): SensitiveCard[] {
    return this.sensitiveCards().filter(
      (card) =>
        card.dismissed !== true && (card.confirmed === true || card.confidence !== "low"),
    );
  }

  private filtersActive(): boolean {
    return (
      this.filters.size > 0 ||
      this.specials.size > 0 ||
      this.columnSpecials.size > 0 ||
      this.shuffleActive
    );
  }

  private defaultExportName(): string {
    const hasCleans = this.cleanedColumns.size > 0 || this.transformOps.length > 0;
    const hasFilters = this.filters.size > 0 || this.specials.size > 0 || this.shuffleActive;
    const suffix = hasCleans ? "-cleaned" : hasFilters ? "-filtered" : "";
    return `${exportFileName(this.datasetName)}${suffix}`;
  }

  private async runExport(
    fileName: string,
    nullAsBlank: boolean,
    escapeFormulas: boolean,
    scope: ExportScope,
    limit: number | null,
    format: ExportFormat = "csv",
    compression: ExportCompression = "none",
    sensitiveMode: "include" | "mask" | "exclude" = "include",
  ): Promise<void> {
    if (this.datasetName === "" || this.loading) return;
    const columnHandling =
      sensitiveMode === "include"
        ? []
        : this.exportSensitiveColumns().map((card) => ({ column: card.column, mode: sensitiveMode }));
    try {
      const info = formatInfo(format);
      if (format === "xlsx") {
        const estimate = scope === "all" ? Math.max(0, this.rowCount - this.excludedRowCount) : this.resultCount;
        const rows = limit === null ? estimate : Math.min(estimate, limit);
        const warning = xlsxSizeWarning(rows, Math.max(1, this.metas.length - columnHandling.filter((entry) => entry.mode === "exclude").length));
        if (warning !== null && !window.confirm(warning)) return;
      }
      const csvFamily = format === "csv" || format === "csv-semicolon" || format === "tsv";
      const compressionExt = EXPORT_COMPRESSIONS.find((entry) => entry.value === compression)?.ext ?? "";
      const pickerType: { description: string; accept: Record<string, string[]> } =
        compression === "none" || format === "xlsx"
          ? { description: `${info.label} file`, accept: { [info.mime]: [info.ext] } }
          : compression === "gzip"
            ? { description: "Gzip archive", accept: { "application/gzip": [compressionExt] } }
            : { description: "Zip archive", accept: { "application/zip": [compressionExt] } };
      // Ask for the destination up front, while the click is still a user
      // gesture; the chunks are streamed into the chosen file afterwards.
      let handle: FileHandleLike | null = null;
      const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
      if (typeof picker === "function") {
        try {
          handle = await picker.call(window, {
            suggestedName: fileName,
            types: [pickerType],
          });
        } catch (error) {
          if ((error as { name?: string }).name === "AbortError") return;
          handle = null;
        }
      }

      const { total } = await this.client.startExport(scope);
      if (total === 0) {
        this.setAction("Nothing to export");
        return;
      }
      const take = limit === null ? total : Math.min(total, Math.max(1, Math.floor(limit)));

      const exportOptions = {
        nullAsBlank,
        escapeFormulas: csvFamily && escapeFormulas,
        ...(columnHandling.length > 0 ? { columnHandling } : {}),
      };
      let blob: Blob;
      let workbookNote = "";
      if (format === "xlsx") {
        // Typed cells come straight from the column data, so the workbook is built whole in the worker.
        this.actionEl.textContent = `Building ${info.label}…`;
        const built = await this.client.getXlsx(0, take, this.datasetName, exportOptions);
        blob = new Blob([built.bytes], { type: info.mime });
        if (built.sheets > 1) workbookNote = ` across ${built.sheets} sheets (Excel holds ${XLSX_ROWS_PER_SHEET.toLocaleString()} rows per sheet)`;
        if (built.truncated > 0) workbookNote += `; ${built.truncated.toLocaleString()} cells were cut to Excel's 32,767-character limit`;
      } else {
        const parts: string[] = [];
        for (let start = 0; start < take; start += EXPORT_CHUNK_ROWS) {
          this.actionEl.textContent = `Exporting… ${Math.round((start / take) * 100)}%`;
          const end = Math.min(start + EXPORT_CHUNK_ROWS, take);
          parts.push((await this.client.getCsv(start, end, exportOptions)).text);
        }
        this.actionEl.textContent = `Encoding ${info.label}…`;
        ({ blob } = await encodeExport(parts.join(""), format as TextExportFormat, compression, fileName));
      }

      if (handle !== null) {
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      }
      const subset = take < total ? ` (first ${take.toLocaleString()} of ${total.toLocaleString()})` : "";
      this.setAction(`Exported ${take.toLocaleString()} rows${subset} to ${fileName}${workbookNote}`);
    } catch (error) {
      this.showError(error);
    }
  }

  private setAction(text: string): void {
    this.actionEl.textContent = text;
    window.setTimeout(() => {
      if (this.actionEl.textContent === text) this.actionEl.textContent = "";
    }, 4000);
  }

  /** After an edit, surface the damage: auto-highlight on the first change. */
  private noteChangedCells(total: number): void {
    this.changesTotal = total;
    if (total > 0 && !this.showChanges) this.showChanges = true;
    this.syncChangesButton();
  }

  private syncChangesButton(): void {
    const has = this.changesTotal > 0;
    this.changesButton.classList.toggle("hidden", !has);
    if (!has) this.showChanges = false;
    this.changesButton.textContent = this.showChanges ? "Hide changes" : "Show changes";
    this.changesButton.setAttribute("aria-pressed", this.showChanges ? "true" : "false");
    this.changesButton.title = has
      ? `${this.changesTotal.toLocaleString()} cells changed since load — highlight them`
      : "Highlight cells whose value changed since load";
    this.table?.setShowChanges(this.showChanges);
  }

  private setView(view: ViewId): void {
    this.syncPivotFilters(view);
    const from = this.view;
    this.view = view;
    // From Clean to the Table (Show rows): offer the way back until the analyst goes elsewhere.
    if (view !== "table") this.returnTo = null;
    else if (from === "clean") this.returnTo = from;
    this.returnBar.classList.toggle("hidden", this.returnTo === null);
    if (view === "table" || view === "chart" || view === "views") this.ensureFilters();
    if (view === "table") this.ensureTable();
    if (view === "chart") {
      const existing = this.chartsPanel !== null;
      this.ensureCharts();
      // First open: the panel was just built and already fetched everything,
      // a second full refresh here caused a visible re-render storm.
      if (existing) this.chartsPanel?.repaint();
    }
    if (view === "views") this.ensureViews();
    if (view === "outliers") this.ensureOutliers();
    if (view === "relationships") this.ensureRelationships();
    if (view === "clusters") this.ensureClusters();
    if (view === "timeseries") this.ensureTimeSeries();
    else this.timeSeries?.hide();
    if (view === "map") this.ensureMap();
    else this.mapPage?.hide();
    if (view === "clean") this.ensureClean();
    if (view !== "overview") this.lastLens = view;
    const chart = view === "chart";
    this.chartActive = chart;
    this.workspace.classList.toggle("chart-mode", chart);
    this.workspace.classList.toggle("overview-mode", view === "overview");
    this.overviewHost.classList.toggle("hidden", view !== "overview");
    this.cleanHost.classList.toggle("hidden", view !== "clean");
    this.tableHost.classList.toggle("hidden", view !== "table");
    this.chartHost.classList.toggle("hidden", view !== "chart");
    this.viewsHost.classList.toggle("hidden", view !== "views");
    this.outliersHost.classList.toggle("hidden", view !== "outliers");
    this.relationshipsHost.classList.toggle("hidden", view !== "relationships");
    this.clustersHost.classList.toggle("hidden", view !== "clusters");
    this.timeSeriesHost.classList.toggle("hidden", view !== "timeseries");
    if (view === "timeseries") this.timeSeries?.shown();
    this.mapHost.classList.toggle("hidden", view !== "map");
    if (view === "map") this.mapPage?.shown();
    this.healthHost.classList.toggle("hidden", view === "overview" || this.healthChipCount === 0);
    this.moreButton.classList.toggle("hidden", view === "overview");
    this.statsButton.classList.toggle("hidden", view !== "table");
    this.reshapeBar.show(view === "table");
    this.addFilterButton.classList.toggle("hidden", view === "overview");
    this.syncTabs();
    this.syncColumnTiles();
    this.hints?.refresh();
  }

  /** Runs one parsed command-bar line. */
  private runCommand(command: ParsedCommand): void {
    switch (command.kind) {
      case "clean":
        this.applyQuickClean(command.column, command.op);
        break;
      case "cleanAll": {
        // "upper all" style: append the same clean op to every column.
        const updates = this.metas.map((_, column) => ({
          column,
          ops: [...(this.cleanedColumns.get(column) ?? []), command.op],
        }));
        this.applyClean(updates);
        break;
      }
      case "headerCase": {
        const headers = normalizeHeaders(
          this.metas.map((meta) => meta.name),
          { ...DEFAULT_HEADER_OPTIONS, caseStyle: command.style },
        );
        this.applyHeaderRename(headers);
        break;
      }
      case "transform":
        this.applyTransform([...this.transformOps, ...command.ops], command.label);
        break;
      case "dedupe":
        this.dropDuplicates(command.keep);
        break;
      case "quality":
        this.openScoreDetails();
        break;
      case "qualityReport":
        // Sensitive values stay masked from the command bar; the Overview's Excel button has the raw-values switch.
        void this.downloadQualityWorkbook(false).catch(() => undefined);
        break;
      case "keyDuplicates": {
        this.setView("table");
        const label = command.label;
        this.queueSend(() =>
          this.client
            .checkKeyDuplicates(command.columns, command.blanksMatch === true)
            .then((message) => {
              this.markWorkerSpecial("keyDuplicates");
              const tail =
                message.duplicateRows === 0
                  ? command.blanksMatch === true
                    ? "no duplicate rows"
                    : `no duplicate rows (${message.counted.toLocaleString()} rows with a complete key)`
                  : `${message.duplicateRows.toLocaleString()} duplicate row${
                      message.duplicateRows === 1 ? "" : "s"
                    } in ${message.duplicateGroups.toLocaleString()} group${
                      message.duplicateGroups === 1 ? "" : "s"
                    }`;
              this.setAction(`${label}: ${tail}`);
              this.showToast(`${label} — ${tail}.`, () => this.toggleSpecial("keyDuplicates"));
              this.dqUserChecks = [
                ...this.dqUserChecks.filter((check) => check.id !== "uniqueness.key"),
                {
                  id: "uniqueness.key",
                  dimension: "uniqueness",
                  label,
                  detail: `${message.counted.toLocaleString()} rows with a complete key`,
                  pass: Math.max(0, message.counted - message.duplicateRows),
                  fail: message.duplicateRows,
                  na: Math.max(0, this.rowCount - message.counted),
                  column: null,
                  filter: "keyDuplicates",
                  fixLabel: "Show duplicates",
                },
              ];
              this.refreshScore();
              this.updateCount(message.count, message.queryMs);
              this.applyFacets(message.facets, message.histograms);
              this.table?.setCount(message.count);
              this.table?.setFirstRows(
                message.firstRows,
                message.firstGroups,
                message.firstFlags,
                message.firstChanged,
              );
            })
            .catch((error: unknown) => this.showError(error)),
        );
        break;
      }
      case "prepareTimeSeries": {
        const updates: { column: number; ops: CleanOp[] }[] = [];
        const existing = (column: number): CleanOp[] =>
          (this.cleanedColumns.get(column) ?? []).slice();
        const dateMeta = this.metas[command.dateColumn];
        if (
          dateMeta !== undefined &&
          dateMeta.type !== "date" &&
          dateMeta.type !== "datetime"
        ) {
          updates.push({
            column: command.dateColumn,
            ops: [...existing(command.dateColumn), { kind: "toDate", order: command.dateOrder }],
          });
        }
        const valueMeta = this.metas[command.valueColumn];
        if (
          valueMeta !== undefined &&
          valueMeta.type !== "integer" &&
          valueMeta.type !== "number"
        ) {
          updates.push({
            column: command.valueColumn,
            ops: [...existing(command.valueColumn), { kind: "toNumber", locale: command.valueLocale }],
          });
        }
        if (updates.length === 0) {
          this.setAction("Time series ready — the date and measure are already converted.");
          break;
        }
        this.applyClean(updates);
        this.setAction(
          `${command.label} — check the sentinel chips, sort by the date, filter the period, then “Chart this”`,
        );
        break;
      }
      case "filter":
        this.setView("table");
        this.changeFilter(command.column, command.filter);
        break;
      case "clearFilters":
        this.clearFilters();
        break;
      case "sort":
        this.setView("table");
        this.changeSort(command.column, command.dir);
        break;
      case "type":
        this.changeType(command.column, command.type);
        break;
      case "rename": {
        const headers = this.metas.map((meta) => meta.name);
        headers[command.column] = command.name;
        this.applyHeaderRename(headers);
        break;
      }
      case "merge":
        this.setView("table");
        this.openMerge(command.column);
        break;
      case "chart":
        this.ensureCharts();
        this.setView("chart");
        if (command.column !== undefined && command.column >= 0) {
          const meta = this.metas[command.column];
          if (meta !== undefined) {
            this.chartsPanel?.addChart({
              kind: chartKindFor(meta.type) ?? "histogram",
              column: command.column,
            });
          }
        }
        break;
      case "openView":
        this.setView(command.view);
        break;
      case "shuffle":
        this.shuffleRows();
        break;
      case "copy":
        void this.copyResults();
        break;
      case "tiles":
        this.toggleColumnTiles();
        break;
      case "stats":
        this.openStats();
        break;
      case "recipe":
        this.openSteps();
        break;
      case "help":
        openHelpDrawer();
        break;
      case "goto": {
        this.setView("table");
        const target = parseGoTo(command.target, this.resultCount, this.metas.map((meta) => meta.name));
        if (target.kind === "error") this.setAction(target.message);
        else void this.goToInTable(target).then((problem) => { if (problem !== null) this.setAction(problem); });
        break;
      }
      case "reverse":
        this.setView("table");
        this.reverseTable(!this.tableOrder.reversed);
        break;
      case "rowLimit":
        this.setView("table");
        this.setRowLimit(command.limit);
        break;
      case "addColumn":
        void this.openNewColumn(this.metas.length, command.formula, command.name);
        break;
      case "theme":
        this.themePreference = command.preference;
        applyThemePreference(command.preference);
        setButtonLabel(this.themeButton, `Theme: ${command.preference === "auto" ? "Auto" : command.preference === "light" ? "Light" : "Dark"}`);
        break;
      case "openClean":
        this.openClean(command.column, command.tab ?? "values");
        break;
      case "openTransform":
        this.openTransform();
        break;
      case "export":
        this.openExportDialog();
        break;
      case "views":
        this.setView("views");
        break;
      case "error":
        this.setAction(command.message);
        break;
    }
  }

  private ensureViews(): void {
    if (this.viewsPanel !== null) {
      this.viewsPanel.setColumns(this.metas, this.resultCount);
      return;
    }
    this.viewsPanel = new ViewsPanel(this.viewsHost, {
      requestAggregate: (view) => this.client.getAggregate(view),
      requestPivot: (pivot) => this.client.getPivot(pivot),
      archetype: () => this.effectiveArchetype(),
      onDrill: (column, timeStart, timeEnd, label) => {
        if (timeStart !== null) {
          this.changeFilter(column, { kind: "range", min: timeStart, max: timeEnd });
        } else if (label !== "(missing)") {
          this.changeFilter(column, { kind: "text", mode: "exact", query: label });
        }
        this.setView("table");
      },
      onChart: (view) => {
        this.ensureCharts();
        this.setView("chart");
        this.chartsPanel?.addViewChart(view);
      },
      onPivotChart: (view) => {
        this.ensureCharts();
        this.setView("chart");
        this.chartsPanel?.addPivotHeatmap(view);
      },
      onCopyPandas: (view) => this.copyViewRecipe(view),
      onSlickTable: (view, result) =>
        openSlickTable({
          datasetName: this.datasetName,
          sourceRows: this.resultCount,
          view,
          result,
        }),
      onViewsChanged: () => {
        this.chartsPanel?.setSources(this.viewSources());
        this.timeSeries?.viewsChanged();
      },
    });
    this.viewsPanel.setColumns(this.metas, this.resultCount);
  }

  /** Views hold column indexes, so a new schema starts with fresh definitions. */
  private resetViews(): void {
    this.viewsPanel = null;
    clear(this.viewsHost);
    this.outliersPanel = null;
    clear(this.outliersHost);
    this.relationshipsPanel = null;
    clear(this.relationshipsHost);
    this.timeSeries?.hide();
    this.timeSeries = null;
    clear(this.timeSeriesHost);
    if (this.view === "timeseries") this.ensureTimeSeries();
    if (this.mapPage !== null) {
      this.mapPage.hide();
      this.mapPage = null;
      clear(this.mapHost);
      if (this.view === "map") this.ensureMap();
    }
  }

  /**
   * The Map page: the Chart view's map card at full width (fed by the chart panel, so
   * it follows filters like any chart), plus an offline background picture.
   */
  private ensureMap(): void {
    this.ensureCharts();
    const charts = this.chartsPanel;
    if (charts === null) return;
    if (this.mapPage === null) {
      this.mapPage = createMapPage(this.mapHost, {
        createCard: (root, preset) => charts.createDetachedCard(root, preset, { onOpenMap: undefined, keepEmptyMap: true, docked: true, titleOutside: true }),
        releaseCard: (card) => charts.releaseDetachedCard(card),
        datasetName: () => this.datasetName,
        onAction: (message) => this.setAction(message),
      });
    }
    this.mapPage.setData(this.metas, this.resultCount);
  }

  /** The Map page in Research, on these columns: from the Chart page's hint, or a chart spec that holds a map. */
  private openMap(config: Partial<ChartCardConfig>): void {
    this.ensureMap();
    // What was not given stays as the page has it.
    const given = Object.entries({ x: config.x, y: config.y, mapMode: config.mapMode, colorColumn: config.colorColumn, sizeColumn: config.sizeColumn }).filter(([, value]) => value !== undefined);
    this.mapPage?.open(Object.fromEntries(given) as Partial<ChartCardConfig>);
    this.setView("map");
  }

  /**
   * The Time Series page reads the current rows through the worker; clicking a period
   * filters the Table to it.
   */
  private ensureTimeSeries(): void {
    if (this.timeSeries === null) {
      this.timeSeries = createTimeSeriesPage(this.timeSeriesHost, {
        request: ({ source, ...input }) => {
          if (source === "") return this.client.getTimeSeries(input).catch(() => null);
          const view = this.viewsPanel?.viewDef(source);
          return view === undefined ? Promise.resolve(null) : this.client.getTimeSeries({ ...input, view }).catch(() => null);
        },
        viewSources: () => this.timeSeriesViewSources(),
        sampleValues: async (column) => (await this.client.getColumnSample(column)).values,
        exampleRows: (input) => this.client.getTimeSeriesExample(input).catch(() => null),
        onApplySuggestion: (column, suggestion) => this.applySuggestionNow(column, suggestion),
        onUseAsDate: (column, order) => this.applyQuickClean(column, { kind: "toDate", order: order as DateOrder }),
        onCommand: (text) => this.openPalette(text),
        onShowRows: (column, min, max) => {
          this.changeFilter(column, { kind: "range", min, max });
          this.setView("table");
          this.table?.flashColumn(column);
        },
        onAction: (message) => this.setAction(message),
        datasetName: () => this.datasetName,
      });
    }
    this.timeSeries.setData(this.metas, this.resultCount);
  }

  /** A Chart line card's series, opened on the Time Series page with the same fields. */
  private openSeries(series: ChartSeriesTarget): void {
    const preset: TsPreset = { dateColumn: series.dateColumn, groupColumn: series.groupColumn };
    const value = series.valueColumn >= 0 ? this.metas[series.valueColumn] : undefined;
    const agg = series.valueAgg ?? "mean";
    if (value === undefined) preset.measure = null;
    else {
      preset.measure = value.name;
      if (agg === "sum" || agg === "mean" || agg === "median" || agg === "min" || agg === "max" || agg === "first" || agg === "last") {
        preset.agg = agg;
      }
    }
    const grains: Partial<Record<string, GrainId>> = {
      "hour:1": "hour", "day:1": "day", "week:1": "week", "week:2": "week2", "week:4": "week4",
      "month:1": "month", "month:3": "quarter", "quarter:1": "quarter", "year:1": "year",
      "minute:5": "min5", "minute:15": "min15", "minute:30": "min30", "minute:60": "hour",
    };
    preset.grain = grains[`${series.grain}:${series.every}`];
    this.ensureTimeSeries();
    this.timeSeries?.open(preset);
    this.setView("timeseries");
  }

  private outliersPanelOptions(): OutliersPanelOptions {
    return {
      requestOutlier: (input, onProgress) => this.client.getOutlierAnalysis(input, onProgress),
      rowPeek: this.client,
      requestCorrelation: (respectFilters) =>
        this.requestNumericCorrelation(respectFilters),
      requestGroupAnomalies: () => this.client.getGroupAnomalies().catch(() => null),
      requestDependencies: (respectFilters) =>
        this.client.getDependencies(respectFilters).catch(() => null),
      requestRelationships: (respectFilters) =>
        this.client.getRelationships(respectFilters).catch(() => null),
      requestColumnNetwork: (respectFilters) =>
        this.client.getColumnNetwork(respectFilters).catch(() => null),
      requestSimilarClusters: () => this.client.getSimilarClusters().catch(() => null),
      onShowOutliers: () => {
        if (!this.specials.has("outliers")) this.toggleSpecial("outliers");
        this.setView("table");
      },
      onClearOutliers: () => {
        if (this.specials.has("outliers")) this.toggleSpecial("outliers");
        else this.setAction("The outlier filter is not active");
      },
      onFilterValue: (column, code) => {
        this.changeFilter(column, { kind: "values", selected: [code] });
        this.setView("table");
        this.table?.flashColumn(column);
      },
      onFinding: (finding) => this.runFinding(finding),
      // Fixes stay on the Outliers page so the review can carry on afterwards.
      onWinsorize: (column, percent) => this.winsorizeColumn(column, percent, false),
      onFlagAnomalies: (column) => this.flagAnomaliesColumn(column, false),
      onOpenClean: (column) => this.openClean(column, "values"),
      onRemoveRows: (rows) => this.removeRowsById(rows),
      previewStep: (op) => this.client.previewTransform([...this.transformOps, op], 8),
      addStep: (op) => {
        this.pendingFlashName = op.name;
        void this.applyTransform([...this.transformOps, op], `Added outlier column “${op.name}” (in the Recipe)`);
      },
      datasetName: () => this.datasetName,
    };
  }

  private ensureOutliers(): void {
    const stats = this.latestStats ?? this.lastLoaded?.stats;
    if (stats === undefined) return;
    if (this.outliersPanel !== null) {
      this.outliersPanel.setData(this.metas, stats, this.rowCount, this.resultCount);
      this.outliersPanel.autoStart();
      return;
    }
    this.outliersPanel = new OutliersPanel(
      this.outliersHost,
      this.outliersPanelOptions(),
      "outliers",
    );
    this.outliersPanel.setData(this.metas, stats, this.rowCount, this.resultCount);
    this.outliersPanel.autoStart();
  }

  private ensureRelationships(): void {
    const stats = this.latestStats ?? this.lastLoaded?.stats;
    if (stats === undefined) return;
    if (this.relationshipsPanel !== null) {
      this.relationshipsPanel.setData(this.metas, stats, this.rowCount, this.resultCount);
      return;
    }
    this.relationshipsPanel = new RelationshipsPage(this.relationshipsHost, {
      ...this.outliersPanelOptions(),
      requestCorrelationMap: () => {
        // Measured numbers and numeric scores; row numbers and IDs say nothing in a correlation.
        const columns = correlationColumns(this.metas, this.rowCount).indexes.slice(0, 40);
        if (columns.length < 2) return Promise.resolve(null);
        return this.client.getCorrelation(columns, { respectFilters: true, checks: true }).catch(() => null);
      },
      onScatter: (x, y) => {
        this.ensureCharts();
        this.setView("chart");
        this.chartsPanel?.addChart({ kind: "scatter", x, y });
      },
      requestHierarchy: (columns, measure) => this.client.getHierarchy(columns, measure).catch(() => null),
      requestDrivers: (target, candidates) => this.client.getDrivers(target, candidates).catch(() => null),
      requestRuleFindings: (pairs) => this.client.getRuleFindings(pairs).catch(() => null),
      // One request for all the filters, in order: a separate send per column could be replaced by a later one.
      onShowRows: (filters) => this.applyChartFilters(filters.map((f) => ({ column: f.column, filter: f.value === null ? { kind: "blank", negate: false } : { kind: "text", mode: "exact", query: f.value } })), filters.map((f) => `${this.metas[f.column]?.name ?? "?"} ${f.value === null ? "blank" : `“${f.value}”`}`).join(", "), true, true),
      onRemedy: (remedy) => {
        if (remedy.kind === "merge") {
          this.setView("table");
          this.openMerge(remedy.column);
          return;
        }
        const target = this.metas[remedy.column]?.name ?? "?", from = this.metas[remedy.from]?.name ?? "?";
        const label = `Fill ${target} from ${from}`;
        this.confirmFix(
          `${label}?`,
          `${remedy.rows.toLocaleString()} blank ${target} cell${remedy.rows === 1 ? "" : "s"} will get the usual ${target} for their ${from}. Rows whose ${from} has no known ${target} stay blank. This is recorded in the Recipe and can be undone.`,
          "Fill the blanks",
          () => this.applyTransform([...this.transformOps, { kind: "impute", column: remedy.column, strategy: { kind: "mode" }, groupColumn: remedy.from, groupOnly: true }], label),
        );
      },
      onPivot: (dimension, measure) => { this.ensureViews(); this.setView("views"); this.viewsPanel?.addGroupedView(dimension, measure); },
      onBox: (values, groups) => { this.ensureCharts(); this.setView("chart"); this.chartsPanel?.addChart({ kind: "box", x: values, y: groups }); },
    });
    this.relationshipsPanel.setData(this.metas, stats, this.rowCount, this.resultCount);
  }

  /** Clusters page; its "Add cluster info" step replaces the cluster step it added last, or is appended. */
  private ensureClusters(): void {
    this.clusters ??= new ClustersPage(this.clustersHost, {
      request: (input, onProgress) => this.client.getClusterAnalysis(input, onProgress),
      derivedColumns: () => analysisOutputNames(this.transformBaseSchema, this.transformOps),
      preview: (op, replace) => this.client.previewTransform([...(replace ? this.transformOps.slice(0, -1) : this.transformOps), op], 8),
      apply: (op, replace) => {
        const keep = replace && this.transformOps.at(-1)?.kind === "cluster" ? this.transformOps.slice(0, -1) : this.transformOps;
        this.pendingFlashName = op.name;
        void this.applyTransform([...keep, op], `Added cluster column “${op.name}” (${op.model.k} clusters, in the Recipe)`);
      },
      datasetName: () => this.datasetName,
    });
    this.clusters.setData(this.metas, this.rowCount, this.resultCount, true);
  }

  private requestNumericCorrelation(
    respectFilters = true,
  ): Promise<CorrelationMessage | null> {
    const numeric: number[] = [];
    this.metas.forEach((meta, index) => {
      if ((meta.type === "integer" || meta.type === "number") && numeric.length < 12) {
        numeric.push(index);
      }
    });
    if (numeric.length < 2) return Promise.resolve(null);
    return this.client.getCorrelation(numeric, { respectFilters }).catch(() => null);
  }

  /** Runs an Outliers or advanced-quality finding action. */
  private runFinding(finding: Finding): void {
    const action = finding.action;
    if (action === undefined) return;
    switch (action.kind) {
      case "suggestion":
        this.applySuggestion(action.column, action.suggestion);
        break;
      case "filterSpecial": {
        const active = this.columnSpecials.get(action.column)?.has(action.special) ?? false;
        if (!active) this.toggleColumnSpecial(action.column, action.special);
        this.setAction(finding.title);
        this.setView("table");
        this.table?.flashColumn(action.column);
        break;
      }
      case "keyDuplicates":
        this.runCommand({ kind: "keyDuplicates", columns: action.columns, label: action.label, ...(action.blanksMatch === true ? { blanksMatch: true } : {}) });
        break;
      case "filterDuplicates": {
        if (!this.specials.has("duplicates")) this.toggleSpecial("duplicates");
        this.setView("table");
        break;
      }
      case "filterCoordinates":
        if (action.mode === "zeroPair") {
          this.changeFilter(action.lat, { kind: "compare", op: "eq", value: 0 });
          this.changeFilter(action.lon, { kind: "compare", op: "eq", value: 0 });
        } else {
          this.changeFilter(action.lat, { kind: "compare", op: "outside", value: -90, value2: 90 });
          this.changeFilter(action.lon, { kind: "range", min: -90, max: 90 });
        }
        this.setView("table");
        this.table?.flashColumn(action.lat);
        break;
      case "filterRange":
        this.changeFilter(action.column, { kind: "range", min: action.min, max: action.max });
        this.setView("table");
        this.table?.flashColumn(action.column);
        break;
      case "filterText":
        this.changeFilter(action.column, { kind: "text", mode: "exact", query: action.query });
        this.setView("table");
        this.table?.flashColumn(action.column);
        break;
      case "cleanNulls":
        this.openClean(action.column, "nulls");
        break;
      case "merge":
        this.openMerge(action.column);
        break;
      case "flagAnomalies": {
        const name = this.metas[action.column]?.name ?? "?";
        this.setView("table");
        this.applyTransform(
          [...this.transformOps, { kind: "flagAnomalies", column: action.column }],
          `Flagged unusual cells in “${name}” (new Yes/No column)`,
        );
        break;
      }
      case "winsorize": {
        const name = this.metas[action.column]?.name ?? "?";
        this.setView("table");
        this.applyTransform(
          [
            ...this.transformOps,
            { kind: "winsorize", column: action.column, percent: action.percent },
          ],
          `Winsorised “${name}” at ${action.percent}% / ${100 - action.percent}%`,
        );
        break;
      }
      case "pairCheck":
        this.checkPair(action.a, action.b, action.operator, 0);
        break;
    }
  }

  /** Detected table archetype, unless the user overrode it. */
  private effectiveArchetype(): ArchetypeId {
    if (this.archetypeOverride !== null) return this.archetypeOverride;
    if (this.latestStats === null || this.metas.length === 0) return "general";
    return detectArchetypes(this.metas, this.latestStats, this.rowCount)[0]?.id ?? "general";
  }

  private rerenderOverview(): void {
    if (this.lastLoaded === null) return;
    this.overview?.render(
      this.lastLoaded,
      {
        sizeLabel: this.sourceBytes === null ? null : formatBytes(this.sourceBytes),
      },
      this.archetypeOverride,
    );
  }

  /** Triage queue: every suggested fix in one ranked checklist. */
  private openTriage(): void {
    const stats = this.latestStats;
    if (stats === null) return;
    this.triage?.close();
    this.triage = openTriagePanel(this.metas, stats, {
      onSuggestion: (column, suggestion) => this.applySuggestion(column, suggestion),
      onConvertToken: (column, tokens) => this.convertToken(column, tokens),
      onOpenClean: (column, tab) => this.openClean(column, tab),
      onDedupe: (anchor) => openDedupeMenu(anchor, stats, (keep) => this.dropDuplicates(keep)),
      onClose: () => {
        this.triage = null;
      },
    });
  }

  private async copyViewRecipe(view: ViewDef): Promise<void> {
    const recipe = viewToPandas(view, this.metas.map((meta) => meta.name));
    const copied = await copyText(recipe);
    this.setAction(
      copied ? `Copied the pandas recipe for “${view.name}”` : "Copy failed — clipboard unavailable",
    );
  }

  private syncTabs(): void {
    this.tabs?.setSelected(this.view);
  }

  /** Refreshes the health group and dataset stats after a worker update. */
  private applyDatasetStats(stats: DatasetStats): void {
    this.latestStats = stats;
    this.statsVersion++;
    this.refreshScore();
    this.renderHealthGroup();
    this.overview?.updateHealth(this.metas, stats);
    this.refreshMissingness();
    this.syncColumnTiles();
    this.outliersPanel?.setData(this.metas, stats, this.rowCount, this.resultCount);
    this.outliersPanel?.invalidate();
    this.relationshipsPanel?.setData(this.metas, stats, this.rowCount, this.resultCount);
    this.clusters?.setData(this.metas, this.rowCount, this.resultCount, this.view === "clusters");
    this.timeSeries?.setData(this.metas, this.resultCount);
    this.mapPage?.setData(this.metas, this.resultCount);
    this.relationshipsPanel?.invalidate();
    this.triage?.update(this.metas, stats);
    this.sensitiveKey = "";
    this.advancedKey = "";
    // Scan whether or not the Quality page is open, so the header dots are there too.
    void this.refreshSensitiveColumns();
    void this.refreshRowsAffected();
  }

  /** Rebuilds the Overview's zoomed-out missingness map. */
  private refreshMissingness(): void {
    if (this.datasetName === "") return;
    void this.client
      .getMissingness(240)
      .then((message) => this.overview?.setMissingness(message))
      .catch(() => {
        // The map is supplementary; the rest of the Overview still stands.
      });
  }

  /** Recomputes the dataset quality score and refreshes the tile. */
  private refreshScore(baselineReset = false): void {
    const stats = this.latestStats;
    if (stats === null || this.metas.length === 0) {
      this.dqScore = null;
      this.scoreTile.classList.add("hidden");
      this.overview?.setScore(null);
      return;
    }
    const previous = baselineReset ? null : (this.dqScore?.overall ?? null);
    const score = this.scoreWith(stats, this.reviewedRows());
    this.dqScore = score;
    this.syncScoreTile(
      previous === null || score.overall === null ? null : score.overall - previous,
    );
    this.renderQualityPage();
  }

  /** The score with these reviewed marks set aside ({} for the data as loaded). */
  private scoreWith(stats: DatasetStats, reviewed: Record<string, number>): DQScore {
    const config = { ...this.dqConfig, optional: getOptionalMarks(), reviewed, rowsAffected: this.rowsAffected, nearDuplicates: this.nearDuplicateCount };
    return computeDQScore(this.metas, stats, this.rowCount, config, this.dqUserChecks);
  }

  /** Score tile: number + band colour + delta versus the previous step. */
  private syncScoreTile(delta: number | null): void {
    const score = this.dqScore;
    this.overview?.setScore(
      score === null
        ? null
        : { overall: score.overall, band: score.band, bandWord: bandWord(score.band), bandReason: score.bandReason ?? null, bandCapRows: score.bandCap !== null && score.bandCap.column === null },
    );
    if (score === null || score.overall === null) {
      this.scoreTile.classList.add("hidden");
      return;
    }
    const rounded = Math.round(score.overall * 10) / 10;
    clear(this.scoreTile);
    this.scoreTile.append(
      el("span", { class: `score-tile-value band-${score.band}` }, [rounded.toFixed(1)]),
      el("span", { class: "score-tile-label" }, ["DQ"]),
    );
    if (delta !== null && Math.abs(delta) >= 0.05) {
      this.scoreTile.append(
        el("span", { class: `score-tile-delta ${delta > 0 ? "up" : "down"}` }, [
          `${delta > 0 ? "▲ +" : "▼ "}${delta.toFixed(1)}`,
        ]),
      );
    }
    this.scoreTile.title = `Data quality ${rounded.toFixed(1)} (${score.bandReason ?? score.band}) — click to see it on the Overview`;
    this.scoreTile.classList.remove("hidden");
  }

  /** What the score is made of: the All checks tab at the foot of Clean, weights and bands open. */
  private openScoreDetails(): void {
    if (this.dqScore === null) return;
    this.setView("clean");
    this.cleanPage?.openScoreDetails();
  }

  /** The Clean page: the issues to fix, grouped by the kind of work. */
  private openCleanPage(): void {
    if (this.dqScore === null) return;
    this.setView("clean");
  }

  /** One check's “show failing rows” action, shared by the page. */
  private handleQualityFilter(check: ScoreCheck): void {
    if (check.column === null) {
      if (check.filter === "duplicates" && !this.specials.has("duplicates")) {
        this.toggleSpecial("duplicates");
      } else if (
        check.filter === "keyDuplicates" &&
        !this.specials.has("keyDuplicates")
      ) {
        this.toggleSpecial("keyDuplicates");
      } else if (check.filter === "pairCheck" && !this.specials.has("pairCheck")) {
        this.toggleSpecial("pairCheck");
      }
      this.setView("table");
      return;
    }
    if (check.filter === "merge") {
      this.openMerge(check.column);
      return;
    }
    // A column named like an age, a percentage or a year, with values outside what the name implies: show those rows.
    if (check.id.startsWith("validity.range.")) {
      const range = this.metas[check.column]?.rangeViolation;
      if (range !== null && range !== undefined) {
        this.changeFilter(check.column, { kind: "compare", op: "outside", value: range.min, value2: range.max });
        this.setView("table");
        this.table?.flashColumn(check.column);
        return;
      }
    }
    if (check.filter === "nulls" || check.filter === "pattern" || check.filter === "valueAnomalies") {
      const active = this.columnSpecials.get(check.column)?.has(check.filter) ?? false;
      if (!active) this.toggleColumnSpecial(check.column, check.filter);
    } else if (check.filter === "duplicates" && !this.specials.has("duplicates")) {
      this.toggleSpecial("duplicates");
    }
    this.setView("table");
    this.table?.flashColumn(check.column);
  }

  /** Builds the Clean page lazily. */
  private ensureClean(): void {
    if (this.cleanPage !== null) return;
    this.cleanPage = new QualityPage(this.cleanHost, this.qualityCallbacks());
    this.renderQualityPage();
    void this.refreshSensitiveColumns();
  }

  /** The Clean page: its issues, fixes, the score's details and the exports. */
  private qualityCallbacks(): QualityPageCallbacks {
    return {
      fillChoices: (column) => {
        const meta = this.metas[column];
        return meta === undefined ? [] : cleanFillOptions(meta);
      },
      onFill: (column, choice) => runFill(this.fillContext(), column, choice),
      onExport: (kind) => this.exportQuality(kind),
      config: this.dqConfig,
      onConfigChange: (config) => {
        this.dqConfig = config;
        saveDQConfig(config);
        this.refreshScore();
      },
      onFilter: (check) => this.handleQualityFilter(check),
      onConvert: (column, type) => this.changeType(column, type),
      onFinding: (finding) => this.runFinding(finding),
      onSensitiveChange: (card, change) => this.onSensitiveChange(card, change),
      onScanExact: (column) => void this.scanSensitiveExact(column),
      onProtect: (card, anchor) => this.openProtectMenu(card, anchor),
      onFixIssues: (issues) => this.fixIssues(issues),
      onTextHammer: (mode) => void this.textHammer(mode),
      onLimitRanges: () => void this.limitRanges(),
      hasNumberColumns: () => limitColumns(this.metas).length > 0,
      onShowIssue: (issue) => this.showIssue(issue),
      onShowIssueSide: (issue, special) => this.showIssueSide(issue, special),
      onReviewIssue: (issue) => this.reviewIssue(issue),
      onDismissIssue: (issue) => this.dismissIssue(issue),
      onDedupe: (ignore, keep, rows, showAll) => void this.previewDuplicates(keep, ignore, rows, showAll),
      reviewedList: () => Object.entries(getReviewed(this.datasetName)).map(([id, mark]) => ({ id, title: mark.title, rows: mark.rows })),
      onRestoreReviewed: (id) => {
        clearReviewed(this.datasetName, id);
        this.updateStepsButton();
        this.refreshScore();
        this.setAction("Put back: it counts in the score again.");
      },
      buildRulesPanel: () => this.rulesPanel(),
      ruleCount: () => this.rules.length,
      buildHistoryPanel: () => this.historyPanel(),
      onDisableSuggestion: (id) => {
        this.disabledSuggestions.add(id);
        this.dqUserChecks = this.dqUserChecks.filter((check) => check.id !== id);
        this.refreshScore();
      },
      onExceptions: (includeRaw) => this.downloadExceptions(includeRaw),
      maskedColumns: () => this.maskedColumns(),
      onShowAffectedRows: () => this.showAffectedRows(),
      onOptionalChange: (name, optional) => {
        setOptionalMark(name, optional);
        this.updateStepsButton();
        this.refreshScore();
      },
    };
  }

  private freshnessColumns(): FreshnessColumn[] {
    const out: FreshnessColumn[] = [];
    this.metas.forEach((meta, column) => {
      if (
        (meta.type === "date" || meta.type === "datetime") &&
        meta.stats.max !== null
      ) {
        out.push({ column, name: meta.name, latest: meta.stats.max });
      }
    });
    return out;
  }

  /**
   * Scans every text-like column for sensitive content in ONE cancellable worker
   * pass. Results stream in per column, so the page fills in as they arrive and
   * first paint is never blocked. A new load, step or edit restarts the scan.
   */
  private async refreshSensitiveColumns(): Promise<void> {
    const key = `${this.generation}:${this.metas.map((meta) => meta.name).join("|")}`;
    if (key === this.sensitiveKey) return;
    this.sensitiveKey = key;
    this.sensitiveScan?.cancel();
    this.sensitiveScan = null;
    this.sensitiveInputs.clear();
    this.sensitiveScanned = false;
    this.recomputeSensitive();
    this.renderQualityPage();
    const hasText = this.metas.some(
      (meta) => meta.type === "string" || meta.type === "category" || meta.type === "identifier",
    );
    if (!hasText) {
      this.sensitiveScanned = true;
      this.renderQualityPage();
      return;
    }
    const scan = this.client.scanSensitive({}, (message) => {
      if (key !== this.sensitiveKey) return;
      this.sensitiveInputs.set(message.input.column, message.input);
      this.recomputeSensitive();
      this.scheduleSensitiveRender();
    });
    this.sensitiveScan = scan;
    try {
      const done = await scan.done;
      if (key !== this.sensitiveKey || done.cancelled) return;
    } catch {
      return;
    }
    this.sensitiveScanned = true;
    this.flushSensitiveRender();
  }

  /** Rescans one column over every value, replacing its sampled counts with exact ones. */
  private async scanSensitiveExact(column: number): Promise<void> {
    const key = this.sensitiveKey;
    const scan = this.client.scanSensitive({ columns: [column], exact: true }, (message) => {
      if (key !== this.sensitiveKey) return;
      this.sensitiveInputs.set(message.input.column, message.input);
      this.recomputeSensitive();
    });
    try {
      await scan.done;
    } catch {
      return;
    }
    if (key === this.sensitiveKey) this.flushSensitiveRender();
  }

  /** Rebuilds the findings (cheap, pure) from the shapes received so far plus column names. */
  private recomputeSensitive(): void {
    const inputs: ColumnSensitivityInput[] = this.metas.map((meta, column) => {
      const scanned = this.sensitiveInputs.get(column);
      return (
        scanned ?? {
          column,
          name: meta.name,
          type: meta.type,
          semantic: meta.semantic ?? null,
          shapes: null,
          sampled: 0,
          scanned: Math.max(0, this.rowCount - meta.stats.nulls),
        }
      );
    });
    this.sensitiveFindings = scoreSensitivity(inputs);
    this.syncSensitiveMarkers();
  }

  /** The findings with the user's earlier decisions applied (not sensitive, marked, label). */
  private sensitiveCards(): SensitiveCard[] {
    return this.sensitiveFindings.map((finding) => {
      const meta = this.metas[finding.column];
      const mark = getSensitiveMark(finding.name, meta?.type ?? "");
      const samples = (meta?.stats.samples ?? []).filter((value) => value.trim() !== "").slice(0, 3);
      return {
        ...finding,
        ...(mark.dismissed === true ? { dismissed: true } : {}),
        ...(mark.confirmed === true ? { confirmed: true } : {}),
        label: mark.label ?? finding.label,
        examples: samples.map(maskValue),
        revealed: samples,
      };
    });
  }

  /** Small dot on the header (and a line in the inspector) for columns still flagged. */
  private syncSensitiveMarkers(): void {
    const notes = new Map<number, string>();
    for (const card of this.sensitiveCards()) {
      if (card.dismissed === true) continue;
      if (card.confidence === "low" && card.confirmed !== true) continue;
      notes.set(card.column, card.reasons.map((reason) => reason.label).join("; "));
    }
    this.sensitiveNotes = notes;
    this.table?.setSensitive(notes);
  }

  /** The failing count the analyst reviewed, per check, for the score to leave out. */
  private reviewedRows(): Record<string, number> {
    return Object.fromEntries(Object.entries(getReviewed(this.datasetName)).map(([id, mark]) => [id, mark.rows]));
  }

  /** "Not a problem": the analyst looked at the rows and they are fine (a Roman emperor's birth year). */
  private dismissIssue(issue: PageIssue): void {
    if (issue.check === undefined) return;
    const before = this.dqScore?.overall ?? null;
    setReviewed(this.datasetName, issue.check.id, { rows: issue.check.fail, title: issue.title });
    this.refreshScore();
    this.updateStepsButton();
    const after = this.dqScore?.overall ?? null;
    const lift = before === null || after === null ? "" : ` Score ${before.toFixed(1)} → ${after.toFixed(1)}.`;
    this.setAction(`Not a problem: ${issue.title}. Those rows count as fine now.${lift} Put it back under “Reviewed and set aside”.`);
  }

  /** The table drill-down behind an issue: its check's rows, or its finding's action. */
  private showIssue(issue: PageIssue): void {
    if (issue.finding !== undefined) {
      this.runFinding(issue.finding);
      return;
    }
    if (issue.check === undefined) return;
    if (issue.kind === "variants" && issue.column !== null) {
      this.openMerge(issue.column);
      return;
    }
    if (issue.kind === "empty" && issue.column !== null) {
      this.openClean(issue.column, "nulls");
      return;
    }
    if (issue.kind === "mojibake" && issue.column !== null) {
      if (this.columnSpecials.get(issue.column)?.has("mojibake") !== true) this.toggleColumnSpecial(issue.column, "mojibake");
      this.setView("table");
      this.table?.flashColumn(issue.column);
      return;
    }
    if (issue.kind === "unreadable" && issue.column !== null) {
      this.setView("table");
      this.table?.flashColumn(issue.column);
      return;
    }
    this.handleQualityFilter(issue.check);
  }

  /** One side of a date-order conflict: only that side's rows, with the other side's filter off. */
  private showIssueSide(issue: PageIssue, special: "dateDayFirst" | "dateMonthFirst"): void {
    const column = issue.column;
    if (column === null) return;
    const other = special === "dateDayFirst" ? "dateMonthFirst" : "dateDayFirst";
    const active = this.columnSpecials.get(column);
    if (active?.has(other) === true) this.toggleColumnSpecial(column, other);
    if (active?.has(special) !== true) this.toggleColumnSpecial(column, special);
    this.setView("table");
    this.table?.flashColumn(column);
  }

  /** Counts the distinct rows that fail a check (worker pass) and shows them on the tile. */
  private async refreshRowsAffected(): Promise<void> {
    const base = `${this.generation}:${this.rowCount}:${this.metas.map((meta) => `${meta.name}:${meta.stats.nulls}:${meta.type}`).join("|")}`;
    // Checks set aside leave the count too; the data version moves with every applied fix.
    const setAside = this.dqScore?.setAside ?? [];
    const key = `${base}#${this.statsVersion}#${setAside.join(",")}`;
    if (key === this.rowsAffectedKey) return;
    const fresh = base !== this.rowsAffectedBase;
    // Same table, new decision or fix: keep the last count until the new one lands, so the ring does not jump.
    if (this.rowsAffectedTable !== `${this.datasetName}:${this.generation}:${this.rowCount}`) this.rowsAffected = undefined;
    this.rowsAffectedTable = `${this.datasetName}:${this.generation}:${this.rowCount}`;
    this.rowsAffectedBase = base;
    this.rowsAffectedKey = key;
    // Rules are re-checked on every data change, a recode too: it leaves the row count and the blanks alone.
    void this.refreshRules();
    if (fresh) {
      void this.refreshNearDuplicates();
      void this.refreshSuggestedPairs();
      void this.refreshAccuracy();
      void this.recordHistory();
    }
    try {
      const message = await this.client.getRowsAffected(setAside);
      if (key !== this.rowsAffectedKey) return;
      this.rowsAffected = { count: message.count, defects: message.defects, total: message.total };
    } catch {
      if (key === this.rowsAffectedKey) this.rowsAffected = null;
    }
    // The count is shown beside the score; the number does not change, but many failing rows cap the band.
    this.refreshScore(true);
  }

  /** Filters the table to the rows counted by the Rows affected tile. */
  private showAffectedRows(): void {
    if (!this.specials.has("affectedRows")) this.toggleSpecial("affectedRows");
    this.setView("table");
    const count = this.rowsAffected?.count ?? 0;
    this.showToast(`Showing the ${count.toLocaleString()} rows that fail a check.`, () => {
      if (this.specials.has("affectedRows")) this.toggleSpecial("affectedRows");
    });
  }

  /**
   * One preview, then each ticked issue is applied as its own undoable Recipe
   * step. The returned undo functions put each column back exactly as it was.
   */
  private async fixIssues(issues: readonly PageIssue[]): Promise<FixOutcome | null> {
    const undos = new Map<PlannedFix, (() => void)[]>();
    const undoList = (fix: PlannedFix): (() => void)[] => {
      const list = undos.get(fix) ?? [];
      undos.set(fix, list);
      return list;
    };
    // The dialog stays open (and Apply stays disabled) until every ticked fix has run.
    const report = await openFixPreview(issues, (chosen, progress, kept) => {
      const plan = planFixes(
        issues,
        chosen,
        {
          name: (column) => this.metas[column]?.name ?? null,
          cleanOps: (column) => this.cleanedColumns.get(column) ?? [],
          missingTokens: (column) => this.metas[column]?.nullPolicy.extra ?? [],
        },
        kept,
      );
      let dropUndone = false;
      return runFixPlan(plan, {
        // One worker rebuild for every clean; each fix still lands as its own Recipe step and undo action.
        clean: (updates, record) => this.applyClean(updates, { ordered: true, record }),
        recordCleans: (fix) => {
          for (const { column, op } of fix.cleans) {
            this.fixOps.add(op);
            this.cleanedColumns.set(column, [...(this.cleanedColumns.get(column) ?? []), op]);
          }
          this.updateStepsButton();
          undoList(fix).push(() => this.removeCleanOps(fix.cleans));
        },
        missing: async (fix, column, tokens, keep) => {
          const meta = this.metas[column];
          if (meta === undefined) return false;
          // Unticked values are real data ("NULL" as a surname): kept, and no longer counted as missing.
          const kept = new Set(keep);
          const extra = [...new Set([...meta.nullPolicy.extra, ...tokens])].filter((token) => !kept.has(token));
          const keepList = [...new Set([...meta.nullPolicy.keep.filter((token) => !tokens.includes(token)), ...keep])];
          const label =
            tokens.length === 0
              ? `${meta.name}: ${keep.map((t) => `“${t}”`).join(", ")} kept as real values`
              : keep.length === 0
                ? `${meta.name}: junk text treated as missing`
                : `${meta.name}: junk text treated as missing, ${keep.map((t) => `“${t}”`).join(", ")} kept`;
          const changed = await this.applyNullPolicy(column, extra, keepList, {
            label,
            ordered: true,
          });
          const edit = this.nullEdits[this.nullEdits.length - 1];
          if (changed && edit !== undefined) undoList(fix).push(() => this.undoNullEdit(edit));
          return changed;
        },
        drop: async (columns) => {
          const dropped = await this.dropEmptyColumns(columns, true);
          if (dropped) {
            const undoDrop = (): void => {
              if (dropUndone) return;
              dropUndone = true;
              this.undoLastStep();
            };
            for (const fix of plan.fixes) if (fix.drops.length > 0) undoList(fix).push(undoDrop);
          }
          return dropped;
        },
        progress,
      });
    });
    if (report === null) return null;
    const items: FixOutcome["items"] = report.applied.map((fix) => ({
      id: fix.issue.id,
      // Undo in reverse order so stacked steps unwind cleanly.
      undo: () => [...(undos.get(fix) ?? [])].reverse().forEach((undo) => undo()),
    }));
    const text = fixReportText(report);
    this.setAction(text);
    if (items.length === 0) this.showToast(text);
    else this.showToast(text, () => [...items].reverse().forEach((item) => item.undo()), items.length === 1 ? "Undo" : "Undo all");
    return { items };
  }

  /** The big hammers: trim spaces, or change case, in every ticked text column; one step per column, one Undo for all. */
  private async textHammer(mode: "trim" | "case"): Promise<void> {
    const columns = this.metas.flatMap((m, column) => (m.role !== "provenance" && (m.type === "string" || m.type === "category" || m.type === "identifier") ? [{ column, name: m.name, id: isIdLikeColumn(m, this.rowCount) }] : []));
    const count = async (op: CleanOp): Promise<Map<number, number>> => new Map((await this.client.previewClean(columns.map((c) => ({ column: c.column, ops: [op] })), true)).columns.map((e) => [e.column, e.changed]));
    const choice = await openTextHammerDialog({ mode, columns, count });
    if (choice === null) return;
    const steps = choice.columns.map((column) => ({ column, op: choice.op }));
    const result = await this.applyClean(() => steps.map((s) => ({ column: s.column, ops: [...(this.cleanedColumns.get(s.column) ?? []), s.op] })), {
      ordered: true,
      record: () => {
        for (const { column, op } of steps) {
          this.fixOps.add(op);
          this.cleanedColumns.set(column, [...(this.cleanedColumns.get(column) ?? []), op]);
        }
        this.updateStepsButton();
      },
    });
    if (result !== "applied") return;
    const text = `${mode === "trim" ? "Trimmed spaces" : "Changed case"} in ${steps.length} ${steps.length === 1 ? "column" : "columns"} · ${choice.cells.toLocaleString()} cells changed`;
    this.setAction(text);
    this.showToast(text, () => this.removeCleanOps(steps), "Undo");
  }

  /** Takes these clean steps back off their columns, reading the columns when the change runs. */
  private removeCleanOps(steps: readonly { column: number; op: CleanOp }[]): void {
    void this.applyClean(
      () => {
        const next = new Map<number, CleanOp[]>();
        for (const { column, op } of steps) {
          const ops = next.get(column) ?? [...(this.cleanedColumns.get(column) ?? [])];
          const index = ops.findIndex((entry) => JSON.stringify(entry) === JSON.stringify(op));
          if (index < 0) continue;
          ops.splice(index, 1);
          next.set(column, ops);
        }
        return [...next.entries()].map(([column, ops]) => ({ column, ops }));
      },
      { ordered: true },
    );
  }

  /** Takes one missing-value step out of the Recipe and puts the column's earlier rule back. */
  private undoNullEdit(edit: NullEdit): void {
    const index = this.nullEdits.indexOf(edit);
    if (index < 0) return;
    this.nullEdits.splice(index, 1);
    void this.applyNullPolicy(edit.column, edit.previousExtra, edit.previousKeep, { record: false, ordered: true });
    this.updateStepsButton();
  }

  /** Applies one fix step as an undoable Recipe step; returns how to undo it, or null if nothing ran. */
  private applyFixStep(step: FixStep): (() => void) | null {
    const meta = this.metas[step.column];
    if (meta === undefined) return null;
    const op: CleanOp | null =
      step.kind === "standardise"
        ? { kind: "recode", pairs: step.pairs }
        : step.kind === "numberSymbols"
          ? { kind: "toNumber", locale: step.locale }
          : step.kind === "dateFormat"
            ? { kind: "toDate", order: step.order }
            : step.kind === "mojibake"
              ? { kind: "fixMojibake" }
              : null;
    if (op !== null) {
      this.fixOps.add(op);
      // In order and read when it runs, so a second step on the same column stacks instead of replacing the first.
      void this.applyClean(() => [{ column: step.column, ops: [...(this.cleanedColumns.get(step.column) ?? []), op] }], { ordered: true });
      return () => this.removeCleanOps([{ column: step.column, op }]);
    }
    if (step.kind === "placeholders") {
      const previous = { extra: [...meta.nullPolicy.extra], keep: [...meta.nullPolicy.keep] };
      const extra = [...new Set([...previous.extra, ...step.tokens])];
      let edit: NullEdit | undefined;
      void this.applyNullPolicy(step.column, extra, previous.keep, {
        label: `${meta.name}: junk text treated as missing`,
        ordered: true,
      }).then((changed) => {
        if (changed) edit = this.nullEdits[this.nullEdits.length - 1];
      });
      return () => {
        if (edit !== undefined) this.undoNullEdit(edit);
      };
    }
    return null;
  }

  /** One-by-one spelling review: choose each group's standard, then apply as one undoable step. */
  private async reviewIssue(issue: PageIssue): Promise<FixOutcome | null> {
    const standardise = issue.fixes.find((step) => step.kind === "standardise");
    if (standardise === undefined || standardise.kind !== "standardise" || standardise.groups === undefined) return null;
    const placeholders = issue.fixes.find((step) => step.kind === "placeholders");
    const placeholderCells =
      placeholders !== undefined && placeholders.kind === "placeholders"
        ? placeholders.preview.reduce((sum, line) => sum + line.count, 0)
        : 0;
    const result = await openStandardiseReview({
      columnName: issue.columnName ?? "column",
      groups: standardise.groups,
      placeholderCells,
    });
    if (result === null) return null;
    const undos: (() => void)[] = [];
    if (result.pairs.length > 0) {
      const undo = this.applyFixStep({ ...standardise, pairs: result.pairs });
      if (undo !== null) undos.push(undo);
    }
    if (result.treatPlaceholders && placeholders !== undefined) {
      const undo = this.applyFixStep(placeholders);
      if (undo !== null) undos.push(undo);
    }
    if (undos.length === 0) return null;
    const undo = (): void => [...undos].reverse().forEach((fn) => fn());
    this.showToast(`Standardised ${result.pairs.length} ${result.pairs.length === 1 ? "spelling" : "spellings"} in \u201c${issue.columnName ?? "column"}\u201d`, undo, "Undo");
    return { items: [{ id: issue.id, undo }] };
  }

  /** Mask / hash / drop for a flagged column. Each is an undoable Recipe step. */
  private openProtectMenu(card: SensitiveCard, anchor: HTMLElement): void {
    openMenu(anchor, [
      { label: "Mask values…", action: () => void this.protectColumn(card.column, "mask") },
      { label: "Hash values…", action: () => void this.protectColumn(card.column, "hash") },
      { label: "Drop column…", action: () => void this.confirmDeleteColumn(card.column) },
    ]);
  }

  private async protectColumn(column: number, mode: ProtectMode): Promise<void> {
    const meta = this.metas[column];
    if (meta === undefined) return;
    const op = await openProtectDialog({
      name: meta.name,
      mode,
      samples: meta.stats.samples,
      affected: Math.max(0, this.rowCount - meta.stats.nulls),
    });
    if (op === null) return;
    const existing = this.cleanedColumns.get(column) ?? [];
    this.applyClean([{ column, ops: [...existing, op] }]);
    const key = JSON.stringify(op);
    this.showToast(`${mode === "mask" ? "Masked" : "Hashed"} “${meta.name}”`, () => {
      const current = this.cleanedColumns.get(column) ?? [];
      const index = current.findIndex((entry) => JSON.stringify(entry) === key);
      if (index < 0) return;
      this.applyClean([{ column, ops: current.filter((_, i) => i !== index) }]);
    });
  }

  private onSensitiveChange(card: SensitiveCard, change: SensitiveChange): void {
    const meta = this.metas[card.column];
    if (meta === undefined) return;
    setSensitiveMark(card.name, meta.type, change);
    this.syncSensitiveMarkers();
    this.flushSensitiveRender();
  }

  /** Streaming results repaint at most a few times a second. */
  private scheduleSensitiveRender(): void {
    if (this.sensitiveRenderTimer !== null) return;
    this.sensitiveRenderTimer = window.setTimeout(() => this.flushSensitiveRender(), 150);
  }

  private flushSensitiveRender(): void {
    if (this.sensitiveRenderTimer !== null) {
      window.clearTimeout(this.sensitiveRenderTimer);
      this.sensitiveRenderTimer = null;
    }
    this.renderQualityPage();
  }

  /** Name-pair consistency checks (end after start, ...), counted off the table filter. */
  private async refreshSuggestedPairs(): Promise<void> {
    const pairs = suggestPairs(this.metas);
    const key = `${this.generation}:${this.rowCount}:${pairs.map((pair) => `${pair.a}-${pair.b}`).join(",")}`;
    if (key === this.suggestedPairsKey) return;
    this.suggestedPairsKey = key;
    const checks: ScoreCheck[] = [];
    for (const pair of pairs) {
      const id = `consistency.suggested.${pair.a}.${pair.b}`;
      if (this.disabledSuggestions.has(id)) continue;
      try {
        const message = await this.client.countPair(pair.a, pair.b, pair.operator);
        if (key !== this.suggestedPairsKey) return;
        checks.push({
          id,
          dimension: "consistency",
          label: `${pair.label} (suggested)`,
          detail: `${message.compared.toLocaleString()} rows compared · proposed from the column names`,
          pass: Math.max(0, message.compared - message.violations),
          fail: message.violations,
          na: 0,
          column: null,
          filter: null,
          fixLabel: null,
          suggested: true,
        });
      } catch {
        return;
      }
    }
    this.dqUserChecks = [...this.dqUserChecks.filter((check) => check.suggested !== true), ...checks];
    this.refreshScore();
  }

  /** Offline Accuracy: columns that name a country, currency, state, weekday or month are checked against bundled lists. */
  private async refreshAccuracy(): Promise<void> {
    if (!this.metas.some((meta) => meta.categories !== null && candidateKinds(meta.name).length > 0)) return;
    const key = `${this.generation}:${this.rowCount}`;
    if (key === this.accuracyKey) return;
    this.accuracyKey = key;
    let checks: ScoreCheck[];
    try {
      checks = await accuracyChecks(this.metas);
    } catch {
      return;
    }
    if (key !== this.accuracyKey) return;
    this.dqUserChecks = [...this.dqUserChecks.filter((check) => !check.id.startsWith("accuracy.")), ...checks];
    this.refreshScore();
  }

  private rulesStorageKey(): string {
    return `turbofuzz.rules.${schemaFingerprint(this.metas)}`;
  }

  private saveRulesSession(): void {
    try {
      sessionStorage.setItem(this.rulesStorageKey(), JSON.stringify(this.rules.map(({ suggested: _s, ...rule }) => rule)));
    } catch {
      // Session storage may be blocked; the rules still work for this load.
    }
  }

  private savedRules(): Rule[] {
    try {
      const text = sessionStorage.getItem(this.rulesStorageKey());
      if (text === null) return [];
      const parsed = parseRulesFile(JSON.stringify({ version: 1, rules: JSON.parse(text) }));
      return "error" in parsed ? [] : parsed.file.rules;
    } catch {
      return [];
    }
  }

  /** Evaluates the accepted rules in the worker and feeds them to the score as checks. */
  private async refreshRules(): Promise<void> {
    if (this.metas.length === 0) return;
    const key = `${this.generation}:${this.rowCount}:${this.statsVersion}:${this.rules.map((rule) => JSON.stringify(rule)).join("|")}`;
    if (key === this.ruleKey) return;
    this.ruleKey = key;
    this.ruleSuggestions = recommendRules(this.metas, this.rowCount).filter(
      (candidate) =>
        !this.rules.some(
          (rule) => rule.type === candidate.type && rule.column === candidate.column && (rule.other ?? "") === (candidate.other ?? ""),
        ),
    );
    if (this.rules.length === 0) {
      this.ruleResults = new Map();
      this.dqUserChecks = this.dqUserChecks.filter((check) => !check.id.startsWith("rule."));
      this.refreshScore();
      return;
    }
    try {
      const message = await this.client.evaluateRules(this.rules);
      if (key !== this.ruleKey) return;
      this.ruleResults = new Map(message.results.map((result) => [result.id, result]));
    } catch {
      return;
    }
    const checks = this.rules.map((rule) => {
      const result = this.ruleResults.get(rule.id);
      const column = this.metas.findIndex((meta) => meta.name === rule.column);
      return ruleToCheck(rule, result ?? { id: rule.id, fail: 0, compared: 0, examples: [], error: null }, column === -1 ? null : column);
    });
    this.dqUserChecks = [...this.dqUserChecks.filter((check) => !check.id.startsWith("rule.")), ...checks];
    this.refreshScore();
  }

  private setRules(rules: Rule[]): void {
    this.rules = rules;
    this.saveRulesSession();
    void this.refreshRules();
    this.renderQualityPage();
  }

  private rulesPanel(): HTMLElement {
    const saved = this.savedRules();
    const offer = !this.savedRulesOffered && this.rules.length === 0 && saved.length > 0 ? { count: saved.length } : null;
    return buildRulesPanel(
      {
        accepted: this.rules,
        suggested: this.ruleSuggestions,
        results: this.ruleResults,
        columnNames: this.metas.map((meta) => meta.name),
        savedOffer: offer,
      },
      {
        accept: (rule) => {
          const { suggested: _s, ...kept } = rule;
          this.setRules([...this.rules, kept]);
        },
        acceptAll: () => this.setRules([...this.rules, ...this.ruleSuggestions.map(({ suggested: _s, ...kept }) => kept)]),
        remove: (id) => this.setRules(this.rules.filter((rule) => rule.id !== id)),
        update: (rule) => this.setRules(this.rules.map((existing) => (existing.id === rule.id ? rule : existing))),
        download: () => {
          const blob = new Blob([serialiseRules(this.rules, this.metas)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          Object.assign(document.createElement("a"), { href: url, download: "turbofuzz-rules.json" }).click();
          URL.revokeObjectURL(url);
          this.setAction("Downloaded the rules file");
        },
        load: (text) => {
          const parsed = parseRulesFile(text);
          if ("error" in parsed) {
            this.showError(new Error(parsed.error));
            return;
          }
          this.setRules([...this.rules, ...parsed.file.rules]);
          const matches = parsed.file.fingerprint === schemaFingerprint(this.metas);
          this.showToast(
            `Loaded ${parsed.file.rules.length} rule${parsed.file.rules.length === 1 ? "" : "s"}${parsed.dropped > 0 ? `, skipped ${parsed.dropped} invalid` : ""}${matches ? "" : ". The columns differ from the file the rules were made for; rules for missing columns will show an error."}`,
          );
        },
        applySaved: () => {
          this.savedRulesOffered = true;
          this.setRules(this.savedRules());
        },
        ...ruleListActions({ client: this.client, notify: (message) => this.showToast(message), recode: (name, pairs, label) => this.showToast(label, this.applyFixStep({ kind: "standardise", column: this.metas.findIndex((meta) => meta.name === name), pairs, preview: [] }) ?? undefined) }),
      },
    );
  }

  private historyEnabled(): boolean {
    try {
      return localStorage.getItem("turbofuzz.history.enabled") !== "false";
    } catch {
      return true;
    }
  }

  /** One snapshot per load (rates and counts only), compared with the previous load of this file. */
  private async recordHistory(): Promise<void> {
    if (!this.historyEnabled() || this.datasetName === "" || this.dqScore === null) return;
    const key = `${this.generation}:${this.rowCount}`;
    if (key === this.historyKeyRecorded) return;
    this.historyKeyRecorded = key;
    if (this.historyStore === undefined) this.historyStore = await openIndexedDbStore();
    const store = this.historyStore;
    if (store === null || this.dqScore === null) return;
    const flagged = new Set(this.sensitiveCards().filter((card) => card.dismissed !== true).map((card) => card.name));
    // Until the sensitive scan has run, no category labels are stored at all.
    const metas = this.sensitiveScanned ? this.metas : this.metas.map((meta) => ({ ...meta, categories: null }));
    const rates: Record<string, number> = {};
    for (const [id, result] of this.ruleResults) rates[id] = result.compared === 0 ? 1 : 1 - result.fail / result.compared;
    const snapshot = buildSnapshot(this.datasetName, metas, this.rowCount, this.dqScore, flagged, rates);
    try {
      const existing = await store.list(historyKey(this.datasetName));
      if (!isDuplicateLoad(existing[existing.length - 1], snapshot)) await store.add(snapshot);
      this.historySnapshots = await store.list(historyKey(this.datasetName));
    } catch {
      return;
    }
    this.renderQualityPage();
  }

  private historyPanel(): HTMLElement {
    return buildHistoryPanel(
      { snapshots: this.historySnapshots, enabled: this.historyEnabled() },
      {
        setEnabled: (enabled) => {
          try {
            localStorage.setItem("turbofuzz.history.enabled", String(enabled));
          } catch {
            // Preference only.
          }
          this.renderQualityPage();
        },
        clear: () => {
          void (async () => {
            try {
              await this.historyStore?.clear();
            } catch {
              // Nothing to clear.
            }
            this.historySnapshots = [];
            this.historyKeyRecorded = "";
            this.setAction("Cleared the local history");
            this.renderQualityPage();
          })();
        },
      },
    );
  }

  /** Worth-reviewing findings: the metadata ones plus the worker-counted near duplicates. */
  private reviewList(stats: DatasetStats): Finding[] {
    const list = reviewFindings(this.metas, stats, this.rowCount);
    if (this.nearDuplicate !== null) list.push(this.nearDuplicate);
    return list;
  }

  /** Rows equal on every column except an id column; counted once per load, off the main thread. */
  private refreshNearDuplicates(): Promise<void> {
    const ids = idLikeColumns(this.metas, this.rowCount);
    const compared = columnsIgnoring(this.metas, ids);
    const key = `${this.generation}:${this.rowCount}:${ids.join(",")}`;
    if (key === this.nearDuplicateKey) return this.nearDuplicateRun ?? Promise.resolve();
    this.nearDuplicateKey = key;
    this.nearDuplicate = null;
    const hadCount = this.nearDuplicateCount !== null;
    this.nearDuplicateCount = null;
    if (ids.length === 0 || compared.length === 0) {
      this.nearDuplicateRun = null;
      if (hadCount) this.refreshScore(true);
      return Promise.resolve();
    }
    const run = (async (): Promise<void> => {
      try {
        const message = await this.client.countKeyDuplicates(compared, true);
        if (key !== this.nearDuplicateKey) return;
        this.nearDuplicate = nearDuplicateFinding(this.metas, ids, compared, message.duplicateRows, message.duplicateGroups);
        this.nearDuplicateCount = {
          rows: message.duplicateRows,
          groups: message.duplicateGroups,
          ignored: ids.map((column) => `“${this.metas[column]?.name ?? "?"}”`).join(", "),
        };
      } catch {
        return;
      }
      // The count arrives after the first score: no "▼" delta, the score was not changed by a step.
      this.refreshScore(true);
    })();
    this.nearDuplicateRun = run;
    return run;
  }

  /** The Quality page's own counts (null until the score exists), shared with the Overview. */
  private issueSummary(): { fix: number; review: number } | null {
    const score = this.dqScore;
    const stats = this.latestStats;
    if (score === null || stats === null) return null;
    const issues = buildIssues({
      score,
      metas: this.metas,
      rowCount: this.rowCount,
      review: this.reviewList(stats),
      sensitiveColumns: new Set(),
    });
    return {
      fix: issues.filter((issue) => issue.severity === "fix").length,
      review: issues.filter((issue) => issue.severity === "review").length,
    };
  }

  private renderQualityPage(): void {
    const score = this.dqScore;
    const stats = this.latestStats;
    if (score === null || stats === null) {
      this.qaNudge.update(null);
      this.cleanPage?.render(null);
      return;
    }
    const sensitiveColumns = new Set(
      this.sensitiveCards()
        .filter((card) => card.dismissed !== true && (card.confirmed === true || card.confidence !== "low"))
        .map((card) => card.column),
    );
    const issues = buildIssues({
      score,
      metas: this.metas,
      rowCount: this.rowCount,
      review: this.reviewList(stats),
      sensitiveColumns,
    });
    if (score.overall !== null) this.qaNudge.update({ key: `${this.datasetName}:${this.generation}`, score: score.overall, fix: issues.filter((i) => i.severity === "fix").length, review: issues.filter((i) => i.severity === "review").length });
    // Before any step the data is the raw load: keep its quality as the "before" (late counts refine it).
    // Issues marked "not a problem" are progress too: the raw load leaves them in, and each is a step.
    const capture = (at: DQScore, list: readonly PageIssue[]): DQBaseline => {
      const open = list.filter((issue) => issue.severity !== "info");
      const byGroup = groupIssues(open);
      return captureBaseline({ score: at, metas: this.metas, rowCount: this.rowCount, rowsAffected: this.rowsAffected?.count ?? null, duplicateRows: stats.duplicateRows, groups: byGroup.map((entry) => entry.group.id), groupIssues: Object.fromEntries(byGroup.map((entry) => [entry.group.id, entry.issues.map((issue) => issue.id)])), issues: open.length });
    };
    const current = capture(score, issues);
    const marks = Object.values(getReviewed(this.datasetName));
    const recipe = this.stepEntries().map((entry) => entry.label);
    const steps = [...recipe, ...marks.map((mark) => `Not a problem: ${mark.title}`)];
    if (recipe.length === 0) {
      const raw = marks.length === 0 ? score : this.scoreWith(stats, {});
      this.dqBaseline = marks.length === 0 ? current : capture(raw, buildIssues({ score: raw, metas: this.metas, rowCount: this.rowCount, review: this.reviewList(stats), sensitiveColumns }));
    }
    this.dqCurrent = current;
    this.scoreTrail = advanceTrail(this.scoreTrail, steps, score.overall);
    if (this.cleanPage === null) return; // Built on first open; the issues above still feed the table's nudge.
    const input = {
      score,
      rowCount: this.rowCount,
      visibleRowCount: this.resultCount,
      stats,
      columnNames: this.metas.map((meta) => meta.name),
      issues,
      rowsAffected: this.rowsAffected,
      datasetKey: `${this.datasetName}:${this.generation}`,
      sensitive: this.sensitiveCards(),
      sensitiveScanned: this.sensitiveScanned,
      freshness: this.freshnessColumns(),
      baseline: this.dqBaseline,
      current,
      steps: this.scoreTrail.map((entry) => ({ label: trailLabel(entry), overall: entry.overall })),
    };
    this.cleanPage?.render(input);
    void this.refreshRowsAffected();
    if (this.view !== "clean") return;
    const key = [
      this.datasetName,
      this.rowCount,
      this.resultCount,
      this.metas.map((meta) => `${meta.name}:${meta.type}:${meta.stats.nulls}`).join("|"),
    ].join("~");
    if (key !== this.advancedKey) {
      this.advancedKey = key;
      void this.loadAdvancedQualitySignals(key);
    }
    this.appendAdvancedQualitySection();
  }

  /**
   * Unique quality signals that used to live in the Reports Quality tab:
   * co-missingness, drift between row halves, near-duplicate clusters and text
   * profiles. Functional dependencies moved to the Outliers Relationships tab.
   */
  private async loadAdvancedQualitySignals(key: string): Promise<void> {
    if (this.advancedLoading) return;
    this.advancedLoading = true;
    const token = ++this.advancedToken;
    this.advancedFindings = [];
    this.appendAdvancedQualitySection();
    const textColumns = this.metas
      .map((meta, index) => ({ meta, index }))
      .filter((entry) => entry.meta.type === "string")
      .slice(0, 3);
    try {
      const [coMissing, distribution, similar, ...texts] = await Promise.all([
        this.client.getCoMissingness().catch(() => null),
        this.client.getDistributionChanges().catch(() => null),
        this.client.getSimilarClusters().catch(() => null),
        ...textColumns.map((entry) =>
          this.client.getTextProfile(entry.index).catch(() => null),
        ),
      ]);
      if (token !== this.advancedToken || key !== this.advancedKey) return;
      const findings: Finding[] = [];
      if (coMissing !== null) {
        findings.push(
          ...coMissingnessFindings(
            coMissing.columns,
            coMissing.labels,
            coMissing.nullCells,
            coMissing.pairs,
          ).map((finding) => ({ ...finding, scope: "rows" as const })),
        );
      }
      if (distribution !== null && distribution.changes.length > 0) {
        findings.push(
          ...distributionFindings(distribution.changes).map((finding) => ({
            ...finding,
            scope: "rows" as const,
          })),
        );
      }
      if (similar !== null && similar.entries.length > 0) {
        const covered = similar.entries.filter((entry) => {
          const variants = this.metas[entry.column]?.variants;
          return (
            variants !== null &&
            variants !== undefined &&
            (this.metas[entry.column]?.similarGroups ?? 0) <= variants.groups
          );
        });
        const entries = similar.entries.filter((entry) => !covered.includes(entry));
        findings.push(
          ...similarClusterFindings(entries).map((finding) => ({
            ...finding,
            scope: "rows" as const,
          })),
        );
      }
      const profiles = texts.filter(
        (profile): profile is NonNullable<typeof profile> => profile !== null,
      );
      if (profiles.length > 0) {
        findings.push(
          ...textProfileFindings(
            profiles.map((profile) => ({
              column: profile.column,
              label: profile.label,
              profile: profile.profile,
            })),
          ).map((finding) => ({ ...finding, scope: "dataset" as const })),
        );
      }
      findings.sort(
        (a, b) =>
          (b.severity === "fix" ? 2 : b.severity === "review" ? 1 : 0) -
            (a.severity === "fix" ? 2 : a.severity === "review" ? 1 : 0) ||
          b.impact.rows - a.impact.rows,
      );
      this.advancedFindings = findings;
    } finally {
      if (token === this.advancedToken) {
        this.advancedLoading = false;
        this.appendAdvancedQualitySection();
        if (key !== this.advancedKey) void this.loadAdvancedQualitySignals(this.advancedKey);
      }
    }
  }

  private appendAdvancedQualitySection(): void {
    this.cleanPage?.setAdvanced(buildAdvancedSection(this.advancedLoading, this.advancedFindings, (finding) => this.runFinding(finding)));
  }

  /** How the header row was found, in words, for the provenance block. */
  private headerText(layout: HeaderLayout | undefined): string {
    if (layout === undefined) return this.headersCheckbox.checked ? "found automatically" : "none: columns named automatically";
    const rows = (n: number): string => `${n} row${n === 1 ? "" : "s"}`;
    const under = (layout.skipAfter ?? 0) > 0 ? `, ${rows(layout.skipAfter ?? 0)} skipped under it` : "";
    const end = layout.dataEnd ?? "auto";
    const ending =
      end === "auto"
        ? ""
        : end === "file"
          ? ", data to the last row"
          : end === "blank"
            ? ", data ends at the first blank row"
            : `, data ends at row ${end}`;
    const cols = (layout.skipColumns?.length ?? 0) > 0 ? `, ${layout.skipColumns!.length} column${layout.skipColumns!.length === 1 ? "" : "s"} left out` : "";
    return layout.headerRows === 0
      ? `none, as chosen: ${rows(layout.skipRows)} skipped, columns named automatically${ending}${cols}`
      : `chosen by hand: ${rows(layout.skipRows)} skipped, ${rows(layout.headerRows)} of header${under}${ending}${cols}`;
  }

  /** Remembers where the table that just loaded came from; a re-read of the same source keeps its files. */
  private recordSource(loaded: LoadedMessage): void {
    this.readDelimiter = loaded.delimiter;
    const context = this.loadContext;
    this.loadContext = null;
    const pending = context?.reuse === true ? null : this.pendingUpload;
    this.pendingUpload = null;
    const previous = this.sourceFacts;
    const kept = pending === null ? previous : null;
    const kind = pending?.kind ?? kept?.kind ?? "file";
    const handles = pending?.handles ?? kept?.handles ?? [];
    const label = context?.name ?? loaded.name;
    this.sourceFacts = {
      kind,
      handles,
      // A file that held several tables: which one was read.
      inside: kind === "file" && handles.length === 1 && label !== handles[0]!.name ? label : null,
      encoding: loaded.encoding === null ? null : loaded.encoding === "utf-8" ? "UTF-8" : loaded.encoding,
      delimiter: delimiterLabel(loaded.delimiter),
      delimiterChosen: this.delimiterSelect.value !== "auto",
      header: context?.header ?? "found automatically",
      rows: loaded.rowCount,
      columns: loaded.columnCount,
      sampled: context?.sampled ?? null,
    };
  }

  /**
   * The provenance block: the source file(s) and their SHA-256, worked out now by reading each
   * again (so loading stays fast), how it was read, what changed since, and the settings in force.
   */
  private async sourceProvenance(score: DQScore): Promise<ReportProvenance | undefined> {
    const facts = this.sourceFacts;
    if (facts === null) return undefined;
    if (facts.handles.some((handle) => handle.fingerprint === null && (handle.bytes ?? 0) > 50 * 1024 * 1024)) {
      this.setAction("Fingerprinting the source file…");
    }
    const files: ProvenanceFile[] = [];
    // One at a time: each is read whole, and two large files at once would double the memory.
    for (const handle of facts.handles) {
      handle.fingerprint ??= fingerprintBytes(handle.read, handle.bytes);
      const print = await handle.fingerprint;
      files.push({
        name: handle.name,
        bytes: handle.bytes,
        modified: handle.modified === null ? null : new Date(handle.modified).toISOString(),
        sha256: print.sha256,
        hashNote: print.note,
      });
    }
    return buildProvenance({
      kind: facts.kind,
      files,
      inside: facts.inside,
      encoding: facts.encoding,
      delimiter: facts.delimiter,
      delimiterChosen: facts.delimiterChosen,
      header: facts.header,
      rowsRead: facts.rows,
      columnsRead: facts.columns,
      sampled: facts.sampled,
      missingWords: builtInNullTokens(),
      columnOverrides: this.metas
        .filter((meta) => meta.nullPolicy.extra.length > 0 || meta.nullPolicy.keep.length > 0)
        .map((meta) => ({ column: meta.name, counted: [...meta.nullPolicy.extra], kept: [...meta.nullPolicy.keep] })),
      steps: this.stepEntries().map((entry) => entry.label),
      rowsNow: this.rowCount,
      columnsNow: this.metas.length,
      scoreVersion: SCORE_VERSION,
      weights: Object.fromEntries(score.dimensions.map((dimension) => [dimension.dimension, dimension.weight])),
      defaultWeights: DEFAULT_DQ_CONFIG.weights,
      bands: { good: this.dqConfig.bandGood ?? DEFAULT_DQ_CONFIG.bandGood, fair: this.dqConfig.bandFair ?? DEFAULT_DQ_CONFIG.bandFair },
      optionalColumns: score.optionalColumns.map((column) => this.metas[column]?.name).filter((name): name is string => name !== undefined),
      reviewedChecks: Object.keys(getReviewed(this.datasetName)).length,
      freshness:
        this.freshnessRule === null
          ? null
          : `${this.metas[this.freshnessRule.column]?.name ?? "a date column"} no older than ${this.freshnessRule.days} day${this.freshnessRule.days === 1 ? "" : "s"}`,
      rules: this.rules.length,
      tool: { version: APP_VERSION, build: APP_BUILD, built: APP_BUILD_DATE },
    });
  }

  /** The report with its extra sections; flagged columns contribute counts only. */
  /** The raw load, the data now and the score after each step, for the reports. */
  private cleaningForExport(before: DQBaseline, after: DQBaseline): { before: DQBaseline; after: DQBaseline; steps: { label: string; overall: number | null }[] } {
    return { before, after, steps: this.scoreTrail.map((entry) => ({ label: trailLabel(entry), overall: entry.overall })) };
  }

  private buildReport(score: DQScore, provenance?: ReportProvenance): DQReport {
    const stats = this.latestStats;
    const sensitiveCards = this.sensitiveCards().filter((card) => card.dismissed !== true);
    const flagged = new Set(sensitiveCards.map((card) => card.column));
    const issues =
      stats === null
        ? []
        : buildIssues({
            score,
            metas: this.metas,
            rowCount: this.rowCount,
            review: this.reviewList(stats),
            sensitiveColumns: flagged,
          });
    const health = buildColumnHealth(this.metas, issues, this.rowCount, flagged, score);
    return buildDQReport(
      score,
      this.datasetName === "" ? "dataset" : this.datasetName,
      this.rowCount,
      this.metas.length,
      new Date().toISOString(),
      {
        bandReason: score.bandReason,
        sensitiveColumns: flagged,
        ...(provenance === undefined ? {} : { provenance }),
        ...(this.dqBaseline === null || this.dqCurrent === null ? {} : { cleaning: this.cleaningForExport(this.dqBaseline, this.dqCurrent) }),
        issues: issues.map((issue) => ({
          severity: issue.severity,
          title: issue.title,
          evidence: issue.evidence,
          rows: issue.rows,
          column: issue.column,
        })),
        columnTable: health.map((entry) => ({
          column: entry.column,
          name: entry.name,
          type: entry.type,
          score: entry.score?.score ?? null,
          fill: this.rowCount === 0 ? 0 : (this.rowCount - (this.metas[entry.column]?.stats.nulls ?? 0)) / this.rowCount,
        })),
        sensitive: sensitiveCards.map((card) => ({ name: card.name, class: card.class, label: card.label })),
        rules: this.rules.map((rule) => {
          const result = this.ruleResults.get(rule.id);
          return { text: describeRule(rule), severity: rule.severity, fail: result?.fail ?? 0, compared: result?.compared ?? 0 };
        }),
        trend: this.historySnapshots.map((snapshot) => ({ at: snapshot.at, overall: snapshot.overall })),
      },
    );
  }

  private maskedColumns(): number[] {
    return this.sensitiveCards()
      .filter((card) => card.dismissed !== true)
      .map((card) => card.column);
  }

  /** exceptions.csv from the worker: one row per failing cell; sensitive values masked by default. */
  private async downloadExceptions(includeRaw: boolean): Promise<void> {
    if (this.rowCount > 100_000 && !window.confirm(`This is a large file (${this.rowCount.toLocaleString()} rows). Building the exceptions file may take a few seconds. Continue?`)) return;
    try {
      const message = await this.client.getExceptions(
        this.maskedColumns(),
        includeRaw,
        this.dqScore?.optionalColumns ?? [],
        null,
      );
      const blob = new Blob([message.csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${safeFileName(this.datasetName === "" ? "dataset" : this.datasetName)}-exceptions.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      this.setAction(`Downloaded ${message.count.toLocaleString()} exceptions`);
    } catch {
      this.setAction("Could not build the exceptions file");
    }
  }

  /**
   * The formatted Excel data-quality report of the whole file: the Quality page's own
   * results (score, issues, column health, rules, sensitive columns) plus the failing
   * cells, which the worker samples per check while it writes the workbook.
   * Resolves with a note for the page (empty when there is nothing to add).
   */
  private async downloadQualityWorkbook(includeRaw: boolean): Promise<string> {
    if (this.dqScore === null || this.latestStats === null) return "Load a file first.";
    // The sensitive scan runs after a load; a report taken before it ends would say "none"
    // and leave names unmasked. Wait for it (a restarted scan is waited for too, a few times at most).
    for (let tries = 0; tries < 3 && !this.sensitiveScanned && this.sensitiveScan !== null; tries++) {
      this.setAction("Waiting for the sensitive-data scan to finish…");
      await this.sensitiveScan.done.catch(() => undefined);
      await Promise.resolve();
    }
    // The repeated-rows count feeds Uniqueness; read the score only once it is in.
    if (this.nearDuplicateRun !== null) {
      this.setAction("Counting repeated rows…");
      await this.nearDuplicateRun;
    }
    const score = this.dqScore;
    const stats = this.latestStats;
    if (score === null || stats === null) return "Load a file first.";
    this.setAction("Building the Excel data-quality report…");
    const report = this.buildReport(score, await this.sourceProvenance(score));
    const cards = this.sensitiveCards().filter((card) => card.dismissed !== true);
    const flagged = new Set(cards.map((card) => card.column));
    const hide = (column: number, value: string): string => (flagged.has(column) && !includeRaw ? maskValue(value) : value);
    const review = this.reviewList(stats);
    const issues = buildIssues({ score, metas: this.metas, rowCount: this.rowCount, review, sensitiveColumns: flagged });
    const health = new Map(buildColumnHealth(this.metas, issues, this.rowCount, flagged, score).map((entry) => [entry.column, entry]));
    const dimensionLabel = new Map(score.dimensions.map((d) => [d.dimension, d.label]));
    const workbookIssues: WorkbookIssue[] = issues.map((issue) => ({
      severity: issue.severity,
      dimension:
        issue.check === undefined
          ? issue.kind === "duplicates" || issue.kind === "keyDuplicates"
            ? "Uniqueness"
            : "Review"
          : (dimensionLabel.get(issue.check.dimension) ?? issue.check.dimension),
      column: issue.columnName,
      title: issue.title,
      evidence: issue.column !== null && flagged.has(issue.column) && !includeRaw ? "" : issue.evidence,
      impact: issue.impact,
      rows: issue.rows,
      fix: issue.fixLabel,
    }));
    const columns: WorkbookColumn[] = [];
    const variants: WorkbookVariants[] = [];
    this.metas.forEach((meta, index) => {
      if (meta.role === "provenance") return;
      const entry = health.get(index);
      const s = meta.stats;
      const columnScore = entry?.score?.score ?? null;
      columns.push({
        name: meta.name,
        type: meta.type,
        typeLabel: TYPE_LABELS[meta.type],
        meaning: SEMANTIC_WORDS[meta.semantic?.type ?? "unknown"] ?? "",
        score: columnScore === null ? null : Math.round(columnScore),
        nulls: s.nulls,
        distinct: s.distinct,
        min: s.min,
        max: s.max,
        mean: s.mean,
        minLength: s.minLength,
        maxLength: s.maxLength,
        top: s.topValues.slice(0, 3).map((t) => ({ label: hide(index, t.label), count: t.count })),
        example: s.samples[0] === undefined ? "" : hide(index, s.samples[0]),
        fixRows: entry?.fixRows ?? 0,
        reviewRows: entry?.reviewRows ?? 0,
        flags: entry?.chips ?? [],
        sensitive: flagged.has(index),
      });
      for (const group of meta.variants?.examples ?? []) {
        variants.push({ column: meta.name, spellings: group.spellings.map((sp) => ({ value: hide(index, sp.value), count: sp.count })) });
      }
    });
    const relations: WorkbookRelation[] = review
      .filter((finding) => finding.impact.columns.length >= 2)
      .map((finding) => ({
        kind: RELATION_KINDS[finding.report] ?? "Related columns",
        columns: finding.impact.columns.map((column) => this.metas[column]?.name ?? "?"),
        title: finding.title,
        rows: finding.impact.rows,
      }));
    const input: QualityWorkbookInput = {
      report,
      created: new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }),
      issues: workbookIssues,
      columns,
      relations,
      variants,
      sensitiveExamples: Object.fromEntries(cards.map((card) => [card.name, includeRaw ? card.revealed : card.examples])),
      rawValues: includeRaw && flagged.size > 0,
    };
    try {
      const message = await this.client.qualityReportXlsx(input, [...flagged], includeRaw, score.optionalColumns);
      const blob = new Blob([message.bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${safeFileName(this.datasetName === "" ? "dataset" : this.datasetName)}-dq-report.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
      this.setAction(`Downloaded the Excel data-quality report (${Math.round(message.ms).toLocaleString()} ms)`);
      const { total, written } = message.exceptions;
      return written < total
        ? `Saved. The Exceptions sheet lists ${written.toLocaleString()} of ${total.toLocaleString()} failing cells (up to 500 per check); the exceptions CSV has them all.`
        : "";
    } catch {
      this.setAction("Could not build the Excel report");
      throw new Error("Could not build the Excel report.");
    }
  }

  /** DQ report export (plan §6): report file + pipeline-format emitters. */
  private async exportQuality(kind: DQExportKind): Promise<boolean> {
    const score = this.dqScore;
    if (score === null) return false;
    const report = this.buildReport(score, await this.sourceProvenance(score));
    if (kind === "html") {
      const blob = new Blob([dqReportHtml(report)], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${safeFileName(this.datasetName === "" ? "dataset" : this.datasetName)}-dq-report.html`;
      anchor.click();
      URL.revokeObjectURL(url);
      this.setAction("Downloaded the data-quality report (HTML)");
      return true;
    }
    let text: string;
    if (kind === "markdown") {
      text = dqReportMarkdown(report);
    } else {
      const emitted = emitDQChecks(
        this.metas,
        this.datasetName === "" ? "dataset" : this.datasetName,
      );
      const body = emitted[kind];
      text =
        emitted.support.length === 0
          ? body
          : `${body}\n# Support notes — not translated:\n${emitted.support
              .map((line) => `# - ${line}`)
              .join("\n")}\n`;
    }
    const ok = await copyText(text);
    this.setAction(ok ? `Copied the DQ ${kind} export` : "Clipboard blocked — copy failed");
    return ok;
  }

  /**
   * The toolbar's one "Issues · N ▾" control, as the column headers have: its menu shows the rows for each issue
   * (duplicates, missing cells, outliers), then the fixes. A fix with choices of its own opens them from the same
   * button. N counts issues, not fixes, so placeholders and their blank-them fix count once.
   */
  private renderHealthGroup(): void {
    clear(this.healthHost);
    const stats = this.latestStats;
    if (stats === null) {
      this.healthChipCount = 0;
      this.syncPaletteExample();
      this.syncResearchTabs();
      return;
    }
    const views: { kind: SpecialKind; label: string; title: string }[] = [];
    const fixes: { label: string; title: string; run: (anchor: HTMLElement) => void }[] = [];
    const tokenTotals = new Map<string, number>();
    for (const meta of this.metas) {
      for (const token of meta.nullTokens) {
        if (token.label !== "" && token.count > 0) {
          tokenTotals.set(token.label, (tokenTotals.get(token.label) ?? 0) + token.count);
        }
      }
    }
    const placeholderTotal = [...tokenTotals.values()].reduce((sum, value) => sum + value, 0);
    if (stats.duplicateRows > 0) {
      views.push({
        kind: "duplicates",
        label: `View duplicates · ${stats.duplicateRows.toLocaleString()}`,
        title: "Show rows that belong to a duplicate group",
      });
      fixes.push({
        label: "Remove duplicates…",
        title: `Remove duplicate rows — ${stats.duplicateRows.toLocaleString()} redundant rows`,
        run: (anchor) => openDedupeMenu(anchor, stats, (keep) => this.dropDuplicates(keep)),
      });
    }
    const columnsWithNulls = this.metas
      .map((meta, index) => ({ meta, index, count: meta.stats.nulls }))
      .filter((entry) => entry.count > 0);
    views.push(...missingViews(this.metas)); // Empty cells and junk text are shown apart.
    // Placeholders first: blanking them is the one-click fix, and filling comes after.
    if (placeholderTotal > 0) {
      const ranked = [...tokenTotals.entries()].sort((a, b) => b[1] - a[1]).map(([label]) => label);
      const examples = ranked.slice(0, 3).map((label) => `“${label}”`).join(", ");
      fixes.push({
        label: `Blank ${placeholderTotal.toLocaleString()} junk text ${placeholderTotal === 1 ? "cell" : "cells"}`,
        title: `Blank ${placeholderTotal.toLocaleString()} junk text cells (${examples}) across all columns. Filters and charts then treat them as missing instead of real categories. Undo is in the Recipe.`,
        run: () =>
          this.confirmFix(
            `Convert ${placeholderTotal.toLocaleString()} placeholders to missing?`,
            `Values such as ${examples} will become empty cells in every affected column. This is recorded in the Recipe and can be undone.`,
            "Convert to missing",
            () => this.applyNullPolicyAll(ranked, []),
          ),
      });
    }
    if (columnsWithNulls.length > 0) {
      fixes.push({
        label: placeholderTotal > 0 ? "Fill missing cells…" : "Fill empty cells…",
        title: "Fill the empty cells in one click: median or mean for numbers, the most common value for text",
        run: (anchor) => openMenu(anchor, this.fillMenuItems(columnsWithNulls.map((entry) => entry.index))),
      });
    }
    if (stats.valueAnomalyRows > 0) {
      views.push({
        kind: "valueAnomalies",
        label: `View outliers · ${stats.valueAnomalyRows.toLocaleString()}`,
        title: "Show rows with a value outside the column fence",
      });
      const outlierColumns = this.metas
        .map((meta, index) => ({ meta, index, count: meta.anomalyCounts.values }))
        .filter((entry) => entry.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);
      if (outlierColumns.length > 0) {
        fixes.push({
          label: "Fix outliers…",
          title: "Quick fixes for the columns with the most value outliers",
          run: (anchor) => openMenu(anchor, this.outlierMenuItems(outlierColumns.map((entry) => entry.index))),
        });
      }
    }
    const count = views.filter((view) => view.kind !== "blanks").length; // Empty cells and junk text are one issue, shown as two views.
    if (count > 0) {
      const button = el(
        "button",
        {
          class: "ghost small health-issues",
          type: "button",
          "aria-haspopup": "menu",
          title: `${views.map((view) => view.label).join(", ")} — click to show the rows or fix them`,
        },
        [`Issues · ${count.toLocaleString()} ▾`],
      ) as HTMLButtonElement;
      if (placeholderTotal > 0) button.classList.add("placeholder-action");
      button.addEventListener("click", () => {
        const items: MenuItem[] = [{ label: "Show rows", heading: true, action: () => undefined }];
        for (const view of views) {
          items.push({ label: view.label, title: view.title, checked: this.specials.has(view.kind) || undefined, action: () => this.viewSpecial(view.kind) });
        }
        if (fixes.length > 0) items.push({ label: "Fix", heading: true, action: () => undefined });
        for (const fix of fixes) items.push({ label: fix.label, title: fix.title, action: () => fix.run(button) });
        openMenu(button, items);
      });
      this.healthHost.append(button);
    }
    this.healthChipCount = count;
    this.healthHost.classList.toggle("hidden", this.view === "overview" || count === 0);
    this.syncHealthChips();
    this.syncPaletteExample();
    this.syncResearchTabs();
  }

  /** Greys the research tabs this table has nothing for (no dates, no coordinates), with the reason on hover. */
  private syncResearchTabs(): void {
    const gaps = researchGaps(this.metas, this.rowCount);
    for (const view of RESEARCH_VIEWS) this.tabs?.setUnavailable(view, gaps[view] ?? null);
  }

  /**
   * The top bar's command button names a real command for this table ("Enter a command, e.g. fill
   * [neighbourhood]"), the one the bar would suggest first. Redrawn with the issues, which is when it can change.
   */
  private syncPaletteExample(): void {
    const example = commandExample(this.metas) ?? "";
    if (example === this.paletteExample) return;
    this.paletteExample = example;
    this.paletteLabel.replaceChildren(
      ...(example === "" ? ["Enter a command"] : ["Enter a command, e.g. ", ...usageParts(example, this.metas)]),
    );
  }

  private syncHealthChips(): void {
    const button = this.healthHost.querySelector<HTMLElement>(".health-issues");
    if (button === null) return;
    const on = [...this.specials].some((kind) => ["duplicates", "nulls", "blanks", "junkText", "valueAnomalies"].includes(kind));
    button.classList.toggle("active", on);
  }

  /** `⋯` menu on the Table and Chart lenses: Stats Report and friends. */
  private openMoreMenu(anchor: HTMLElement): void {
    openMenu(anchor, [
      {
        label: "Stats Report",
        title: "Full per-column statistics",
        action: () => this.openStats(),
      },
    ]);
  }

  /** The Pivot View opens with the Filters pane minimised, for room; leaving puts the pane back as it was. */
  private syncPivotFilters(view: ViewId): void {
    if (view === "views") {
      if (this.pivotPageOpen) return;
      this.pivotPageOpen = true;
      this.filtersBeforePivot = this.sidebarCollapsed;
      this.setSidebarCollapsed(true, false);
      return;
    }
    this.pivotPageOpen = false;
    if (this.filtersBeforePivot !== null) this.setSidebarCollapsed(this.filtersBeforePivot, false);
    this.filtersBeforePivot = null;
  }

  private setSidebarCollapsed(collapsed: boolean, remember = true): void {
    this.sidebarCollapsed = collapsed;
    this.sidebarEl.classList.toggle("collapsed", collapsed);
    this.sidebarToggle.textContent = collapsed ? "»" : "«";
    this.sidebarToggle.title = collapsed ? "Show filters" : "Collapse filters";
    this.table?.syncFiltersToggle();
    if (!remember) return;
    // Set by hand on the Pivot View, it stays that way on leaving.
    this.filtersBeforePivot = null;
    try {
      sessionStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Persisting the preference is best-effort.
    }
  }

  private readSidebarCollapsed(): boolean | null {
    try {
      const raw = sessionStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      return raw === null ? null : raw === "true";
    } catch {
      return null;
    }
  }

  private toggleColumnTiles(): void {
    this.tilesOn = !this.tilesOn;
    try {
      sessionStorage.setItem(COLUMN_TILES_KEY, String(this.tilesOn));
    } catch {
      // Persisting the preference is best-effort.
    }
    this.syncColumnTiles();
  }

  /** Shows/hides the column tile strip for the current view and refreshes it. */
  private syncColumnTiles(): void {
    this.tilesButton.classList.toggle("hidden", this.view !== "table");
    this.tilesButton.classList.toggle("active", this.tilesOn);
    this.tilesButton.setAttribute("aria-pressed", this.tilesOn ? "true" : "false");
    const visible = this.tilesOn && this.view === "table";
    this.columnsStrip.classList.toggle("hidden", !visible);
    if (visible) this.renderColumnStrip();
  }

  private renderColumnStrip(): void {
    clear(this.columnsStrip);
    this.metas.forEach((meta, index) => {
      let card: HTMLElement;
      card = buildColumnCard(meta, index, () => this.openStripMenu(index, card));
      this.columnsStrip.append(card);
    });
  }

  /** Column tile menu: Filter · Chart · Clean (plus Drop for empty columns). */
  private openStripMenu(column: number, anchor: HTMLElement): void {
    const meta = this.metas[column];
    const items: { label: string; title?: string; action: () => void }[] = [
      { label: "Filter", action: () => this.focusFilterColumn(column) },
      { label: "Chart", action: () => this.setView("chart") },
      { label: "Clean", action: () => this.openClean(column, "values") },
    ];
    if (meta !== undefined && this.rowCount > 0 && meta.stats.nulls === this.rowCount) {
      items.push({
        label: "Drop empty column",
        title: "Remove this column — it is empty in every row, tracked as a transform step",
        action: () => this.dropEmptyColumns([column]),
      });
    }
    openMenu(anchor, items);
  }

  private filterChipLabel(filter: ColumnFilter, type?: ColumnType): string {
    switch (filter.kind) {
      case "text":
        return filter.query === "" ? "…" : `“${filter.query}”`;
      case "range": {
        // Dates are filtered as UTC milliseconds; show them as dates (with the clock for datetimes).
        const bound = (value: number): string =>
          type === "date" || type === "datetime"
            ? new Date(value).toISOString().slice(0, type === "date" ? 10 : 16).replace("T", " ")
            : value.toLocaleString();
        return `${filter.min === null ? "−∞" : bound(filter.min)} – ${filter.max === null ? "∞" : bound(filter.max)}`;
      }
      case "compare": {
        const op = {
          eq: "=",
          ne: "≠",
          gt: ">",
          gte: "≥",
          lt: "<",
          lte: "≤",
          aboveAvg: "above average",
          belowAvg: "below average",
          outside: "outside",
        }[filter.op];
        if (filter.op === "outside" && filter.value !== undefined && filter.value2 !== undefined) return `outside ${filter.value.toLocaleString()} – ${filter.value2.toLocaleString()}`;
        return filter.value === undefined ? op : `${op} ${filter.value.toLocaleString()}`;
      }
      case "blank":
        return filter.negate ? "not blank" : "blank";
      case "values":
        return `${filter.selected.length} value${filter.selected.length === 1 ? "" : "s"}`;
    }
  }

  /** Active filters as removable chips in the results bar. */
  private renderFilterChips(): void {
    this.filterChipsEl.replaceChildren();
    const failureTotal = [...this.castFailureCounts.values()].reduce(
      (sum, count) => sum + count,
      0,
    );
    if (this.filters.size === 0 && failureTotal === 0 && this.rowLimit === null) {
      this.filterChipsEl.classList.add("hidden");
      return;
    }
    if (this.rowLimit !== null) {
      const { from, n } = this.rowLimit;
      const text = `${from === "head" ? "First" : "Last"} ${n.toLocaleString()} rows`;
      const chip = el("span", { class: "filter-chip" }, [el("span", { class: "filter-chip-label" }, [text])]);
      const remove = el("button", { class: "filter-chip-remove", type: "button", "aria-label": `Remove ${text}`, title: "Show all rows again" }, ["×"]);
      remove.addEventListener("click", () => this.setRowLimit(null));
      chip.append(remove);
      this.filterChipsEl.append(chip);
    }
    for (const [column, filter] of this.filters) {
      const name = this.metas[column]?.name ?? `Column ${column + 1}`;
      const chip = el("span", { class: "filter-chip" });
      chip.append(
        el("span", { class: "filter-chip-label" }, [`${name} · ${this.filterChipLabel(filter, this.metas[column]?.type)}`]),
      );
      const remove = el(
        "button",
        {
          class: "filter-chip-remove",
          type: "button",
          "aria-label": `Remove the ${name} filter`,
          title: `Remove the ${name} filter`,
        },
        ["×"],
      ) as HTMLButtonElement;
      remove.addEventListener("click", () => this.changeFilter(column, null));
      chip.append(remove);
      this.filterChipsEl.append(chip);
    }
    if (failureTotal > 0) {
      const review = el(
        "button",
        {
          class: "filter-chip cast-failure-chip",
          type: "button",
          title: "Show rows whose values failed the most recent type conversion",
        },
        [`Review cast mismatches (${failureTotal.toLocaleString()})`],
      ) as HTMLButtonElement;
      review.classList.toggle("active", this.specials.has("castFailures"));
      review.addEventListener("click", () => this.viewSpecial("castFailures"));
      this.filterChipsEl.append(review);
    }
    this.filterChipsEl.classList.remove("hidden");
  }

  private focusFilterColumn(column: number): void {
    const from = this.view;
    this.setView("table");
    this.ensureFilters();
    this.setSidebarCollapsed(false);
    this.filterPanel?.focusColumn(column);
    // Filters live on the Table and apply to every page: say so when this took the person off the page they were on.
    if (from !== "table") this.setAction(`Filters live on the Table and apply to every page. Type in the box for “${this.metas[column]?.name ?? "this column"}”, then go back to your page.`);
  }

  /** `+ Add filter`: a searchable column list that opens that column's card. */
  private openAddFilter(anchor: HTMLElement): void {
    const menu = el("div", { class: "context-menu filter-menu", role: "menu" });
    const input = el("input", {
      class: "text-input filter-menu-search",
      type: "search",
      placeholder: "Find a column…",
      spellcheck: "false",
      "aria-label": "Find a column to filter",
    }) as HTMLInputElement;
    const list = el("div", { class: "filter-menu-list" });
    let closed = false;
    const close = (): void => {
      if (closed) return;
      closed = true;
      menu.remove();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
    const onPointerDown = (event: PointerEvent): void => {
      if (!menu.contains(event.target as Node)) close();
    };
    let active = 0;
    let picks: number[] = [];
    const onKey = (event: KeyboardEvent): void => {
      const step = listKey(event.key, active, picks.length);
      if (step.kind === "close") close();
      else if (step.kind === "move") {
        event.preventDefault();
        active = step.active;
        Array.from(list.children).forEach((item, i) => item.classList.toggle("active", i === active));
        list.children[active]?.scrollIntoView({ block: "nearest" });
      } else if (step.kind === "pick") {
        event.preventDefault();
        close();
        this.focusFilterColumn(picks[step.index]!);
      }
    };

    const renderList = (): void => {
      list.replaceChildren();
      // Fuzzy, best match first: "ordr" or "oid" finds order_id.
      const ranked = fuzzyRank(
        this.metas.map((meta, index) => ({ meta, index })),
        input.value,
        (entry) => entry.meta.name,
      );
      picks = ranked.map((entry) => entry.index);
      active = 0;
      ranked.forEach(({ meta, index }, i) => {
        const item = el(
          "button",
          { class: i === 0 ? "context-item active" : "context-item", type: "button", role: "menuitem" },
          [meta.name],
        ) as HTMLButtonElement;
        item.addEventListener("click", () => {
          close();
          this.focusFilterColumn(index);
        });
        list.append(item);
      });
    };
    input.addEventListener("input", renderList);

    menu.append(input, list);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    document.body.append(menu);
    const rect = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`;
    renderList();
    input.focus();
  }

  /** Pushes fresh facet/histogram payloads to the sidebar filters and charts. */
  private applyFacets(
    facets: Record<number, number[]>,
    histograms: Record<number, number[]>,
  ): void {
    this.latestFacets = facets;
    this.latestHistograms = histograms;
    this.filterPanel?.applyResults(facets, histograms);
    this.chartsPanel?.setFiltered(facets, histograms);
    if (this.view === "views") this.viewsPanel?.markStale();
  }

  /** Column metas changed (type/clean/rename) — rebuild chart pickers too. */
  private refreshCharts(): void {
    this.chartsPanel?.setColumns(this.metas);
  }

  private updateCount(count: number, queryMs: number): void {
    this.resultCount = count;
    this.clearFiltersButton.classList.toggle("hidden", !this.filtersActive() && this.rowLimit === null);
    // Every new row set can come with a new order (a filter ends a shuffle).
    this.refreshTableOrder();
    this.table?.refreshViewport();
    this.chartsPanel?.setRowCount(count);
    this.outliersPanel?.setVisibleRowCount(count);
    this.relationshipsPanel?.setVisibleRowCount(count);
    this.clusters?.setData(this.metas, this.rowCount, count, this.view === "clusters");
    this.timeSeries?.setData(this.metas, count);
    this.mapPage?.setData(this.metas, count);
    if (this.cleanPage !== null && this.lastLoaded !== null) this.renderQualityPage();
    this.prepareNote.stop();
    const timeText = formatWait(queryMs);
    const total = this.rowCount;
    const parts: string[] = [];
    if (this.shuffleActive && total > 0 && count < total) {
      parts.push(`${count.toLocaleString()} random rows`);
      parts.push(`sampled from ${total.toLocaleString()}`);
    } else if (total > 0 && count < total) {
      const shownPct = (count / total) * 100;
      const filtered = total - count;
      parts.push(`${count.toLocaleString()} of ${total.toLocaleString()} rows (${shownPct.toFixed(1)}%)`);
      parts.push(`${filtered.toLocaleString()} filtered out`);
    } else {
      parts.push(`${count.toLocaleString()} rows`);
    }
    if (timeText !== null) parts.push(timeText);
    this.countEl.textContent = parts.join(" · ");
    const columnCount = this.metas.length;
    this.countEl.title = `${count.toLocaleString()} matching rows out of ${total.toLocaleString()} (${columnCount} columns)`;
    this.copyButton.disabled = count === 0;
    this.exportButton.disabled = count === 0;
    this.copyButton.title =
      count === 0 ? "No rows match the current filters — nothing to copy" : "Copy filtered rows as CSV";
    this.exportButton.title =
      count === 0
        ? "No rows match the current filters — nothing to export"
        : "Choose a file name and format, then export";
    this.convertTypesButton.disabled = columnCount === 0;
  }

  private updateGuardrail(loaded: LoadedMessage | TransformedMessage, fromFile: boolean): void {
    clear(this.bannerEl);
    const parts: string[] = [];

    if (loaded.type === "loaded") {
      if (this.sampleNote !== null) parts.push(this.sampleNote);
      const { paddedRows, extraCellRows, extraCells } = loaded.ragged;
      if (paddedRows > 0) {
        parts.push(
          `${paddedRows.toLocaleString()} short row${paddedRows === 1 ? "" : "s"} padded with empty cells`,
        );
      }
      if (extraCellRows > 0) {
        parts.push(
          `${extraCellRows.toLocaleString()} row${extraCellRows === 1 ? "" : "s"} with ${extraCells.toLocaleString()} extra cell${extraCells === 1 ? "" : "s"} beyond ${loaded.columnCount} columns — trimmed`,
        );
      }
      const replaced = loaded.ragged.replaced;
      if (replaced !== undefined) {
        parts.push(
          `${replaced.count === 1 ? "1 character" : `${replaced.count.toLocaleString()} characters`} could not be read and show as � (first on line ${replaced.line.toLocaleString()}); the rest of the file is read correctly`,
        );
      }
      const stray = loaded.ragged.strayQuoteLines ?? [];
      if (stray.length > 0) {
        const lines = stray.slice(0, 5).join(", ") + (stray.length > 5 ? ` and ${stray.length - 5} more` : "");
        parts.push(
          `${stray.length === 1 ? "a quote that never closed" : `${stray.length} quotes that never closed`} on line${stray.length === 1 ? "" : "s"} ${lines} — dropped so the rows after read normally; check ${stray.length === 1 ? "that row" : "those rows"}`,
        );
      }
    }

    if (!fromFile && loaded.rowCount > LARGE_PASTE_ROWS) {
      parts.push(
        `large paste (${loaded.rowCount.toLocaleString()} rows) — "Upload file" is faster and more stable`,
      );
    }

    if (parts.length === 0) {
      this.bannerEl.classList.add("hidden");
      return;
    }
    this.bannerEl.append(
      el("span", { class: "banner-text" }, [`Import check: ${parts.join(" · ")}`]),
    );
    const dismiss = el("button", { class: "icon-btn", type: "button", title: "Dismiss" }, ["×"]);
    dismiss.addEventListener("click", () => this.bannerEl.classList.add("hidden"));
    this.bannerEl.append(dismiss);
    this.bannerEl.classList.remove("hidden");
  }

  private showError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.countEl.textContent = `Error: ${message}`;
  }

  private showWarning(text: string): void {
    this.bannerEl.replaceChildren(el("span", { class: "banner-text" }, [text]));
    const dismiss = el("button", { class: "icon-btn", type: "button", title: "Dismiss" }, ["×"]);
    dismiss.addEventListener("click", () => this.bannerEl.classList.add("hidden"));
    this.bannerEl.append(dismiss);
    this.bannerEl.classList.remove("hidden");
  }

  /** Analyse one table or Compare two tables: swaps the card's drop areas and its heading. */
  private setFrontMode(mode: FrontMode): void {
    this.frontSwitch.set(mode);
    this.singlePane.classList.toggle("hidden", mode !== "single");
    this.comparePane.classList.toggle("hidden", mode !== "compare");
    this.joinPane.classList.toggle("hidden", mode !== "join");
    this.frontTitle.textContent = FRONT_COPY[mode].title;
    this.frontSub.textContent = FRONT_COPY[mode].sub;
    this.statusEl.textContent = "";
    this.statusEl.className = "status";
  }

  /** Both sides chosen on the front page: compare them, and open on Spot the difference. */
  private async compareFromFront(a: File, b: File): Promise<void> {
    if (this.lastLoaded !== null) {
      const steps = this.stepEntries().length;
      if (steps > 0) {
        const ok = await openConfirm({
          title: "Compare and clear the loaded table?",
          body: `Comparing loads A in place of “${this.datasetName}”, including its ${steps} Recipe step${steps === 1 ? "" : "s"}. To keep them, Cancel and save the Recipe first.`,
          confirmLabel: "Compare",
          danger: true,
        });
        if (!ok) return;
      }
      this.clearData();
    }
    await this.openCompare(b, a);
  }

  private showPaste(): void {
    const hasData = this.lastLoaded !== null;
    // The front page opens on one table every time.
    this.setFrontMode("single");
    this.pasteView.classList.remove("hidden");
    this.pasteCancel.classList.toggle("hidden", !hasData);
    this.workspace.classList.toggle("hidden", !hasData);
    this.updateNewButton();
  }

  private hidePaste(): void {
    if (this.lastLoaded === null) return;
    this.pasteView.classList.add("hidden");
    this.workspace.classList.remove("hidden");
    this.updateNewButton();
  }

  /**
   * Toolbar button: "New data" opens the load dialog when empty; "Clear data"
   * asks for confirmation, then closes the table and reopens the load dialog.
   */
  private onNewDataClick(): void {
    if (this.lastLoaded === null) {
      this.showPaste();
      return;
    }
    // Say exactly what goes: this cannot be undone.
    const steps = [...this.cleanedColumns.values()].reduce((sum, ops) => sum + ops.length, 0) + this.transformOps.length;
    const filters = this.filters.size + this.specials.size + (this.rowLimit !== null ? 1 : 0);
    const lose = [
      steps > 0 ? `${steps} Recipe step${steps === 1 ? "" : "s"} (cleans, new columns, edited cells)` : "",
      filters > 0 ? `${filters} active filter${filters === 1 ? "" : "s"}` : "",
      "charts, Pivot Views and markers built on it",
    ].filter(Boolean);
    void openConfirm({
      title: steps > 0 ? `Clear “${this.datasetName}” and ${steps} step${steps === 1 ? "" : "s"} of work?` : `Clear “${this.datasetName}”?`,
      body: `This closes the table and cannot be undone. You lose: ${lose.join("; ")}. Your file on disk is not changed.${steps > 0 ? " To keep your steps, Cancel, open Recipe and save them as a recipe file first." : ""}`,
      confirmLabel: steps > 0 ? `Clear data and ${steps} step${steps === 1 ? "" : "s"}` : "Clear data",
      danger: true,
    }).then((confirmed) => {
      if (confirmed) this.clearData();
    });
  }

  /** The answer to "which way round are these dates": kept in Settings for every later file, and this file read again if it changes anything. */
  private async chooseDateOrder(order: "dmy" | "mdy"): Promise<void> {
    updateSettings({ dateOrder: order });
    this.overview?.refreshNextSteps();
    const reading = this.metas.find((meta) => meta.dateAmbiguous === true)?.dateOrder;
    const source = this.importSource;
    if (reading === order || source === null) return;
    if (this.stepEntries().length > 0) {
      const confirmed = await openConfirm({
        title: "Read this file again with that date order?",
        body: "Reloading re-reads the file, so the steps in the Recipe will be discarded.",
        confirmLabel: "Reload",
      });
      if (!confirmed) return;
    }
    await source.reload(source.layout);
  }

  /** A setting changed in the panel: what already loaded says what it will take to apply it. */
  /**
   * The Settings number format reaches the table: number columns are written in it, and columns with big values (10,000 and up, so
   * years and small codes stay as they are; ID-like columns stay plain) get thousands separators unless the person turned them off.
   * With no format chosen the separators follow the browser's locale.
   */
  private applyNumberFormatToTable(repaint: boolean): void {
    // Which columns get separators is worked out by the table from each column as it is now (Table.isGrouped).
    if (repaint && this.table !== null) {
      this.table.setLocaleNumbers(readSettings().numberFormat !== "");
      this.table.setGrouping(this.displayGrouping, this.groupingOff);
    }
  }

  /** Whether a column shows thousands separators: the person's choice, else the default rule (big values, not an ID). */
  private groupedNow(column: number): boolean {
    if (this.displayGrouping.has(column)) return true;
    if (this.groupingOff.has(column)) return false;
    return autoGroups(this.metas[column]);
  }

  private onSettingChanged(key: "dateOrder" | "weekStart" | "holidays" | "numberFormat"): void {
    this.overview?.refreshNextSteps();
    if (key === "numberFormat") {
      this.applyNumberFormatToTable(true);
      this.setAction("Number format saved. Numbers on screen are redrawn as they change; open a panel again to see it there.");
      window.dispatchEvent(new Event("resize"));
    }
    if (key === "dateOrder" && this.metas.some((meta) => meta.dateAmbiguous === true)) {
      this.setAction("Date order saved. The dates already loaded were read before it: use Import settings, then Apply and reload, to read this file with it.");
    }
  }

  /** Load more → Append rows: choose the file, confirm when Recipe steps would be folded in, then load it under the data. */
  private pickAppendFile(): void {
    const input = el("input", { type: "file", accept: COMPARE_FILE_TYPES }) as HTMLInputElement;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file !== undefined) void this.appendFile(file);
    });
    input.click();
  }

  private async appendFile(file: File): Promise<void> {
    const reason = unreadableReason(file.name);
    if (reason !== null) {
      this.showToast(reason);
      return;
    }
    const steps = this.stepEntries().length;
    if (steps > 0) {
      const confirmed = await openConfirm({
        title: `Append the rows of “${file.name}”?`,
        body: `The table is rebuilt from what you see now plus the new rows. The ${steps} Recipe step${steps === 1 ? "" : "s"} so far stay in the values but can no longer be undone or replayed. To keep them as a recipe, Cancel and save the Recipe first.`,
        confirmLabel: "Append rows",
      });
      if (!confirmed) return;
    }
    let source;
    try {
      source = await resolveSource(file);
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : `Could not read ${file.name}.`);
      return;
    }
    if (source === null) return;
    if (!(await this.roomFor(source.name, source.buffer, "Append"))) return;
    await this.load({ buffer: source.buffer, name: source.name, source: "file", append: true });
  }

  /**
   * Before adding a file to what is already loaded (compare's B, append): asks
   * when the two together would take more than 85% of what the browser
   * allows one tab. Resolves false when the person would rather not.
   */
  private async roomFor(name: string, buffer: ArrayBuffer, action: "Compare" | "Append"): Promise<boolean> {
    await this.memory.refresh();
    const estimate = estimateFromBuffer(buffer.byteLength, buffer);
    const need = projectLoadBytes(buffer.byteLength, estimate?.cells ?? Math.ceil(buffer.byteLength / 8));
    const used = usedBytes(this.memory.state);
    const limit = this.memory.state.limit.bytes;
    if (used + need <= limit * 0.85) return true;
    return openConfirm({
      title: "This may not fit in memory",
      body: `${action === "Compare" ? "Comparing with" : "Appending"} “${name}” needs about ${formatMemory(need)} more. With the ${formatMemory(used)} already in use that is about ${formatMemory(used + need)}, and this browser allows one tab about ${formatMemory(limit)}. If it runs out, the tab stops and the data is lost.`,
      confirmLabel: `${action} anyway`,
    });
  }

  /** The loaded data as compare mode's A card shows it. */
  private compareSideInfo(): CompareSideInfo {
    return { name: this.datasetName, rowCount: this.rowCount, columns: this.metas.map((meta) => ({ name: meta.name, type: meta.type })) };
  }

  /** Load more → Compare with a file: choose B, then compare mode opens with the loaded data as A. */
  /** What Join two tables needs from the page: load your table (asking before steps are lost), apply the join, report. */
  private joinContext(): JoinFlowContext {
    return {
      client: this.client,
      loadMain: async (file) => {
        const steps = this.lastLoaded === null ? 0 : this.stepEntries().length;
        if (steps > 0 && !(await openConfirm({ title: "Join and clear the loaded table?", body: `Your table loads in place of “${this.datasetName}” and its ${steps} Recipe step${steps === 1 ? "" : "s"}. To keep them, Cancel and save the Recipe first.`, confirmLabel: "Continue", danger: true }))) return false;
        if (this.lastLoaded !== null) this.clearData();
        await this.loadFile(file);
        return this.lastLoaded !== null;
      },
      applyJoin: (op, label) => void (this.setView("table"), this.applyTransform([...this.transformOps, op], label)),
      clearData: () => this.clearData(),
      showError: (message) => this.showToast(message),
    };
  }

  private pickCompareFile(): void {
    const input = el("input", { type: "file", accept: COMPARE_FILE_TYPES }) as HTMLInputElement;
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file !== undefined) void this.openCompare(file);
    });
    input.click();
  }

  /**
   * Opens compare mode over the app. With data loaded it is A; from the
   * front page A and B arrive chosen, are compared straight away and open on
   * Spot the difference. A loads as the app's data, so after Exit the work
   * carries on with A.
   */
  private async openCompare(b?: File, a?: File): Promise<void> {
    if (this.compareMode !== null || this.loading) return;
    const mode = new CompareMode({
      client: this.client,
      memory: this.memory,
      roomFor: (file, buffer) => this.roomFor(file.name, buffer, "Compare"),
      loaded: this.lastLoaded === null ? null : this.compareSideInfo(),
      loadA: async (file) => {
        const before = this.lastLoaded;
        await this.loadFile(file);
        return this.lastLoaded === before || this.lastLoaded === null ? null : this.compareSideInfo();
      },
      checkLayout: (name, buffer) => this.checkLayoutBeforeLoad(bufferLayoutSource(name, buffer, HEADER_PREVIEW_BYTES, HEADER_PREVIEW_ROWS)),
      // Compare is a one-off analysis: leaving it clears both datasets. Work done on A before comparing is lost, so that is asked first.
      confirmExit: async () => {
        const steps = this.lastLoaded === null ? 0 : this.stepEntries().length;
        if (steps === 0) return true;
        return openConfirm({
          title: `Exit compare and clear the data?`,
          body: `Leaving compare mode clears both datasets, including the ${steps} Recipe step${steps === 1 ? "" : "s"} on “${this.datasetName}”. The Recipe can't be saved from compare mode; to keep steps another time, save the Recipe before comparing.`,
          confirmLabel: "Exit and clear",
          danger: true,
        });
      },
      onExit: () => {
        for (const node of behind) node.inert = false;
        this.compareMode = null;
        document.body.classList.remove("compare-active");
        if (this.lastLoaded !== null) this.clearData();
        this.setAction("Compare closed and the data cleared: load a file, or compare two, to start again");
      },
      // Opening B replaces A, so Recipe steps on A are asked about first; A stays as it is.
      confirmDeepDive: async (side) => {
        const steps = this.lastLoaded === null ? 0 : this.stepEntries().length;
        if (side === "a" || steps === 0) return true;
        return openConfirm({
          title: side === "differences" ? `Open the differences and close the comparison?` : `Open B and close the comparison?`,
          body: `${side === "differences" ? "The rows that differ are" : "B is"} loaded in place of “${this.datasetName}”, which is cleared, including its ${steps} Recipe step${steps === 1 ? "" : "s"}. To keep them, Cancel and save the Recipe first.`,
          confirmLabel: side === "differences" ? "Open the differences" : "Open B",
          danger: true,
        });
      },
      onDeepDive: (side, b) => {
        for (const node of behind) node.inert = false;
        this.compareMode = null;
        document.body.classList.remove("compare-active");
        if (side === "a") {
          this.setAction("Comparison closed: A is open for a deep dive. To compare again, use Load more → Compare with a file");
          return;
        }
        if (b === null) return;
        this.clearData();
        const opened = b.resolved === null ? this.loadFile(b.file) : this.load({ buffer: b.resolved.buffer, name: b.resolved.name, source: "file" });
        void opened.then(() => this.setAction(`Comparison closed: ${side === "differences" ? "the differences are" : "B is"} open for a deep dive. To compare again, use Load more → Compare with a file`));
      },
    });
    this.compareMode = mode;
    document.body.classList.add("compare-active");
    // Everything behind compare mode is out of reach: no Tab stops, nothing for a screen reader. Dialogs opened later stay usable.
    const behind = [...document.body.children].filter((node): node is HTMLElement => node instanceof HTMLElement && !node.inert);
    for (const node of behind) node.inert = true;
    document.body.append(mode.element);
    await mode.start(b, a);
  }

  private updateNewButton(): void {
    const hasData = this.lastLoaded !== null;
    this.loadMoreButton.classList.toggle("hidden", !hasData);
    this.newButton.replaceChildren(
      svgIcon(hasData ? '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>' : '<path d="M12 5v14M5 12h14"/>', "new-data-icon"),
      el("span", {}, [hasData ? "Clear data" : "New data"]),
    );
    this.newButton.classList.toggle("danger-ghost", hasData);
    this.newButton.title = hasData
      ? "Close the current table and start over (asks first)"
      : "Load a CSV, Excel, JSON or Parquet file";
  }

  private setImportSource(source: ImportSource | null): void {
    this.importSource = source;
    this.headerRowButton.disabled = source === null;
    void this.refreshHeaderNote();
  }

  /** Says under the Overview title how the header row and the table's edges were read, so a wrong guess is noticed. */
  private async refreshHeaderNote(): Promise<void> {
    const source = this.importSource;
    const hasHeaders = this.headersCheckbox.checked;
    this.recipeRead = null;
    let note: string | null = null;
    // For the Table page's note: a close call on the separator, or settings the person chose.
    let tableNote: { closeCall: string | null; chosen: string | null } | null = null;
    if (source !== null) {
      try {
        const preview = await source.readPreview();
        const whole = source.complete === true || preview.length < HEADER_PREVIEW_ROWS;
        // A source too big to hold whole: its last rows say how many footer rows were left out.
        let tail: string[][] = [];
        if (!whole && source.readTail !== undefined) {
          try { tail = await source.readTail(); } catch { tail = []; }
        }
        if (this.importSource === source) {
          this.recipeRead = { source, preview, tail, whole, hasHeaders };
          // The separator is a guess too: say which one, whether it was chosen, and if another fits nearly as well.
          const split = source.readText === undefined ? null : this.readDelimiter;
          const notes = await splitNotes(describeHeader(preview, source.layout, whole, hasHeaders), source, split, this.delimiterSelect.value === "auto");
          note = notes.overview;
          tableNote = notes;
          // The notes above the table sometimes say what a code means ("A value of '-9' is used for a missing value").
          this.overview?.setStatedCodes(statedMissingCodes(preview.slice(0, detectTable(preview, source.layout ?? undefined).skipRows)));
        }
      } catch {
        note = null;
      }
    }
    if (this.importSource !== source) return;
    this.overview?.setHeaderNote(note);
    // × hides the Table note until the next file; the Overview note keeps saying it.
    renderReadNote(this.readNoteBar, source === null || this.readNoteHidden === source ? null : tableNote, {
      change: () => void this.openHeaderRowOverride(),
      hide: () => { this.readNoteHidden = source; },
    });
  }

  /** The last rows of a text slice taken from the end of a source (its first line is cut mid-way, so it is dropped). */
  private tailOf(text: string, startsMidRow: boolean): string[][] {
    if (text === "") return [];
    const cut = startsMidRow ? text.indexOf("\n") : -1;
    const rows = parseDelimited(cut >= 0 ? text.slice(cut + 1) : text, {
      delimiter: this.delimiterSelect.value as Delimiter | "auto",
      hasHeaders: false,
      normalizeRows: false,
    }).rows;
    return rows.slice(-30);
  }

  /** An unusual table is checked by the person before its first load (see layout-check.ts). */
  private async checkLayoutBeforeLoad(source: LayoutCheckSource): Promise<HeaderLayout | null | "cancel"> {
    const checked = this.headersCheckbox.checked ? await checkLayoutBeforeLoad(source, HEADER_PREVIEW_ROWS, (table) => this.loadCard.setPeek(table.headers, table.rows)) : null;
    if (checked !== "cancel") return checked;
    this.hideLoadProgress();
    this.setAction(`${source.name} was not loaded.`);
    return checked;
  }

  /** Opens the header-row chooser for the current table and reloads with the choice. */
  private async openHeaderRowOverride(): Promise<void> {
    const source = this.importSource;
    if (source === null || this.loading) return;
    let preview: string[][];
    try {
      preview = await source.readPreview();
    } catch {
      this.setStatusError("Could not read the file again to preview its rows.");
      return;
    }
    if (preview.length === 0) return;
    const auto = detectTable(preview);
    // A source too big to hold whole shows its last rows too: footnotes live there.
    const complete = source.complete === true || preview.length < HEADER_PREVIEW_ROWS;
    let tail: string[][] = [];
    if (!complete && source.readTail !== undefined) {
      try { tail = await source.readTail(); } catch { tail = []; }
    }
    const splitting = this.readDelimiter === null ? null : splitChoiceFor(source, this.readDelimiter, this.delimiterSelect, HEADER_PREVIEW_ROWS);
    const result = await openHeaderRowDialog({
      name: source.name,
      preview,
      complete,
      tail,
      current: source.layout ?? { skipRows: auto.skipRows, headerRows: auto.headerRows, skipAfter: auto.skipAfter },
      overridden: source.layout !== null,
      ...(source.note === undefined ? {} : { note: source.note }),
      ...(splitting === null ? {} : { splitting }),
    });
    if (result === null) return;
    if (this.stepEntries().length > 0) {
      const confirmed = await openConfirm({
        title: "Reload the file with these settings?",
        body: "Reloading re-reads the file, so the changes in the Recipe will be discarded.",
        confirmLabel: "Reload",
      });
      if (!confirmed) return;
    }
    if (result.delimiter !== undefined) this.delimiterSelect.value = result.delimiter;
    await source.reload(result.kind === "auto" ? null : result.layout);
  }

  private clearData(): void {
    // The worker lets go of the table too, so its memory is released and the gauge empties.
    void this.client.clearData().catch(() => undefined).then(() => this.memory.refresh());
    // The top bar no longer names the file or scores it.
    this.metaEl.textContent = "";
    this.metaEl.title = "";
    this.latestStats = null;
    this.dqScore = null;
    this.scoreTile.classList.add("hidden");
    this.importSource = null;
    this.overview?.setHeaderNote(null);
    renderReadNote(this.readNoteBar, null, { change: () => undefined, hide: () => undefined });
    this.headerRowButton.disabled = true;
    this.lastLoaded = null;
    this.datasetName = "";
    this.sourceFacts = null;
    this.pendingUpload = null;
    this.loadContext = null;
    this.archetypeOverride = null;
    this.sampleNote = null;
    this.workspace.classList.add("hidden");
    this.setFrontMode("single");
    this.frontCompare.reset();
    this.pasteView.classList.remove("hidden");
    this.pasteCancel.classList.add("hidden");
    this.updateNewButton();
    this.unsavedSteps = false;
    this.recovery = null;
    window.clearTimeout(this.recoveryTimer);
    clearRecovery();
    this.setAction("Data cleared — load a file to start again");
  }

  /** Keeps the tab's recovery copy current, a moment after the last change (building it reads the worker). */
  private scheduleRecovery(): void {
    window.clearTimeout(this.recoveryTimer);
    this.recoveryTimer = window.setTimeout(() => {
      if (this.datasetName === "" || this.loading) return;
      void this.buildWorkspaceFile()
        .then((file) => stashRecovery(file, this.workspaceStepCount(file)))
        .catch(() => undefined);
    }, 800);
  }

  /** After a reload: the same file loaded again gets its steps, views and charts offered back. */
  private offerRecovery(): void {
    const recovery = this.recovery;
    if (recovery === null || recovery.file.data.name !== this.datasetName) return;
    this.recovery = null;
    const what = describeRecovery(recovery);
    if (what === "") return;
    this.showToast(
      `Before the page reloaded, this file had ${what}. Put them back?`,
      () => void this.applyWorkspace(recovery.file),
      "Restore",
      30_000,
    );
  }

  /** Worker restart after an out-of-memory crash: reset to the start screen. */
  private handleWorkerCrash(): void {
    this.loading = false;
    this.hideLoadProgress();
    this.clearData();
    this.setStatusError(
      "The file was too large for browser memory — the worker restarted and nothing is loaded. Try the sample option or a smaller file.",
    );
  }

  /** One-click fills for the "empty cells" chip (see fill-menu.ts). */
  private fillMenuItems(candidates: number[]): MenuItem[] {
    return fillMenuItems(this.fillContext(), candidates);
  }

  private fillContext(): FillMenuContext {
    return {
      metas: this.metas,
      confirmFill: (columns, strategy, label, groupColumn) => this.confirmFill(columns, strategy, label, groupColumn),
      openImpute: (column) => this.openTransform({ type: "impute", column }),
      openKnn: (column) => void this.openKnnFill(column),
    };
  }

  /**
   * Fix choices for the "outliers…" chips. The first entry sends you to the
   * Outliers page to judge the rows; the rest change one column and are all
   * recorded in the Recipe (undoable): clip at a percentile or a range you
   * type, empty the outliers so a fill can replace them, or flag them.
   */
  private outlierMenuItems(columns: number[]): MenuItem[] {
    const items: MenuItem[] = [];
    items.push({
      label: "Review the outliers first…",
      title: "See how confident each method is, then keep, fix or remove rows one by one",
      action: () => this.setView("outliers"),
    });
    for (const index of columns) {
      const meta = this.metas[index];
      if (meta === undefined) continue;
      const count = meta.anomalyCounts.values;
      items.push({
        label: `${meta.name} · ${count.toLocaleString()} unusual`,
        disabled: true,
        action: () => undefined,
      });
      items.push(
        {
          label: "Clip at 1% / 99%",
          title: `Winsorise “${meta.name}” — extreme values move to the 1st/99th percentile`,
          action: () => this.winsorizeColumn(index, 1),
        },
        {
          label: "Clip at 5% / 95%",
          title: `A stronger clip: values beyond the 5th/95th percentile move to them`,
          action: () => this.winsorizeColumn(index, 5),
        },
        {
          label: "Clip to a range I choose…",
          title: "Type your own lowest and highest allowed values",
          action: () => void this.limitRanges([index]),
        },
      );
      const fence = meta.valueFence;
      if (fence !== null) {
        items.push({
          label: "Empty the outliers (then fill them)…",
          title: `Blank values outside ${formatBound(fence.lo)} – ${formatBound(fence.hi)}, then use Fix: empty cells to fill them`,
          action: () => this.blankOutliers(index, fence.lo, fence.hi),
        });
      }
      items.push({
        label: "Flag unusual values",
        title: `Add a Yes/No column marking the outlier rows of “${meta.name}”`,
        action: () => this.flagAnomaliesColumn(index),
      });
    }
    return items;
  }

  /** Clip (or empty) one column to limits the user types, with the column's span as context. */
  /** Cap number columns at limits you type: every number column (Clean page), or the ones given (a column's menu). */
  private async limitRanges(only?: number[]): Promise<void> {
    const columns = limitColumns(this.metas, only);
    if (columns.length === 0) return;
    const choice = await openNumberLimitsDialog({
      columns,
      count: async (limits) => new Map((await this.client.countOutside(limits)).counts.map((c) => [c.column, c])),
      bins: async (picked) => new Map((await this.client.getLimitBins(picked)).columns.map((c) => [c.column, c])),
    });
    if (choice === null) return;
    const name = choice.limits.length === 1 ? `“${this.metas[choice.limits[0]!.column]?.name ?? "?"}”` : `${choice.limits.length} columns`;
    void this.applyTransform([...this.transformOps, ...limitOps(choice)], `${choice.outside === "blank" ? "Emptied" : "Limited"} ${name} · ${choice.cells.toLocaleString()} values outside the range`);
  }

  private blankOutliers(column: number, lo: number, hi: number): void {
    const meta = this.metas[column];
    const name = meta?.name ?? "?";
    const count = meta?.anomalyCounts.values ?? 0;
    this.confirmFix(
      `Empty the outliers in “${name}”?`,
      `${count.toLocaleString()} value${count === 1 ? "" : "s"} outside ${formatBound(lo)} – ${formatBound(hi)} will become empty cells. Use Fix: empty cells afterwards to fill them with the median, mean or another value. This is recorded in the Recipe and can be undone.`,
      "Empty the outliers",
      () =>
        this.applyTransform(
          [...this.transformOps, { kind: "clip", column, min: lo, max: hi, outside: "blank" }],
          `Emptied the outliers in “${name}”`,
        ),
    );
  }

  private confirmFill(columns: number[], strategy: ImputeStrategy, label: string, groupColumn?: number): void {
    const cells = columns.reduce((sum, index) => sum + (this.metas[index]?.stats.nulls ?? 0), 0);
    // From a deciding column: each gap gets its own group's value, never the whole column's (rows with no rule stay empty).
    const group = groupColumn === undefined ? { groupColumn: null } : { groupColumn, groupOnly: true };
    const names = columns
      .slice(0, 3)
      .map((index) => `“${this.metas[index]?.name ?? "?"}”`)
      .join(", ");
    this.confirmFix(
      `${label}?`,
      `${cells.toLocaleString()} empty cell${cells === 1 ? "" : "s"} in ${names}${
        columns.length > 3 ? ` and ${columns.length - 3} more` : ""
      } will be filled. This is recorded in the Recipe and can be undone.`,
      "Fill empty cells",
      () =>
        this.applyTransform(
          [
            ...this.transformOps,
            ...columns.map(
              (column): TransformOp => ({ kind: "impute", column, strategy, ...group }),
            ),
          ],
          label,
        ),
    );
  }

  private openClean(
    column?: number,
    tab?: "values" | "nulls" | "names",
    op?: CleanOp,
  ): void {
    if (this.datasetName === "" || this.loading) return;
    openCleanPanel(
      this.metas,
      this.cleanedColumns,
      {
        onApplyHeaders: (headers) => this.applyHeaderRename(headers),
        onApplyClean: (updates) => this.applyClean(updates),
        onResetCleans: () =>
          this.applyClean([...this.cleanedColumns.keys()].map((column) => ({ column, ops: [] }))),
        onApplyNullPolicy: (column, extra, keep) => this.applyNullPolicy(column, extra, keep),
        onApplyNullPolicyAll: (extra, keep) => this.applyNullPolicyAll(extra, keep),
        onPreviewClean: (updates) =>
          this.client.previewClean(updates).then((message) => {
            let changed = 0;
            let total = 0;
            let failed = 0;
            for (const entry of message.columns) {
              changed += entry.changed;
              total += entry.total;
              failed += entry.failed;
            }
            return { changed, total, failed };
          }),
        onOpenMerge: (column) => this.openMerge(column),
        onSampleValues: async (column) => (await this.client.getColumnSample(column)).values,
        onClose: () => undefined,
      },
      { column, tab, op },
    );
  }

  private openMerge(column: number): void {
    const meta = this.metas[column];
    if (meta === undefined) return;
    openMergePanel(meta, column, {
      onApply: (target, ops) => {
        const existing = this.cleanedColumns.get(target) ?? [];
        this.applyClean([{ column: target, ops: [...existing, ...ops] }]);
      },
      onClose: () => {
        this.table?.refreshHeader();
      },
    });
  }

  /** Header click: what is in one column (read only; the actions are on the right-click menu). */
  private openColumnInspector(column: number, anchor: HTMLElement, hover = false): void {
    const meta = this.metas[column];
    if (meta === undefined) return;
    openColumnInspector(anchor, meta, column, {
      hover,
      onContextMenu: (x, y) => this.openColumnMenu(column, x, y, anchor),
      onRename: (name) => this.renameColumnTo(column, name),
      rowCount: this.rowCount,
      displayFormat: this.displayFormats.get(column) ?? null,
      displayGrouping: this.groupedNow(column),
      sensitiveWhy: this.sensitiveNotes.has(column) ? [this.sensitiveNotes.get(column) ?? ""] : [],
      ...(isTemporalType(meta.type) ? { checkDates: () => openDateAudit(meta.name, () => this.client.getDateAudit(column)) } : {}),
    });
  }

  /** Freshness rule (plan §6): scores Timeliness against “now”. */
  private checkFreshness(column: number, days: number): void {
    const meta = this.metas[column];
    const latest = meta?.stats.max ?? null;
    if (meta === undefined || latest === null) return;
    const ageDays = Math.max(0, (Date.now() - latest) / 86_400_000);
    const fresh = ageDays <= days;
    this.freshnessRule = { column, days };
    this.dqUserChecks = [
      ...this.dqUserChecks.filter((check) => check.dimension !== "timeliness"),
      {
        id: "timeliness.freshness",
        dimension: "timeliness",
        label: `“${meta.name}” is fresh (≤ ${days} day${days === 1 ? "" : "s"})`,
        detail: `newest value ${new Date(latest).toISOString().slice(0, 10)} · ${ageDays.toFixed(
          1,
        )} days old`,
        pass: fresh ? 1 : 0,
        fail: fresh ? 0 : 1,
        na: 0,
        column: null,
        filter: null,
        fixLabel: null,
      },
    ];
    this.refreshScore();
    this.setAction(
      fresh
        ? `“${meta.name}”: fresh — newest value is ${ageDays.toFixed(1)} days old`
        : `“${meta.name}”: stale — newest value is ${ageDays.toFixed(0)} days old (over ${days})`,
    );
  }

  /**
   * Allowed-values check (plan §5.4): compares the column's categories against
   * the user's list (same normalisation as search) and filters to the values
   * outside it. Display/filters only — the stored data is never changed.
   */
  private checkAllowedValues(column: number, allowed: readonly string[]): void {
    const meta = this.metas[column];
    const categories = meta?.categories ?? null;
    if (meta === undefined || categories === null) return;
    const allowedSet = new Set(allowed.map((value) => normalize(value)));
    const offending: number[] = [];
    let count = 0;
    categories.labels.forEach((label, code) => {
      if (!allowedSet.has(normalize(label))) {
        offending.push(code);
        count += categories.counts[code] ?? 0;
      }
    });
    if (count === 0) {
      this.showToast(`“${meta.name}”: every value is in the allowed list.`);
      return;
    }
    this.changeFilter(column, { kind: "values", selected: offending });
    this.setView("table");
    this.table?.flashColumn(column);
    this.showToast(
      `“${meta.name}”: ${count.toLocaleString()} ${count === 1 ? "cell" : "cells"} outside the allowed list — filtered.`,
      () => this.changeFilter(column, null),
    );
  }

  /** Pair/consistency check (plan §5.3): compare two columns, filter failures. */
  private checkPair(
    columnA: number,
    columnB: number,
    operator: PairOperator,
    tolerance: number,
  ): void {
    const nameA = this.metas[columnA]?.name ?? `Column ${columnA + 1}`;
    const nameB = this.metas[columnB]?.name ?? `Column ${columnB + 1}`;
    const symbol =
      operator === "gte" ? "≥" : operator === "gt" ? ">" : operator === "eq" ? "=" : "≈";
    const label = `“${nameA}” ${symbol}${
      operator === "approx" ? ` (±${tolerance})` : ""
    } “${nameB}”`;
    this.setView("table");
    this.queueSend(() =>
      this.client
        .checkPair({ columnA, columnB, operator, tolerance })
        .then((message) => {
          this.markWorkerSpecial("pairCheck");
          const tail =
            message.violations === 0
              ? `no failures (${message.compared.toLocaleString()} rows compared)`
              : `${message.violations.toLocaleString()} row${
                  message.violations === 1 ? "" : "s"
                } fail`;
          this.setAction(`${label}: ${tail}`);
          this.showToast(`${label}: ${tail}.`, () => this.toggleSpecial("pairCheck"));
          this.dqUserChecks = [
            ...this.dqUserChecks.filter((check) => check.id !== "consistency.pair"),
            {
              id: "consistency.pair",
              dimension: "consistency",
              label,
              detail: `${message.compared.toLocaleString()} rows compared`,
              pass: Math.max(0, message.compared - message.violations),
              fail: message.violations,
              na: 0,
              column: null,
              filter: "pairCheck",
              fixLabel: "Show failing",
            },
          ];
          this.refreshScore();
          this.updateCount(message.count, message.queryMs);
          this.applyFacets(message.facets, message.histograms);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
            message.firstRows,
            message.firstGroups,
            message.firstFlags,
            message.firstChanged,
          );
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /** Right-click column menu: every operation on one column, grouped, with submenus and search. */
  private openColumnMenu(column: number, x: number, y: number, returnFocus?: HTMLElement): void {
    const meta = this.metas[column];
    if (meta === undefined) return;
    // The hover panel would sit over the menu: it goes as the menu opens.
    closeColumnInspector();
    const sections = columnActionSections({
      meta,
      column,
      columns: this.metas,
      sort: this.table?.sortFor(column) ?? 0,
      frozen: this.frozenThrough === column,
      displayFormat: this.displayFormats.get(column) ?? null,
      displayGrouping: this.groupedNow(column),
      fillItems: meta.stats.nulls > 0 ? this.fillMenuItems([column]) : [],
      outlierItems: meta.anomalyCounts.values > 0 ? this.outlierMenuItems([column]) : [],
      onSort: (dir) => this.changeSort(column, dir),
      onFilter: () => this.focusFilterColumn(column),
      onChart: () => {
        this.ensureCharts();
        this.setView("chart");
        this.chartsPanel?.addChart({ kind: chartKindFor(meta.type) ?? "histogram", column });
      },
      onChartWith: () => {
        this.ensureCharts();
        this.setView("chart");
        this.chartsPanel?.startChartWith([column]);
      },
      onHide: () => this.setHiddenColumns(new Set([...this.hiddenColumns, column])),
      onToggleFreeze: () => {
        this.frozenThrough = this.frozenThrough === column ? -1 : column;
        this.table?.setFrozen(this.frozenThrough);
        this.setAction(this.frozenThrough < 0 ? "Columns no longer frozen" : `Columns up to ${meta.name} stay in place when scrolling sideways`);
      },
      onDisplayFormat: (decimals) => {
        if (decimals === null) this.displayFormats.delete(column);
        else this.displayFormats.set(column, decimals);
        this.table?.setFormats(this.displayFormats);
        this.setAction(
          decimals === null
            ? `“${meta.name}”: automatic display`
            : `“${meta.name}”: ${decimals} decimal place${decimals === 1 ? "" : "s"}`,
        );
      },
      onDisplayGrouping: (on) => {
        if (on) {
          this.displayGrouping.add(column);
          this.groupingOff.delete(column);
        } else {
          this.displayGrouping.delete(column);
          this.groupingOff.add(column);
        }
        this.table?.setGrouping(this.displayGrouping, this.groupingOff);
        this.setAction(
          on
            ? `“${meta.name}”: thousands separators shown (values unchanged)`
            : `“${meta.name}”: thousands separators off`,
        );
      },
      onNumberLocale: (locale) => {
        if (locale !== meta.numberLocale) this.changeNumberLocale(column, locale);
      },
      onRename: () => void this.renameColumn(column),
      onTidyNames: (style) => (style === null ? this.openClean(undefined, "names") : tidyAllNames(this.metas.map((entry) => entry.name), style, (headers) => this.applyHeaderRename(headers), (text, undo) => this.showToast(text, undo))),
      onChangeType: (type) => void this.changeType(column, type),
      onInsert: (at) => void this.openNewColumn(at),
      onDelete: () => void this.confirmDeleteColumn(column),
      onQuickClean: (op) => this.applyQuickClean(column, op),
      onLimitRange: () => void this.limitRanges([column]),
      onOpenClean: (tab, preset) => this.openClean(column, tab, preset),
      onSuggestion: (suggestion) => this.applySuggestion(column, suggestion),
      onConvertTokens: (tokens) => this.convertToken(column, tokens),
      onMerge: () => this.openMerge(column),
      onOpenTransform: (preset) => this.openTransform(preset),
      onDedupe: (keep) => this.dropDuplicates(keep),
      onMelt: () => void this.openMelt(),
      onExplode: () => void this.openExplode(column),
      onAllowedValues: (values) => this.checkAllowedValues(column, values),
      onCompare: (target, operator, tolerance) => this.checkPair(column, target, operator, tolerance),
      onCheckFreshness: (days) => this.checkFreshness(column, days),
    });
    openActionMenu(
      sections,
      { x, y },
      { title: meta.name, subtitle: `${TYPE_LABELS[meta.type]} · column ${column + 1}`, glyph: TYPE_GLYPHS[meta.type], family: TYPE_FAMILY[meta.type] },
      returnFocus,
    );
  }

  /** Right-click rename: prompts for a new header name and applies it. */
  private async renameColumn(column: number): Promise<void> {
    const meta = this.metas[column];
    if (meta === undefined) return;
    const next = await openPrompt({ title: "Rename column", label: "Column name", value: meta.name, confirmLabel: "Rename" });
    if (next !== null) this.renameColumnTo(column, next);
  }

  /** Renames one column (right-click Rename, or a double-click on its name); blank or unchanged does nothing. */
  private renameColumnTo(column: number, next: string): void {
    const name = next.trim();
    if (name === "" || this.metas[column] === undefined || name === this.metas[column].name) return;
    this.applyHeaderRename(this.metas.map((entry, index) => (index === column ? name : entry.name)));
  }

  /** Applies a parameter-free clean straight from the menu, with an undo toast. */
  private applyQuickClean(column: number, op: CleanOp): void {
    if (op.kind === "toDate" || op.kind === "toDateTime" || op.kind === "toNumber") {
      void this.applyQuickCast(column, op);
      return;
    }
    const existing = this.cleanedColumns.get(column) ?? [];
    this.applyClean([{ column, ops: [...existing, op] }]);
    const name = this.metas[column]?.name ?? `Column ${column + 1}`;
    this.showToast(`${describeCleanOp(op)} applied to “${name}”`, () => {
      const current = this.cleanedColumns.get(column) ?? [];
      const key = JSON.stringify(op);
      let index = -1;
      for (let i = current.length - 1; i >= 0; i--) {
        if (JSON.stringify(current[i]) === key) {
          index = i;
          break;
        }
      }
      if (index < 0) return;
      this.applyClean([{ column, ops: current.filter((_, i) => i !== index) }]);
    });
  }

  /**
   * Cast ops (date, date & time, number) pre-flight the worker preview: a
   * conversion that would change nothing reports how many values don't parse
   * instead of applying a silent no-op with a success toast.
   */
  private async applyQuickCast(column: number, op: CleanOp): Promise<void> {
    const existing = this.cleanedColumns.get(column) ?? [];
    const applied = [...existing, op];
    const name = this.metas[column]?.name ?? `Column ${column + 1}`;
    const preview = await this.client.previewClean([{ column, ops: applied }]).catch(() => null);
    const counts = preview?.columns[0];
    if (counts !== undefined && counts.changed === 0) {
      this.showToast(
        `Nothing changed in “${name}” — ${counts.failed.toLocaleString()} of ${counts.total.toLocaleString()} values don't parse.`,
        () => this.openClean(column, "values"),
        "Review values",
      );
      return;
    }
    this.applyClean([{ column, ops: applied }]);
    const summary =
      counts !== undefined && counts.failed > 0
        ? `Converted ${counts.changed.toLocaleString()} cells · ${counts.failed.toLocaleString()} don't parse and were left unchanged`
        : `${describeCleanOp(op)} applied to “${name}”`;
    this.showToast(summary, () => {
      const current = this.cleanedColumns.get(column) ?? [];
      const key = JSON.stringify(op);
      let index = -1;
      for (let i = current.length - 1; i >= 0; i--) {
        if (JSON.stringify(current[i]) === key) {
          index = i;
          break;
        }
      }
      if (index < 0) return;
      this.applyClean([{ column, ops: current.filter((_, i) => i !== index) }]);
    });
  }

  /** One transient toast at a time, with an optional action button (Undo by default). */
  private showToast(message: string, onUndo?: () => void, actionLabel = "Undo", ms = 6000): void {
    showToast(message, onUndo, actionLabel, ms);
  }

  private async confirmDeleteColumn(column: number): Promise<void> {
    const meta = this.metas[column];
    if (meta === undefined) return;
    const confirmed = await openConfirm({
      title: `Delete column “${meta.name}”?`,
      body:
        "The column is removed from the dataset as a tracked transform step — you can undo it from the Recipe.",
      confirmLabel: "Delete column",
      danger: true,
    });
    if (!confirmed) return;
    this.applyTransform([...this.transformOps, { kind: "drop", column }]);
  }

  /** Keeps the per-commit sizes in step with the current transform op list. */
  private syncTransformBatches(): void {
    const total = this.transformOps.length;
    if (total === 0) {
      this.transformCommitSizes = [];
      return;
    }
    let covered = 0;
    for (const size of this.transformCommitSizes) covered += size;
    if (total > covered) {
      this.transformCommitSizes.push(total - covered);
      return;
    }
    const kept: number[] = [];
    let used = 0;
    for (const size of this.transformCommitSizes) {
      if (used + size <= total) {
        kept.push(size);
        used += size;
      } else {
        break;
      }
    }
    if (used < total) kept.push(total - used);
    this.transformCommitSizes = kept;
  }

  /** The identity of a Recipe step for the undo log: what it is, not where it sits. */
  private stepKey(entry: StepsPanelEntry): string {
    return `${entry.baked === true ? "baked-" : ""}${entry.kind}|${entry.column}|${entry.label}|${entry.detail ?? ""}`;
  }

  /** Keeps the undo log in step with the Recipe: steps that vanished leave it, steps that appeared together become one action. */
  private trackSteps(entries: readonly StepsPanelEntry[]): void {
    const current = entries.map((entry) => this.stepKey(entry));
    const present = new Map<string, number>();
    for (const key of current) present.set(key, (present.get(key) ?? 0) + 1);
    const used = new Map<string, number>();
    const kept: string[][] = [];
    for (const action of this.stepActions) {
      const still = action.filter((key) => {
        const have = used.get(key) ?? 0;
        if (have < (present.get(key) ?? 0)) {
          used.set(key, have + 1);
          return true;
        }
        return false;
      });
      if (still.length > 0) kept.push(still);
    }
    const seen = new Map<string, number>();
    const fresh: string[] = [];
    for (const key of current) {
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      if (count > (used.get(key) ?? 0)) fresh.push(key);
    }
    if (fresh.length > 0) kept.push(fresh);
    this.stepActions = kept;
    const last = kept[kept.length - 1];
    this.undoButton.disabled = last === undefined;
    this.undoButton.title =
      last === undefined
        ? "Nothing to undo yet"
        : `Undo the last change (Ctrl+Z): ${last.length === 1 ? last[0].split("|")[2] : `${last.length} steps`}`;
  }

  /** Puts a Data Quality decision back: the issue counts in the score again, the column is judged as before. */
  private undoReview(ref: string): void {
    if (ref.startsWith("reviewed:")) {
      clearReviewed(this.datasetName, ref.slice("reviewed:".length));
    } else if (ref.startsWith("optional:")) {
      clearOptionalMark(ref.slice("optional:".length));
    } else {
      return;
    }
    this.updateStepsButton();
    this.refreshScore();
  }

  /** Reverses the most recent action in the Recipe: every step it added, in one go. */
  private undoLastStep(): void {
    const action = this.stepActions[this.stepActions.length - 1];
    if (action === undefined) return;
    const entries = this.stepEntries();
    const taken = new Set<number>();
    const picked: StepsPanelEntry[] = [];
    for (const key of action) {
      for (let index = entries.length - 1; index >= 0; index--) {
        if (!taken.has(index) && this.stepKey(entries[index]) === key) {
          taken.add(index);
          picked.push(entries[index]);
          break;
        }
      }
    }
    if (picked.length === 0) return;
    const label = picked.length === 1 ? picked[0].label : `${picked.length} steps`;
    // Several changes from one Undo: each must reach the worker, in order, not just the last.
    this.sends.ordered(() => {
      this.undoBatch(picked.filter((entry) => entry.kind === "clean"));
      this.undoBatch(picked.filter((entry) => entry.kind === "transform"));
      for (const entry of picked.filter((candidate) => candidate.kind === "nulls").sort((a, b) => b.opIndex - a.opIndex)) {
        const edit = this.nullEdits[entry.opIndex];
        if (edit === undefined) continue;
        this.nullEdits.splice(entry.opIndex, 1);
        if (edit.all === true) this.applyNullPolicyAll([], [], { record: false });
        else this.applyNullPolicy(edit.column, edit.previousExtra, edit.previousKeep, { record: false });
      }
      for (const entry of picked.filter((candidate) => candidate.kind === "type").sort((a, b) => b.opIndex - a.opIndex)) {
        const edit = this.typeEdits[entry.opIndex];
        if (edit === undefined) continue;
        this.typeEdits.splice(entry.opIndex, 1);
        this.changeType(entry.column, edit.previous, false);
      }
    });
    for (const entry of picked.filter((candidate) => candidate.kind === "review")) this.undoReview(entry.ref ?? "");
    if (picked.some((entry) => entry.kind === "rows")) void this.restoreExcludedRows();
    this.updateStepsButton();
    this.showToast(`Undid: ${label}`);
  }

  private updateStepsButton(): void {
    this.trackSteps(this.stepEntries().filter((entry) => entry.baked !== true));
    const groups = groupSteps(this.stepEntries());
    const count = groups.length;
    setButtonLabel(this.stepsButton, count === 0 ? "Recipe" : `Recipe (${count})`);
    // The count stays in view when only the icon shows.
    if (count === 0) this.stepsButton.removeAttribute("data-count");
    else this.stepsButton.dataset.count = String(count);
    this.stepsButton.disabled = count === 0;
    this.stepsButton.title =
      count === 0
        ? "No changes yet — clean, fix or transform a column to start the recipe"
        : "Review, undo or export the applied changes";
    this.unsavedSteps = count > 0;
    this.scheduleRecovery();
    this.hints?.refresh();
  }

  private stepEntries(): StepsPanelEntry[] {
    const entries: StepsPanelEntry[] = this.bakedEntries.map((entry) => ({
      ...entry,
      group: { id: "baked-earlier", label: `Earlier steps (${this.bakedEntries.length})`, detail: "made before a later step, so already part of the data" },
    }));
    for (const [column, ops] of this.cleanedColumns) {
      const name = this.metas[column]?.name ?? `Column ${column + 1}`;
      for (let index = 0; index < ops.length; index++) {
        entries.push({
          kind: "clean",
          label: `${name}: ${describeCleanOp(ops[index])}`,
          detail: `clean → ${describeCleanOpDetail(ops[index])}`,
          column,
          opIndex: index,
          groupSize: ops.length,
          ...(this.fixOps.has(ops[index]) ? { single: true } : {}),
        });
      }
    }
    for (let index = 0; index < this.nullEdits.length; index++) {
      const edit = this.nullEdits[index];
      entries.push({
        kind: "nulls",
        label: edit.label,
        detail: edit.detail,
        column: edit.column,
        opIndex: index,
        groupSize: this.nullEdits.length,
      });
    }
    // Data Quality decisions: they change no data, but they change the score, so they belong in the record.
    const reviewed = Object.entries(getReviewed(this.datasetName));
    const optional = Object.entries(getOptionalMarks());
    const reviewCount = reviewed.length + optional.length;
    let reviewIndex = 0;
    for (const [id, mark] of reviewed) {
      entries.push({
        kind: "review",
        label: `Data quality: “${mark.title}” marked as not a problem`,
        detail: `review → ${mark.rows.toLocaleString()} row${mark.rows === 1 ? "" : "s"} set aside; the data is unchanged`,
        column: -1,
        opIndex: reviewIndex++,
        groupSize: reviewCount,
        ref: `reviewed:${id}`,
      });
    }
    for (const [name, isOptional] of optional) {
      entries.push({
        kind: "review",
        label: `Data quality: “${name}” marked ${isOptional ? "optional" : "required"}`,
        detail: `review → empty cells in this column ${isOptional ? "no longer count against the score" : "count against the score"}; the data is unchanged`,
        column: -1,
        opIndex: reviewIndex++,
        groupSize: reviewCount,
        ref: `optional:${name}`,
      });
    }
    for (let index = 0; index < this.typeEdits.length; index++) {
      const edit = this.typeEdits[index];
      entries.push({
        kind: "type",
        label: edit.label,
        detail: edit.detail,
        column: edit.column,
        opIndex: index,
        groupSize: this.typeEdits.length,
      });
    }
    const schema =
      this.transformBaseSchema.length > 0
        ? this.transformBaseSchema
        : this.metas.map((meta) => ({
            name: meta.name,
            numeric: meta.type === "integer" || meta.type === "number",
          }));
    let running = schema;
    const batchOf = new Array<number>(this.transformOps.length).fill(-1);
    let batchCursor = 0;
    this.transformCommitSizes.forEach((size, batchIndex) => {
      for (let step = 0; step < size && batchCursor < batchOf.length; step++) {
        batchOf[batchCursor++] = batchIndex;
      }
    });
    for (let index = 0; index < this.transformOps.length; index++) {
      const op = this.transformOps[index];
      const batch = batchOf[index];
      const batchSize = batch >= 0 ? this.transformCommitSizes[batch] : 1;
      entries.push({
        kind: "transform",
        label: describeTransformOp(
          op,
          running.map((entry) => entry.name),
        ),
        detail: `transform → ${describeTransformOpDetail(
          op,
          running.map((entry) => entry.name),
        )}`,
        column: -1,
        opIndex: index,
        groupSize: this.transformOps.length,
        group:
          batchSize > 1
            ? { id: `transform-batch-${batch}`, label: `Transform batch (${batchSize} steps)` }
            : undefined,
      });
      running = schemaAfter(running, op);
    }
    if (this.excludedRowCount > 0) {
      entries.push({
        kind: "rows",
        label: `Removed ${this.excludedRowCount.toLocaleString()} row${
          this.excludedRowCount === 1 ? "" : "s"
        }`,
        detail: "rows → excluded from the working set; undo to restore",
        column: -1,
        opIndex: 0,
        groupSize: 1,
      });
    }
    return entries;
  }

  /** Everything on the page that a workspace file keeps, as JSON. */
  private async buildWorkspaceFile(): Promise<WorkspaceFile> {
    await this.sends.settled();
    const names = this.metas.map((meta) => meta.name);
    const nameOf = (column: number): string | null => this.metas[column]?.name ?? null;
    const removed = this.excludedRowCount > 0 ? (await this.client.getExcludedRows().catch(() => null))?.ids ?? [] : [];
    const view = this.viewsPanel?.state() ?? null;
    return {
      kind: WORKSPACE_KIND,
      version: WORKSPACE_VERSION,
      savedAt: new Date().toISOString(),
      data: {
        name: this.datasetName,
        columns: this.sourceColumns,
        rows: this.pipelinePhases.every((phase) => phase.transforms.length === 0) ? this.rowCount + this.excludedRowCount : null,
      },
      pipeline: {
        phases: JSON.parse(JSON.stringify(this.pipelinePhases)) as PipelinePhase[],
        after: this.currentBatch(),
        archetype: this.archetypeOverride ?? undefined,
      },
      removedRows: removed,
      removedRowsLost: this.bakedRows,
      view: this.view,
      table: {
        filters: [...this.filters.entries()].flatMap(([column, filter]) => (nameOf(column) === null ? [] : [{ column: nameOf(column) as string, filter: JSON.parse(JSON.stringify(filter)) as ColumnFilter }])),
        sort: this.tableOrder.column >= 0 && nameOf(this.tableOrder.column) !== null ? { column: nameOf(this.tableOrder.column) as string, dir: this.tableOrder.dir, reversed: this.tableOrder.reversed } : null,
        hidden: [...this.hiddenColumns].map((column) => nameOf(column)).filter((name): name is string => name !== null),
        frozenThrough: this.frozenThrough >= 0 ? nameOf(this.frozenThrough) : null,
      },
      views: view === null ? null : { columns: names, defs: view.defs, active: view.active },
      charts: this.chartsPanel !== null ? (JSON.parse(JSON.stringify(this.chartsPanel.captureConfigs())) as unknown[]) : this.chartRestore !== null ? (JSON.parse(JSON.stringify(this.chartRestore)) as unknown[]) : null,
      quality: {
        rules: JSON.parse(JSON.stringify(this.rules)) as Rule[],
        reviewed: getReviewed(this.datasetName),
        optional: getOptionalMarks(),
      },
    };
  }

  private async saveWorkspace(): Promise<void> {
    if (this.datasetName === "" || this.loading) return;
    const file = await this.buildWorkspaceFile();
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const base = this.datasetName.replace(/\.[^.]+$/, "") || "turbofuzz";
    anchor.href = url;
    anchor.download = `${base}.workspace.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    this.unsavedSteps = false;
    const steps = this.workspaceStepCount(file);
    this.showToast(`Saved the workspace: ${steps} step${steps === 1 ? "" : "s"}, ${file.views?.defs.length ?? 0} view${file.views?.defs.length === 1 ? "" : "s"}, ${file.charts?.length ?? 0} chart${file.charts?.length === 1 ? "" : "s"}. Open it beside the same data file to come back to this.`);
  }

  private workspaceStepCount(file: WorkspaceFile): number {
    const count = (batch: PipelineBatch): number => batch.cleans.reduce((sum, entry) => sum + entry.ops.length, 0) + batch.nulls.length + batch.types.length;
    return file.pipeline.phases.reduce((sum, phase) => sum + count(phase) + phase.transforms.length, count(file.pipeline.after));
  }

  private pickWorkspaceFile(): void {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file === undefined) return;
      void file
        .text()
        .then((text) => {
          const parsed = parseWorkspaceFile(text);
          if (this.datasetName === "" || this.loading) {
            this.pendingWorkspace = parsed;
            this.showToast(`Workspace ready. Now load ${parsed.data.name === "" ? "its data file" : `“${parsed.data.name}”`}: it opens as soon as the data is in.`);
            return;
          }
          return this.applyWorkspace(parsed);
        })
        .catch((error: unknown) => this.showWarning(error instanceof Error ? error.message : "Could not read that workspace."));
    });
    input.click();
  }

  /** The cleans, missing-value changes and type changes of one batch, applied to the table in hand and logged in the Recipe as they were. */
  private async applyBatch(batch: PipelineBatch, step: (label: string) => void = () => undefined): Promise<void> {
    const index = (name: string): number => this.metas.findIndex((meta) => meta.name === name);
    for (const change of batch.types) {
      const column = index(change.name);
      step(`Reading “${change.name}” as ${TYPE_LABELS[change.type].toLowerCase()}`);
      if (column < 0) continue;
      const previous = this.metas[column].type;
      const message = await this.client.setType(column, change.type);
      this.metas[column] = message.meta;
      this.table?.updateColumn(column, message.meta);
      this.overview?.updateColumn(column, message.meta);
      this.typeEdits.push({ column, label: `${message.meta.name}: type → ${TYPE_LABELS[change.type]}`, detail: `type → ${TYPE_LABELS[previous]} → ${TYPE_LABELS[change.type]}`, previous });
    }
    for (const entry of batch.nulls) {
      const column = index(entry.name);
      step(`Missing-value rules for “${entry.name}”`);
      if (column < 0) continue;
      const before = this.metas[column].nullPolicy;
      const previousExtra = [...before.extra];
      const previousKeep = [...before.keep];
      const message = await this.client.setNullPolicy(column, entry.extra, entry.keep);
      for (const { column: changed, meta } of message.columns) {
        this.metas[changed] = meta;
        this.table?.updateColumn(changed, meta);
        this.overview?.updateColumn(changed, meta);
      }
      this.filterPanel?.updateMeta(column, this.metas[column]);
      this.nullEdits.push({ column, label: `${entry.name}: missing-value policy updated`, detail: "nulls → exact-match missing tokens", previousExtra, previousKeep });
    }
    const updates = batch.cleans.flatMap((entry) => (index(entry.name) < 0 ? [] : [{ column: index(entry.name), ops: entry.ops }]));
    if (batch.cleans.length > 0) step(`Cleaning ${batch.cleans.map((entry) => `“${entry.name}”`).slice(0, 3).join(", ")}${batch.cleans.length > 3 ? ` and ${batch.cleans.length - 3} more` : ""}`);
    if (updates.length > 0) {
      this.bakeTransformsAfterClean();
      const message = await this.client.cleanColumns(updates);
      for (const update of updates) {
        this.filters.delete(update.column);
        this.cleanedColumns.set(update.column, update.ops);
      }
      for (const { column, meta } of message.columns) {
        this.metas[column] = meta;
        this.table?.updateColumn(column, meta);
        this.overview?.updateColumn(column, meta);
      }
      this.latestFacets = message.facets;
      this.latestHistograms = message.histograms;
      this.applyDatasetStats(message.stats);
      this.updateCount(message.count, message.queryMs);
      this.table?.setCount(message.count);
      this.table?.setFirstRows(message.firstRows, message.firstGroups, message.firstFlags, message.firstChanged);
      this.noteChangedCells(message.changedTotal);
    }
    this.updateStepsButton();
  }

  /**
   * Brings the page to the state a workspace file was saved in: the steps in their order, then the views, charts, filters, sort,
   * columns and checks built on them. Columns are matched by name; what cannot be matched is skipped and said.
   */
  private async applyWorkspace(ws: WorkspaceFile): Promise<void> {
    const warnings = dataWarnings(ws, this.metas.map((meta) => meta.name), this.rowCount);
    // A panel over the page for the whole replay: the pages behind it change as steps run, and none of that is shown.
    const units = (batch: PipelineBatch): number => batch.types.length + batch.nulls.length + (batch.cleans.length > 0 ? 1 : 0);
    const total =
      ws.pipeline.phases.reduce((sum, phase) => sum + units(phase) + (phase.transforms.length > 0 ? 1 : 0), units(ws.pipeline.after)) +
      (ws.removedRows.length > 0 ? 1 : 0) + (ws.views !== null ? 1 : 0) + (ws.charts !== null ? 1 : 0) + 2;
    const progress = openWorkspaceProgress(ws.data.name, total);
    let done = 0;
    const step = (label: string): void => {
      done++;
      progress.update(done, label);
    };
    try {
      if (ws.pipeline.archetype !== undefined) {
        this.archetypeOverride = ws.pipeline.archetype as ArchetypeId;
        this.rerenderOverview();
      }
      for (const phase of ws.pipeline.phases) {
        await this.applyBatch(phase, step);
        if (phase.transforms.length > 0) {
          let what = `${phase.transforms.length} transform step${phase.transforms.length === 1 ? "" : "s"}`;
          try {
            what = describeTransformOp(phase.transforms[phase.transforms.length - 1], this.metas.map((meta) => meta.name));
          } catch {
            // The plain count says enough.
          }
          step(phase.transforms.length === 1 ? what : `${phase.transforms.length} transform steps, the last: ${what}`);
          this.openWorkspace(await this.client.transform(phase.transforms));
        }
      }
      await this.applyBatch(ws.pipeline.after, step);
      if (ws.removedRows.length > 0) {
        step(`Removing ${ws.removedRows.length.toLocaleString()} row${ws.removedRows.length === 1 ? "" : "s"}`);
        const message = await this.client.dropRowsById(ws.removedRows);
        this.excludedRowCount += ws.removedRows.length;
        this.updateCount(message.count, message.queryMs);
        this.applyFacets(message.facets, message.histograms);
        this.table?.setCount(message.count);
        this.table?.setFirstRows(message.firstRows, message.firstGroups, message.firstFlags, message.firstChanged);
        this.updateStepsButton();
      }

      // What was built on the table.
      const names = this.metas.map((meta) => meta.name);
      if (ws.views !== null) {
        step(`Pivot views (${ws.views.defs.length})`);
        this.ensureViews();
        const defs = ws.views.defs.map((def) => {
          const remapped = remapViewDef(def, ws.views?.columns ?? names, names);
          return remapped.def;
        });
        this.viewsPanel?.restoreState(defs, ws.views.active);
      }
      if (ws.charts !== null) {
        step(`Charts (${ws.charts.length})`);
        this.chartsPanel = null;
        clear(this.chartHost);
        this.chartRestore = ws.charts as NamedChartCardConfig[];
        this.chartRemoved = 0;
        if (this.view === "chart") this.ensureCharts();
      }
      step("Filters, sort and columns");
      const index = (name: string): number => names.indexOf(name);
      for (const entry of ws.table.filters) {
        const column = index(entry.column);
        if (column >= 0) this.changeFilter(column, entry.filter);
      }
      if (ws.table.sort !== null && index(ws.table.sort.column) >= 0) {
        const sort = ws.table.sort;
        const message = await this.client.sort(index(sort.column), sort.dir, sort.reversed);
        this.table?.setSort(message.column, message.dir);
        this.tableOrder = { column: message.column, dir: message.dir, reversed: sort.reversed };
        this.table?.setCount(message.count);
        this.table?.setFirstRows(message.firstRows, message.firstGroups, message.firstFlags, message.firstChanged);
      }
      if (ws.table.hidden.length > 0) this.setHiddenColumns(new Set(ws.table.hidden.map(index).filter((column) => column >= 0)));
      if (ws.table.frozenThrough !== null && index(ws.table.frozenThrough) >= 0) {
        this.frozenThrough = index(ws.table.frozenThrough);
        this.table?.setFrozen(this.frozenThrough);
      }
      step("Quality rules and decisions");
      for (const [name, optional] of Object.entries(ws.quality.optional)) setOptionalMark(name, optional);
      for (const [id, mark] of Object.entries(ws.quality.reviewed)) setReviewed(this.datasetName, id, mark);
      if (ws.quality.rules.length > 0) this.setRules(ws.quality.rules);
      this.updateStepsButton();
      this.refreshScore();
      // However it was saved, it opens on the Table.
      this.setView("table");
      const steps = this.workspaceStepCount(ws);
      this.setAction(`Opened the workspace: ${steps} step${steps === 1 ? "" : "s"} replayed, ${ws.views?.defs.length ?? 0} view${ws.views?.defs.length === 1 ? "" : "s"}, ${ws.charts?.length ?? 0} chart${ws.charts?.length === 1 ? "" : "s"}`);
      if (warnings.length > 0) this.showWarning(warnings.join(" "));
    } catch (error) {
      this.showError(error);
    } finally {
      progress.close();
    }
  }

  private openSteps(): void {
    openStepsPanel(this.stepEntries(), {
      onRemoveClean: (column, opIndex) => {
        const ops = this.cleanedColumns.get(column) ?? [];
        this.applyClean([{ column, ops: ops.filter((_, index) => index !== opIndex) }]);
      },
      onMoveClean: (column, opIndex, direction) => {
        const ops = (this.cleanedColumns.get(column) ?? []).slice();
        const target = opIndex + direction;
        if (target < 0 || target >= ops.length) return;
        [ops[opIndex], ops[target]] = [ops[target], ops[opIndex]];
        this.applyClean([{ column, ops }]);
      },
      onRemoveLastTransform: () => this.applyTransform(this.transformOps.slice(0, -1)),
      onRestoreRows: () => void this.restoreExcludedRows(),
      onUndoPolicy: (column, opIndex) => {
        const edit = this.nullEdits[opIndex];
        if (edit === undefined) return;
        this.nullEdits.splice(opIndex, 1);
        if (edit.all === true) this.applyNullPolicyAll([], [], { record: false });
        else {
          this.applyNullPolicy(column, edit.previousExtra, edit.previousKeep, { record: false });
        }
        this.updateStepsButton();
      },
      onUndoType: (column, opIndex) => {
        const edit = this.typeEdits[opIndex];
        if (edit === undefined) return;
        this.typeEdits.splice(opIndex, 1);
        this.changeType(column, edit.previous, false);
        this.updateStepsButton();
      },
      onUndoReview: (ref) => this.undoReview(ref),
      onUndoBatch: (batch) => this.undoBatch(batch),
      onClearAll: () => {
        // Undo all makes several changes: each must reach the worker, in order, not just the last.
        this.sends.ordered(() => {
          if (this.transformOps.length > 0) this.applyTransform([]);
          if (this.cleanedColumns.size > 0) {
            this.applyClean(
              [...this.cleanedColumns.keys()].map((column) => ({ column, ops: [] })),
            );
          }
          for (let i = this.nullEdits.length - 1; i >= 0; i--) {
            const edit = this.nullEdits[i];
            if (edit.all === true) this.applyNullPolicyAll([], [], { record: false });
            else this.applyNullPolicy(edit.column, edit.previousExtra, edit.previousKeep, { record: false });
          }
          for (let i = this.typeEdits.length - 1; i >= 0; i--) {
            this.changeType(this.typeEdits[i].column, this.typeEdits[i].previous, false);
          }
        });
        this.nullEdits.length = 0;
        this.typeEdits.length = 0;
        this.updateStepsButton();
      },
      onCopyRecipe: (target) => this.copyRecipe(target),
      recipeSupport: (target) => supportHint(target, this.recipeScript(target).entries),
      onSaveRecipe: () => void this.sends.settled().then(() => this.saveRecipe()),
      onReplayRecipe: () => this.pickRecipeFile(),
      onSaveWorkspace: () => void this.saveWorkspace(),
      onOpenWorkspace: () => this.pickWorkspaceFile(),
      onClose: () => undefined,
    });
  }

  /** Reverses every sub-step of a condensed batch in a single action. */
  private undoBatch(batch: readonly StepsPanelEntry[]): void {
    if (batch.length === 0) return;
    if (batch[0].kind === "clean") {
      const perColumn = new Map<number, Set<number>>();
      for (const entry of batch) {
        let indexes = perColumn.get(entry.column);
        if (indexes === undefined) {
          indexes = new Set();
          perColumn.set(entry.column, indexes);
        }
        indexes.add(entry.opIndex);
      }
      const updates = [...perColumn.entries()].map(([column, indexes]) => ({
        column,
        ops: (this.cleanedColumns.get(column) ?? []).filter((_, index) => !indexes.has(index)),
      }));
      this.applyClean(updates);
      return;
    }
    if (batch[0].kind === "transform") {
      const indexes = new Set(batch.map((entry) => entry.opIndex));
      this.applyTransform(this.transformOps.filter((_, index) => !indexes.has(index)));
    }
  }

  /** The canonical recipe contract: applied cleans, null/type edits, transforms. */
  private recipeInput(): RecipeInput {
    const schema =
      this.bakedBaseSchema.length > 0
        ? this.bakedBaseSchema
        : this.transformBaseSchema.length > 0
          ? this.transformBaseSchema
          : this.metas.map((meta) => ({
              name: meta.name,
              numeric: meta.type === "integer" || meta.type === "number",
              type: meta.type,
            }));
    return {
      cleans: [
        ...this.bakedCleans,
        ...[...this.cleanedColumns.entries()].map(([column, ops]) => ({
          name: this.metas[column]?.name ?? `Column ${column + 1}`,
          ops,
        })),
      ],
      transforms: [...this.bakedTransforms, ...this.transformOps],
      schema,
      types: [
        ...this.bakedTypes,
        ...this.typeEdits.map((edit) => ({
          name: this.metas[edit.column]?.name ?? `Column ${edit.column + 1}`,
          type: this.metas[edit.column]?.type ?? "string",
        })),
      ],
      nulls: this.metas
        .map((meta) => ({
          name: meta.name,
          extra: [...meta.nullPolicy.extra],
          keep: [...meta.nullPolicy.keep],
        }))
        .filter((entry) => entry.extra.length > 0 || entry.keep.length > 0),
      dateOrders: Object.fromEntries(
        this.metas.filter((meta) => meta.type === "date" || meta.type === "datetime").map((meta) => [meta.name, meta.dateOrder]),
      ),
      deletedRows: this.bakedRows + this.excludedRowCount > 0 ? this.bakedRows + this.excludedRowCount : undefined,
      source: this.recipeSource(),
    };
  }

  /** How the importer read the file (delimiter, encoding, rows above and after the table), for the script's reader. */
  private recipeSource(): RecipeInput["source"] {
    const read = this.recipeRead;
    const loaded = this.lastLoaded;
    if (read === null || read.source !== this.importSource || loaded === null || loaded.source === "multi") return undefined;
    return recipeSourceOf({ ...read, layout: read.source.layout, delimiter: loaded.delimiter, encoding: loaded.encoding });
  }

  /** Runs the selected target generator over the canonical recipe input. */
  private recipeScript(target: RecipeTarget): RecipeScript {
    const input = this.recipeInput();
    return target === "polars" ? polarsRecipeScript(input) : pandasRecipeScript(input);
  }

  private async copyRecipe(target: RecipeTarget): Promise<boolean> {
    // A change still being applied would be missing from the script: wait for it first.
    await this.sends.settled();
    const recipe = this.recipeScript(target).code;
    return copyText(recipe);
  }

  /** Builds the replayable pipeline file for the current dataset. */
  private buildRecipeFile(): RecipeFile {
    const baseSchema =
      this.transformBaseSchema.length > 0
        ? this.transformBaseSchema
        : this.metas.map((meta) => ({
            name: meta.name,
            numeric: meta.type === "integer" || meta.type === "number",
          }));
    return {
      kind: "turbofuzz-recipe",
      version: 1,
      name: this.datasetName,
      savedAt: new Date().toISOString(),
      columns: this.metas.map((meta) => meta.name),
      cleans: [
        ...this.bakedCleans,
        ...[...this.cleanedColumns.entries()].map(([column, ops]) => ({
          name: this.metas[column]?.name ?? `Column ${column + 1}`,
          ops,
        })),
      ],
      nulls: this.metas
        .map((meta) => ({
          name: meta.name,
          extra: [...meta.nullPolicy.extra],
          keep: [...meta.nullPolicy.keep],
        }))
        .filter((entry) => entry.extra.length > 0 || entry.keep.length > 0),
      types: [
        ...this.bakedTypes,
        ...this.typeEdits.map((edit) => ({
          name: this.metas[edit.column]?.name ?? `Column ${edit.column + 1}`,
          type: this.metas[edit.column]?.type ?? "string",
        })),
      ].filter((entry): entry is RecipeFileType => entry.type !== undefined),
      baseSchema,
      transforms: JSON.parse(JSON.stringify(this.transformOps)) as TransformOp[],
      archetype: this.archetypeOverride ?? undefined,
    };
  }

  private saveRecipe(): void {
    const file = this.buildRecipeFile();
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const base = this.datasetName.replace(/\.[^.]+$/, "") || "turbofuzz";
    anchor.href = url;
    anchor.download = `${base}-recipe.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    this.setAction(`Saved the recipe (${file.cleans.length + file.transforms.length} steps)`);
  }

  private pickRecipeFile(): void {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file !== undefined) void this.replayRecipe(file);
    });
    input.click();
  }

  private async replayRecipe(file: File): Promise<void> {
    let parsed: RecipeFile;
    try {
      parsed = parseRecipeFile(await file.text());
    } catch (error) {
      this.showWarning(error instanceof Error ? error.message : "Could not read the recipe.");
      return;
    }
    const names = this.metas.map((meta) => meta.name);
    let plan = planReplay(parsed, names);
    if (
      plan.cleans.length === 0 &&
      plan.nulls.length === 0 &&
      plan.types.length === 0 &&
      plan.transforms.length === 0
    ) {
      this.showWarning(
        `Nothing could be replayed — no saved column matched. Skipped: ${plan.skipped.join(", ") || "all steps"}.`,
      );
      return;
    }

    // Saved base columns that do not match this file: offer a mapping step
    // instead of silently skipping the transforms.
    if (plan.transformsSkipped && parsed.transforms.length > 0) {
      const missing = parsed.baseSchema
        .map((entry) => entry.name)
        .filter((name) => matchColumns([name], names)[0] === null);
      if (missing.length > 0) {
        const mapping = await openRecipeMapping({ names: missing, columns: names });
        if (mapping !== null && [...mapping.values()].some((value) => value !== null)) {
          plan = planReplay(parsed, names, mapping);
        }
      }
    }
    await this.applyReplayPlan(parsed, plan);
  }

  private async applyReplayPlan(parsed: RecipeFile, plan: ReplayPlan): Promise<void> {
    if (parsed.archetype !== undefined) {
      this.archetypeOverride = parsed.archetype as ArchetypeId;
      this.rerenderOverview();
    }
    try {
      for (const change of plan.types) {
        const previous = this.metas[change.column]?.type ?? "string";
        const message = await this.client.setType(change.column, change.type);
        this.metas[change.column] = message.meta;
        this.table?.updateColumn(change.column, message.meta);
        this.overview?.updateColumn(change.column, message.meta);
        this.typeEdits.push({
          column: change.column,
          label: `${message.meta.name}: type → ${message.meta.type} (replayed)`,
          detail: `type → ${change.type} (replayed)`,
          previous,
        });
      }
      for (const entry of plan.nulls) {
        const message = await this.client.setNullPolicy(entry.column, entry.extra, entry.keep);
        for (const { column, meta } of message.columns) {
          this.metas[column] = meta;
          this.table?.updateColumn(column, meta);
          this.overview?.updateColumn(column, meta);
        }
        this.filterPanel?.updateMeta(entry.column, this.metas[entry.column]);
      }
      if (plan.cleans.length > 0) {
        const message = await this.client.cleanColumns(plan.cleans);
        for (const update of plan.cleans) {
          this.filters.delete(update.column);
          this.cleanedColumns.set(update.column, update.ops);
        }
        for (const { column, meta } of message.columns) {
          this.metas[column] = meta;
          this.table?.updateColumn(column, meta);
          this.overview?.updateColumn(column, meta);
        }
        this.latestFacets = message.facets;
        this.latestHistograms = message.histograms;
        this.applyDatasetStats(message.stats);
        this.updateCount(message.count, message.queryMs);
        this.table?.setCount(message.count);
        this.table?.setFirstRows(
          message.firstRows,
          message.firstGroups,
          message.firstFlags,
          message.firstChanged,
        );
        this.noteChangedCells(message.changedTotal);
      }
      this.updateStepsButton();

      if (plan.transforms.length > 0) {
        const message = await this.client.transform(plan.transforms);
        this.openWorkspace(message);
      } else if (plan.transformsSkipped) {
        this.showWarning(
          `Steps replayed, but the transforms were skipped — the saved base columns ${
            plan.skipped.join(", ") || "do not"
          } did not match this file.`,
        );
      }
      const parts = [
        plan.types.length > 0 ? `${plan.types.length} type` : "",
        plan.nulls.length > 0 ? `${plan.nulls.length} missing-value` : "",
        plan.cleans.length > 0 ? `${plan.cleans.length} clean` : "",
        plan.transforms.length > 0 ? `${plan.transforms.length} transform` : "",
      ].filter((part) => part !== "");
      this.setAction(
        `Replayed ${parts.join(", ")} step${parts.length === 1 ? "" : "s"}${
          plan.skipped.length > 0 ? ` · skipped ${plan.skipped.join(", ")}` : ""
        }`,
      );
    } catch (error) {
      this.showError(error);
    }
  }

  private applyHeaderRename(headers: string[]): void {
    void this.sendInOrder(() =>
      this.client
        .renameHeaders(headers)
        .then((message) => {
          const count = Math.min(this.metas.length, message.headers.length);
          for (let i = 0; i < count; i++) this.metas[i].name = message.headers[i];
          this.refreshCharts();
          this.filterPanel?.rebuild();
          this.table?.refreshHeader();
          this.overview?.updateNames(message.headers);
          this.syncColumnTiles();
          const plural = message.headers.length === 1 ? "" : "s";
          this.setAction(`Renamed ${message.headers.length} column${plural}`);
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  /**
   * Sends clean lists to the worker. `ordered` waits its turn instead of being
   * replaced by a later send, and resolves with what happened; `updates` may be a
   * function so it reads the columns when it runs. `record` puts the steps in the
   * Recipe itself (one undo action per fix) instead of all at once.
   */
  private applyClean(
    input: CleanUpdate[] | (() => CleanUpdate[]),
    options: { ordered?: boolean; record?: () => void } = {},
  ): Promise<"applied" | "unchanged" | "failed"> {
    if (Array.isArray(input) && input.length === 0) return Promise.resolve("unchanged");
    let result: "applied" | "unchanged" | "failed" = "failed";
    const send = (): Promise<void> => {
      const updates = typeof input === "function" ? input() : input;
      if (updates.length === 0) {
        result = "unchanged";
        return Promise.resolve();
      }
      return this.client
        .cleanColumns(updates)
        .then((message) => {
          if (message.noop === true) {
            result = "unchanged";
            if (options.record === undefined) this.showToast("Nothing changed - the values already match.");
            this.setAction("Nothing changed");
            return;
          }
          result = "applied";
          this.bakeTransformsAfterClean();
          for (const update of updates) this.filters.delete(update.column);
          if (options.record !== undefined) options.record();
          else {
            for (const update of updates) {
              if (update.ops.length === 0) this.cleanedColumns.delete(update.column);
              else this.cleanedColumns.set(update.column, update.ops);
            }
          }
          this.renderFilterChips();
          for (const { column, meta } of message.columns) {
            this.metas[column] = meta;
            this.filterPanel?.updateMeta(column, meta);
            this.table?.updateColumn(column, meta);
            this.overview?.updateColumn(column, meta);
          }
          this.refreshCharts();
          this.applyDatasetStats(message.stats);
          this.castFailureCounts.clear();
          for (const failure of message.castFailures) {
            if (failure.count > 0) this.castFailureCounts.set(failure.column, failure.count);
          }
          this.renderFilterChips();
          if (this.castFailureCounts.size === 0 && this.specials.delete("castFailures")) {
            void this.client.setSpecial("castFailures", false);
          }
          this.table?.setSort(-1, 1);
          this.applyFacets(message.facets, message.histograms);
          this.updateCount(message.count, message.queryMs);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
          // After a cell edit, the cursor goes back to that cell wherever the row now is.
          const restore = this.pendingEditRestore;
          this.pendingEditRestore = null;
          if (restore !== null) {
            void this.client.findRow(restore.row).then((found) => {
              if (found.position >= 0) this.table?.setCursor(found.position, restore.column);
            });
          }
          const reverted = updates.every((update) => update.ops.length === 0);
          const name = message.columns[0]?.meta.name ?? "";
          const label =
            updates.length === 1 ? name : `${updates.length} columns`;
          const changedText =
            message.changedTotal > 0
              ? ` · ${message.changedTotal.toLocaleString()} cells changed`
              : "";
          this.setAction(reverted ? `Reverted ${label}` : `Cleaned ${label}${changedText}`);
          this.noteChangedCells(message.changedTotal);
          this.updateStepsButton();
        })
        .catch((error: unknown) => this.showError(error));
    };
    if (options.ordered === true) return this.sendInOrder(send).then(() => result);
    // A Recipe step is never latest-wins: a filter typed right after must not replace it.
    void this.sendInOrder(send);
    return Promise.resolve(result);
  }

  /** Header chip: blank a column's placeholder text, tracked + undoable. */
  private convertToken(column: number, tokens: string[]): void {
    const meta = this.metas[column];
    if (meta === undefined) return;
    const total = meta.nullTokens
      .filter((token) => tokens.includes(token.label))
      .reduce((sum, token) => sum + token.count, 0);
    const examples = tokens.slice(0, 3).map((token) => `“${token}”`).join(", ");
    this.confirmFix(
      `Treat the junk text in “${meta.name}” as missing?`,
      `${total.toLocaleString()} cell${total === 1 ? "" : "s"} (${examples}) will become empty. This is recorded in the Recipe and can be undone.`,
      "Convert to missing",
      () => {
        const extra = [...new Set([...meta.nullPolicy.extra, ...tokens])];
        this.applyNullPolicy(column, extra, meta.nullPolicy.keep, {
          label: `${meta.name}: junk text treated as missing`,
        });
      },
    );
  }

  private applyNullPolicy(
    column: number,
    extra: string[],
    keep: string[],
    options: { record?: boolean; label?: string; ordered?: boolean } = {},
  ): Promise<boolean> {
    const previous = this.metas[column]?.nullPolicy;
    const changed =
      previous === undefined ||
      !sameTokens(previous.extra, extra) ||
      !sameTokens(previous.keep, keep);
    let landed = false;
    const send = (): Promise<void> =>
      this.client
        .setNullPolicy(column, extra, keep)
        .then((message) => {
          landed = changed;
          this.filters.delete(column);
          this.renderFilterChips();
          for (const { column: index, meta } of message.columns) {
            this.metas[index] = meta;
            this.filterPanel?.updateMeta(index, meta);
            this.table?.updateColumn(index, meta);
            this.overview?.updateColumn(index, meta);
          }
          if (options.record !== false && changed) {
            const name = message.columns[0]?.meta.name ?? `Column ${column + 1}`;
            this.nullEdits.push({
              column,
              label: options.label ?? `${name}: missing-value policy updated`,
              detail: "nulls → exact-match missing tokens",
              previousExtra: [...(previous?.extra ?? [])],
              previousKeep: [...(previous?.keep ?? [])],
            });
            this.updateStepsButton();
          }
          this.refreshCharts();
          this.applyDatasetStats(message.stats);
          this.castFailureCounts.clear();
          for (const failure of message.castFailures) {
            if (failure.count > 0) this.castFailureCounts.set(failure.column, failure.count);
          }
          this.renderFilterChips();
          if (this.castFailureCounts.size === 0 && this.specials.delete("castFailures")) {
            void this.client.setSpecial("castFailures", false);
          }
          this.table?.setSort(-1, 1);
          this.applyFacets(message.facets, message.histograms);
          this.updateCount(message.count, message.queryMs);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
          this.setAction(
            `Nulls resolved - ${(message.columns[0]?.meta.stats.nulls ?? 0).toLocaleString()} blanks in ${message.columns[0]?.meta.name ?? "column"}`,
          );
          this.noteChangedCells(message.changedTotal);
        })
        .catch((error: unknown) => this.showError(error));
    if (options.ordered === true) return this.sendInOrder(send).then(() => landed);
    void this.sendInOrder(send);
    return Promise.resolve(false);
  }

  private applyNullPolicyAll(
    extra: string[],
    keep: string[],
    options: { record?: boolean } = {},
  ): void {
    void this.sendInOrder(() =>
      this.client
        .resolveNullsAll(extra, keep)
        .then((message) => {
          this.filters.clear();
          for (const { column, meta } of message.columns) this.metas[column] = meta;
          this.refreshCharts();
          if (options.record !== false && (extra.length > 0 || keep.length > 0)) {
            this.nullEdits.push({
              column: -1,
              all: true,
              label: "All columns: missing-value policy updated",
              detail: "nulls → exact-match missing tokens (all columns)",
              previousExtra: [],
              previousKeep: [],
            });
            this.updateStepsButton();
          }
          this.table?.updateColumns(this.metas);
          for (const { column, meta } of message.columns) {
            this.overview?.updateColumn(column, meta);
          }
          this.applyDatasetStats(message.stats);
          this.filterPanel?.rebuild();
          this.table?.setSort(-1, 1);
          this.applyFacets(message.facets, message.histograms);
          this.updateCount(message.count, message.queryMs);
          this.table?.setCount(message.count);
          this.table?.setFirstRows(
        message.firstRows,
        message.firstGroups,
        message.firstFlags,
        message.firstChanged,
      );
          this.setAction(
            `Nulls resolved — ${message.stats.totalNullCells.toLocaleString()} blanks`,
          );
          this.noteChangedCells(message.changedTotal);
        })
        .catch((error: unknown) => this.showError(error)),
    );
  }

  private openTransform(preset?: { type: string; column?: number }): void {
    if (this.datasetName === "" || this.loading) return;
    if (preset?.type === "knn") {
      void this.openKnnFill(preset.column);
      return;
    }
    const baseSchema =
      this.transformBaseSchema.length > 0
        ? this.transformBaseSchema
        : this.metas.map((meta) => ({
            name: meta.name,
            numeric: meta.type === "integer" || meta.type === "number",
          }));
    openTransformPanel(
      this.transformOps,
      baseSchema,
      {
        onApply: (ops) => this.applyTransform(ops),
        onPreview: (ops) => this.client.previewTransform(ops),
        onClose: () => undefined,
      },
      preset,
    );
  }

  private applyTransform(
    ops: TransformOp[],
    action?: string,
    after?: (message: TransformedMessage) => void,
    ordered = false,
  ): Promise<boolean> {
    const before = this.rowCount;
    let landed = false;
    const send = (): Promise<void> =>
      this.client
        .transform(ops)
        .then((message) => {
          landed = true;
          this.openWorkspace(message);
          // A KNN fill as the last step leaves its cells highlighted.
          this.noteChangedCells(message.changedTotal ?? 0);
          // A column just added: bring it into view.
          if (this.pendingFlashName !== null) {
            const added = this.metas.findIndex((meta) => meta.name === this.pendingFlashName);
            this.pendingFlashName = null;
            if (added >= 0) window.setTimeout(() => this.table?.flashColumn(added), 50);
          }
          const plural = ops.length === 1 ? "" : "s";
          const rowsText =
            before !== message.rowCount
              ? ` · rows ${before.toLocaleString()} → ${message.rowCount.toLocaleString()}`
              : "";
          this.setAction(
            (action ??
              (ops.length === 0 ? "Transforms reset" : `Applied ${ops.length} transform step${plural}`)) +
              rowsText,
          );
          after?.(message);
        })
        .catch((error: unknown) => this.showError(error));
    if (ordered) return this.sendInOrder(send).then(() => landed);
    void this.sendInOrder(send);
    return Promise.resolve(false);
  }

  /** What the Reshape button, its menu and its hints open, started where a hint says. */
  private reshapeActions(): ReshapeActions {
    return {
      melt: (stack, stem) => void this.openMelt(stack, stem),
      spread: (start) => void this.openSpread(start),
      explode: (start) => void this.openExplode(undefined, start),
      transform: (preset) => this.openTransform(preset),
      titles: { melt: this.meltButton.title, spread: this.spreadButton.title, explode: this.explodeButton.title },
      sample: async (column) => (await this.client.getColumnSample(column, 300)).values,
    };
  }

  /** What Melt, Spread and Explode need: the columns a new step sees (the base table after every earlier step). */
  private reshapeRunner(): ReshapeRunner {
    return {
      schema: () => {
        if (this.datasetName === "" || this.loading || this.metas.length === 0) return null;
        let schema: ColumnSchema[] = this.transformBaseSchema.length > 0 ? [...this.transformBaseSchema] : this.metas.map((meta) => ({ name: meta.name, numeric: meta.type === "integer" || meta.type === "number" }));
        for (const op of this.transformOps) schema = schemaAfter(schema, op);
        return schema;
      },
      rowCount: () => this.rowCount,
      distinct: () => this.metas.map((meta) => meta.stats.distinct),
      preview: (op) => this.client.previewTransform([...this.transformOps, op], 6),
      apply: (op, message) => void this.applyTransform([...this.transformOps, op], message, () => this.setView("table")),
    };
  }

  private openMelt(stack?: readonly string[], stem?: string): Promise<void> {
    return runMelt(this.reshapeRunner(), stack, stem);
  }

  private openSpread(start?: { key: string; value: string }): Promise<void> {
    return runSpread(this.reshapeRunner(), start);
  }

  private openExplode(column?: number, start?: { name: string; delimiter: string }): Promise<void> {
    return runExplode(this.reshapeRunner(), column, start);
  }

  /** Fill empty cells from the most similar rows: choose, test, preview, then fill and inspect. */
  private async openKnnFill(column?: number): Promise<void> {
    const supported = (type: string): boolean =>
      type === "integer" || type === "number" || type === "string" || type === "category" || type === "boolean";
    const targets = this.metas
      .map((meta, index) => ({ index, name: meta.name, missing: meta.stats.nulls, type: meta.type }))
      .filter((entry) => entry.missing > 0 && supported(entry.type))
      .sort((a, b) => b.missing - a.missing)
      .map(({ index, name, missing }) => ({ index, name, missing }));
    if (targets.length === 0) {
      this.showToast("No column with empty cells to fill from similar rows.");
      return;
    }
    const initial = column !== undefined && targets.some((target) => target.index === column) ? column : targets[0].index;
    const choice = await openKnnDialog({
      targets,
      initial,
      total: this.rowCount,
      plan: (target) => this.client.knnPlan(target),
      evaluate: (target, predictors, k) => this.client.knnEvaluate(target, predictors, k).then((message) => message.evaluation),
    });
    if (choice === null) return;
    const label = `KNN-filled “${choice.fillName}” from ${choice.predictorNames.length} column${choice.predictorNames.length === 1 ? "" : "s"} (k=${choice.k})`;
    this.applyTransform(
      [...this.transformOps, { kind: "knn", fill: [choice.fill], predictors: choice.predictors, k: choice.k }],
      label,
      (message) => {
        this.setView("table");
        openKnnResult({
          fillName: choice.fillName,
          filled: message.changedTotal ?? choice.evaluation?.missing ?? 0,
          k: choice.k,
          predictorNames: choice.predictorNames,
          evaluation: choice.evaluation,
          onShow: (row) => void this.showFilledCell(row, choice.fill),
          onUndo: () => this.undoLastStep(),
        });
      },
    );
  }

  /** Brings a filled cell into view (or says a filter is hiding it). */
  private async showFilledCell(row: number, column: number): Promise<void> {
    this.setView("table");
    const found = await this.client.findRow(row).catch(() => null);
    if (found === null || !found.exists) return;
    if (found.position < 0) {
      this.showWarning(`Row ${(row + 1).toLocaleString()} is hidden by the current filters.`);
      return;
    }
    this.table?.scrollToRow(found.position);
    this.table?.flashColumn(column);
  }

  /** The duplicate groups side by side (the ignored id shaded) before any are removed; falls back to the plain confirm. */
  private async previewDuplicates(keep: DedupeKeep, ignore: number[], rows: number, showAll?: () => void): Promise<void> {
    const compared = columnsIgnoring(this.metas, ignore);
    const message = compared.length === 0 ? null : await this.client.countKeyDuplicates(compared, true, 8).catch(() => null);
    const groups = message?.groups ?? [];
    if (message === null || groups.length === 0) return this.dropDuplicates(keep, ignore, rows);
    const chosen = await openDedupePreview({
      title: ignore.length === 0 ? "Remove duplicate rows" : "Smart Deduplicate: the same record twice",
      names: this.metas.map((meta) => meta.name),
      ignore,
      groups,
      removeRows: rows,
      totalGroups: message.duplicateGroups,
      keep: keep === "last" ? "last" : "first",
      ...(showAll === undefined ? {} : { showAll }),
    });
    if (chosen === null) return;
    const label = chosen === "first" ? "kept first copy" : "kept last copy";
    const ids = ignore.map((column) => `“${this.metas[column]?.name ?? "?"}”`).join(", ");
    void this.applyTransform(
      [...this.transformOps, { kind: "dedupe", keep: chosen, ...(ignore.length === 0 ? {} : { ignore }) }],
      ignore.length === 0 ? `Removed duplicate rows (${label})` : `Smart Deduplicate: removed ${rows.toLocaleString()} repeated record${rows === 1 ? "" : "s"} ignoring ${ids} (${label})`,
    );
  }

  /** Drop duplicate rows; with `ignore`, Smart Deduplicate: rows that match once those id columns are left out. */
  private dropDuplicates(keep: DedupeKeep, ignore: number[] = [], rows?: number): void {
    const label =
      keep === "first" ? "kept first copy" : keep === "last" ? "kept last copy" : "removed all copies";
    const stats = this.latestStats;
    const removed = rows ?? (keep === "none" ? (stats?.rowsInDuplicateGroups ?? 0) : (stats?.duplicateRows ?? 0));
    const ids = ignore.map((column) => `“${this.metas[column]?.name ?? "?"}”`).join(", ");
    const why = ignore.length === 0 ? "" : ` They match another row on every column except ${ids}.`;
    this.confirmFix(
      ignore.length === 0 ? "Remove duplicate rows?" : "Smart Deduplicate: remove repeated records?",
      `${removed.toLocaleString()} redundant row${removed === 1 ? "" : "s"} will be removed (${label}).${why} This is recorded in the Recipe and can be undone.`,
      "Remove duplicates",
      () =>
        this.applyTransform(
          [...this.transformOps, { kind: "dedupe", keep, ...(ignore.length === 0 ? {} : { ignore }) }],
          ignore.length === 0 ? `Removed duplicate rows (${label})` : `Smart Deduplicate: removed ${removed.toLocaleString()} repeated record${removed === 1 ? "" : "s"} ignoring ${ids} (${label})`,
        ),
    );
  }

  /** Quick action from the QA block: drop columns that are empty in every row. */
  private dropEmptyColumns(columns: number[], inOrder = false): Promise<boolean> {
    if (columns.length === 0) return Promise.resolve(false);
    // Highest position first: each drop moves the columns after it, so the rest would otherwise point at the wrong column.
    const ordered = [...new Set(columns)].sort((a, b) => b - a);
    return this.applyTransform(
      [
        ...this.transformOps,
        ...ordered.map((column) => ({ kind: "drop" as const, column })),
      ],
      `Dropped ${columns.length} empty column${columns.length === 1 ? "" : "s"}`,
      undefined,
      inOrder,
    );
  }
}
