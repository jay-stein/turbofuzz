import { parseWorkspaceFile, type WorkspaceFile } from "../data/workspace-file.js";

/**
 * A copy of the workspace (steps, views, charts, filters; never the data) kept for this tab only, so
 * a refresh or an accidental reload does not lose an hour of cleaning. sessionStorage lives as long
 * as the tab: closing it, or Clear data, drops the copy. The data file is never stored: the person
 * loads it again and is offered the steps back.
 */
const KEY = "turbofuzz.recovery";

export interface Recovery {
  file: WorkspaceFile;
  steps: number;
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Keeps the copy; a workspace with nothing in it clears it instead. Too big for the tab's storage: skipped, silently. */
export function stashRecovery(file: WorkspaceFile, steps: number): void {
  const store = storage();
  if (store === null) return;
  const empty = steps === 0 && (file.charts?.length ?? 0) === 0 && (file.views?.defs.length ?? 0) === 0;
  try {
    if (empty) store.removeItem(KEY);
    else store.setItem(KEY, JSON.stringify({ steps, file }));
  } catch {
    // Quota: the copy is a convenience, never worth an error.
  }
}

/** The copy left by an earlier page in this tab, or null. */
export function readRecovery(): Recovery | null {
  const text = storage()?.getItem(KEY) ?? null;
  if (text === null) return null;
  try {
    const parsed = JSON.parse(text) as { steps: number; file: unknown };
    return { steps: parsed.steps, file: parseWorkspaceFile(JSON.stringify(parsed.file)) };
  } catch {
    clearRecovery();
    return null;
  }
}

export function clearRecovery(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** "5 steps, 2 charts": what a restore would bring back. */
export function describeRecovery(recovery: Recovery): string {
  const parts: string[] = [];
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (recovery.steps > 0) parts.push(plural(recovery.steps, "step"));
  const charts = recovery.file.charts?.length ?? 0;
  if (charts > 0) parts.push(plural(charts, "chart"));
  const views = recovery.file.views?.defs.length ?? 0;
  if (views > 0) parts.push(plural(views, "view"));
  return parts.join(", ");
}
