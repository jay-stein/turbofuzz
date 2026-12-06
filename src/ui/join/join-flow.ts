import type { LookupOp } from "../../data/join-op.js";
import type { SideSource } from "../front-page.js";
import { isWorkbookName, openWorkbook, sheetAsFile, SOURCE_FILE_TYPES } from "../source-resolver.js";
import type { SearchWorkerClient } from "../worker-client.js";
import { JoinSetup } from "./join-setup.js";

/**
 * "Join two tables" from start to finish: your table loaded as usual (unless it already is), the look-up table
 * read beside it, the set-up page over everything, then the join applied as a Recipe step (or nothing changed).
 */
export interface JoinFlowContext {
  client: SearchWorkerClient;
  /** Loads your table the usual way; false when it did not load (cancelled, unreadable). */
  loadMain(file: File): Promise<boolean>;
  /** Appends the join to the Recipe's transforms and shows the result. */
  applyJoin(op: LookupOp, label: string): void;
  /** Leaving the page: from the front page the loaded table goes too, so nothing half-done remains. */
  clearData(): void;
  showError(message: string): void;
}

let open: { setup: JoinSetup; behind: HTMLElement[] } | null = null;

function close(): void {
  if (open === null) return;
  for (const node of open.behind) node.inert = false;
  open.setup.element.remove();
  document.body.classList.remove("join-active");
  open = null;
}

/** Load more → Join a look-up table: one file for the table already open; a workbook gives its first sheet. */
export function pickLookupFile(ctx: JoinFlowContext): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = SOURCE_FILE_TYPES;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file === undefined) return;
    void (async () => {
      if (!isWorkbookName(file.name)) return startJoin(ctx, file, { name: file.name });
      const book = await openWorkbook(file.name, await file.arrayBuffer());
      const sheet = book.sheets[0]!.name;
      return startJoin(ctx, await sheetAsFile(book, sheet), { name: file.name, sheet });
    })().catch((error: unknown) => ctx.showError(error instanceof Error ? error.message : `Could not read ${file.name}`));
  });
  input.click();
}

/** `main` given: it is loaded first (the front page). Left out: the table already open is joined (Load more). */
export async function startJoin(ctx: JoinFlowContext, lookup: File, source: SideSource, main?: File): Promise<void> {
  if (open !== null) return;
  if (main !== undefined && !(await ctx.loadMain(main))) return;
  let tables;
  try {
    tables = await ctx.client.joinLoad({
      name: lookup.name,
      buffer: await lookup.arrayBuffer(),
      source: source.name,
      ...(source.sheet === undefined ? {} : { sheet: source.sheet }),
      delimiter: "auto",
      hasHeaders: true,
    });
  } catch (error) {
    ctx.showError(error instanceof Error ? error.message : `Could not read ${source.name}`);
    if (main !== undefined) ctx.clearData();
    return;
  }
  const setup = new JoinSetup({
    client: ctx.client,
    tables,
    onJoin: (op, label) => {
      close();
      void ctx.client.joinClear();
      ctx.applyJoin(op, label);
    },
    onCancel: () => {
      close();
      void ctx.client.joinClear();
      if (main !== undefined) ctx.clearData();
    },
    onError: (message) => ctx.showError(message),
  });
  // Everything behind the page is out of reach while it is open: no Tab stops, nothing for a screen reader.
  const behind = [...document.body.children].filter((node): node is HTMLElement => node instanceof HTMLElement && !node.inert);
  for (const node of behind) node.inert = true;
  document.body.append(setup.element);
  document.body.classList.add("join-active");
  open = { setup, behind };
  setup.element.querySelector<HTMLElement>("h1")?.setAttribute("tabindex", "-1");
  setup.element.querySelector<HTMLElement>("h1")?.focus();
}
