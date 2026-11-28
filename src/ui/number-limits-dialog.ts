/**
 * "Limit number ranges": cap number columns at a lowest and/or highest allowed value, one line
 * per column, with the exact count of values each limit changes, counted on the table as it is
 * now. Nothing is filled in for you: a cap is a rule you bring (age at most 79), so a column is
 * ticked only once a limit is typed; its typical range is a hint, one click away. Values outside
 * move to the limit, or are emptied for a fill step (right for codes like -9 that mean "unknown").
 * The Clean page opens it for every number column, a column's menu for that one column.
 */
import type { TransformOp } from "../data/transform-ops.js";
import { n, plural } from "../data/dq-copy.js";
import type { ColumnMeta } from "../worker/protocol.js";
import { formatChartNumber, isNumericType } from "./chart-utils.js";
import { setupDialog } from "./dialog.js";
import { el } from "./dom.js";

export interface LimitColumn {
  column: number;
  name: string;
  /** The column's current lowest and highest values. */
  min: number | null;
  max: number | null;
  /** The robust typical range (the outlier fences), when the column has one. */
  typical: { lo: number; hi: number } | null;
}

export type LimitCounts = ReadonlyMap<number, { below: number; above: number }>;

/** A column's values in equal bins over its whole range. */
export interface LimitBins {
  min: number;
  max: number;
  counts: readonly number[];
}

const SVG = "http://www.w3.org/2000/svg";
const HIST_W = 150;
const HIST_H = 30;

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/**
 * The column's histogram, blue, with what the limits leave out in grey and a thin line at each
 * limit; a bar the limit cuts through is split at the limit. Heights are square-rooted so a few
 * extreme values still show beside thousands of ordinary ones.
 */
function paintHistogram(svg: SVGSVGElement, bins: LimitBins | undefined, min: number | null, max: number | null): void {
  svg.replaceChildren();
  if (bins === undefined || bins.counts.length === 0) return;
  const span = bins.max - bins.min;
  const peak = Math.max(1, ...bins.counts);
  const x = (value: number): number => (span > 0 ? ((value - bins.min) / span) * HIST_W : HIST_W / 2);
  const width = HIST_W / bins.counts.length;
  const lo = min ?? -Infinity;
  const hi = max ?? Infinity;
  bins.counts.forEach((count, i) => {
    if (count === 0) return;
    const height = Math.max(1.5, Math.sqrt(count / peak) * (HIST_H - 2));
    const y = HIST_H - height;
    const left = i * width;
    const right = left + width - 0.6;
    // The bin's values, assumed spread evenly: what the limits keep is the blue part.
    const from = span > 0 ? bins.min + (i / bins.counts.length) * span : bins.min;
    const to = span > 0 ? bins.min + ((i + 1) / bins.counts.length) * span : bins.max;
    const keepFrom = Math.max(from, lo);
    const keepTo = Math.min(to, hi);
    svg.append(svgNode("rect", { class: "limits-bar out", x: left, y, width: Math.max(0.6, right - left), height }));
    if (keepTo > keepFrom || (span === 0 && lo <= from && hi >= to)) {
      const a = span > 0 ? Math.max(left, x(keepFrom)) : left;
      const b = span > 0 ? Math.min(right, x(keepTo)) : right;
      if (b > a) svg.append(svgNode("rect", { class: "limits-bar", x: a, y, width: b - a, height }));
    }
  });
  for (const limit of [min, max]) {
    if (limit === null || limit < bins.min || limit > bins.max) continue;
    svg.append(svgNode("line", { class: "limits-line", x1: x(limit), x2: x(limit), y1: 0, y2: HIST_H }));
  }
}

export interface LimitChoice {
  limits: { column: number; min: number | null; max: number | null }[];
  outside: "limit" | "blank";
  cells: number;
}

