/**
 * The "Add … info to table" window shared by the Clusters and Outliers pages: a column name, a choice
 * of how values are written, optional extra columns, and a preview of real rows before anything is
 * added. Adding is a Recipe step, so it can be undone.
 */
import { setupDialog } from "./dialog.js";
import { el } from "./dom.js";

export interface AddToTableState {
  name: string;
  choice: string;
  extras: Set<string>;
}

export interface AddToTablePreview {
  /** Header of the preview table; the last `added` columns are the new ones. */
  columns: string[];
  added: number;
  rows: string[][];
  /** The row numbers the preview rows come from (1-based). */
  rowNumbers?: number[];
  /** Each value that will be written and how many rows get it. */
  summary: { label: string; count: number; swatch?: string }[];
  note?: string;
}

export interface AddToTableConfig {
  title: string;
  intro: string;
  defaultName: string;
  choiceLabel: string;
  choices: { value: string; label: string }[];
  choice: string;
  extras: { id: string; label: string; code: string; checked: boolean }[];
  footnote: string;
  addLabel: string;
  preview: (state: AddToTableState) => Promise<AddToTablePreview | null>;
  onAdd: (state: AddToTableState) => void;
}

export function openAddToTableDialog(config: AddToTableConfig): void {
  const state: AddToTableState = {
    name: config.defaultName,
    choice: config.choice,
    extras: new Set(config.extras.filter((extra) => extra.checked).map((extra) => extra.id)),
  };
  const overlay = el("div", { class: "modal-overlay" });
  const modal = el("div", { class: "modal addt-modal" });
  const close = (): void => {
    overlay.remove();
    document.removeEventListener("keydown", onKey, true);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    close();
  };
  document.addEventListener("keydown", onKey, true);
  overlay.addEventListener("pointerdown", (event) => {
    if (event.target === overlay) close();
  });
  const closeButton = el("button", { class: "icon-btn", type: "button", title: "Close (Esc)", "aria-label": "Close" }, ["×"]);
  closeButton.addEventListener("click", close);
  modal.append(el("div", { class: "modal-head" }, [el("h2", {}, [config.title]), closeButton]));

  const form = el("div", { class: "addt-form" });
  form.append(el("p", { class: "addt-intro" }, [config.intro]));
  const nameInput = el("input", { type: "text", class: "addt-name", value: state.name, spellcheck: "false", "aria-label": "Column name" }) as HTMLInputElement;
  form.append(el("label", { class: "addt-field" }, [el("span", { class: "addt-label" }, ["Column name"]), nameInput]));

  const seg = el("div", { class: "addt-seg", role: "radiogroup", "aria-label": config.choiceLabel });
  const segButtons = config.choices.map((choice) => {
    const button = el("button", { type: "button", role: "radio", "data-value": choice.value }, [choice.label]) as HTMLButtonElement;
    button.addEventListener("click", () => {
      state.choice = choice.value;
      syncSeg();
      refresh();
    });
    seg.append(button);
    return button;
  });
  const syncSeg = (): void => {
    for (const button of segButtons) {
      const on = button.dataset.value === state.choice;
      button.classList.toggle("on", on);
      button.setAttribute("aria-checked", String(on));
    }
  };
  syncSeg();
  form.append(el("div", { class: "addt-field" }, [el("span", { class: "addt-label" }, [config.choiceLabel]), seg]));

  for (const extra of config.extras) {
    const box = el("input", { type: "checkbox", "data-extra": extra.id }) as HTMLInputElement;
    box.checked = state.extras.has(extra.id);
    box.addEventListener("change", () => {
      if (box.checked) state.extras.add(extra.id);
      else state.extras.delete(extra.id);
      refresh();
    });
    form.append(el("label", { class: "addt-check" }, [box, el("span", {}, [`Also add `, el("code", {}, [extra.code]), `: ${extra.label}`])]));
  }
  const add = el("button", { class: "primary addt-add", type: "button" }, [config.addLabel]) as HTMLButtonElement;
  add.addEventListener("click", () => {
    close();
    config.onAdd({ ...state, name: state.name.trim() || config.defaultName, extras: new Set(state.extras) });
  });
  form.append(add, el("p", { class: "addt-foot" }, [config.footnote]));

  const previewHead = el("div", { class: "addt-preview-head" }, [el("span", { class: "addt-label" }, ["Preview"]), el("span", { class: "addt-preview-note" }, ["Rows from your table. Striped columns are the ones that will be added."])]);
  const tableWrap = el("div", { class: "addt-table-wrap" });
  const summary = el("div", { class: "addt-summary" });
  const preview = el("div", { class: "addt-preview" }, [previewHead, tableWrap, summary]);
  modal.append(el("div", { class: "addt-body" }, [form, preview]));
  overlay.append(modal);
  document.body.append(overlay);
  setupDialog(overlay, config.title);

  nameInput.addEventListener("input", () => {
    state.name = nameInput.value;
    refresh();
  });

  let ticket = 0;
  let timer = 0;
  const refresh = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void draw(), 120);
  };
  const draw = async (): Promise<void> => {
    const mine = ++ticket;
    tableWrap.replaceChildren(el("p", { class: "addt-loading" }, ["Working out the preview…"]));
    const result = await config.preview({ ...state, extras: new Set(state.extras) }).catch(() => null);
    if (mine !== ticket || !overlay.isConnected) return;
    if (result === null) {
      tableWrap.replaceChildren(el("p", { class: "addt-loading" }, ["The preview could not be made. Adding still works."]));
      summary.replaceChildren();
      return;
    }
    const firstNew = result.columns.length - result.added;
    const table = el("table", { class: "addt-table" });
    const head = el("tr", {}, [
      ...(result.rowNumbers === undefined ? [] : [el("th", { class: "addt-rownum" }, ["Row"])]),
      ...result.columns.map((name, index) => el("th", { class: index >= firstNew ? "new" : "" }, [name])),
    ]);
    table.append(el("thead", {}, [head]));
    const body = el("tbody");
    result.rows.forEach((row, r) => {
      body.append(
        el("tr", {}, [
          ...(result.rowNumbers === undefined ? [] : [el("td", { class: "addt-rownum" }, [(result.rowNumbers[r] ?? r + 1).toLocaleString()])]),
          ...row.map((cell, index) => el("td", { class: index >= firstNew ? "new" : "" }, [cell])),
        ]),
      );
    });
    table.append(body);
    tableWrap.replaceChildren(table);
    summary.replaceChildren(
      ...(result.summary.length === 0 ? [] : [el("span", { class: "addt-label addt-summary-title" }, ["Values that will be written"])]),
      ...result.summary.map((item) => {
        const chip = el("span", { class: "addt-chip" }, [
          ...(item.swatch === undefined ? [] : [el("i", { class: "addt-swatch", style: `background:${item.swatch}` })]),
          item.label,
          el("span", { class: "addt-chip-count" }, [`${item.count.toLocaleString()} row${item.count === 1 ? "" : "s"}`]),
        ]);
        return chip;
      }),
      ...(result.note === undefined ? [] : [el("p", { class: "addt-foot" }, [result.note])]),
    );
  };
  void draw();
}
