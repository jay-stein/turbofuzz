import { keyValueColumns, listDelimiter, wideColumns, type ReshapeHint } from "../data/reshape-hints.js";
import type { ColumnSchema, TransformOp } from "../data/transform-ops.js";
import type { ColumnMeta, PreviewSample } from "../worker/protocol.js";
import { el } from "./dom.js";
import { openExplodeDialog } from "./explode-dialog.js";
import { openMeltDialog } from "./melt-dialog.js";
import { openMenu, type MenuItem } from "./menu.js";
import { openSpreadDialog } from "./spread-dialog.js";

/** What the Melt, Spread and Explode windows need from the app. */
export interface ReshapeRunner {
  /** The columns a new step sees; null while no table is ready. */
  schema(): ColumnSchema[] | null;
  rowCount(): number;
  /** Distinct values per column of the current table (for Spread's guess), in table order. */
  distinct(): readonly number[];
  preview(op: TransformOp): Promise<{ rowCount: number; columnNames: string[]; before?: PreviewSample; after?: PreviewSample } | null>;
  /** Add the step and show the table. */
  apply(op: TransformOp, message: string): void;
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Melt (wide to long). `stack`: column names to start with stacked (a hint's), else the dialog's suggestion. */
export async function runMelt(r: ReshapeRunner, stack?: readonly string[], stem?: string): Promise<void> {
  const schema = r.schema();
  if (schema === null) return;
  const op = await openMeltDialog({
    schema,
    ...(stack === undefined ? {} : { stack: schema.map((column, i) => (stack.includes(column.name) ? i : -1)).filter((i) => i >= 0) }),
    ...(stem === undefined || stem === "" ? {} : { stem }),
    rowCount: r.rowCount(),
    preview: r.preview,
  });
  if (op !== null) r.apply(op, `Melted ${plural(op.valueVars.length, "column")} into rows`);
}

/** Spread (long to wide). `start`: the key and value column names to start on (a hint's), else the dialog's guess. */
export async function runSpread(r: ReshapeRunner, start?: { key: string; value: string }): Promise<void> {
  const schema = r.schema();
  if (schema === null) return;
  const key = start === undefined ? -1 : schema.findIndex((column) => column.name === start.key);
  const value = start === undefined ? -1 : schema.findIndex((column) => column.name === start.value);
  const distinct = r.distinct();
  const op = await openSpreadDialog({
    schema,
    ...(key >= 0 && value >= 0 ? { initial: { key, value } } : {}),
    // Earlier steps change the columns: the counts are only for the table as it is.
    distinct: schema.length === distinct.length ? distinct : undefined,
    rowCount: r.rowCount(),
    preview: r.preview,
  });
  if (op === null) return;
  const wide = op.keys?.length ?? 0;
  r.apply(op, wide > 0 ? `Spread into ${plural(wide, "column")}` : "Spread into columns");
}

/** Explode: a cell with several values becomes one row per value. `start`: a column name and delimiter (a hint's). */
export async function runExplode(r: ReshapeRunner, column?: number, start?: { name: string; delimiter: string }): Promise<void> {
  const schema = r.schema();
  if (schema === null) return;
  const named = start === undefined ? -1 : schema.findIndex((entry) => entry.name === start.name);
  const op = await openExplodeDialog({
    schema,
    column: named >= 0 ? named : column,
    ...(start === undefined ? {} : { delimiter: start.delimiter }),
    rowCount: r.rowCount(),
    preview: r.preview,
  });
  if (op !== null) r.apply(op, `Exploded “${schema[op.column]?.name ?? "column"}” into one row per value`);
}

/** What the Reshape button and its hints open: the app's own windows, started where a hint says. */
export interface ReshapeActions {
  melt(stack?: readonly string[], stem?: string): void;
  spread(start?: { key: string; value: string }): void;
  explode(start?: { name: string; delimiter: string }): void;
  transform(preset?: { type: string }): void;
  /** Hover text for the three windows (their own buttons' titles). */
  titles: { melt: string; spread: string; explode: string };
  /** A sample of one column's values, for spotting cells that hold lists; null when it cannot be read. */
  sample(column: number): Promise<readonly string[] | null>;
}

/** The two table-setup items the top bar's menu has always had beside the reshapes. */
export interface ReshapeSetup {
  convertTypes: { title: string; run(): void };
  importSettings: { title: string; disabled: boolean; run(): void };
}

/** Every way of changing the table's shape, each with a before → after line; with `setup`, the table-setup items too. */
export function openReshapeMenu(anchor: HTMLElement, actions: ReshapeActions, setup?: ReshapeSetup): void {
  const items: MenuItem[] = [
    { label: "Melt: wide → long…", example: "kwh_2019 · kwh_2020 → year · kwh", title: actions.titles.melt, action: () => actions.melt() },
    { label: "Spread: long → wide…", example: "metric · value → one column per metric", title: actions.titles.spread, action: () => actions.spread() },
    { label: "Group by & aggregate…", example: "many rows → one row per group, with totals", title: "One row per group, with a sum, mean, count or other total for each", action: () => actions.transform({ type: "groupBy" }) },
    { label: "Explode cell lists…", example: "“soccer;tennis” → 2 rows", title: actions.titles.explode, action: () => actions.explode() },
    { label: "Split a column…", example: "“Perth WA” → Perth · WA", title: "Split one column into several at a delimiter or pattern", action: () => actions.transform({ type: "splitColumn" }) },
    { label: "Combine date + time…", example: "date · time → one date & time", title: "Join separate date and time columns into one", action: () => actions.transform({ type: "combineDate" }) },
    { label: "Transform dataset…", example: "several steps, previewed together", title: "Every transform in one panel", action: () => actions.transform() },
  ];
  if (setup !== undefined) {
    items.push(
      { label: "Table setup", heading: true, action: () => undefined },
      { label: "Convert types…", title: setup.convertTypes.title, action: setup.convertTypes.run },
      { label: "Import settings…", title: setup.importSettings.title, disabled: setup.importSettings.disabled, action: setup.importSettings.run },
    );
  }
  openMenu(anchor, items, "context-menu reshape-menu");
}

/**
 * The Table toolbar's labelled Reshape button, and beside it a chip for each shape one reshape fixes (wide
 * columns, cells holding lists, key/value pairs). A chip opens its window filled in; × hides it for this table.
 */
export class ReshapeBar {
  readonly button: HTMLButtonElement;
  readonly hints: HTMLElement;
  private shown: ReshapeHint[] = [];
  private names: readonly string[] = [];
  private readonly dismissed = new Set<string>();
  private serial = 0;

  constructor(private readonly actions: ReshapeActions) {
    // A main job on the Table page: a labelled button where the eye already is, not an icon.
    this.button = el(
      "button",
      { class: "ghost small reshape-tool", type: "button", "aria-haspopup": "menu", title: "Melt, spread, group, explode, split: change the shape of the table" },
      [el("span", { class: "reshape-tool-icon", "aria-hidden": "true" }, ["⇄"]), "Reshape ▾"],
    ) as HTMLButtonElement;
    this.button.addEventListener("click", () => openReshapeMenu(this.button, actions));
    this.hints = el("span", { class: "reshape-hints", role: "group", "aria-label": "Reshape suggestions" });
  }

  /** Only on the Table page. */
  show(on: boolean): void {
    this.button.classList.toggle("hidden", !on);
    this.hints.classList.toggle("hidden", !on);
  }

  /** A new file: hints hidden for the last one may matter here. */
  forget(): void {
    this.dismissed.clear();
  }

  /** Reads the table again. Names come from the metadata; lists need a sample of each text column, read in the background. */
  async refresh(metas: readonly ColumnMeta[], rowCount: number): Promise<void> {
    const serial = ++this.serial;
    this.names = metas.map((meta) => meta.name);
    const numeric = (meta: ColumnMeta): boolean => meta.type === "integer" || meta.type === "number";
    const hints: ReshapeHint[] = [];
    const wide = wideColumns(metas.map((meta) => ({ name: meta.name, numeric: numeric(meta) })));
    if (wide !== null) hints.push({ kind: "melt", columns: wide.columns, stem: wide.stem, examples: wide.columns.map((i) => metas[i]!.name) });
    const pair = keyValueColumns(metas.map((meta) => ({ name: meta.name, numeric: numeric(meta), distinct: meta.stats.distinct })), rowCount);
    if (pair !== null) hints.push({ kind: "spread", key: pair.key, value: pair.value, keyName: metas[pair.key]!.name, distinct: pair.distinct });
    this.shown = hints;
    this.render();
    // Lists: the first text column whose cells mostly hold several values.
    const text = metas.map((meta, index) => ({ meta, index })).filter(({ meta }) => meta.type === "string" || meta.type === "category").slice(0, 40);
    for (const { meta, index } of text) {
      const sample = await this.actions.sample(index).catch(() => null);
      if (serial !== this.serial) return;
      const found = sample === null ? null : listDelimiter(sample);
      if (found === null) continue;
      this.shown = [...hints, { kind: "explode", column: index, name: meta.name, delimiter: found.delimiter, share: found.share }];
      this.render();
      return;
    }
  }

  private static key(hint: ReshapeHint): string {
    return hint.kind === "melt" ? `melt:${hint.examples.join("|")}` : hint.kind === "explode" ? `explode:${hint.name}` : `spread:${hint.keyName}`;
  }

  private chip(hint: ReshapeHint): HTMLElement {
    let text: string;
    let title: string;
    let run: () => void;
    const after = "Opens with them chosen; nothing changes until you apply.";
    if (hint.kind === "melt") {
      text = `${hint.columns.length} ${hint.stem === "" ? "period" : `“${hint.stem}”`} columns look wide → Melt`;
      title = `${hint.examples.slice(0, 4).join(", ")}${hint.examples.length > 4 ? ", …" : ""} look like one measure over time. Melt stacks them into rows: one column for the period, one for the value. ${after}`;
      run = () => this.actions.melt(hint.examples, hint.stem);
    } else if (hint.kind === "explode") {
      text = `“${hint.name}” holds lists → Explode`;
      title = `${Math.round(hint.share * 100)}% of “${hint.name}” cells hold several values split by “${hint.delimiter}”. Explode gives each value its own row. ${after}`;
      run = () => this.actions.explode({ name: hint.name, delimiter: hint.delimiter });
    } else {
      const valueName = this.names[hint.value] ?? "value";
      text = `“${hint.keyName}” + “${valueName}” look long → Spread`;
      title = `“${hint.keyName}” repeats ${hint.distinct} names with their “${valueName}” beside them. Spread makes one column per name. ${after}`;
      run = () => this.actions.spread({ key: hint.keyName, value: valueName });
    }
    const open = el("button", { class: "reshape-hint", type: "button", title }, [text]) as HTMLButtonElement;
    open.addEventListener("click", run);
    const dismiss = el("button", { class: "reshape-hint-x", type: "button", title: "Not needed: hide this suggestion", "aria-label": `Hide: ${text}` }, ["×"]) as HTMLButtonElement;
    dismiss.addEventListener("click", () => {
      this.dismissed.add(ReshapeBar.key(hint));
      this.render();
    });
    return el("span", { class: "reshape-hint-chip" }, [open, dismiss]);
  }

  private render(): void {
    this.hints.replaceChildren(...this.shown.filter((hint) => !this.dismissed.has(ReshapeBar.key(hint))).map((hint) => this.chip(hint)));
  }
}
