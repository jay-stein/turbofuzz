import type { RuleListSource } from "../../data/rules.js";
import { setupDialog } from "../dialog.js";
import { el } from "../dom.js";
import { isWorkbookName, openWorkbook, sheetAsFile, SOURCE_FILE_TYPES, type OpenedWorkbook } from "../source-resolver.js";
import type { SearchWorkerClient } from "../worker-client.js";
import type { ListColumnsMessage, ListValuesMessage } from "../../worker/protocol.js";

/**
 * "From a file…" on a "One of a list" rule: choose a file (and a sheet of a workbook), the column holding the
 * values is picked for you by how many of the rule column's values it holds, and the values come back to be
 * kept in the rule. The file is read by the same reader as Join two tables, and forgotten when this closes.
 */
export interface LoadedList {
  values: string[];
  source: RuleListSource;
}

const PREVIEW = 12;

/** Opens the file chooser, then the dialog. Null when the person cancels anywhere. */
export function pickListFile(client: SearchWorkerClient, ruleColumn: string, onError: (message: string) => void): Promise<LoadedList | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = SOURCE_FILE_TYPES;
    input.addEventListener("cancel", () => resolve(null));
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file === undefined) return resolve(null);
      void openListDialog(client, ruleColumn, file).then(resolve, (error: unknown) => {
        onError(error instanceof Error ? error.message : `Could not read ${file.name}`);
        resolve(null);
      });
    });
    input.click();
  });
}

const pct = (share: number): string => `${Math.round(share * 100)}%`;

