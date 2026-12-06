import type { ColumnType } from "../types.js";

/**
 * The page's file facts and small helpers, kept out of app.ts: which files it opens, how they are
 * named on export, and the shapes of the edits and pickers the page logs.
 */
export const FILE_ACCEPT =
  ".csv,.tsv,.psv,.txt,.dat,.json,.jsonl,.ndjson,.parquet,.xlsx,.xls,.zip,.gz,.bz2";
export const MULTI_FILE_EXTENSIONS = [".csv", ".tsv", ".psv", ".txt", ".dat"];
export const PREFLIGHT_BYTES = 256 * 1024;
export const DEFER_STATS_BYTES = 2_000_000;
export const WORKBOOK_EXTENSIONS = [".xlsx", ".xls"];
/** Worksheets listed (and so loadable or combinable) from one workbook. */
export const MAX_SHEETS = 100;
export const UNSUPPORTED_COMPRESSION = [".xz", ".zst", ".7z", ".rar", ".tar", ".lz4"];
export const UNSUPPORTED_FORMATS: { extensions: string[]; message: string }[] = [
  {
    extensions: [".h5", ".hdf5"],
    message: "HDF5 (.h5) isn't supported — export to CSV or Parquet first",
  },
];

export interface PickerItem {
  label: string;
  rows: number;
  columns: number;
  detail?: string;
  onSelect: () => void;
}

/** Optional bulk action shown above the picker list (e.g. ZIP Import all). */
export interface PickerBulk {
  label: string;
  title: string;
  note?: string;
  disabled?: boolean;
  onSelect: () => void;
}

/** Reversible missing-value policy change, logged in the Recipe. */
export interface NullEdit {
  column: number;
  label: string;
  detail: string;
  previousExtra: string[];
  previousKeep: string[];
  /** True for the "apply to all columns" action, where column is -1. */
  all?: boolean;
}

/** Reversible column type (interpretation) change, logged in the Recipe. */
export interface TypeEdit {
  column: number;
  label: string;
  detail: string;
  previous: ColumnType;
}

export function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((value) => set.has(value));
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function extensionOf(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot === -1 ? "" : lower.slice(dot);
}

/** After stacking sheets: which columns only some sheets had, so their empty cells are expected. */
export function sheetGapNote(gaps: readonly { column: string; missingIn: string[] }[]): string {
  if (gaps.length === 0) return "";
  const names = gaps.slice(0, 3).map((gap) => `“${gap.column}”`).join(", ") + (gaps.length > 3 ? ` and ${gaps.length - 3} more` : "");
  return ` ${names} ${gaps.length === 1 ? "is" : "are"} only in some sheets; the other sheets' rows are left empty there.`;
}

export const CLIPBOARD_ROW_LIMIT = 100_000;
export const EXPORT_CHUNK_ROWS = 20_000;

export function exportFileName(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (base === "" ? "turbofuzz" : base).toLowerCase();
}

interface WritableLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

export interface FileHandleLike {
  createWritable(): Promise<WritableLike>;
}

export type SavePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileHandleLike>;
