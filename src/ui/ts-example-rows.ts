import type { TimeSeriesExampleMessage } from "../worker/protocol.js";
import { setupDialog } from "./dialog.js";
import { el } from "./dom.js";

const nf = new Intl.NumberFormat();

/**
 * The rows behind a line made of several series, so the person can see it before choosing: whole moments that
 * hold several rows, earliest first. Each moment is one band; the date, the column that tells the series apart
 * and the measure come first and are marked. The table scrolls both ways inside the window; the title and Close
 * stay in view.
 */
export function openSeriesExample(data: TimeSeriesExampleMessage, keyKind: "key" | "pick" = "key", filterLabel: string | null = null): void {
  const overlay = el("div", { class: "modal-overlay" });
  const modal = el("div", { class: "modal ts-example-modal" });
  const close = (): void => {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") close();
  };
  const x = el("button", { class: "icon-btn", type: "button", title: "Close", "aria-label": "Close" }, ["×"]);
  x.addEventListener("click", close);
  modal.append(el("div", { class: "modal-head" }, [el("h2", {}, ["Rows behind this line"]), x]));

  const keyName = data.key >= 0 ? data.columns[data.key] : null;
  const dateName = data.columns[data.date] ?? "the date";
  // No moment repeats (event rows that share a period, not a timestamp): the first rows in time order instead.
  const repeated = data.moments < data.rows.length;
  // "key": the column names one series per row at each moment. "pick": it is only a way to narrow to fewer rows.
  const keyText =
    keyName === null
      ? ""
      : keyKind === "key"
        ? ` Within a moment the rows differ by “${keyName}”: each “${keyName}” is its own series.`
        : ` “${keyName}” is one way to pick fewer of them; choose a value on the notice to see a single series.`;
  const where = data.moments === 1 ? `the earliest moment of “${dateName}” with more than one row` : `the earliest ${nf.format(data.moments)} moments of “${dateName}” with more than one row (one band each)`;
  const summary =
    data.rows.length === 0
      ? "There are no rows to show for this series."
      : !repeated
        ? `The first ${nf.format(data.rows.length)} of ${nf.format(data.total)} rows in time order. No two share a moment, but each period on the line adds up many of them.${keyText}`
        : `${nf.format(data.rows.length)} of ${nf.format(data.total)} rows, from ${where}. The line adds or averages all the rows of a moment into one point.${keyText}`;
  // The series narrowed to one value: say so, and light that column.
  const filterName = data.filter >= 0 ? data.columns[data.filter] : undefined;
  const filterText = filterName === undefined ? "" : ` Only rows where “${filterName}” is “${filterLabel ?? data.rows[0]?.[data.filter] ?? ""}” (highlighted).`;
  modal.append(el("p", { class: "ts-example-summary" }, [summary + filterText]));

  const mark = (i: number): string => (i === data.date ? "date" : i === data.filter ? "filter" : i === data.key ? "key" : i === data.measure ? "measure" : "");
  const titles: Record<string, string> = { date: "The date", filter: "The series is narrowed to one value of this column", key: "Tells the series apart", measure: "The measure on the line" };
  const head = el("tr", {}, data.columns.map((name, i) => {
    const m = mark(i);
    return el("th", { scope: "col", class: m === "" ? "" : `ts-ex-${m}`, title: titles[m] ?? "" }, [name]);
  }));
  const body = el("tbody");
  let band = 0;
  let last: string | null = null;
  for (const row of data.rows) {
    const when = row[data.date] ?? "";
    if (last !== null && when !== last) band++;
    last = when;
    body.append(el("tr", { class: band % 2 === 1 ? "ts-ex-band" : "" }, row.map((cell, i) => el("td", { class: mark(i) === "" ? "" : `ts-ex-${mark(i)}` }, [cell]))));
  }
  const scroller = el("div", { class: "ts-example-scroll", tabindex: "0", role: "region", "aria-label": "Example rows" }, [
    el("table", { class: "ts-example-table" }, [el("thead", {}, [head]), body]),
  ]);
  modal.append(scroller);

  const done = el("button", { class: "primary", type: "button" }, ["Close"]);
  done.addEventListener("click", close);
  modal.append(el("div", { class: "clean-footer" }, [el("span", { class: "grow" }), done]));

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);
  overlay.append(modal);
  document.body.append(overlay);
  setupDialog(overlay, "Rows behind this line");
}
