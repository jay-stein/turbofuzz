import { DELIMITERS, DELIMITER_LABELS, type Delimiter } from "../parse/delimiter.js";
import { detectTable, type DataEnd, type HeaderLayout } from "../parse/header-detect.js";
import { setupDialog } from "./dialog.js";
import { el } from "./dom.js";

/** `delimiter` is set when the separator was changed in the dialog ("auto" = back to detection). */
export type HeaderRowResult =
  | { kind: "layout"; layout: HeaderLayout; delimiter?: Delimiter | "auto" }
  | { kind: "auto"; delimiter?: Delimiter | "auto" }
  | null;

/** For delimited text: which separator split the columns, and how to re-split the preview with another. */
export interface SplitChoice {
  /** The separator in use (detected or chosen). */
  found: Delimiter;
  /** "auto" while detection is in use, else the separator chosen. */
  current: Delimiter | "auto";
  /** The start of the file exactly as written, for the "Original text" view. */
  readText(): Promise<string>;
  /** The preview rows re-read with another separator. */
  reparse(choice: Delimiter | "auto"): Promise<{ preview: string[][]; tail: string[][]; complete: boolean }>;
}

export interface HeaderRowInput {
  name: string;
  /** The first rows of the source exactly as parsed, before any header handling. */
  preview: string[][];
  /** The layout in use now (the automatic guess or an earlier override). */
  current: HeaderLayout;
  /** True when `current` is a user override rather than the automatic guess. */
  overridden: boolean;
  /** `preview` holds every row of the source (a worksheet, a small file), so rows can be numbered to the end. */
  complete?: boolean;
  /** The last rows of a source too big to hold whole, as parsed; they have no row numbers. */
  tail?: string[][];
  /** Extra line under the intro, e.g. that one layout applies to several files. */
  note?: string;
  /**
   * Shown before the first load when the automatic read is not plain: why it should be checked. The
   * dialog then asks "is this right?" and loads with what the person settles on (Cancel stops the load).
   */
  reasons?: string[];
  /** Offered for delimited text only: change the separator the columns are split on. */
  splitting?: SplitChoice;
}

type EndMode = "auto" | "file" | "blank" | "row";

/** Every column is drawn (the preview scrolls sideways); this only guards against a runaway sheet. */
const MAX_CELLS = 300;
const MAX_CELL_CHARS = 28;

