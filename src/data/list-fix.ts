import { allowedLevel, LookupIndex, NO_MATCH, type JoinMatchSettings, type KeyMatch } from "./join-match.js";

/**
 * Fixing a column to its master list: every value that fails a "One of a list" rule, with the closest value on the
 * list at each matching setting. The same matching as Join two tables, so a setting means the same thing on both
 * pages. The fix itself is a whole-value recode, so a value written the same way everywhere is fixed everywhere.
 */

/** One way a failing value could be matched: what it becomes, how close, and whether a digit differs. */
export interface ListFixMatch {
  /** 0..4, or NO_MATCH. */
  level: number;
  /** The listed value, "" when none. */
  to: string;
  risky: boolean;
}

export interface ListFixEntry {
  /** The failing value as the rule sees it: trimmed. */
  value: string;
  rows: number;
  /** Capitals matter. */
  cs: ListFixMatch;
  /** Capitals don't matter. */
  ci: ListFixMatch;
}

export interface ListFixProfile {
  column: string;
  listSize: number;
  /** Non-blank rows the rule compares, and those not on the list. */
  compared: number;
  failRows: number;
  failValues: number;
  /** The most common failing values; the rest are counted below. */
  entries: ListFixEntry[];
  hiddenValues: number;
  hiddenRows: number;
  /** False when the typo search would be too slow: exact, spaces and punctuation still work. */
  fuzzyAvailable: boolean;
}

/** Most failing values shown and fixed in one go. */
export const ENTRY_LIMIT = 5_000;
/** Typo comparisons allowed: failing values left after the quick levels × listed values. About half a second. */
const FUZZY_BUDGET = 2_000_000;

export function buildListFixProfile(column: string, raw: readonly string[], isBlank: (row: number) => boolean, list: readonly string[]): ListFixProfile {
  const allowed = new Set(list.map((value) => value.trim()));
  const failing = new Map<string, number>();
  let compared = 0;
  let failRows = 0;
  for (let row = 0; row < raw.length; row++) {
    if (isBlank(row)) continue;
    compared++;
    const value = raw[row]!.trim();
    if (allowed.has(value)) continue;
    failRows++;
    failing.set(value, (failing.get(value) ?? 0) + 1);
  }
  const listed = [...allowed].filter((value) => value !== "");
  const indexCS = new LookupIndex(listed, true);
  const indexCI = new LookupIndex(listed, false);
  const sorted = [...failing].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = sorted.slice(0, ENTRY_LIMIT);
  const quick = shown.map(([value]) => ({ cs: indexCS.match(value, 2), ci: indexCI.match(value, 2) }));
  const left = quick.filter((found) => found.cs.level === NO_MATCH || found.ci.level === NO_MATCH).length;
  const fuzzyAvailable = left * listed.length <= FUZZY_BUDGET;
  const toMatch = (found: KeyMatch): ListFixMatch => ({ level: found.level, to: found.row < 0 ? "" : listed[found.row]!, risky: found.risky });
  const entries = shown.map(([value, rows], i): ListFixEntry => {
    const found = quick[i]!;
    const cs = found.cs.level === NO_MATCH && fuzzyAvailable ? indexCS.match(value, 4) : found.cs;
    const ci = found.ci.level === NO_MATCH && fuzzyAvailable ? indexCI.match(value, 4) : found.ci;
    return { value, rows, cs: toMatch(cs), ci: toMatch(ci) };
  });
  const hidden = sorted.slice(ENTRY_LIMIT);
  return {
    column,
    listSize: listed.length,
    compared,
    failRows,
    failValues: failing.size,
    entries,
    hiddenValues: hidden.length,
    hiddenRows: hidden.reduce((sum, [, rows]) => sum + rows, 0),
    fuzzyAvailable,
  };
}

/** The listed value a failing value becomes at these settings, or null. */
export function listFixMatch(entry: ListFixEntry, settings: JoinMatchSettings): ListFixMatch | null {
  const found = settings.caseSensitive ? entry.cs : entry.ci;
  return found.level <= allowedLevel(settings) ? found : null;
}

/** Whether there is anything close on the list at all, at the loosest setting either way. */
export function hasAnyMatch(entry: ListFixEntry): boolean {
  return entry.ci.level !== NO_MATCH || entry.cs.level !== NO_MATCH;
}

/** A pair is ticked unless the person said otherwise; a pair whose digits differ starts unticked. */
export function isTicked(entry: ListFixEntry, match: ListFixMatch, ticks: ReadonlyMap<string, boolean>): boolean {
  return ticks.get(entry.value) ?? !match.risky;
}

export interface ListFixPlan {
  pairs: [from: string, to: string][];
  fixedRows: number;
  /** Close at a looser setting, or unticked. */
  closeRows: number;
  /** Nothing on the list near them at any setting (hidden values counted here too). */
  noneRows: number;
  /** Rows still failing after the fix. */
  remaining: number;
}

export function planListFix(profile: ListFixProfile, settings: JoinMatchSettings, ticks: ReadonlyMap<string, boolean>): ListFixPlan {
  const pairs: [string, string][] = [];
  let fixedRows = 0;
  let closeRows = 0;
  let noneRows = profile.hiddenRows;
  for (const entry of profile.entries) {
    const match = listFixMatch(entry, settings);
    if (match !== null && isTicked(entry, match, ticks)) {
      pairs.push([entry.value, match.to]);
      fixedRows += entry.rows;
    } else if (hasAnyMatch(entry)) closeRows += entry.rows;
    else noneRows += entry.rows;
  }
  return { pairs, fixedRows, closeRows, noneRows, remaining: profile.failRows - fixedRows };
}

/** What makes a pair differ, in a few words, for the list on the page. */
export function describeListFix(from: string, match: ListFixMatch): string {
  if (match.level === 0) return "capitals differ";
  if (match.level === 1) return "spaces or accents differ";
  if (match.level === 2) return "punctuation differs";
  if (match.risky) return from.length === match.to.length ? "a digit differs: may be another value" : "digits differ: may be another value";
  return match.level === 3 ? "a typo" : "a loose match: check it";
}