/** Number columns that can be capped (dates and times are not). */
export function limitColumns(metas: readonly ColumnMeta[], only?: readonly number[]): LimitColumn[] {
  return metas.flatMap((meta, column) => {
    if (only !== undefined && !only.includes(column)) return [];
    if (meta.role === "provenance" || !isNumericType(meta.type)) return [];
    const { min, max } = meta.stats;
    return [{ column, name: meta.name, min, max, typical: typicalHint(meta.valueFence, min, max) }];
  });
}

/**
 * The typical range as a hint, only where it says something: the outlier fences cut to the data
 * and tidied to three figures. When every value is inside them (the fences reach past the data
 * on both sides) there is no hint to give.
 */
function typicalHint(fence: { lo: number; hi: number } | null, min: number | null, max: number | null): { lo: number; hi: number } | null {
  if (fence === null || min === null || max === null) return null;
  const lo = Math.max(tidy(fence.lo), min);
  const hi = Math.min(tidy(fence.hi), max);
  if (!(lo < hi) || (lo <= min && hi >= max)) return null;
  return { lo, hi };
}

/** One clip step per column, in the order shown. */
export function limitOps(choice: LimitChoice): TransformOp[] {
  return choice.limits.map(({ column, min, max }) => ({ kind: "clip", column, min, max, outside: choice.outside }));
}

/** Whole numbers under 10,000 (years, ages) without a thousands comma: 1989, not 1,989. */
const show = (value: number | null): string =>
  value === null || !Number.isFinite(value) ? "—" : Number.isInteger(value) && Math.abs(value) < 10_000 ? String(value) : formatChartNumber(value);
/** Typical bounds are fences, not data: a tidy number is the useful hint. */
function tidy(value: number): number {
  return Number(value.toPrecision(3));
}

