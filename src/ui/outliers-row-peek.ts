/**
 * The flagged row in place, on the Outliers page: the whole row with the row just above and
 * below it, as the Table orders them. The row is light red; the value that sets it apart most
 * is dark red.
 */
import type { ColumnMeta, RowIdsMessage, RowPositionMessage, RowsMessage } from "../worker/protocol.js";
import { el } from "./dom.js";

export interface RowPeek {
  /** Dataset row id of the flagged row. */
  row: number;
  /** Position of the flagged row in the Table's order; -1 when the filters hide it. */
  position: number;
  /** Position of rows[0]. */
  start: number;
  rows: string[][];
  /** Dataset row id of each of rows, so every row shows the number the rest of the app uses. */
  ids: number[];
}

/** The worker client's own row calls; positions are in the Table's current order. */
export interface RowPeekSource {
  findRow(row: number): Promise<RowPositionMessage>;
  getRows(start: number, end: number): Promise<RowsMessage>;
  getRowIds(start: number, end: number): Promise<RowIdsMessage>;
}

/** Reads the flagged row and its neighbours; a row the filters hide comes back with no rows. */
export async function fetchRowPeek(row: number, source: RowPeekSource): Promise<RowPeek> {
  const found = await source.findRow(row);
  if (!found.exists || found.position < 0) return { row, position: -1, start: 0, rows: [], ids: [] };
  const start = Math.max(0, found.position - 1);
  const [rows, ids] = await Promise.all([
    source.getRows(start, found.position + 2),
    source.getRowIds(start, found.position + 2),
  ]);
  return { row, position: found.position, start: rows.start, rows: rows.rows, ids: Array.from(ids.ids) };
}

/** `peek` null means it is still being read. `column` is the value that sets the row apart most. */
export function renderRowPeek(
  peek: RowPeek | null,
  metas: readonly ColumnMeta[],
  column: number,
): HTMLElement {
  const wrap = el("div", { class: "outliers-peek" });
  if (peek === null) {
    wrap.append(el("span", { class: "outliers-hint" }, ["Reading the row…"]));
    return wrap;
  }
  if (peek.position < 0) {
    wrap.append(
      el("span", { class: "outliers-hint" }, [
        "The Table’s filters hide this row, so its neighbours cannot be shown. Clear the filters to see it in place.",
      ]),
    );
    return wrap;
  }
  const columnName = metas[column]?.name;
  wrap.append(
    el("p", { class: "outliers-peek-caption" }, [
      "The flagged row (light red) with the rows just above and below it, in the Table’s current order.",
      columnName === undefined ? "" : ` The dark red cell, ${columnName}, is the value that sets it apart most.`,
    ]),
  );
  const headRow = el("tr", {}, [el("th", { class: "outliers-peek-rownum" }, ["Row"])]);
  metas.forEach((meta, index) => {
    headRow.append(el("th", { class: index === column ? "outliers-peek-feature" : "" }, [meta.name]));
  });
  const body = el("tbody");
  peek.rows.forEach((cells, offset) => {
    const position = peek.start + offset;
    const flagged = position === peek.position;
    const tr = el("tr", { class: flagged ? "outliers-peek-flagged" : "" }, [
      el("td", { class: "outliers-peek-rownum" }, [
        `${((peek.ids[offset] ?? position) + 1).toLocaleString()}${flagged ? " ◀" : ""}`,
      ]),
    ]);
    cells.forEach((cell, index) => {
      tr.append(
        el("td", { class: flagged && index === column ? "outliers-peek-cell" : "", title: cell }, [
          cell === "" ? "—" : cell,
        ]),
      );
    });
    body.append(tr);
  });
  const table = el("table", { class: "outliers-peek-table" }, [el("thead", {}, [headRow]), body]);
  wrap.append(el("div", { class: "outliers-peek-scroll" }, [table]));
  return wrap;
}
