import type { Rule } from "../../data/rules.js";
import type { SearchWorkerClient } from "../worker-client.js";
import { ListFixPage } from "./list-fix-page.js";
import { pickListFile, type LoadedList } from "./list-source.js";

/**
 * A rule's master list from start to finish: loading it from a file, and fixing the column to it on a full page
 * over everything (the join's page), applied as one recode step on the column.
 */
export interface RuleListContext {
  client: SearchWorkerClient;
  notify(message: string): void;
  /** Applies a whole-value recode to the named column as an undoable Recipe step. */
  recode(column: string, pairs: [string, string][], label: string): void;
}

let open: { page: ListFixPage; behind: HTMLElement[] } | null = null;

function close(): void {
  if (open === null) return;
  for (const node of open.behind) node.inert = false;
  open.page.element.remove();
  document.body.classList.remove("join-active");
  open = null;
}

export async function openListFix(ctx: RuleListContext, rule: Rule): Promise<void> {
  if (open !== null) return;
  let profile;
  try {
    profile = (await ctx.client.listFix(rule.column, rule.values ?? [])).profile;
  } catch (error) {
    ctx.notify(error instanceof Error ? error.message : "Could not check the values");
    return;
  }
  if (profile.failRows === 0) {
    ctx.notify(`Every value in “${rule.column}” is on the list`);
    return;
  }
  const page = new ListFixPage({
    rule,
    profile,
    onApply: (pairs, label) => {
      close();
      ctx.recode(rule.column, pairs, label);
    },
    onCancel: close,
    notify: ctx.notify,
  });
  // Everything behind the page is out of reach while it is open.
  const behind = [...document.body.children].filter((node): node is HTMLElement => node instanceof HTMLElement && !node.inert);
  for (const node of behind) node.inert = true;
  document.body.append(page.element);
  document.body.classList.add("join-active");
  open = { page, behind };
  const title = page.element.querySelector<HTMLElement>("h1");
  title?.setAttribute("tabindex", "-1");
  title?.focus();
}

/** The Rules panel's two list actions. */
export function ruleListActions(ctx: RuleListContext): { pickList(column: string): Promise<LoadedList | null>; fix(rule: Rule): void } {
  return {
    pickList: (column) => pickListFile(ctx.client, column, ctx.notify),
    fix: (rule) => void openListFix(ctx, rule),
  };
}
