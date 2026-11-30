import { setupDialog } from "./dialog.js";
import { el } from "./dom.js";
import { createPreviewBox, type PreviewRole } from "./preview-box.js";
import type { PreviewSample } from "../worker/protocol.js";
import { headerTidier, type ColumnSchema, type TransformOp } from "../data/transform-ops.js";

export type MeltOp = Extract<TransformOp, { kind: "melt" }>;

export interface MeltDialogOptions {
  /** The columns the melt will see (after any earlier steps). */
  schema: readonly ColumnSchema[];
  rowCount: number;
  /** Columns to start with stacked, the rest kept, e.g. the ones a reshape hint found; a suggestion otherwise. */
  stack?: readonly number[];
  /** The measure the stacked headers share ("kwh" in kwh_2019): removed from them, and the name for the cells. */
  stem?: string;
  /** Counts the result for a staged melt, so the dialog can say how many rows it makes. */
  preview(op: MeltOp): Promise<{ rowCount: number; columnNames: string[]; before?: PreviewSample; after?: PreviewSample } | null>;
}

type Role = "keep" | "unpivot" | "out";

const MAX_ROWS = 2_000_000;
const YEAR = /^(1[89]|20)\d\d$/;
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i;
const QUARTER = /^(q[1-4]|[1-4]q)\b/i;
const PERIOD_LIKE = (name: string): boolean => {
  const n = name.trim();
  return YEAR.test(n) || MONTH.test(n) || QUARTER.test(n) || /^(fy|cy)?\s?\d{2,4}[-/ ]?(q[1-4]|\d{2})?$/i.test(n) || /^\d{4}[-/]\d{1,2}([-/]\d{1,2})?$/.test(n);
};

/** A sensible first split: period-like headers (2019, Jan, Q3) become rows, everything else is kept; failing that, numbers become rows. */
export function suggestMeltRoles(schema: readonly ColumnSchema[]): Role[] {
  const period = schema.map((c) => PERIOD_LIKE(c.name));
  if (period.filter(Boolean).length >= 2) return schema.map((_, i) => (period[i] ? "unpivot" : "keep"));
  const numeric = schema.map((c) => c.numeric);
  if (numeric.some(Boolean) && numeric.some((x) => !x)) return schema.map((_, i) => (numeric[i] ? "unpivot" : "keep"));
  return schema.map((_, i) => (i === 0 ? "keep" : "unpivot"));
}

/** What the column of old headers should be called, when the headers say what they are. */
export function suggestVariableName(names: readonly string[]): string {
  if (names.length >= 2 && names.every((n) => YEAR.test(n.trim()))) return "year";
  if (names.length >= 2 && names.every((n) => MONTH.test(n.trim()))) return "month";
  if (names.length >= 2 && names.every((n) => QUARTER.test(n.trim()))) return "quarter";
  return "variable";
}

const SEPARATOR = /[\s_\-.]/;

/**
 * A forgiving name pattern as a regular expression: case is ignored, `*` is any run of characters, `?` one
 * character, and a space, `_`, `-` or `.` stands for any of them or none, so "_kwh" finds "total_kwh",
 * "Total kWh" and "totalkwh", and "_202*" finds "kwh_2021" and "kwh 2024". It matches anywhere in the name.
 * Text between slashes (/^kwh_\d+$/) is a regular expression as written. Null when that is not valid.
 */
