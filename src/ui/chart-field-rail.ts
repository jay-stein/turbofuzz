import type { ColumnMeta } from "../worker/protocol.js";
import { TYPE_LABELS } from "../types.js";
import type { ChartCard } from "./chart-card.js";
import { chartKindFor, type ChartCardKind } from "./chart-utils.js";
import { el } from "./dom.js";
import { fuzzyRank } from "../search/fuzzy-match.js";
import { openMenu, type MenuItem } from "./menu.js";

export interface FieldRailOptions {
  /** The chart on the open tab, if any. */
  activeCard(): ChartCard | null;
  /** A new chart of this column in its own tab. */
  onNewChart(kind: ChartCardKind, column: number): void;
}

const GLYPHS: Partial<Record<ColumnMeta["type"], string>> = {
  integer: "#",
  number: "#",
  duration: "#",
  date: "T",
  datetime: "T",
  time: "T",
  category: "C",
  boolean: "C",
  string: "Aa",
  identifier: "ID",
};

/** The field list's width: dragged between these, remembered. */
const RAIL_DEFAULT = 188;
const RAIL_MIN = 140;
const RAIL_MAX = 480;
const RAIL_KEY = "turbofuzz.charts.railWidth";

function readRailWidth(): number {
  try {
    const saved = Number(localStorage.getItem(RAIL_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : RAIL_DEFAULT;
  } catch {
    return RAIL_DEFAULT;
  }
}

function writeRailWidth(width: number): void {
  try {
    localStorage.setItem(RAIL_KEY, String(width));
  } catch {
    // Not remembered: the default next time.
  }
}

/** Long enough that scanning stops working and a search earns its place. */
const SEARCH_ABOVE = 8;

/** The field list's groups, in the order a chart is usually built: when, what, how much. */
const RAIL_GROUPS: readonly { title: string; types: readonly ColumnMeta["type"][] }[] = [
  { title: "Dates and times", types: ["date", "datetime", "time"] },
  { title: "Categories", types: ["category", "boolean"] },
  { title: "Numbers", types: ["integer", "number", "duration"] },
  { title: "Text", types: ["string"] },
  { title: "Identifiers", types: ["identifier"] },
];

type FieldSlot = ReturnType<ChartCard["fieldSlots"]>[number];

/** What one click on a field does. */
export type FieldClick =
  | { do: "add"; slot: FieldSlot }
  | { do: "remove"; slot: FieldSlot }
  | { do: "new"; kind: ChartCardKind }
  | { do: "ask" }
  | { do: "none" };

/** The click for a field with these places on the chart: the obvious one, or a question. */
export function chooseSlot(slots: readonly FieldSlot[]): FieldClick {
  const active = slots.filter((slot) => slot.active);
  if (active.length > 0) {
    if (active.length === 1 && active[0]!.clearable) return { do: "remove", slot: active[0]! };
    // A field that is where it must be, with nowhere else to go, has nothing to offer.
    return slots.length === 1 ? { do: "none" } : { do: "ask" };
  }
  if (slots.length === 0) return { do: "none" };
  if (slots.length === 1) return { do: "add", slot: slots[0]! };
  const empty = slots.filter((slot) => slot.empty);
  return empty.length === 1 ? { do: "add", slot: empty[0]! } : { do: "ask" };
}

/**
 * One click puts a field in the obvious place: the only place it fits, or the only one still
 * empty; a field already on the chart comes off. It asks only when there is a real choice
 * (two free places, or a field that could only replace another), and never leaves the open
 * chart for a new one without being asked.
 */
export function fieldClick(card: ChartCard | null, column: number, meta: ColumnMeta): FieldClick {
  if (card === null) {
    const kind = chartKindFor(meta.type);
    return kind === null ? { do: "ask" } : { do: "new", kind };
  }
  return chooseSlot(card.fieldSlots(column));
}

/**
 * The left of the chart workspace: every column, the ones the open chart uses marked with what
 * they are on it. A click puts a field on the chart or takes it off; the menu beside it has
 * every place the field can go.
 */
export class ChartFieldRail {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly title: HTMLElement;
  private columns: readonly ColumnMeta[] = [];
  private query = "";
  private drawn = "";

  constructor(private readonly options: FieldRailOptions) {
    this.search = el("input", {
      class: "text-input chart-rail-search hidden",
      type: "search",
      placeholder: "Find a field…",
      "aria-label": "Find a field",
    }) as HTMLInputElement;
    this.search.addEventListener("input", () => {
      this.query = this.search.value.trim().toLowerCase();
      this.drawn = "";
      this.sync();
    });
    this.list = el("div", { class: "chart-rail-list" });
    this.title = el("div", { class: "chart-rail-title" }, ["Fields"]);
    this.root = el("aside", { class: "chart-rail", "aria-label": "Fields" }, [
      this.title,
      this.search,
      this.list,
      this.resizeHandle(),
    ]);
    this.applyWidth(readRailWidth());
  }

  /** The width now, set on the page's grid so the chart beside the rail gives up the room. */
  private width = RAIL_DEFAULT;

  private applyWidth(width: number): void {
    this.width = Math.round(Math.min(RAIL_MAX, Math.max(RAIL_MIN, width)));
    // On the page's root: the Charts grid reads it wherever the rail is placed.
    document.documentElement.style.setProperty("--chart-rail-w", `${this.width}px`);
    this.handle?.setAttribute("aria-valuenow", String(this.width));
  }

  private handle: HTMLElement | null = null;

  /**
   * The rail's right edge drags wider or narrower, so long field names can be read whole. Arrow keys
   * move it too; a double-click puts it back. The width is remembered for next time.
   */
  private resizeHandle(): HTMLElement {
    const handle = el("div", {
      class: "chart-rail-resize",
      role: "separator",
      tabindex: "0",
      "aria-orientation": "vertical",
      "aria-label": "Field list width",
      "aria-valuemin": String(RAIL_MIN),
      "aria-valuemax": String(RAIL_MAX),
      title: "Drag to widen the field list; double-click to reset",
    });
    this.handle = handle;
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const startX = event.clientX;
      const startW = this.width;
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("active");
      const move = (next: PointerEvent): void => this.applyWidth(startW + next.clientX - startX);
      const end = (): void => {
        handle.classList.remove("active");
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        writeRailWidth(this.width);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
    handle.addEventListener("dblclick", () => {
      this.applyWidth(RAIL_DEFAULT);
      writeRailWidth(this.width);
    });
    handle.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 40 : 12;
      const delta = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
      if (delta === 0) return;
      event.preventDefault();
      this.applyWidth(this.width + delta);
      writeRailWidth(this.width);
    });
    return handle;
  }

  setColumns(columns: readonly ColumnMeta[]): void {
    this.columns = columns;
    this.search.classList.toggle("hidden", columns.length <= SEARCH_ABOVE);
    this.drawn = "";
    this.sync();
  }

  /** Redraws when the columns, the search or the fields in use changed; cheap otherwise, so a chart can call it on every paint. */
  sync(): void {
    const card = this.options.activeCard();
    const items = card?.pivotRailItems() ?? null;
    this.title.textContent = items === null ? "Fields" : "Pivot fields";
    if (items !== null) {
      this.syncPivot(items);
      return;
    }
    const used = card?.usedFields() ?? new Set<number>();
    const roles = card?.fieldRoles() ?? new Map<number, string>();
    const key = `${this.columns.length}|${this.query}|${[...used].map((column) => `${column}:${roles.get(column) ?? ""}`).join(",")}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const rows: HTMLElement[] = [];
    // Grouped by what each field is; a search lists the best fuzzy matches first instead.
    const all = this.columns.map((meta, column) => ({ meta, column }));
    const order =
      this.query === ""
        ? RAIL_GROUPS.flatMap((group) => all.filter((entry) => group.types.includes(entry.meta.type)).map((entry, at) => ({ ...entry, heading: at === 0 ? group.title : null })))
        : fuzzyRank(all, this.query, (entry) => entry.meta.name).map((entry) => ({ ...entry, heading: null }));
    for (const { meta, column, heading } of order) {
      if (heading !== null) rows.push(el("div", { class: "chart-rail-group" }, [heading]));
      const role = roles.get(column) ?? "";
      const field = el(
        "button",
        {
          class: `chart-rail-field${used.has(column) ? " used" : ""}`,
          type: "button",
          title: `${meta.name} (${TYPE_LABELS[meta.type]})`,
          "aria-pressed": String(used.has(column)),
        },
        [
          el("span", { class: "chart-rail-glyph", "aria-hidden": "true" }, [GLYPHS[meta.type] ?? "?"]),
          el("span", { class: "chart-rail-name" }, [meta.name]),
          ...(role === "" ? [] : [el("span", { class: "chart-rail-role" }, [role])]),
        ],
      );
      // What the click will do, worked out when it is about to matter, not for every field on every paint.
      const describe = (): void => {
        field.title = `${meta.name} (${TYPE_LABELS[meta.type]}). ${this.describe(column, meta)}`;
      };
      field.addEventListener("pointerenter", describe);
      field.addEventListener("focus", describe);
      field.addEventListener("click", () => this.click(field, column));
      const more = el(
        "button",
        {
          class: "chart-rail-more",
          type: "button",
          title: `Every place ${meta.name} can go`,
          "aria-label": `Every place ${meta.name} can go`,
          "aria-haspopup": "menu",
        },
        ["\u22ef"],
      );
      more.addEventListener("click", () => this.openFor(more, column));
      rows.push(el("div", { class: "chart-rail-row" }, [field, more]));
    }
    if (this.query !== "" && order.length === 0) rows.push(el("p", { class: "chart-rail-none" }, ["No field matches."]));
    this.list.replaceChildren(...rows);
  }

  /** A chart of a pivot: the pivot's own fields, with what each is on the chart. */
  private syncPivot(items: NonNullable<ReturnType<ChartCard["pivotRailItems"]>>): void {
    const key = `pivot|${this.query}|${items.map((item) => `${item.name}:${item.role}:${item.slots.map((slot) => `${slot.label}${slot.active ? "*" : ""}`).join("/")}`).join(",")}`;
    if (key === this.drawn) return;
    this.drawn = key;
    this.search.classList.toggle("hidden", items.length <= SEARCH_ABOVE);
    const rows: HTMLElement[] = [];
    for (const item of items) {
      if (this.query !== "" && !item.name.toLowerCase().includes(this.query)) continue;
      const used = item.role !== "";
      const field = el(
        "button",
        { class: `chart-rail-field${used ? " used" : ""}`, type: "button", "aria-pressed": String(used) },
        [
          el("span", { class: "chart-rail-glyph", "aria-hidden": "true" }, [item.glyph]),
          el("span", { class: "chart-rail-name" }, [item.name]),
          ...(item.role === "" ? [] : [el("span", { class: "chart-rail-role" }, [item.role])]),
        ],
      );
      const click = chooseSlot(item.slots);
      field.title =
        click.do === "add"
          ? `${item.name}. Click to use it as the ${click.slot.label} of this chart.`
          : click.do === "remove"
            ? `${item.name} is the ${click.slot.label} of this chart: click to take it off.`
            : click.do === "ask"
              ? `${item.name}. Click to choose where it goes.`
              : item.name;
      const menu = (anchor: HTMLElement): void => {
        if (item.slots.length === 0) return;
        openMenu(anchor, [
          { label: "Use on this chart as", heading: true, action: () => {} },
          ...item.slots.map(
            (slot): MenuItem => ({
              label: slot.label,
              checked: slot.active,
              disabled: slot.active && !slot.clearable,
              action: () => slot.toggle(),
            }),
          ),
        ]);
      };
      field.addEventListener("click", () => {
        const now = chooseSlot(item.slots);
        if (now.do === "add" || now.do === "remove") now.slot.toggle();
        else if (now.do === "ask") menu(field);
      });
      const more = el(
        "button",
        { class: "chart-rail-more", type: "button", title: `Every place ${item.name} can go`, "aria-label": `Every place ${item.name} can go`, "aria-haspopup": "menu" },
        ["\u22ef"],
      );
      more.addEventListener("click", () => menu(more));
      rows.push(el("div", { class: "chart-rail-row" }, item.slots.length === 0 ? [field] : [field, more]));
    }
    this.list.replaceChildren(...rows);
  }

  private describe(column: number, meta: ColumnMeta): string {
    const click = fieldClick(this.options.activeCard(), column, meta);
    if (click.do === "add") return `Click to use it as the ${click.slot.label} of this chart.`;
    if (click.do === "remove") return `It is the ${click.slot.label} of this chart: click to take it off.`;
    if (click.do === "new") return "Click to chart it.";
    if (click.do === "none") return "It is already where it can be on this chart.";
    return "Click to choose where it goes.";
  }

  private click(anchor: HTMLElement, column: number): void {
    const meta = this.columns[column];
    if (meta === undefined) return;
    const click = fieldClick(this.options.activeCard(), column, meta);
    if (click.do === "add" || click.do === "remove") click.slot.toggle();
    else if (click.do === "new") this.options.onNewChart(click.kind, column);
    else if (click.do === "ask") this.openFor(anchor, column);
  }

  private openFor(anchor: HTMLElement, column: number): void {
    const card = this.options.activeCard();
    const meta = this.columns[column];
    if (meta === undefined) return;
    const items: MenuItem[] = [];
    for (const slot of card?.fieldSlots(column) ?? []) {
      items.push({
        label: slot.label,
        title: slot.active ? `${meta.name} is the ${slot.label} of this chart` : `Use ${meta.name} as the ${slot.label} of this chart`,
        checked: slot.active,
        disabled: slot.active && !slot.clearable,
        action: () => slot.toggle(),
      });
    }
    if (items.length > 0) items.unshift({ label: "Use on this chart as", heading: true, action: () => {} });
    const kind = chartKindFor(meta.type);
    items.push({
      label: "New chart from this field",
      title: kind === null ? `${meta.name} has no chart of its own: pair it with another field` : `Chart ${meta.name} in a new tab`,
      disabled: kind === null,
      action: () => {
        if (kind !== null) this.options.onNewChart(kind, column);
      },
    });
    openMenu(anchor, items);
  }
}
