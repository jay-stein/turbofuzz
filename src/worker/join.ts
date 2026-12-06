import { buildDatasetAsync } from "../data/build.js";
import type { ColumnData } from "../data/column.js";
import type { Dataset } from "../data/dataset.js";
import { buildLookupOp, type LookupOp } from "../data/join-op.js";
import { buildJoinProfile, suggestJoinKeys, type JoinKeySuggestion, type JoinProfile, type PlanColumn } from "../data/join-plan.js";
import { isParquetName, readParquetGrid } from "../parse/parquet.js";
import { ingestDatasetAsync } from "./ingest.js";
import type { JoinBuildRequest, JoinLoadRequest, JoinTableInfo } from "./protocol.js";

/**
 * Join two tables, the worker's side: the look-up table read beside the loaded one, the profile of a key pair
 * (what every setting would match), and the step for the join as set up. The loaded table is the one the page
 * shows now, after any steps, so the step's column numbers are the ones the next transform sees.
 */
let lookup: { dataset: Dataset; source: string; sheet?: string } | null = null;
/** The last profile, for the table object it was made on: a clean or a transform makes a new one, so it is never stale. */
let cached: { main: Dataset; table: Dataset; mainKey: number; lookupKey: number; profile: JoinProfile } | null = null;

function planColumn(column: ColumnData): PlanColumn {
  return { name: column.name, type: column.type, raw: column.raw, isBlank: (row) => column.nullMask.get(row), distinct: column.stats.distinct };
}

function info(dataset: Dataset): JoinTableInfo {
  return {
    name: dataset.name,
    rows: dataset.rowCount,
    columns: dataset.columns.map((column) => ({ name: column.name, type: column.type, distinct: column.stats.distinct, filled: dataset.rowCount - column.stats.nulls })),
  };
}

export async function loadLookup(main: Dataset, message: JoinLoadRequest): Promise<{ main: JoinTableInfo; lookup: JoinTableInfo; suggestions: JoinKeySuggestion[] }> {
  let table: Dataset | null;
  if (isParquetName(message.name)) {
    const grid = await readParquetGrid(message.buffer);
    table = await buildDatasetAsync(message.name, grid.headers, grid.rows, () => undefined, "dot", {});
  } else {
    table = (await ingestDatasetAsync({ name: message.name, delimiter: message.delimiter, hasHeaders: message.hasHeaders, buffer: message.buffer }))?.dataset ?? null;
  }
  if (table === null) throw new Error(`Could not read ${message.name}`);
  const source = message.source ?? message.name;
  lookup = { dataset: table, source, ...(message.sheet === undefined ? {} : { sheet: message.sheet }) };
  cached = null;
  const shown = message.sheet === undefined ? source : `${source} › ${message.sheet}`;
  return { main: info(main), lookup: { ...info(table), name: shown }, suggestions: suggestJoinKeys(main.columns.map(planColumn), table.columns.map(planColumn)) };
}

/** The table read by the last joinLoad: also the source of a rule's master list. */
export function current(): { dataset: Dataset; source: string; sheet?: string } {
  if (lookup === null) throw new Error("No look-up table loaded");
  return lookup;
}

export function profileJoin(main: Dataset, mainKey: number, lookupKey: number): JoinProfile {
  const table = current().dataset;
  if (cached !== null && cached.main === main && cached.table === table && cached.mainKey === mainKey && cached.lookupKey === lookupKey) return cached.profile;
  if (main.columns[mainKey] === undefined || table.columns[lookupKey] === undefined) throw new Error("That key column is not there any more");
  const profile = buildJoinProfile(main.columns.map(planColumn), mainKey, table.columns.map(planColumn), lookupKey);
  cached = { main, table, mainKey, lookupKey, profile };
  return profile;
}

export function buildJoin(main: Dataset, message: JoinBuildRequest): LookupOp {
  const { dataset: table, source, sheet } = current();
  const key = main.columns[message.mainKey];
  if (key === undefined || table.columns[message.lookupKey] === undefined) throw new Error("That key column is not there any more");
  if (message.columns.length === 0) throw new Error("Pick at least one column to bring in");
  return buildLookupOp(key, message.mainKey, table.columns, message.lookupKey, message.columns, message.settings, message.keepUnmatched, {
    name: source,
    ...(sheet === undefined ? {} : { sheet }),
  });
}

export function clearLookup(): void {
  lookup = null;
  cached = null;
}