/** Spreadsheet column letters: 0 → A, 25 → Z, 26 → AA. */
function columnLetter(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
const MAX_NAMES = 14;
/** How much of a whole source is drawn from each end; the rest is a gap you can still reach with the numbers. */
const HEAD_ROWS = 60;
const TAIL_ROWS = 30;
/** Lines of the original text shown; the start is where a separator problem shows. */
const RAW_LINES = 80;

function clip(value: string): string {
  return value.length > MAX_CELL_CHARS ? `${value.slice(0, MAX_CELL_CHARS - 1)}…` : value;
}

function numberField(label: string, min: string): { field: HTMLElement; input: HTMLInputElement } {
  const input = el("input", {
    class: "text-input",
    type: "number",
    min,
    step: "1",
    "aria-label": label,
  }) as HTMLInputElement;
  const field = el("label", { class: "chart-setup-field" }, [
    el("span", { class: "chart-field-label" }, [label]),
    input,
  ]);
  return { field, input };
}

/**
 * Import settings: lets the user say where the table sits in the file. Click a
 * row to make it the header, or type how many rows to skip above the header and
 * under it, and where the data ends (the footnotes after it are left out). The
 * preview updates live: skipped and ignored rows dimmed, header rows
 * highlighted, and the column names and row count that result.
 */
export function openHeaderRowDialog(input: HeaderRowInput): Promise<HeaderRowResult> {
  return new Promise((resolve) => {
    const overlay = el("div", { class: "modal-overlay" });
    const modal = el("div", { class: "modal header-row-modal" });
    // Replaced when the separator changes: the same file, split another way.
    let preview = input.preview;
    let tail = input.tail;
    let complete = input.complete;
    const splitting = input.splitting;
    let delimiter: Delimiter | "auto" = splitting?.current ?? "auto";
    let delimiterChanged = false;
    let rawText: string | null = null;

    const checking = input.reasons !== undefined && input.reasons.length > 0;
    const head = el("div", { class: "modal-head" });
    head.append(el("h2", {}, [checking ? `Check how ${input.name} will be read` : `Import settings for ${input.name}`]));
    const closeButton = el("button", { class: "icon-btn", type: "button", title: "Close" }, ["×"]);
    head.append(closeButton);
    modal.append(head);

    const body = el("div", { class: "chart-setup-body" });
    const reasonsList = el("ul", { class: "header-row-reasons" }, (input.reasons ?? []).map((reason) => el("li", {}, [reason])));
    if (checking) {
      body.append(
        el("p", { class: "confirm-body" }, ["This isn't laid out as a plain table, so nothing is loaded until you check it. Our best reading:"]),
        reasonsList,
        el("p", { class: "confirm-body" }, ["If that is right, load it. If not, click the row that holds your column names, or adjust the numbers below; the preview shows what will be read."]),
      );
    } else {
      body.append(
        el("p", { class: "confirm-body" }, [
          input.overridden
            ? "You chose this layout. Click a row to make it the header, or adjust the numbers."
            : "This is the automatic guess. Click the row that holds your column names, or adjust the numbers. Rows above the header, under it and after the data are left out.",
        ]),
      );
    }

    if (input.note !== undefined) {
      body.append(el("p", { class: "confirm-body" }, [input.note]));
    }

    const controls = el("div", { class: "header-row-controls" });
    const skipControl = numberField("Rows to skip", "0");
    const skipInput = skipControl.input;
    const levelSelect = el("select", {
      class: "chart-select",
      "aria-label": "Header rows",
    }) as HTMLSelectElement;
    for (const [value, label] of [
      ["0", "None (no header row)"],
      ["1", "1 row"],
      ["2", "2 rows"],
      ["3", "3 rows"],
    ] as const) {
      levelSelect.append(el("option", { value }, [label]) as HTMLOptionElement);
    }
    const levelField = el("label", { class: "chart-setup-field" }, [
      el("span", { class: "chart-field-label" }, ["Header rows"]),
      levelSelect,
    ]);
    const afterControl = numberField("Rows to skip under the header", "0");
    const afterInput = afterControl.input;
    const endSelect = el("select", {
      class: "chart-select",
      "aria-label": "Where the data ends",
    }) as HTMLSelectElement;
    for (const [value, label] of [
      ["auto", "Automatic (drop footnotes)"],
      ["file", "Last row of the file"],
      ["blank", "First blank row (spreadsheets)"],
      ["row", "After row number…"],
    ] as const) {
      endSelect.append(el("option", { value }, [label]) as HTMLOptionElement);
    }
    const endField = el("label", { class: "chart-setup-field" }, [
      el("span", { class: "chart-field-label" }, ["Data ends at"]),
      endSelect,
    ]);
    const endRowControl = numberField("Last row to keep", "1");
    const endRowInput = endRowControl.input;
    // Delimited text only: the separator is a guess too, so it can be changed here, with the preview re-split live.
    const splitSelect = el("select", { class: "chart-select", "aria-label": "Columns split on" }) as HTMLSelectElement;
    if (splitting !== undefined) {
      splitSelect.append(el("option", { value: "auto" }, [`Automatic (found: ${DELIMITER_LABELS[splitting.found]})`]) as HTMLOptionElement);
      for (const choice of DELIMITERS) splitSelect.append(el("option", { value: choice }, [DELIMITER_LABELS[choice]]) as HTMLOptionElement);
      splitSelect.value = delimiter;
      controls.append(
        el("label", { class: "chart-setup-field header-row-split" }, [el("span", { class: "chart-field-label" }, ["Columns split on"]), splitSelect]),
      );
      splitSelect.addEventListener("change", () => {
        const choice = splitSelect.value as Delimiter | "auto";
        splitSelect.disabled = true;
        void splitting
          .reparse(choice)
          .then((next) => {
            delimiter = choice;
            delimiterChanged = choice !== splitting.current;
            // The reasons were about the earlier split; the preview below now shows the new one.
            if (checking) {
              const name = choice === "auto" ? `${DELIMITER_LABELS[splitting.found]} (automatic)` : DELIMITER_LABELS[choice];
              reasonsList.replaceChildren(el("li", {}, [`Now split on: ${name}. Check the preview below.`]));
            }
            preview = next.preview;
            tail = next.tail;
            complete = next.complete;
            // A new split makes new rows: start again from the automatic layout for them.
            const fresh = detectTable(preview);
            skip = fresh.skipRows;
            levels = fresh.headerRows;
            after = fresh.skipAfter;
            endMode = "auto";
            endRow = preview.length;
            skippedCols.clear();
            columnKey = "";
            render();
          })
          .catch(() => {
            splitSelect.value = delimiter;
          })
          .finally(() => {
            splitSelect.disabled = false;
          });
      });
    }
    controls.append(skipControl.field, levelField, afterControl.field, endField, endRowControl.field);
    body.append(controls);

    // Which columns to read: every column the layout finds is ticked, and an unticked one is left out of the table.
    const columnsBox = el("details", { class: "header-row-columns" }) as HTMLDetailsElement;
    const columnsHead = el("summary", { class: "header-row-columns-head" });
    const columnsTitle = el("span", { class: "chart-field-label" }, ["Columns to read"]);
    const allCols = el("button", { class: "ghost small", type: "button" }, ["All"]);
    const noCols = el("button", { class: "ghost small", type: "button" }, ["None"]);
    const colFilter = el("input", { class: "text-input", type: "search", placeholder: "Find a column", "aria-label": "Find a column", spellcheck: "false" }) as HTMLInputElement;
    const columnTools = el("span", { class: "header-row-columns-tools" }, [allCols, noCols, colFilter]);
    columnsHead.append(columnsTitle);
    const columnList = el("div", { class: "header-row-column-list", role: "group", "aria-label": "Columns to read" });
    columnsBox.append(columnsHead, columnTools, columnList);
    body.append(columnsBox);

    const grid = el("div", { class: "header-row-grid", role: "grid", "aria-label": "File preview" });
    const lookAt = el("span", { class: "chart-field-label" }, ["Look at"]);
    const jump = el("div", { class: "header-row-jump" }, [lookAt]);
    const toTop = el("button", { class: "ghost small", type: "button" }, ["Top of the file"]);
    const toBottom = el("button", { class: "ghost small", type: "button" }, ["Bottom of the file"]);
    toTop.addEventListener("click", () => { grid.scrollTop = 0; });
    toBottom.addEventListener("click", () => { grid.scrollTop = grid.scrollHeight; });
    jump.append(toTop, toBottom);
    // "Original text" shows the file exactly as written, so a wrong separator is plain to see.
    const raw = el("pre", { class: "header-row-raw hidden", "aria-label": "The start of the file as written" });
    if (splitting !== undefined) {
      const asColumns = el("button", { type: "button", "aria-pressed": "true" }, ["As columns"]);
      const asText = el("button", { type: "button", "aria-pressed": "false" }, ["Original text"]);
      const setView = (next: "columns" | "text"): void => {
        asColumns.setAttribute("aria-pressed", String(next === "columns"));
        asText.setAttribute("aria-pressed", String(next === "text"));
        grid.classList.toggle("hidden", next === "text");
        raw.classList.toggle("hidden", next !== "text");
        for (const part of [toTop, toBottom, lookAt, howTo]) part.classList.toggle("hidden", next === "text");
        if (next === "text" && rawText === null) {
          raw.textContent = "Reading…";
          void splitting
            .readText()
            .then((text) => {
              const lines = text.split(/\r?\n/).slice(0, RAW_LINES);
              rawText = lines.join("\n");
              raw.replaceChildren(
                ...lines.map((line, index) =>
                  el("span", { class: "header-row-raw-line" }, [
                    el("span", { class: "header-row-num" }, [String(index + 1)]),
                    // Tabs are invisible: mark them so a tab-separated file shows its separator.
                    ...line.split("\t").flatMap((part, i) => (i === 0 ? [part] : [el("span", { class: "header-row-tab", title: "Tab" }, ["⇥"]), part])),
                  ]),
                ),
              );
            })
            .catch(() => {
              raw.textContent = "Could not read the file again.";
            });
        }
      };
      asColumns.addEventListener("click", () => setView("columns"));
      asText.addEventListener("click", () => setView("text"));
      jump.prepend(el("div", { class: "header-row-view", role: "group", "aria-label": "Preview" }, [asColumns, asText]));
    }
    const howTo = el("p", { class: "header-row-howto" }, [
      "Click a row to make it the header. Point at a row for ",
      el("strong", {}, ["Start"]),
      " (the data starts here) and ",
      el("strong", {}, ["End"]),
      " (the data ends here). Click a column’s letter to leave it out, or to bring it back. Scroll sideways to see every column.",
    ]);
    body.append(jump, howTo, grid, raw);
    const names = el("div", { class: "cast-summary", role: "status" });
    body.append(names);
    modal.append(body);

    const footer = el("div", { class: "clean-footer" });
    const cancel = el("button", { class: "ghost", type: "button" }, [checking ? "Don't load" : "Cancel"]);
    const auto = el("button", { class: "ghost", type: "button" }, ["Use automatic guess"]);
    auto.title = "Go back to the built-in detection.";
    const apply = el("button", { class: "primary", type: "button" }, [checking ? "Load with these settings" : "Apply and reload"]);
    // Before the first load the settings shown are the automatic guess already: no "back to the guess".
    footer.append(cancel, ...(checking ? [] : [auto]), el("span", { class: "grow" }), apply);
    modal.append(footer);

    let skip = input.current.skipRows;
    let levels = input.current.headerRows;
    let after = input.current.skipAfter ?? 0;
    const startEnd = input.current.dataEnd ?? "auto";
    let endMode: EndMode = typeof startEnd === "number" ? "row" : startEnd;
    let endRow = typeof startEnd === "number" ? startEnd : preview.length;
    const skippedCols = new Set<number>(input.current.skipColumns ?? []);
    let columnKey = "";
    let allHeaders: string[] = [];
    let settled = false;

    const dataEnd = (): DataEnd => (endMode === "row" ? endRow : endMode);
    const layout = (): HeaderLayout => ({
      skipRows: skip,
      headerRows: levels,
      ...(after > 0 ? { skipAfter: after } : {}),
      ...(endMode === "auto" ? {} : { dataEnd: dataEnd() }),
      ...(skippedCols.size > 0 ? { skipColumns: [...skippedCols].sort((a, b) => a - b) } : {}),
    });

    const finish = (value: HeaderRowResult): void => {
      if (settled) return;
      settled = true;
      overlay.remove();
      document.removeEventListener("keydown", onKey);
      resolve(value);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") finish(null);
    };

    const render = (): void => {
      skipInput.value = String(skip);
      levelSelect.value = String(levels);
      afterInput.value = String(after);
      endSelect.value = endMode;
      endRowInput.value = String(endRow);
      endRowControl.field.classList.toggle("hidden", endMode !== "row");
      const detected = detectTable(preview, layout());
      // The columns offered are the ones this layout finds before any are left out.
      const found = detectTable(preview, { ...layout(), skipColumns: [] }).headers;
      const key = found.join("\u0001");
      if (key !== columnKey) {
        columnKey = key;
        allHeaders = found;
        for (const index of [...skippedCols]) if (index >= found.length) skippedCols.delete(index);
        columnList.replaceChildren();
        found.forEach((name, index) => {
          const box = el("input", { type: "checkbox", "data-column": String(index), "aria-label": name === "" ? `Column ${index + 1}` : name }) as HTMLInputElement;
          box.addEventListener("change", () => {
            if (box.checked) skippedCols.delete(index);
            else skippedCols.add(index);
            render();
          });
          const sample = preview.slice(skip + levels + after).map((row) => (row[index] ?? "").trim()).find((cell) => cell !== "");
          columnList.append(
            el("label", { class: "header-row-column", "data-name": (name || `Column ${index + 1}`).toLowerCase() }, [
              box,
              el("span", { class: "header-row-column-name" }, [name === "" ? `(blank ${index + 1})` : name]),
              el("span", { class: "header-row-column-sample" }, [sample === undefined ? "" : clip(sample)]),
            ]),
          );
        });
        columnsBox.classList.toggle("hidden", found.length < 2);
        colFilter.classList.toggle("hidden", found.length <= 12);
      }
      for (const box of columnList.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) box.checked = !skippedCols.has(Number(box.dataset.column));
      columnsTitle.textContent = `Columns to read (${(allHeaders.length - skippedCols.size).toLocaleString()} of ${allHeaders.length.toLocaleString()})`;
      const dataStart = skip + levels + after;
      const dataStop = dataStart + detected.rows.length;
      grid.replaceChildren();
      const total = preview.length;
      const whole = complete === true;
      const headEnd = whole ? Math.min(total, HEAD_ROWS) : total;
      const tailStart = whole && total > headEnd ? Math.max(headEnd, total - TAIL_ROWS) : total;
      const roleOf = (index: number): string =>
        index < skip
          ? "skipped"
          : index < skip + levels
            ? "header"
            : index < dataStart
              ? "skipped"
              : index < dataStop
                ? "data"
                : "ignored";
      // As wide as the widest row, so every column gets a letter and a box.
      const width = Math.min(MAX_CELLS, Math.max(allHeaders.length, ...preview.slice(0, headEnd).map((row) => row.length)));
      // A sticky bar of column letters: click one to leave that column out, or to bring it back.
      const bar = el("div", { class: "header-row-colbar", role: "row" }, [
        el("span", { class: "header-row-gutter" }, [
          el("span", { class: "header-row-num" }, [""]),
          el("span", { class: "header-row-tag" }, [`${(allHeaders.length - skippedCols.size).toLocaleString()} of ${allHeaders.length.toLocaleString()} columns`]),
        ]),
      ]);
      const letters = el("span", { class: "header-row-cells" });
      for (let column = 0; column < width; column++) {
        const name = allHeaders[column] ?? "";
        const out = skippedCols.has(column);
        const label = `${columnLetter(column)}${name === "" ? "" : ` · ${name}`}`;
        const toggle = el(
          "button",
          {
            class: `header-row-cell header-row-coltoggle${out ? " out" : ""}`,
            type: "button",
            "aria-pressed": String(!out),
            title: out ? `Read column ${label}` : `Leave column ${label} out`,
          },
          [`${out ? "✕" : "✓"} ${columnLetter(column)}`],
        );
        toggle.disabled = column >= allHeaders.length;
        toggle.addEventListener("click", () => {
          if (out) skippedCols.delete(column);
          else skippedCols.add(column);
          render();
        });
        letters.append(toggle);
      }
      bar.append(letters);
      grid.append(bar);
      const addRow = (row: string[], index: number | null): void => {
        const role = index === null ? "tail" : roleOf(index);
        const first = index === dataStart && role === "data";
        const last = index === dataStop - 1 && role === "data" && dataStop - 1 > dataStart;
        const line = el("div", {
          class: `header-row-line header-row-${role}${first ? " header-row-first" : ""}${last ? " header-row-last" : ""}`,
          role: "row",
          ...(index === null ? {} : { tabindex: "0", title: `Use row ${index + 1} as the header` }),
        });
        const blank = row.every((cell) => cell.trim() === "");
        // The row's part in the read, always in view on the left however far the columns scroll.
        let tag =
          role === "header" ? "Header" : first ? "Data starts" : last ? "Data ends" : role === "skipped" ? "Skipped" : role === "ignored" && !blank ? "Left out" : "";
        if (index === null) {
          // An unnumbered tail cannot be cut by row, but a row with most cells empty is probably a note.
          const filled = row.filter((cell) => cell.trim() !== "").length;
          tag = !blank && filled * 2 < Math.max(2, detected.headers.length) ? "note?" : "";
        }
        const gutter = el("span", { class: "header-row-gutter" }, [
          el("span", { class: "header-row-num" }, [index === null ? "end" : String(index + 1)]),
          el("span", { class: "header-row-tag" }, [tag]),
        ]);
        if (index !== null) {
          const actions = el("span", { class: "header-row-actions" });
          const action = (text: string, title: string, run: () => void): void => {
            const button = el("button", { class: "ghost small", type: "button", title }, [text]);
            button.addEventListener("click", (event) => {
              event.stopPropagation();
              run();
              render();
            });
            actions.append(button);
          };
          action("Header", `Use row ${index + 1} as the header`, () => {
            skip = index;
            if (levels === 0) levels = 1;
          });
          if (index >= skip + levels && levels > 0) {
            action("Start", `The data starts at row ${index + 1}; rows between the header and it are left out`, () => {
              after = index - (skip + levels);
            });
          }
          if (index >= dataStart) {
            action("End", `Keep data up to row ${index + 1} and leave out the rest`, () => {
              endMode = "row";
              endRow = index + 1;
            });
          }
          gutter.append(actions);
        }
        line.append(gutter);
        // One box per column, so the preview reads as a table. A column left out stays in view, struck through.
        const cells = el("span", { class: "header-row-cells" });
        for (let column = 0; column < width; column++) {
          const cell = clip((row[column] ?? "").trim());
          const classes = ["header-row-cell"];
          if (cell === "") classes.push("header-row-cell-empty");
          if (skippedCols.has(column)) classes.push("header-row-cell-out");
          cells.append(el("span", { class: classes.join(" "), title: row[column] ?? "" }, [cell === "" ? "·" : cell]));
        }
        line.append(cells);
        if (index !== null) {
          const pick = (): void => {
            skip = index;
            if (levels === 0) levels = 1;
            render();
          };
          line.addEventListener("click", pick);
          line.addEventListener("keydown", (event) => {
            if (event.target === line && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              pick();
            }
          });
        }
        grid.append(line);
      };
      const gap = (text: string): void => {
        grid.append(el("div", { class: "header-row-gap", role: "separator" }, [text]));
      };
      for (let index = 0; index < headEnd; index++) addRow(preview[index]!, index);
      if (whole && tailStart > headEnd) {
        gap(`${(tailStart - headEnd).toLocaleString()} rows not shown · the bottom of the file follows`);
        for (let index = tailStart; index < total; index++) addRow(preview[index]!, index);
      } else if (!whole && tail !== undefined && tail.length > 0) {
        gap("the file continues · the last rows follow (they cannot be numbered)");
        for (const row of tail) addRow(row, null);
      }
      const shown = detected.headers
        .slice(0, MAX_NAMES)
        .map((name) => (name === "" ? "(blank)" : name));
      const more = detected.headers.length - shown.length;
      const ignored = preview.length - dataStop;
      names.textContent =
        detected.headers.length === 0
          ? "No columns found with this layout."
          : `${detected.headers.length} columns: ${shown.join(", ")}${more > 0 ? `, +${more} more` : ""}. ` +
            `${detected.rows.length.toLocaleString()} data rows${complete === true ? "" : " in this preview"}` +
            (ignored > 0 ? `, ${ignored.toLocaleString()} after them left out.` : ".");
      apply.disabled = detected.headers.length === 0;
    };

    skipInput.addEventListener("input", () => {
      const value = Math.floor(Number(skipInput.value));
      skip = Number.isFinite(value) ? Math.max(0, Math.min(value, preview.length - 1)) : 0;
      render();
      skipInput.focus();
    });
    levelSelect.addEventListener("change", () => {
      levels = Number(levelSelect.value);
      render();
    });
    afterInput.addEventListener("input", () => {
      const value = Math.floor(Number(afterInput.value));
      after = Number.isFinite(value) ? Math.max(0, Math.min(value, preview.length)) : 0;
      render();
      afterInput.focus();
    });
    endSelect.addEventListener("change", () => {
      endMode = endSelect.value as EndMode;
      render();
    });
    endRowInput.addEventListener("input", () => {
      const value = Math.floor(Number(endRowInput.value));
      endRow = Number.isFinite(value) ? Math.max(1, value) : 1;
      render();
      endRowInput.focus();
    });
    allCols.addEventListener("click", () => {
      skippedCols.clear();
      render();
    });
    noCols.addEventListener("click", () => {
      allHeaders.forEach((_, index) => skippedCols.add(index));
      render();
    });
    colFilter.addEventListener("input", () => {
      const q = colFilter.value.trim().toLowerCase();
      for (const row of columnList.querySelectorAll<HTMLElement>(".header-row-column")) row.classList.toggle("hidden", q !== "" && !(row.dataset.name ?? "").includes(q));
    });
    closeButton.addEventListener("click", () => finish(null));
    cancel.addEventListener("click", () => finish(null));
    // Back to the built-in detection for everything, the separator included.
    auto.addEventListener("click", () => finish(splitting === undefined ? { kind: "auto" } : { kind: "auto", delimiter: "auto" }));
    apply.addEventListener("click", () => {
      if (apply.disabled) return;
      const split = delimiterChanged ? { delimiter } : {};
      // Only the separator changed and the layout is still the automatic one for it: keep it automatic.
      const fresh = detectTable(preview);
      const untouched =
        delimiterChanged &&
        skip === fresh.skipRows &&
        levels === fresh.headerRows &&
        after === fresh.skipAfter &&
        endMode === "auto" &&
        skippedCols.size === 0;
      finish(untouched ? { kind: "auto", ...split } : { kind: "layout", layout: layout(), ...split });
    });
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", onKey);

    overlay.append(modal);
    document.body.append(overlay);
    setupDialog(overlay, "Import settings");
    render();
  });
}
