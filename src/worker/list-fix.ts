import type { Dataset } from "../data/dataset.js";
import { buildListFixProfile, type ListFixProfile } from "../data/list-fix.js";
import { current } from "./join.js";
import type { ListColumnsMessage, ListValuesMessage } from "./protocol.js";

/**
 * A rule's master list, the worker's side: the file is read by joinLoad (the same reader as Join two tables);
 * these pick the column that holds the list, hand over its values, and profile the fix.
 */

/** More values than this is not a list a rule should carry in a saved workspace. */
export const LIST_LIMIT = 50_000;
const SAMPLE = 2_000;

function column(dataset: Dataset, name: string) {
  const found = dataset.columns.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`Column “${name}” is not in this table any more`);
  return found;
}

/** Each column of the loaded file, with the share of the rule column's values it holds: the best is picked for you. */
export function listColumns(main: Dataset, ruleColumn: string): Omit<ListColumnsMessage, "type" | "requestId"> {
  const target = column(main, ruleColumn);
  const sample = new Set<string>();
  for (let row = 0; row < main.rowCount && sample.size < SAMPLE; row++) if (!target.nullMask.get(row)) sample.add(target.raw[row]!.trim());
  const { dataset, source, sheet } = current();
  const columns = dataset.columns.map((candidate) => {
    const values = new Set<string>();
    for (let row = 0; row < dataset.rowCount; row++) if (!candidate.nullMask.get(row)) values.add(candidate.raw[row]!.trim());
    let hits = 0;
    for (const value of sample) if (values.has(value)) hits++;
    return { name: candidate.name, distinct: values.size, blank: candidate.stats.nulls, share: sample.size === 0 ? 0 : hits / sample.size };
  });
  let best = 0;
  columns.forEach((candidate, index) => {
    const top = columns[best]!;
    if (candidate.share > top.share || (candidate.share === top.share && candidate.name.trim().toLowerCase() === ruleColumn.trim().toLowerCase())) best = index;
  });
  return { source, ...(sheet === undefined ? {} : { sheet }), rows: dataset.rowCount, columns, best };
}

/** The column's values, trimmed, blanks and repeats left out, in the order the file has them. */
export function listValues(index: number): Omit<ListValuesMessage, "type" | "requestId"> {
  const { dataset } = current();
  const source = dataset.columns[index];
  if (source === undefined) throw new Error("That column is not in the file");
  const seen = new Set<string>();
  let blanks = 0;
  let trimmed = 0;
  let repeats = 0;
  for (let row = 0; row < dataset.rowCount; row++) {
    const raw = source.raw[row]!;
    const value = raw.trim();
    if (source.nullMask.get(row) || value === "") {
      blanks++;
      continue;
    }
    if (value !== raw) trimmed++;
    if (seen.has(value)) repeats++;
    else seen.add(value);
  }
  if (seen.size > LIST_LIMIT) throw new Error(`That column has ${seen.size.toLocaleString()} different values; a list rule holds up to ${LIST_LIMIT.toLocaleString()}.`);
  return { values: [...seen], blanks, trimmed, repeats };
}

export function profileListFix(main: Dataset, ruleColumn: string, values: readonly string[]): ListFixProfile {
  const target = column(main, ruleColumn);
  return buildListFixProfile(ruleColumn, target.raw, (row) => target.nullMask.get(row), values);
}