export function fuzzyNamePattern(text: string): RegExp | null {
  const needle = text.trim();
  const slashed = /^\/(.+)\/$/.exec(needle);
  if (slashed !== null) {
    try {
      return new RegExp(slashed[1]!, "i");
    } catch {
      return null;
    }
  }
  let source = "";
  for (const ch of needle) {
    if (ch === "*") source += ".*";
    else if (ch === "?") source += ".";
    else if (SEPARATOR.test(ch)) source += "[\\s_\\-.]?";
    else source += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(source, "i");
}

/**
 * The columns a filter finds: one or more forgiving patterns separated by commas ("kwh, _202*"), each as
 * `fuzzyNamePattern` reads it. Empty for an empty filter; null when a /regular expression/ is not valid.
 */
export function matchColumns(names: readonly string[], text: string): number[] | null {
  const parts = text.split(",").map((part) => part.trim()).filter((part) => part !== "");
  if (parts.length === 0) return [];
  const patterns: RegExp[] = [];
  for (const part of parts) {
    const pattern = fuzzyNamePattern(part);
    if (pattern === null) return null;
    patterns.push(pattern);
  }
  const out: number[] = [];
  names.forEach((name, i) => {
    if (patterns.some((pattern) => pattern.test(name))) out.push(i);
  });
  return out;
}

const n = (value: number): string => value.toLocaleString();

/** Melt (wide → long) as a dialog: say which columns to keep and which to turn into rows, see what it makes, then apply. */
export function openMeltDialog(options: MeltDialogOptions): Promise<MeltOp | null> {
  return new Promise((resolve) => {
    const { schema } = options;
    const roles: Role[] =
      options.stack !== undefined && options.stack.length > 0
        ? schema.map((_, i) => (options.stack!.includes(i) ? "unpivot" : "keep"))
        : suggestMeltRoles(schema);
    let varTouched = false;

    const overlay = el("div", { class: "modal-overlay" });
    const modal = el("div", { class: "modal melt-modal" });
    const head = el("div", { class: "modal-head" });
    const closeButton = el("button", { class: "icon-btn", type: "button", title: "Close" }, ["×"]);
    head.append(el("h2", {}, ["Melt · Pivot longer (wide → long)"]), closeButton);
    modal.append(head);

    const body = el("div", { class: "chart-setup-body melt-body" });
    body.append(
      el("p", { class: "clean-hint" }, [
        "Melt is pivot longer: the table gets longer and narrower. Keep the columns that describe each row (a region, an id) and choose the columns to stack, such as one per year. Each stacked column becomes its own set of rows, with its old header in one new column and its cells in another. Other tools call this unpivot, gather or stack; the opposite is Spread (pivot wider).",
      ]),
    );

    const preview = createPreviewBox();
    const quick = el("div", { class: "melt-quick" });
    const mk = (label: string, title: string, run: () => void): HTMLButtonElement => {
      const b = el("button", { class: "ghost small", type: "button", title }, [label]) as HTMLButtonElement;
      b.addEventListener("click", run);
      return b;
    };
    // One filter: it narrows the list, and the buttons beside it act on every column it shows.
    const find = el("input", {
      class: "text-input melt-find",
      type: "search",
      placeholder: "Filter columns: kwh, _202*, cost",
      "aria-label": "Filter columns",
      spellcheck: "false",
      title: "Case does not matter; _ - . and spaces count as the same; * is anything; commas for several. /…/ for a regular expression.",
    }) as HTMLInputElement;
    const list = el("div", { class: "melt-list", role: "group", "aria-label": "What to do with each column" });
    const shownNote = el("span", { class: "melt-matchnote", "aria-live": "polite" });
    const shown = (): number[] | null => {
      if (find.value.trim() === "") return schema.map((_, i) => i);
      return matchColumns(schema.map((c) => c.name), find.value);
    };
    const setShown = (role: Role): void => {
      for (const i of shown() ?? []) roles[i] = role;
      renderList();
      update();
    };
    const bulk = (label: string, role: Role, title: string): HTMLButtonElement => {
      const b = el("button", { class: "ghost small melt-bulk", type: "button", "data-role": role, title }, [label]) as HTMLButtonElement;
      b.addEventListener("click", () => setShown(role));
      return b;
    };
    const bulkButtons = [
      bulk("Stack all", "unpivot", "Every column shown becomes rows"),
      bulk("Keep all", "keep", "Every column shown is kept, not stacked: clears the stacking"),
      bulk("Leave out all", "out", "Every column shown is dropped from the result"),
    ];
    const bulkLead = el("span", { class: "melt-bulk-lead" });
    const filterRow = el("div", { class: "melt-matchrow melt-filterrow" }, [find, shownNote]);
    const bulkRow = el("div", { class: "melt-bulkrow" }, [bulkLead, ...bulkButtons]);
    quick.append(
      mk("Suggest", "Years, months and quarters become rows; the other columns are kept", () => {
        suggestMeltRoles(schema).forEach((r, i) => (roles[i] = r));
        renderList();
        update();
      }),
      mk("Keep first, stack the rest", "The first column is kept; every other column becomes rows", () => {
        schema.forEach((_, i) => (roles[i] = i === 0 ? "keep" : "unpivot"));
        renderList();
        update();
      }),
      mk("Stack every number column", "Number columns become rows, the others are kept", () => {
        schema.forEach((c, i) => (roles[i] = c.numeric ? "unpivot" : "keep"));
        renderList();
        update();
      }),
    );
    // Enter in the filter stacks what it found: the usual reason to type "kwh".
    find.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (find.value.trim() !== "" && (shown() ?? []).length > 0) setShown("unpivot");
      }
    });

    const colHead = el("div", { class: "melt-row melt-colhead", "aria-hidden": "true" }, [
      el("span", {}, ["Column"]),
      el("span", {}, ["Keep"]),
      el("span", {}, ["Stack into rows"]),
      el("span", {}, ["Leave out"]),
    ]);

    function renderList(): void {
      const visible = shown();
      const filtered = find.value.trim() !== "";
      const count = visible?.length ?? 0;
      shownNote.textContent = !filtered ? "" : visible === null ? "Not a valid /pattern/" : `${n(count)} of ${n(schema.length)} columns`;
      shownNote.classList.toggle("melt-problem", visible === null);
      bulkLead.textContent = filtered ? `The ${n(count)} shown:` : `All ${n(schema.length)} columns:`;
      for (const b of bulkButtons) b.disabled = count === 0;
      list.replaceChildren();
      const showing = new Set(visible ?? []);
      schema.forEach((column, i) => {
        if (!showing.has(i)) return;
        const row = el("div", { class: `melt-row role-${roles[i]}`, "data-col": String(i) });
        row.append(el("span", { class: "melt-name", title: column.name }, [column.name, column.numeric ? " #" : ""]));
        for (const role of ["keep", "unpivot", "out"] as const) {
          const input = el("input", { type: "radio", name: `melt-role-${i}`, value: role, "aria-label": `${column.name}: ${role === "keep" ? "keep" : role === "unpivot" ? "stack into rows" : "leave out"}` }) as HTMLInputElement;
          input.checked = roles[i] === role;
          input.addEventListener("change", () => {
            roles[i] = role;
            row.className = `melt-row role-${role}`;
            update();
          });
          row.append(el("label", { class: "melt-cell" }, [input]));
        }
        list.append(row);
      });
      if (list.childElementCount === 0) list.append(el("p", { class: "clean-hint" }, ["No column matches."]));
    }
    find.addEventListener("input", renderList);

    const varInput = el("input", { class: "text-input", type: "text", value: "variable", spellcheck: "false", "aria-label": "Name of the column for the old headers" }) as HTMLInputElement;
    const stem = options.stem?.trim() ?? "";
    const valueInput = el("input", { class: "text-input", type: "text", value: stem === "" ? "value" : stem, spellcheck: "false", "aria-label": "Name of the column for the cells" }) as HTMLInputElement;
    varInput.addEventListener("input", () => {
      varTouched = true;
      update();
    });
    valueInput.addEventListener("input", update);
    const stripInput = el("input", {
      class: "text-input",
      type: "text",
      placeholder: "Text to remove from the old headers, such as kwh_",
      "aria-label": "Text to remove from the old headers",
      spellcheck: "false",
      title: "Read the same forgiving way as the filter: case does not matter, _ - . and spaces count as the same, * is anything.",
    }) as HTMLInputElement;
    // "_kwh_" removes the measure and the separator on either side: kwh_2019 and 2019_kwh both become 2019.
    if (stem !== "") stripInput.value = `_${stem}_`;
    stripInput.addEventListener("input", update);
    const stripRow = el("div", { class: "melt-matchrow" }, [
      el("span", { class: "clean-label" }, ["Tidy the old headers"]),
      stripInput,
    ]);
    // What to remove, as the step records it: the forgiving pattern written out as a regular expression.
    const stripSpec = (): { text: string; regex: boolean } | undefined => {
      if (stripInput.value.trim() === "") return undefined;
      const pattern = fuzzyNamePattern(stripInput.value);
      return pattern === null ? undefined : { text: pattern.source, regex: true };
    };
    const stripNote = el("div", { class: "melt-matchnote" });
    const dropEmpty = el("input", { type: "checkbox", "aria-label": "Skip empty cells" }) as HTMLInputElement;
    dropEmpty.addEventListener("change", update);
    const names = el("div", { class: "melt-names" }, [
      el("label", { class: "clean-field" }, [el("span", { class: "clean-label" }, ["Column for the old headers"]), varInput]),
      el("label", { class: "clean-field" }, [el("span", { class: "clean-label" }, ["Column for the cells"]), valueInput]),
    ]);
    const dropLabel = el("label", { class: "melt-check" }, [dropEmpty, el("span", {}, ["Skip empty cells (do not make a row for them)"])]);

    const notes = el("div", { class: "melt-notes", role: "status", "aria-live": "polite" });
    const cancel = el("button", { class: "ghost", type: "button" }, ["Cancel"]);
    const apply = el("button", { class: "primary", type: "button" }, ["Melt"]) as HTMLButtonElement;
    const footer = el("div", { class: "clean-footer" });
    footer.append(cancel, el("span", { class: "grow" }), apply);

    body.append(
      el("div", { class: "melt-listhead" }, [el("span", { class: "clean-label" }, ["1 · What happens to each column?"]), el("span", { class: "grow" }), quick]),
      filterRow,
      bulkRow,
      colHead,
      list,
      el("span", { class: "clean-label melt-step" }, ["2 · Name the two new columns"]),
      names,
      stripRow,
      stripNote,
      dropLabel,
      notes,
    );
    modal.append(body, preview.element, footer);

    const pick = (role: Role): number[] => schema.map((_, i) => i).filter((i) => roles[i] === role);
    const currentOp = (): MeltOp => ({
      kind: "melt",
      idVars: pick("keep"),
      valueVars: pick("unpivot"),
      varName: varInput.value.trim() || "variable",
      valueName: valueInput.value.trim() || "value",
      ...(dropEmpty.checked ? { dropEmpty: true } : {}),
      ...(stripSpec() !== undefined ? { strip: stripSpec()! } : {}),
    });

    let timer = 0;
    let serial = 0;
    function update(): void {
      const keep = pick("keep"), stack = pick("unpivot");
      const tidy = headerTidier(stripSpec());
      const labels = stack.map((i) => tidy(schema[i].name));
      if (!varTouched) varInput.value = suggestVariableName(labels);
      if (stripInput.value === "") stripNote.textContent = "";
      else {
        const changed = stack.filter((i) => tidy(schema[i].name) !== schema[i].name);
        stripNote.textContent = changed.length === 0 ? "None of the stacked headers contains that." : `${changed.slice(0, 3).map((i) => `${schema[i].name} → ${tidy(schema[i].name)}`).join(", ")}${changed.length > 3 ? `, … (${n(changed.length)} headers)` : ""}`;
      }
      const varName = varInput.value.trim() || "variable";
      const valueName = valueInput.value.trim() || "value";
      const problems: string[] = [];
      if (stack.length === 0) problems.push("Choose at least one column to stack into rows.");
      if (varName === valueName) problems.push("The two new columns need different names.");
      for (const i of keep) {
        if (schema[i].name === varName || schema[i].name === valueName) problems.push(`A kept column is already called “${schema[i].name}”. Rename a new column.`);
      }
      const rows = options.rowCount * stack.length;
      const warnings: string[] = [];
      if (rows > MAX_ROWS) problems.push(`That would make ${n(rows)} rows, more than the ${n(MAX_ROWS)} allowed. Stack fewer columns.`);
      const numericCount = stack.filter((i) => schema[i].numeric).length;
      if (stack.length > 0 && numericCount > 0 && numericCount < stack.length) {
        warnings.push("The stacked columns are a mix of numbers and text, so the new cells column will be read as text.");
      }
      if (keep.length === 0 && stack.length > 0) warnings.push("No column is kept, so nothing says which row each value came from.");

      notes.replaceChildren(
        ...problems.map((p) => el("p", { class: "melt-problem" }, [p])),
        ...warnings.map((w) => el("p", { class: "melt-warn" }, [w])),
        el("p", { class: "melt-count" }, [stack.length === 0 ? "" : `${n(options.rowCount)} rows × ${n(stack.length)} stacked column${stack.length === 1 ? "" : "s"} = ${n(rows)} rows${dropEmpty.checked ? " at most (empty cells skipped)" : ""}.`]),
      );
      apply.disabled = problems.length > 0;
      apply.textContent = stack.length === 0 ? "Melt" : `Melt into ${n(rows)} rows`;
      window.clearTimeout(timer);
      const beforeRoles = new Map<string, PreviewRole>();
      for (const i of keep) beforeRoles.set(schema[i].name, "keep");
      for (const i of stack) beforeRoles.set(schema[i].name, "stack");
      const afterRoles = new Map<string, PreviewRole>();
      for (const i of keep) afterRoles.set(schema[i].name, "keep");
      afterRoles.set(varName, "new");
      afterRoles.set(valueName, "new");
      if (problems.length > 0) {
        preview.show({ before: null, after: null, beforeRoles, afterRoles, summary: "", problem: problems[0] });
        return;
      }
      preview.busy();
      const mine = ++serial;
      timer = window.setTimeout(() => {
        void options.preview(currentOp()).then((result) => {
          if (mine !== serial || result === null) return;
          apply.textContent = `Melt into ${n(result.rowCount)} rows`;
          preview.show({
            before: result.before ?? null,
            after: result.after ?? null,
            beforeRoles,
            afterRoles,
            summary: `${n(options.rowCount)} rows × ${n(stack.length)} stacked column${stack.length === 1 ? "" : "s"} → ${n(result.rowCount)} rows × ${n(result.columnNames.length)} columns`,
          });
        }).catch(() => undefined);
      }, 200);
    }

    let settled = false;
    const finish = (value: MeltOp | null): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      overlay.remove();
      document.removeEventListener("keydown", onKey);
      resolve(value);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") finish(null);
    };
    closeButton.addEventListener("click", () => finish(null));
    cancel.addEventListener("click", () => finish(null));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    apply.addEventListener("click", () => {
      if (!apply.disabled) finish(currentOp());
    });
    document.addEventListener("keydown", onKey);
    overlay.append(modal);
    document.body.append(overlay);
    setupDialog(overlay, "Melt: pivot longer");
    renderList();
    update();
  });
}