export async function openListDialog(client: SearchWorkerClient, ruleColumn: string, file: File): Promise<LoadedList | null> {
  const book: OpenedWorkbook | null = isWorkbookName(file.name) ? await openWorkbook(file.name, await file.arrayBuffer()) : null;
  let sheet = book?.sheets[0]?.name;
  let columns: ListColumnsMessage | null = null;
  let picked = -1;
  let values: ListValuesMessage | null = null;
  let problem = "";

  const overlay = el("div", { class: "modal-overlay" });
  const modal = el("div", { class: "modal ls-modal" });
  const title = `Load the allowed values for “${ruleColumn}”`;
  const close = el("button", { class: "icon-btn", type: "button", title: "Close", "aria-label": "Close" }, ["×"]);
  const body = el("div", { class: "ls-body" });
  const cancel = el("button", { class: "ghost", type: "button" }, ["Cancel"]);
  const use = el("button", { class: "primary", type: "button", disabled: "" }, ["Use these values"]) as HTMLButtonElement;
  modal.append(
    el("div", { class: "modal-head" }, [el("h2", {}, [title]), close]),
    el("p", { class: "ls-sub" }, ["The values are kept in the rule, so it keeps working when the file is gone. Nothing leaves your browser."]),
    body,
    el("div", { class: "clean-footer" }, [cancel, el("span", { class: "grow" }), use]),
  );
  overlay.append(modal);

  const render = (): void => {
    const parts: HTMLElement[] = [
      el("div", { class: "ls-file" }, [el("span", { class: "ls-file-name" }, [file.name]), book === null ? "" : el("span", { class: "ls-dim" }, [`${book.sheets.length} sheet${book.sheets.length === 1 ? "" : "s"}`])]),
    ];
    if (book !== null && book.sheets.length > 1) {
      const group = el("div", { class: "ls-choices", role: "radiogroup", "aria-label": "Sheet" });
      for (const candidate of book.sheets) {
        const button = el("button", { type: "button", role: "radio", class: "ls-choice", "aria-checked": String(candidate.name === sheet) }, [candidate.name]);
        button.addEventListener("click", () => {
          if (candidate.name !== sheet) void load(candidate.name);
        });
        group.append(button);
      }
      parts.push(el("h3", { class: "ls-label" }, ["Sheet"]), group);
    }
    if (columns !== null) {
      const group = el("div", { class: "ls-columns", role: "radiogroup", "aria-label": "Column with the allowed values" });
      columns.columns.forEach((column, index) => {
        const button = el("button", { type: "button", role: "radio", class: "ls-column", "aria-checked": String(index === picked) }, [
          el("span", { class: "ls-column-name" }, [column.name]),
          el("span", { class: "ls-dim" }, [`${column.distinct.toLocaleString()} different${column.blank > 0 ? ` · ${column.blank.toLocaleString()} blank` : ""}`]),
          el("span", { class: index === columns!.best && column.share > 0 ? "ls-share best" : "ls-share" }, [
            index === columns!.best && column.share > 0 ? `Picked: holds ${pct(column.share)} of “${ruleColumn}”` : `holds ${pct(column.share)} of “${ruleColumn}”`,
          ]),
        ]);
        button.addEventListener("click", () => {
          if (index !== picked) void pick(index);
        });
        group.append(button);
      });
      parts.push(el("h3", { class: "ls-label" }, ["Which column holds the values?"]), group);
    }
    if (values !== null) {
      const chips = el("div", { class: "ls-values", "aria-label": "The list" });
      for (const value of values.values.slice(0, PREVIEW)) chips.append(el("span", { class: "ls-value" }, [value]));
      if (values.values.length > PREVIEW) chips.append(el("span", { class: "ls-dim" }, [`+${(values.values.length - PREVIEW).toLocaleString()} more`]));
      const notes = [
        values.blanks > 0 ? `${values.blanks.toLocaleString()} blank cell${values.blanks === 1 ? " is" : "s are"} left out.` : "",
        values.trimmed > 0 ? `Spaces around ${values.trimmed.toLocaleString()} value${values.trimmed === 1 ? " were" : "s were"} trimmed.` : "",
        values.repeats > 0 ? `${values.repeats.toLocaleString()} repeat${values.repeats === 1 ? " is" : "s are"} kept once.` : "",
      ].filter(Boolean);
      parts.push(el("h3", { class: "ls-label" }, [`The list: ${values.values.length.toLocaleString()} values`]), chips);
      if (notes.length > 0) parts.push(el("ul", { class: "ls-notes" }, notes.map((note) => el("li", {}, [note]))));
    }
    if (problem !== "") parts.push(el("p", { class: "ls-problem", role: "alert" }, [problem]));
    body.replaceChildren(...parts);
    use.disabled = values === null || values.values.length === 0;
    use.textContent = values === null ? "Use these values" : `Use these ${values.values.length.toLocaleString()} values`;
  };

  const pick = async (index: number): Promise<void> => {
    picked = index;
    values = null;
    problem = "";
    render();
    try {
      values = await client.listValues(index);
    } catch (error) {
      problem = error instanceof Error ? error.message : "Could not read that column";
    }
    if (picked === index) render();
  };

  const load = async (chosen: string | undefined): Promise<void> => {
    sheet = chosen;
    columns = null;
    values = null;
    problem = "";
    render();
    try {
      const source = book !== null && chosen !== undefined ? await sheetAsFile(book, chosen) : file;
      await client.joinLoad({ name: source.name, buffer: await source.arrayBuffer(), source: file.name, ...(chosen === undefined ? {} : { sheet: chosen }), delimiter: "auto", hasHeaders: true });
      columns = await client.listColumns(ruleColumn);
    } catch (error) {
      problem = error instanceof Error ? error.message : `Could not read ${file.name}`;
      render();
      return;
    }
    if (sheet === chosen) await pick(columns.best);
  };

  return new Promise((resolve) => {
    const finish = (result: LoadedList | null): void => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
      void client.joinClear();
      resolve(result);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") finish(null);
    };
    close.addEventListener("click", () => finish(null));
    cancel.addEventListener("click", () => finish(null));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    use.addEventListener("click", () => {
      if (values === null || columns === null) return;
      finish({ values: values.values, source: { name: file.name, ...(sheet === undefined ? {} : { sheet }), column: columns.columns[picked]!.name } });
    });
    document.addEventListener("keydown", onKey);
    document.body.append(overlay);
    setupDialog(overlay, title);
    render();
    void load(sheet);
  });
}
