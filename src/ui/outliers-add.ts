/**
 * "Add outlier info to table" on the Outliers page: whether each row is an outlier (true/false or
 * 1/0) with the map's method, columns and flag level, plus optional score, method agreement and
 * reason columns. It is a Recipe step that re-scores the whole table the same (seeded) way.
 */
import { openAddToTableDialog } from "./add-to-table-dialog.js";
import { OUTLIER_METHOD_NAMES, type FlagOutliersOp } from "../data/transform-ops.js";
import type { OutlierMethod } from "../data/outliers.js";
import type { TransformPreviewMessage } from "../worker/protocol.js";

export interface OutlierAddContext {
  method: OutlierMethod;
  columns: number[];
  contamination: number;
  trees: number;
  rowCount: number;
  /** The map scores only the filtered rows. */
  filtered: boolean;
  preview: (op: FlagOutliersOp) => Promise<TransformPreviewMessage>;
  add: (op: FlagOutliersOp) => void;
}

export function openOutlierAddDialog(context: OutlierAddContext): void {
  const share = +(context.contamination * 100).toFixed(2);
  const build = (state: { name: string; choice: string; extras: Set<string> }): FlagOutliersOp => ({
    kind: "flagOutliers",
    method: context.method,
    columns: context.columns.slice(),
    contamination: context.contamination,
    ...(context.method === "isolationForest" ? { trees: context.trees } : {}),
    seed: 42,
    name: state.name,
    values: state.choice === "number" ? "number" : state.choice === "bool" ? "bool" : "both",
    ...(state.extras.has("score") ? { scoreName: "outlier_score" } : {}),
    ...(state.extras.has("methods") ? { methodsName: "outlier_methods" } : {}),
    ...(state.extras.has("reason") ? { reasonName: "outlier_reason" } : {}),
  });
  openAddToTableDialog({
    title: "Add outlier info to the table",
    intro: `Scores every one of the ${context.rowCount.toLocaleString()} rows with ${OUTLIER_METHOD_NAMES[context.method]} on the map's ${context.columns.length} columns and flags the top ${share}%, as the map does.${context.filtered ? " The map scores only the filtered rows; this step scores the whole table, so the count can differ." : ""}`,
    defaultName: "is_outlier",
    choiceLabel: "Values",
    choices: [
      { value: "both", label: "Both" },
      { value: "bool", label: "true / false" },
      { value: "number", label: "1 / 0" },
    ],
    choice: "both",
    extras: [
      { id: "score", code: "outlier_score", label: "the method's score, to sort rows by how unusual they are", checked: false },
      { id: "methods", code: "outlier_methods", label: "how many of the three methods flag the row (slower: runs all three)", checked: false },
      { id: "reason", code: "outlier_reason", label: "the column furthest from typical, for flagged rows", checked: false },
    ],
    footnote: "The Recipe records the method, columns, flag level and seed, so the same flags come back when the file reloads. Rows with a missing value get an empty cell. Python scripts list it as a step to redo: the scores come from the app's own model.",
    addLabel: "Add column",
    preview: async (state) => {
      const op = build(state);
      const message = await context.preview(op);
      const after = message.after;
      if (after === undefined) return null;
      const added = 1 + (op.values === "both" ? 1 : 0) + (op.scoreName !== undefined ? 1 : 0) + (op.methodsName !== undefined ? 1 : 0) + (op.reasonName !== undefined ? 1 : 0);
      const firstNew = after.columns.length - added;
      const keep = [0, ...context.columns.slice(0, 2)].filter((index, i, all) => index < firstNew && all.indexOf(index) === i);
      const pick = [...keep, ...Array.from({ length: added }, (_, i) => firstNew + i)];
      return {
        columns: pick.map((index) => after.columns[index] ?? ""),
        added,
        rows: after.rows.map((row) => pick.map((index) => row[index] ?? "")),
        rowNumbers: after.rowNumbers,
        summary: [],
        note: message.notes[message.notes.length - 1]?.text,
      };
    },
    onAdd: (state) => context.add(build(state)),
  });
}