export function openNumberLimitsDialog(input: {
  columns: readonly LimitColumn[];
  count: (limits: LimitChoice["limits"]) => Promise<LimitCounts>;
  /** Each column's full-range histogram, read once when the list opens. */
  bins?: (columns: number[]) => Promise<ReadonlyMap<number, LimitBins>>;
}): Promise<LimitChoice | null> {
  return new Promise((resolve) => {
    const single = input.columns.length === 1;
    const overlay = el("div", { class: "modal-overlay" });
    const modal = el("div", { class: "modal hammer-modal limits-modal" });
    const close = el("button", { class: "icon-btn", type: "button", title: "Close" }, ["×"]);
    const title = single ? `Limit “${input.columns[0]!.name}” to a range` : "Limit number ranges";
    modal.append(el("div", { class: "modal-head" }, [el("h2", {}, [title]), close]));
    const body = el("div", { class: "chart-setup-body" });
    body.append(
      el("p", { class: "confirm-body" }, [
        "Type a lowest and/or highest allowed value; leave a side blank for no limit. Values outside move to the limit (a highest of 79 makes 95 into 79), or are emptied so a fill step can replace them. Each column becomes its own step in the Recipe, and one Undo takes them all back.",
      ]),
    );

    let outside: LimitChoice["outside"] = "limit";
    const outsideGroup = el("div", { class: "limits-outside", role: "radiogroup", "aria-label": "Values outside the range" }, [
      el("span", { class: "limits-outside-label" }, ["Outside the range:"]),
    ]);
    for (const [value, label, hint] of [
      ["limit", "Set to the limit", "95 above a highest of 79 becomes 79"],
      ["blank", "Leave empty, to fill later", "Right for codes like −9 that mean “unknown”: capping them would invent a value"],
    ] as const) {
      const radio = el("input", { type: "radio", name: "limits-outside", value }) as HTMLInputElement;
      radio.checked = value === outside;
      radio.addEventListener("change", () => {
        outside = value;
        refresh();
      });
      outsideGroup.append(el("label", { title: hint }, [radio, label]));
    }
    const summary = el("span", { class: "hammer-summary", role: "status" }, ["Type a limit to see what changes."]);
    const apply = el("button", { class: "primary", type: "button" }, ["Apply"]) as HTMLButtonElement;
    body.append(outsideGroup, el("div", { class: "hammer-top" }, [summary, el("span", { class: "grow" }), apply]));

    interface Row {
      column: LimitColumn;
      box: HTMLInputElement;
      lo: HTMLInputElement;
      hi: HTMLInputElement;
      count: HTMLElement;
      hist: SVGSVGElement;
    }
    const rows: Row[] = [];
    let counts: LimitCounts = new Map();
    let histograms: ReadonlyMap<number, LimitBins> = new Map();
    const parse = (input: HTMLInputElement): number | null => {
      const text = input.value.trim().replace(/,/g, "");
      if (text === "") return null;
      const value = Number(text);
      return Number.isFinite(value) ? value : Number.NaN;
    };
    const limitsOf = (row: Row): { min: number | null; max: number | null } | null => {
      const min = parse(row.lo);
      const max = parse(row.hi);
      if (Number.isNaN(min) || Number.isNaN(max)) return null;
      if (min === null && max === null) return null;
      if (min !== null && max !== null && min > max) return null;
      return { min, max };
    };
    const problem = (row: Row): string | null => {
      const min = parse(row.lo);
      const max = parse(row.hi);
      if (Number.isNaN(min) || Number.isNaN(max)) return "not a number";
      if (min !== null && max !== null && min > max) return "lowest is above highest";
      return null;
    };

    const list = el("ul", { class: "hammer-list limits-list" });
    list.append(
      el("li", { class: "limits-head", "aria-hidden": "true" }, [
        el("span", {}, [""]),
        el("span", {}, ["Column"]),
        el("span", {}, ["Values"]),
        el("span", {}, ["Now"]),
        el("span", {}, ["Typical"]),
        el("span", {}, ["Lowest"]),
        el("span", {}, ["Highest"]),
        el("span", {}, ["Changes"]),
      ]),
    );
    for (const column of input.columns) {
      const box = el("input", { type: "checkbox", "aria-label": column.name }) as HTMLInputElement;
      const field = (label: string): HTMLInputElement =>
        el("input", { class: "text-input limits-input", type: "text", inputmode: "decimal", placeholder: "none", "aria-label": `${label} for ${column.name}`, spellcheck: "false" }) as HTMLInputElement;
      const lo = field("Lowest");
      const hi = field("Highest");
      const count = el("span", { class: "hammer-count hammer-none" }, ["—"]);
      const hist = svgNode("svg", { class: "limits-hist", viewBox: `0 0 ${HIST_W} ${HIST_H}`, preserveAspectRatio: "none", role: "img", "aria-label": `Spread of ${column.name}` });
      const row: Row = { column, box, lo, hi, count, hist };
      rows.push(row);
      const typical =
        column.typical === null
          ? el("span", { class: "limits-dim", title: "Every value is in the column's typical range" }, ["—"])
          : (() => {
              const use = el("button", { type: "button", class: "link limits-use", title: "Use the typical range as the limits" }, [
                `${show(column.typical.lo)} … ${show(column.typical.hi)}`,
              ]);
              use.addEventListener("click", () => {
                lo.value = String(column.typical!.lo);
                hi.value = String(column.typical!.hi);
                box.checked = true;
                schedule();
              });
              return use;
            })();
      for (const input of [lo, hi]) {
        input.addEventListener("input", () => {
          // Typing a limit ticks the column; clearing both unticks it.
          box.checked = lo.value.trim() !== "" || hi.value.trim() !== "";
          schedule();
        });
      }
      box.addEventListener("change", () => refresh());
      list.append(
        el("li", { class: "limits-row" }, [
          box,
          el("span", { class: "hammer-name", title: column.name }, [column.name]),
          hist,
          el("span", { class: "limits-dim" }, [`${show(column.min)} … ${show(column.max)}`]),
          typical,
          lo,
          hi,
          count,
        ]),
      );
    }
    body.append(list);
    modal.append(body);
    const cancel = el("button", { class: "ghost", type: "button" }, ["Cancel"]);
    modal.append(el("div", { class: "clean-footer" }, [cancel, el("span", { class: "grow" })]));

    const chosen = (): Row[] => rows.filter((row) => row.box.checked && limitsOf(row) !== null);
    const changes = (row: Row): number => {
      const entry = counts.get(row.column.column);
      return entry === undefined ? 0 : entry.below + entry.above;
    };
    function refresh(): void {
      for (const row of rows) {
        // Grey out what the limits typed so far leave out, as you type (no wait for the counts).
        const typedLo = parse(row.lo);
        const typedHi = parse(row.hi);
        paintHistogram(row.hist, histograms.get(row.column.column), Number.isNaN(typedLo) ? null : typedLo, Number.isNaN(typedHi) ? null : typedHi);
        const issue = problem(row);
        const entry = counts.get(row.column.column);
        row.lo.classList.toggle("invalid", issue !== null);
        row.hi.classList.toggle("invalid", issue !== null);
        if (issue !== null) row.count.textContent = issue;
        else if (limitsOf(row) === null || entry === undefined) row.count.textContent = "—";
        else {
          const parts = [
            ...(entry.below > 0 ? [`${n(entry.below)} below`] : []),
            ...(entry.above > 0 ? [`${n(entry.above)} above`] : []),
          ];
          row.count.textContent = parts.length === 0 ? "no change" : parts.join(", ");
        }
        row.count.classList.toggle("hammer-none", issue === null && changes(row) === 0);
        row.count.classList.toggle("limits-bad", issue !== null);
      }
      const picked = chosen();
      const total = picked.reduce((sum, row) => sum + changes(row), 0);
      const verb = outside === "limit" ? "moved to their limit" : "emptied";
      summary.textContent =
        picked.length === 0
          ? "Type a limit to see what changes."
          : `${n(picked.length)} ${plural(picked.length, "column", "columns")} · ${n(total)} ${plural(total, "value", "values")} ${verb}`;
      apply.disabled = picked.length === 0 || rows.some((row) => row.box.checked && problem(row) !== null);
      apply.textContent = picked.length === 0 ? "Apply" : `Limit ${n(picked.length)} ${plural(picked.length, "column", "columns")}`;
    }

    let generation = 0;
    let timer = 0;
    function schedule(): void {
      refresh();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void recount(), 150);
    }
    async function recount(): Promise<void> {
      const mine = ++generation;
      const limits = rows.flatMap((row) => {
        const range = limitsOf(row);
        return range === null ? [] : [{ column: row.column.column, ...range }];
      });
      if (limits.length === 0) {
        counts = new Map();
        refresh();
        return;
      }
      const next = await input.count(limits).catch(() => new Map() as LimitCounts);
      if (mine !== generation) return;
      counts = next;
      refresh();
    }

    let settled = false;
    const finish = (value: LimitChoice | null): void => {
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
    close.addEventListener("click", () => finish(null));
    cancel.addEventListener("click", () => finish(null));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    apply.addEventListener("click", async () => {
      if (apply.disabled) return;
      // A limit typed a moment ago may not be counted yet: count it, so the result says exactly what changed.
      window.clearTimeout(timer);
      await recount();
      if (settled) return;
      const picked = chosen();
      finish({
        limits: picked.map((row) => ({ column: row.column.column, ...limitsOf(row)! })),
        outside,
        cells: picked.reduce((sum, row) => sum + changes(row), 0),
      });
    });
    document.addEventListener("keydown", onKey);
    overlay.append(modal);
    document.body.append(overlay);
    setupDialog(overlay, title);
    refresh();
    void input
      .bins?.(input.columns.map((column) => column.column))
      .then((loaded) => {
        if (settled) return;
        histograms = loaded;
        refresh();
      })
      .catch(() => {});
    (rows[0]?.hi ?? close).focus();
  });
}
