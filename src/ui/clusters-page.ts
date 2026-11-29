/**
 * The Clusters page: group rows that look alike, see what sets each group apart, and add the group to
 * the table. Settings sit in a rail on the left, the number of clusters above the map, and a profile
 * of each cluster (how it differs from everyone else, and the simplest rule that finds it) on the
 * right. The model is fitted in the worker; adding it to the table is a Recipe step that stores it.
 */
import { el } from "./dom.js";
import { pageHead } from "./page-head.js";
import { groupableNumberColumns } from "./tab-availability.js";
import { emptyState, EMPTY_ICONS } from "./empty-state.js";
import { ClustersPlot, clusterColor, clusterColorVar, shortValue } from "./clusters-plot.js";
import { openAddToTableDialog, type AddToTablePreview } from "./add-to-table-dialog.js";
import { exportClusterHtml, exportClusterPng } from "./clusters-export.js";
import { CLUSTER_METHOD_LABELS, type ClusterMethod, type ClusterScaling, type MethodComparison } from "../data/cluster.js";
import type { ClusterOp } from "../data/transform-ops.js";
import type { ClusterAnalysisMessage, ClusterProgressMessage, ColumnMeta, GetClusterAnalysisRequest, TransformPreviewMessage } from "../worker/protocol.js";
import type { ColumnSelection } from "../data/cluster-select.js";
import { pickK } from "../data/cluster.js";
import { ClusterClouds } from "./clusters-wait.js";

export interface ClustersPageOptions {
  request: (input: Omit<GetClusterAnalysisRequest, "type" | "requestId">, onProgress?: (message: ClusterProgressMessage) => void) => Promise<ClusterAnalysisMessage>;
  /** Columns that Cluster and Outlier steps added: never offered to group on (that would be circular). */
  derivedColumns?: () => readonly string[];
  /** The table after the step, a few rows of it; `replace` when it replaces the cluster step added last. */
  preview: (op: ClusterOp, replace: boolean) => Promise<TransformPreviewMessage>;
  apply: (op: ClusterOp, replace: boolean) => void;
  datasetName?: () => string;
}

const METHODS: { value: ClusterMethod; desc: string }[] = [
  { value: "kmeans", desc: "Round groups of similar spread. Fast on any number of rows." },
  { value: "gmm", desc: "Allows stretched groups and gives each row a confidence." },
  { value: "dbscan", desc: "Finds dense groups of any shape and leaves outliers out. No k to pick." },
];

const SCALINGS: { value: ClusterScaling; label: string; title: string; note: string }[] = [
  { value: "z", label: "Standardize", title: "Subtract the mean, divide by the standard deviation", note: "Puts every column on the same footing. Distance-based clustering and PCA both need this, or the column with the biggest numbers decides everything." },
  { value: "robust", label: "Robust", title: "Subtract the median, divide by the spread of the middle half", note: "Like Standardize, but a few extreme rows cannot stretch the scale. Good when there are outliers you kept." },
  { value: "minmax", label: "Min–max", title: "Squeeze every column into 0 to 1", note: "Every column runs 0 to 1. One extreme row squashes everyone else together, so prefer Robust when there are outliers." },
  { value: "none", label: "None", title: "Raw units", note: "Raw units: the column with the biggest numbers alone decides the clusters and the first axis. Shown so you can see why scaling matters." },
];

const MIN_PTS = 10;
const MAX_PROFILE = 12;

/** The suggestion for the comparison table: stable, few unassigned rows, best separated; k-means when it is close. */
export function suggestMethod(rows: readonly MethodComparison[]): { method: ClusterMethod | null; why: string } {
  const label = (method: ClusterMethod): string => CLUSTER_METHOD_LABELS[method];
  const ok = rows.filter((row) => row.clusters >= 2 && row.stability >= 0.75 && row.noiseShare <= 0.15);
  const pool = ok.length > 0 ? ok : rows.filter((row) => row.clusters >= 2 && Number.isFinite(row.silhouette));
  if (pool.length === 0) return { method: null, why: "No method found two or more clusters. Try other columns or a larger ε." };
  const top = pool.reduce((a, b) => (b.silhouette > a.silhouette ? b : a));
  const simple = pool.find((row) => row.method === "kmeans");
  let pick = top;
  let why = `${label(top.method)} separates best among the methods that stay stable${ok.length > 0 ? "" : " (none passed the stability check, so treat it with care)"}.`;
  if (simple !== undefined && simple !== top && top.silhouette - simple.silhouette < 0.03) {
    pick = simple;
    why = `k-means is about as well separated as ${label(top.method)} and the simplest to explain.`;
  }
  const density = rows.find((row) => row.method === "dbscan");
  if (pick.method !== "dbscan" && density !== undefined && density.noiseShare > 0.15) why += ` DBSCAN leaves ${Math.round(density.noiseShare * 100)}% of rows unassigned at this ε.`;
  return { method: pick.method, why };
}

/** Names from each cluster's two most distinctive grouped columns: "High spend · Low visits". */
export function suggestClusterNames(result: Pick<ClusterAnalysisMessage, "effects" | "columns">, columnNames: readonly string[]): string[] {
  const used = new Set<string>();
  return result.effects.map((effects) => {
    const top = result.columns
      .map((_, j) => j)
      .filter((j) => Math.abs(effects[j]) >= 0.4)
      .sort((a, b) => Math.abs(effects[b]) - Math.abs(effects[a]))
      .slice(0, 2);
    const base = top.length === 0 ? "Close to average" : top.map((j) => `${effects[j] > 0 ? "High" : "Low"} ${columnNames[j]}`).join(" · ");
    let name = base;
    for (let suffix = 2; used.has(name); suffix++) name = `${base} (${suffix})`;
    used.add(name);
    return name;
  });
}

function percent(part: number, whole: number): string {
  if (whole <= 0) return "0%";
  const value = (part / whole) * 100;
  return `${value < 1 && value > 0 ? value.toFixed(1) : Math.round(value)}%`;
}

export class ClustersPage {
  private metas: readonly ColumnMeta[] = [];
  private rowCount = 0;
  private visible = 0;
  private selected: string[] = [];
  private scaling: ClusterScaling = "z";
  private autoLog = true;
  private method: ClusterMethod = "kmeans";
  private k = 4;
  /** Until the analyst ticks a column or picks k, the page picks them (and says so). */
  private autoColumns = true;
  private autoK = true;
  /** The last column pick, for the candidates it was made on. */
  private selection: { key: string; info: ColumnSelection } | null = null;
  private readonly clouds = new ClusterClouds();
  private eps: number | null = null;
  private seed = 42;
  private result: ClusterAnalysisMessage | null = null;
  private kCurve: { key: string; rows: { k: number; silhouette: number }[] } | null = null;
  private compare: { key: string; rows: MethodComparison[] } | null = null;
  private names: string[] = [];
  private focus: number | null = null;
  private arrows = false;
  private added = false;
  private ticket = 0;
  private running = false;
  private error = "";
  private lastKey = "";
  private readonly plot: ClustersPlot;
  private readonly addButton: HTMLButtonElement;
  private readonly strip = el("div", { class: "clu-strip", role: "note" });
  private readonly rail = el("aside", { class: "clu-card clu-rail", "aria-label": "Cluster settings" });
  private readonly band = el("div", { class: "clu-band" });
  private readonly toolbar = el("div", { class: "clu-toolbar" });
  private readonly legend = el("div", { class: "clu-legend" });
  private readonly caption = el("p", { class: "clu-caption" });
  private readonly status = el("div", { class: "clu-status", role: "status" });
  private readonly profiles = el("section", { class: "clu-card clu-profiles", "aria-label": "Cluster profiles" });
  private readonly headActions = el("div", { class: "clu-head-actions" });
  private readonly layout = el("div", { class: "clu-layout" });
  /** What the page needs, shown instead of everything else when the table has fewer than two number columns. */
  private readonly empty = el("div", { class: "clu-empty" });

  constructor(
    private readonly root: HTMLElement,
    private readonly options: ClustersPageOptions,
  ) {
    this.plot = new ClustersPlot({
      onPin: () => undefined,
      pinCard: (index) => this.pinCard(index),
      tipLines: (index) => this.tipLines(index),
    });
    const reseed = el("button", { class: "ghost", type: "button", title: "Fit again from a different random start; compare the stability score" }, ["Run again with a new seed"]) as HTMLButtonElement;
    reseed.addEventListener("click", () => {
      this.seed++;
      void this.run();
    });
    this.addButton = el("button", { class: "primary clu-add", type: "button" }, []) as HTMLButtonElement;
    this.addButton.addEventListener("click", () => this.openAdd());
    const head = el("div", { class: "clu-head" }, [
      pageHead("Clusters", "Group rows that look alike, see what sets each group apart, and add the group to the table."),
      this.headActions,
    ]);
    this.headActions.append(reseed, this.addButton);
    const stage = el("main", { class: "clu-card clu-stage" }, [this.band, this.toolbar, this.status, this.plot.element, this.clouds.element, this.legend, this.caption]);
    this.layout.append(this.rail, stage, this.profiles);
    // An inner block, not the host: the host is a flex item, and a size container there would collapse.
    root.append(el("div", { class: "clu-page" }, [head, this.empty, this.strip, this.layout]));
    this.buildToolbar();
    this.render();
  }

  setData(metas: readonly ColumnMeta[], rowCount: number, visible: number, shown: boolean): void {
    this.metas = metas;
    this.rowCount = rowCount;
    this.visible = visible;
    const candidates = this.candidates().map((c) => c.meta.name);
    this.selected = this.selected.filter((name) => candidates.includes(name));
    if (this.selected.length < 2) this.selected = candidates.slice(0, MAX_PROFILE);
    // Before the row count arrives the table is not ready: fitting now would only be redone a moment later.
    if (shown && rowCount > 0 && (this.dataKey() !== this.lastKey || this.needsPick())) void this.run();
    else this.render();
  }

  /** Number columns that can be grouped on: not identifiers, not provenance, not a column a Cluster or Outlier step added. */
  private candidates(): { index: number; meta: ColumnMeta }[] {
    const derived = new Set(this.options.derivedColumns?.() ?? []);
    return groupableNumberColumns(this.metas, this.rowCount).filter((c) => !derived.has(c.meta.name));
  }

  /** What the column pick depends on: the candidates and their summary numbers (not the filters). */
  private candidateKey(): string {
    return `${this.rowCount}|${this.candidates()
      .map(({ meta: m }) => [m.name, m.stats.nulls, m.stats.distinct, m.stats.min, m.stats.max, m.stats.mean].join(","))
      .join("|")}`;
  }

  /** The page should pick the columns: the analyst has not, and the last pick was for other candidates. */
  private needsPick(): boolean {
    return this.autoColumns && this.candidates().length >= 2 && this.selection?.key !== this.candidateKey();
  }

  private columnIndices(): number[] {
    return this.selected.map((name) => this.metas.findIndex((meta) => meta.name === name)).filter((index) => index >= 0);
  }

  private profileIndices(): number[] {
    const used = this.columnIndices();
    const others = this.candidates().map((c) => c.index).filter((index) => !used.includes(index));
    return [...used, ...others].slice(0, Math.max(MAX_PROFILE, used.length));
  }

  /** What the fit depends on in the data: the columns, their summary numbers and the rows in scope. */
  private dataKey(): string {
    const columns = this.columnIndices();
    // Summary numbers only: a column's sample values are redrawn on every rebuild.
    const stats = columns
      .map((index) => {
        const s = this.metas[index]?.stats;
        return s === undefined ? "" : [s.nulls, s.distinct, s.min, s.max, s.mean, s.stddev].join(",");
      })
      .join("|");
    return `${this.rowCount}|${this.visible}|${columns.join(",")}|${stats}|${this.scaling}|${this.autoLog}|${this.method}|${this.k}|${this.eps}|${this.seed}`;
  }

  private spaceKey(): string {
    return `${this.rowCount}|${this.visible}|${this.columnIndices().join(",")}|${this.scaling}|${this.autoLog}|${this.seed}`;
  }

  private compareKey(): string {
    return `${this.spaceKey()}|${this.k}|${this.eps}`;
  }

  private async run(): Promise<void> {
    const pickColumns = this.needsPick();
    // k from the k-curve already scored for these columns, or have the worker score it before the fit.
    let scoreK = false;
    if (this.autoK && this.method !== "dbscan") {
      const cached = !pickColumns && this.kCurve?.key === this.spaceKey() ? pickK(this.kCurve.rows) : null;
      if (cached !== null) this.k = cached;
      else scoreK = true;
    }
    const candidates = this.candidates().map((c) => c.index);
    const columns = pickColumns ? candidates : this.columnIndices();
    this.lastKey = this.dataKey();
    if (columns.length < 2) {
      this.result = null;
      this.render();
      return;
    }
    const mine = ++this.ticket;
    this.running = true;
    this.error = "";
    // The whole page, not just the status: on the first fit it still shows the empty state from before the data came.
    this.render();
    this.clouds.start(pickColumns ? candidates.length : this.columnIndices().length);
    const input = {
      columns,
      profileColumns: pickColumns ? candidates : this.profileIndices(),
      ...(pickColumns || scoreK ? { auto: { columns: pickColumns, k: scoreK, profileLimit: MAX_PROFILE } } : {}),
      method: this.method,
      k: this.k,
      eps: this.method === "dbscan" ? this.eps : null,
      minPts: MIN_PTS,
      seed: this.seed,
      scaling: this.scaling,
      autoLog: this.autoLog,
      withKCurve: false,
      withCompare: false,
      respectFilters: true,
    };
    try {
      const result = await this.options.request(input, (progress) => {
        if (mine === this.ticket) this.clouds.progress(progress);
      });
      if (mine !== this.ticket) return;
      this.clouds.stop();
      if (result.selection !== null) {
        this.selection = { key: this.candidateKey(), info: result.selection };
        this.selected = result.columns.map((index) => this.metas[index]?.name ?? "");
      }
      if (result.autoK !== null) this.k = result.autoK;
      if (result.autoK !== null && result.kCurve !== null) this.kCurve = { key: this.spaceKey(), rows: result.kCurve };
      this.lastKey = this.dataKey();
      this.result = result;
      this.names = suggestClusterNames(result, this.profileNames(result));
      this.focus = null;
      this.added = false;
      this.running = false;
      this.render();
      const spaceKey = this.spaceKey();
      const compareKey = this.compareKey();
      const needCurve = this.kCurve?.key !== spaceKey;
      const needCompare = this.compare?.key !== compareKey;
      if (!needCurve && !needCompare) return;
      const extra = await this.options.request({ ...input, auto: undefined, columns: result.columns, profileColumns: result.profileColumns, k: this.k, eps: this.method === "dbscan" ? this.eps : result.epsSuggested, withKCurve: needCurve, withCompare: needCompare });
      if (mine !== this.ticket) return;
      if (needCurve && extra.kCurve !== null) this.kCurve = { key: spaceKey, rows: extra.kCurve };
      if (needCompare && extra.compare !== null) this.compare = { key: compareKey, rows: extra.compare };
      this.renderRail();
      this.renderBand();
    } catch (error) {
      if (mine !== this.ticket) return;
      this.clouds.stop();
      this.running = false;
      this.error = error instanceof Error ? error.message : String(error);
      this.render();
    }
  }

  private profileNames(result: ClusterAnalysisMessage): string[] {
    return result.profileColumns.map((index) => this.metas[index]?.name ?? `Column ${index + 1}`);
  }

  private render(): void {
    const numbers = this.candidates().map((c) => c.meta.name);
    const missing = this.metas.length > 0 && numbers.length < 2;
    this.empty.hidden = !missing;
    this.headActions.hidden = missing;
    this.strip.hidden = missing;
    this.layout.hidden = missing;
    if (missing) {
      this.empty.replaceChildren(
        emptyState({
          icon: EMPTY_ICONS.clusters,
          title: numbers.length === 0 ? "No numbers in this table" : "Only one number column",
          lead: "Clusters groups rows by how close their measured values are, so it needs at least two number columns to measure distance on.",
          needs: [
            {
              ok: false,
              label: "Two or more number columns",
              detail: numbers.length === 0 ? `none among the ${this.metas.length} columns (IDs and codes do not count)` : `only ${numbers[0]}`,
            },
          ],
          foot: "If a column holds numbers stored as text, change its type to Number on the Table page.",
        }),
      );
      return;
    }
    this.renderAddButton();
    this.renderStrip();
    this.renderRail();
    this.renderBand();
    this.renderStatus();
    this.renderStage();
    this.renderProfiles();
  }

  private renderAddButton(): void {
    this.addButton.disabled = this.result === null || this.result.model.k === 0;
    this.addButton.classList.toggle("done", this.added);
    this.addButton.textContent = this.added ? "✓ Cluster info added · Edit" : "＋ Add cluster info to table";
  }

  private renderStrip(): void {
    const result = this.result;
    const parts: (string | HTMLElement)[] = [];
    const filtered = this.visible < this.rowCount;
    parts.push(el("span", {}, [el("b", {}, [this.rowCount.toLocaleString()]), " rows in the table"]));
    if (filtered) parts.push(el("span", {}, ["Fitted on the ", el("b", {}, [this.visible.toLocaleString()]), " filtered rows; every row still gets a value"]));
    if (result !== null) {
      parts.push(el("span", {}, [result.fitNote.charAt(0).toUpperCase() + result.fitNote.slice(1)]));
      if (result.excluded > 0) parts.push(el("span", {}, [`${result.excluded.toLocaleString()} rows left out for a missing value`]));
      parts.push(el("span", {}, ["Plot draws ", el("b", {}, [result.visualRows.length.toLocaleString()]), result.analysed > result.visualRows.length ? " sampled rows; clusters under 1% are topped up so they stay visible" : " rows"]));
      const picked = result.selection !== null ? "Columns picked, " : result.autoK !== null ? "k picked, " : "";
      parts.push(el("span", {}, [`${picked}${picked === "" ? CLUSTER_METHOD_LABELS[result.model.method] : CLUSTER_METHOD_LABELS[result.model.method].toLowerCase()} fitted in `, el("b", {}, [`${Math.round(result.ms).toLocaleString()} ms`])]));
    }
    this.strip.replaceChildren(...parts.flatMap((part, i) => (i === 0 ? [part] : [el("i", { class: "clu-dot", "aria-hidden": "true" }), part])));
  }

  private renderStatus(): void {
    const text = this.error !== "" ? `The clusters could not be worked out: ${this.error}` : this.running ? "Fitting…" : "";
    this.status.textContent = text;
    this.status.classList.toggle("error", this.error !== "");
    this.status.classList.toggle("hidden", text === "");
  }

  // ---------- rail ----------

  private renderRail(): void {
    const result = this.result;
    const sections: HTMLElement[] = [];
    sections.push(this.columnsSection(result));

    const scaling = el("div", { class: "clu-seg clu-seg-2", role: "radiogroup", "aria-label": "Scaling" });
    for (const option of SCALINGS) {
      const button = el("button", { type: "button", role: "radio", title: option.title, "aria-checked": String(option.value === this.scaling), class: option.value === this.scaling ? "on" : "" }, [option.label]);
      button.addEventListener("click", () => {
        if (this.scaling === option.value) return;
        this.scaling = option.value;
        this.eps = null;
        void this.run();
      });
      scaling.append(button);
    }
    const log = el("input", { type: "checkbox", id: "clu-autolog" }) as HTMLInputElement;
    log.checked = this.autoLog;
    log.addEventListener("change", () => {
      this.autoLog = log.checked;
      this.eps = null;
      void this.run();
    });
    const skewed = result === null ? [] : result.columns.filter((_, j) => (result.skew[j] ?? 0) > 1).map((index) => this.metas[index]?.name ?? "");
    sections.push(
      this.section(
        "Scaling",
        scaling,
        el("p", { class: "clu-note" }, [SCALINGS.find((option) => option.value === this.scaling)?.note ?? ""]),
        el("label", { class: "clu-check" }, [log, el("span", {}, ["Log skewed columns ", el("span", { class: "clu-note" }, [skewed.length > 0 ? `(${skewed.join(", ")} ${skewed.length === 1 ? "is" : "are"} right-skewed)` : "(none of the chosen columns are skewed)"])])]),
      ),
    );

    const methods = el("div", { class: "clu-methods" });
    for (const method of METHODS) {
      const button = el("button", { type: "button", class: `clu-method${method.value === this.method ? " on" : ""}`, "aria-pressed": String(method.value === this.method) }, [
        el("span", { class: "clu-radio", "aria-hidden": "true" }),
        el("b", {}, [CLUSTER_METHOD_LABELS[method.value]]),
        el("span", {}, [method.desc]),
      ]);
      button.addEventListener("click", () => this.setMethod(method.value));
      methods.append(button);
    }
    sections.push(this.section("Method", methods, el("span", { class: "clu-label clu-label-gap" }, ["All three on your rows"]), this.compareTable(), this.guide()));

    if (this.method === "dbscan" && result !== null) {
      const base = result.epsSuggested;
      const slider = el("input", { type: "range", min: (base * 0.4).toFixed(3), max: (base * 2.2).toFixed(3), step: (base / 100).toFixed(4), "aria-label": "Neighbourhood size ε" }) as HTMLInputElement;
      slider.value = String(result.eps);
      const value = el("span", { class: "clu-mono" }, [result.eps.toFixed(2)]);
      slider.addEventListener("input", () => (value.textContent = Number(slider.value).toFixed(2)));
      slider.addEventListener("change", () => {
        this.eps = Number(slider.value);
        void this.run();
      });
      sections.push(this.section("Neighbourhood size ε", el("div", { class: "clu-range" }, [slider, value]), el("p", { class: "clu-note" }, [`Suggested ${base.toFixed(2)}, from each row's distance to its ${MIN_PTS}th nearest neighbour. Smaller finds more, tighter groups and more noise.`])));
    }
    if (result !== null) sections.push(this.section("How good are these clusters?", this.quality(result)));
    this.rail.replaceChildren(...sections);
  }

  /**
   * The columns to group on. After an automatic pick, each column shows how strongly it pulls the groups
   * apart (its sparse k-means weight), and each left-out column says why; any can be ticked back.
   */
  private columnsSection(result: ClusterAnalysisMessage | null): HTMLElement {
    const feats = el("div", { class: "clu-feats" });
    const candidates = this.candidates();
    const pick = this.selection?.key === this.candidateKey() ? this.selection.info : null;
    const choiceOf = (index: number) => pick?.choices.find((choice) => choice.column === index);
    // Chosen first, strongest first; then the rest in table order.
    const order = [...candidates].sort((a, b) => {
      const on = (c: typeof a): number => (this.selected.includes(c.meta.name) ? 0 : 1);
      return on(a) - on(b) || (choiceOf(b.index)?.weight ?? 0) - (choiceOf(a.index)?.weight ?? 0) || a.index - b.index;
    });
    for (const { index, meta } of order) {
      const on = this.selected.includes(meta.name);
      const choice = choiceOf(index);
      const box = el("input", { type: "checkbox", "data-column": String(index) }) as HTMLInputElement;
      box.checked = on;
      box.disabled = on && this.selected.length <= 2;
      box.addEventListener("change", () => {
        this.selected = box.checked ? [...this.selected, meta.name] : this.selected.filter((name) => name !== meta.name);
        this.autoColumns = false;
        this.eps = null;
        void this.run();
      });
      const position = result?.columns.indexOf(index) ?? -1;
      const logged = position >= 0 && result?.log[position] === true;
      const weight = choice?.weight ?? null;
      const row = el("label", { class: `clu-feat${on ? "" : " off"}`, title: choice === undefined ? meta.name : `${meta.name}: ${choice.detail}` }, [
        box,
        el("span", { class: "clu-feat-name" }, [meta.name]),
        ...(logged ? [el("span", { class: "clu-chip", title: `Skew ${result?.skew[position]?.toFixed(1)}: logged before scaling` }, ["log"])] : []),
        ...(weight !== null && on ? [el("span", { class: "clu-weight", title: `Pull: ${Math.round(weight * 100)}% of the strongest column` }, [el("i", { style: `width:${Math.max(4, weight * 100).toFixed(0)}%` })])] : []),
      ]);
      feats.append(row);
      if (!on && choice !== undefined && choice.verdict !== "chosen") feats.append(el("p", { class: "clu-feat-why" }, [choice.detail]));
    }
    if (candidates.length < 2) feats.append(el("p", { class: "clu-note" }, ["Clusters need at least two number columns."]));
    const notes: HTMLElement[] = [];
    if (this.autoColumns && pick !== null) {
      const stable = Number.isFinite(pick.gap) && !pick.guardKept ? ` The groups pull apart ${Math.round((Math.exp(pick.gap) - 1) * 100)}% more than in shuffled copies of the data, so they are not chance.` : "";
      notes.push(
        el("p", { class: "clu-note" }, [
          el("span", { class: "clu-state good" }, ["Picked for you"]),
          ` ${this.selected.length} of ${candidates.length}: columns that barely vary, are mostly empty or copy another are left out, then each column is weighed by how much it pulls the groups apart (sparse k-means).${pick.guardKept ? " No column separates groups clearly better than shuffled data, so none was dropped for it: these rows may not form real groups." : stable} Bars show each column's pull.`,
        ]),
      );
    } else if (!this.autoColumns) {
      const back = el("button", { type: "button", class: "clu-link" }, ["Pick for me again"]);
      back.addEventListener("click", () => {
        this.autoColumns = true;
        this.selection = null;
        this.eps = null;
        void this.run();
      });
      notes.push(el("p", { class: "clu-note" }, ["Your own pick. ", back]));
    }
    notes.push(el("p", { class: "clu-note" }, ["Number columns only. Others are profiled on the cards but do not count towards distance."]));
    return this.section("Columns to group on", feats, ...notes);
  }

  private section(label: string, ...children: HTMLElement[]): HTMLElement {
    return el("section", { class: "clu-section" }, [el("div", { class: "clu-label" }, [label]), ...children]);
  }

  private setMethod(method: ClusterMethod): void {
    if (this.method === method) return;
    this.method = method;
    void this.run();
  }

  private compareTable(): HTMLElement {
    const current = this.compare?.key === this.compareKey() ? this.compare.rows : null;
    if (current === null) return el("p", { class: "clu-note" }, [this.result === null ? "Pick two or more columns." : "Comparing the three methods on these rows…"]);
    const suggestion = suggestMethod(current);
    const value = (v: number): string => (Number.isFinite(v) ? v.toFixed(2) : "–");
    const body = el("tbody");
    for (const row of current) {
      const tr = el("tr", { class: row.method === this.method ? "cur" : "", tabindex: "0", title: `Switch to ${CLUSTER_METHOD_LABELS[row.method]}` }, [
        el("td", {}, [CLUSTER_METHOD_LABELS[row.method], ...(row.method === suggestion.method ? [el("br"), el("span", { class: "clu-state good" }, ["Suggested"])] : [])]),
        el("td", {}, [String(row.clusters), ...(row.noiseShare > 0 ? [el("small", {}, [`+${Math.round(row.noiseShare * 100)}% noise`])] : [])]),
        el("td", {}, [value(row.silhouette)]),
        el("td", {}, [value(row.stability)]),
      ]);
      tr.addEventListener("click", () => this.setMethod(row.method));
      tr.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") this.setMethod(row.method);
      });
      body.append(tr);
    }
    return el("div", { class: "clu-compare" }, [
      el("table", { class: "clu-cmp" }, [
        el("thead", {}, [el("tr", {}, [el("th", {}, ["Method"]), el("th", { title: "Clusters found" }, ["k"]), el("th", { title: "Separation (silhouette)" }, ["Sep."]), el("th", { title: "Stability (adjusted Rand index over 2 resamples)" }, ["Stab."])])]),
        body,
      ]),
      el("p", { class: "clu-note" }, [`${suggestion.why} Scored on a 4,000-row sample at k = ${this.k}. Click a row to switch.`]),
    ]);
  }

  private guide(): HTMLElement {
    const item = (head: string, text: string): HTMLElement => el("li", {}, [el("b", {}, [head]), ` ${text}`]);
    return el("details", { class: "clu-guide" }, [
      el("summary", {}, ["Which should I pick?"]),
      el("ul", {}, [
        item("Start with k-means.", "Every row gets a group and the groups are easy to explain."),
        item("Gaussian mixture", "when groups look stretched or overlap, or you want a confidence per row to find borderline rows."),
        item("DBSCAN", "when you expect odd shapes or many outliers, or have no idea how many groups there are. Rows that fit nowhere stay unassigned."),
        el("li", {}, ["The scores say how cleanly the rows split. They cannot say which split is useful for your question, so read the cluster cards too."]),
      ]),
    ]);
  }

  private quality(result: ClusterAnalysisMessage): HTMLElement {
    const row = (label: string, hint: string, value: string, state: "good" | "fair" | "poor" | null, stateText: string, note: string): HTMLElement =>
      el("div", { class: "clu-q" }, [
        el("span", {}, [label, " ", el("span", { class: "clu-note" }, [hint])]),
        el("span", { class: "clu-q-v" }, [value]),
        el("span", { class: "clu-note clu-q-note" }, [...(state === null ? [] : [el("span", { class: `clu-state ${state}` }, [stateText]), " "]), note]),
      ]);
    const s = result.silhouette;
    const a = result.stability;
    const sil = !Number.isFinite(s) ? row("Separation", "(silhouette)", "n/a", "poor", "Needs two clusters", "") : row("Separation", "(silhouette)", s.toFixed(2), s >= 0.5 ? "good" : s >= 0.25 ? "fair" : "poor", s >= 0.5 ? "Strong separation" : s >= 0.25 ? "Some overlap" : "Heavy overlap", "");
    const stab = !Number.isFinite(a)
      ? row("Stability", "(ARI)", "n/a", null, "", "Too few rows to resample.")
      : row("Stability", "(ARI)", a.toFixed(2), a >= 0.9 ? "good" : a >= 0.75 ? "fair" : "poor", a >= 0.9 ? "Stable" : a >= 0.75 ? "Mostly stable" : "Unstable", "Same clusters come back when 20% of rows are left out, over 3 resamples.");
    const box = el("div", { class: "clu-quality" }, [sil, stab]);
    if (result.model.method === "dbscan") box.append(row("Noise", "", percent(result.noise, result.analysed), null, "", `${result.model.k} clusters found. Noise rows get an empty cell in the new column.`));
    return box;
  }

  // ---------- k band ----------

  private renderBand(): void {
    const result = this.result;
    const density = this.method === "dbscan";
    const minus = el("button", { type: "button", class: "clu-step", "aria-label": "Fewer clusters" }, ["−"]) as HTMLButtonElement;
    const plus = el("button", { type: "button", class: "clu-step", "aria-label": "More clusters" }, ["+"]) as HTMLButtonElement;
    minus.disabled = this.k <= 2;
    plus.disabled = this.k >= 8;
    minus.addEventListener("click", () => this.setK(this.k - 1));
    plus.addEventListener("click", () => this.setK(this.k + 1));
    const count = density ? (result?.model.k ?? 0) : this.k;
    const big = el("div", { class: "clu-kval" }, [el("span", { class: "clu-knum" }, [result === null && density ? "…" : String(count)]), el("small", {}, [`${density ? (count === 1 ? "cluster found" : "clusters found") : "clusters"} · ${CLUSTER_METHOD_LABELS[this.method]}`])]);
    const side = el("div", { class: "clu-kside" });
    const hint = el("p", { class: "clu-note" });
    if (density) {
      hint.textContent = `DBSCAN decides how many clusters there are from ε, in the settings on the left.${result !== null && result.noise > 0 ? ` ${percent(result.noise, result.analysed)} of rows fit no cluster.` : ""}`;
      side.append(hint);
    } else {
      const curve = this.kCurve?.key === this.spaceKey() ? this.kCurve.rows : null;
      const bars = el("div", { class: "clu-kbars", role: "group", "aria-label": "Separation score for each number of clusters" });
      const best = curve === null ? null : curve.reduce((a, b) => (b.silhouette > a.silhouette ? b : a));
      // Spread over the scores' own range, so close scores still look different; the lowest is a stub.
      const scores = (curve ?? []).map((r) => r.silhouette).filter(Number.isFinite);
      const low = scores.length > 0 ? Math.min(...scores) : 0;
      const high = scores.length > 0 ? Math.max(...scores) : 1;
      for (let k = 2; k <= 8; k++) {
        const score = curve?.find((r) => r.k === k)?.silhouette ?? NaN;
        const height = Number.isFinite(score) ? 14 + (high > low ? (score - low) / (high - low) : 1) * 68 : 8;
        const bar = el("div", { class: "clu-kb-bar", style: `height:${height.toFixed(0)}%` }, best?.k === k ? [el("em", {}, ["best"])] : []);
        const button = el("button", { type: "button", class: `clu-kbar${k === this.k ? " on" : ""}`, title: Number.isFinite(score) ? `k = ${k} · silhouette ${score.toFixed(2)}` : `k = ${k}` }, [bar, el("span", {}, [String(k)])]);
        button.addEventListener("click", () => this.setK(k));
        bars.append(button);
      }
      const picked = curve === null ? null : pickK(curve);
      if (curve === null || best === null) hint.textContent = "Scoring k = 2 to 8…";
      else if (this.autoK && picked === this.k) {
        hint.append(
          el("span", { class: "clu-state good" }, ["Picked for you"]),
          picked === best.k
            ? ` k = ${this.k} separates the groups best of 2 to 8 (silhouette ${best.silhouette.toFixed(2)}).`
            : ` k = ${this.k} ties the best separation (silhouette ${(curve.find((r) => r.k === this.k)?.silhouette ?? NaN).toFixed(2)} vs ${best.silhouette.toFixed(2)} at k = ${best.k}); a tie goes to more groups, which say more.`,
          " The bars compare the k-means silhouette at each k.",
        );
      } else {
        const auto = el("button", { type: "button", class: "clu-link" }, [picked === null ? "Pick for me" : `Use ${picked} (pick for me)`]);
        auto.addEventListener("click", () => {
          this.autoK = true;
          void this.run();
        });
        const current = curve.find((r) => r.k === this.k)?.silhouette ?? NaN;
        hint.append(`Your pick: k = ${this.k} (silhouette ${current.toFixed(2)}; best ${best.silhouette.toFixed(2)} at k = ${best.k}). `, auto);
      }
      side.append(bars, hint);
    }
    this.band.replaceChildren(el("div", { class: "clu-kbig" }, density ? [big] : [minus, big, plus]), side);
  }

  private setK(k: number): void {
    const next = Math.min(8, Math.max(2, k));
    this.autoK = false;
    if (next === this.k) {
      this.renderBand();
      return;
    }
    this.k = next;
    void this.run();
  }

  // ---------- stage ----------

  private buildToolbar(): void {
    const arrows = el("input", { type: "checkbox", id: "clu-arrows" }) as HTMLInputElement;
    arrows.addEventListener("change", () => {
      this.arrows = arrows.checked;
      this.renderStage();
    });
    const reset = el("button", { type: "button", class: "ghost small" }, ["Reset view"]);
    reset.addEventListener("click", () => this.plot.resetView());
    const png = el("button", { type: "button", class: "ghost small", title: "Download the map as a picture" }, ["PNG"]);
    png.addEventListener("click", () => this.exportPicture("png"));
    const html = el("button", { type: "button", class: "ghost small", title: "Download the map as a web page with hover details for every point" }, ["Web page"]);
    html.addEventListener("click", () => this.exportPicture("html"));
    this.toolbar.append(
      el("span", { class: "clu-map-label" }, ["PCA map"]),
      el("label", { class: "clu-check" }, [arrows, el("span", {}, ["Column arrows"])]),
      el("span", { class: "clu-spacer" }),
      el("span", { class: "clu-note" }, ["Scroll to zoom · drag to pan · click a point to pin it"]),
      reset,
      el("span", { class: "clu-export" }, [el("span", { class: "clu-note" }, ["Export"]), png, html]),
    );
  }

  private exportPicture(kind: "png" | "html"): void {
    if (this.result === null) return;
    const source = { plot: this.plot, result: this.result, names: this.names, columnNames: this.profileNames(this.result), datasetName: this.options.datasetName?.() ?? "data", tipLines: (index: number) => this.tipLines(index) };
    if (kind === "png") exportClusterPng(source);
    else exportClusterHtml(source);
  }

  private renderStage(): void {
    const result = this.result;
    this.plot.element.classList.toggle("hidden", result === null);
    if (result === null) {
      this.legend.replaceChildren();
      this.caption.textContent = this.columnIndices().length < 2 ? "Pick at least two number columns on the left to draw the map." : "";
      return;
    }
    this.plot.set({ result, names: this.names, columnNames: this.profileNames(result), focus: this.focus, arrows: this.arrows });
    const total = this.rowCount;
    const items: HTMLElement[] = [];
    for (let c = 0; c < result.model.k; c++) items.push(this.legendChip(c, result.tableCounts[c] ?? 0, total));
    if (result.tableNoise > 0) items.push(this.legendChip(-1, result.tableNoise, total));
    this.legend.replaceChildren(...items);
    const kept = result.pcaShare[0] + result.pcaShare[1];
    this.caption.textContent = `The two axes keep ${Math.round(kept * 100)}% of the variation in the ${result.columns.length} chosen columns. Points that look close here can still differ in the other ${Math.round((1 - kept) * 100)}%, so trust the colours over the distances.`;
  }

  private legendChip(cluster: number, count: number, total: number): HTMLElement {
    const chip = el("button", { type: "button", class: `clu-lg${this.focus === cluster ? " on" : this.focus !== null ? " dim" : ""}`, style: `--sw: var(${clusterColorVar(cluster)})`, "aria-pressed": String(this.focus === cluster) }, [
      el("i", { class: "clu-sw" }),
      cluster < 0 ? "Noise" : `${cluster + 1} · ${this.names[cluster] ?? ""}`,
      el("span", { class: "clu-lg-n" }, [percent(count, total)]),
    ]);
    chip.addEventListener("click", () => this.setFocus(cluster));
    return chip;
  }

  private setFocus(cluster: number): void {
    this.focus = this.focus === cluster ? null : cluster;
    this.renderStage();
    this.renderProfiles();
  }

  private tipLines(index: number): { title: string; sub: string; lines: [string, string][] } {
    const result = this.result;
    if (result === null) return { title: "", sub: "", lines: [] };
    const cluster = result.visualLabels[index];
    const row = result.visualRows[index];
    const names = this.profileNames(result);
    const width = result.profileColumns.length;
    const effects = cluster >= 0 ? result.effects[cluster] : null;
    const order = result.columns.map((_, j) => j).sort((a, b) => Math.abs(effects?.[b] ?? 0) - Math.abs(effects?.[a] ?? 0)).slice(0, 3);
    const lines: [string, string][] = order.map((j) => [names[j], shortValue(result.visualValues[index * width + j])]);
    if (result.visualConfidence !== null) lines.push(["Confidence", `${Math.round(result.visualConfidence[index] * 100)}%`]);
    return { title: `Row ${(row + 1).toLocaleString()}`, sub: cluster < 0 ? "Noise: not in any cluster" : `Cluster ${cluster + 1} · ${this.names[cluster] ?? ""}`, lines };
  }

  private pinCard(index: number): HTMLElement {
    const result = this.result;
    if (result === null) return el("div");
    const cluster = result.visualLabels[index];
    const row = result.visualRows[index];
    const names = this.profileNames(result);
    const width = result.profileColumns.length;
    const body = el("tbody");
    names.forEach((name, j) => {
      const value = result.visualValues[index * width + j];
      const median = cluster >= 0 ? result.medians[cluster][j] : result.overallMedians[j];
      body.append(el("tr", { class: j < result.columns.length ? "" : "off" }, [el("td", { title: name }, [name]), el("td", {}, [shortValue(value)]), el("td", {}, [shortValue(median)])]));
    });
    const facts = [cluster < 0 ? "Noise: too far from any dense group" : `Cluster ${cluster + 1} · ${this.names[cluster] ?? ""}`];
    if (result.visualConfidence !== null) facts.push(`${Math.round(result.visualConfidence[index] * 100)}% confidence`);
    if (cluster >= 0 && Number.isFinite(result.visualDistance[index])) facts.push(`distance to centre ${result.visualDistance[index].toFixed(2)}`);
    return el("div", { class: "clu-pin-body" }, [
      el("div", { class: "clu-pin-head" }, [el("i", { class: "clu-sw", style: `--sw: var(${clusterColorVar(cluster)})` }), el("b", {}, [`Row ${(row + 1).toLocaleString()}`])]),
      el("div", { class: "clu-note" }, [facts.join(" · ")]),
      el("table", { class: "clu-pin-table" }, [el("thead", {}, [el("tr", {}, [el("th", {}, ["Column"]), el("th", {}, ["This row"]), el("th", {}, [cluster < 0 ? "All rows median" : "Cluster median"])])]), body]),
    ]);
  }

  // ---------- profiles ----------

  private renderProfiles(): void {
    const result = this.result;
    if (result === null) {
      this.profiles.replaceChildren(el("h2", {}, ["What makes each cluster different"]), el("p", { class: "clu-note" }, ["The clusters' profiles appear here once they are fitted."]));
      return;
    }
    const names = this.profileNames(result);
    const used = result.columns.length;
    const head = el("tr", {}, [el("th"), ...names.map((name, j) => el("th", { class: j < used ? "" : "off", title: `${name}${j < used ? "" : " (not used to group)"}` }, [name]))]);
    const body = el("tbody");
    result.effects.forEach((effects, c) => {
      const tr = el("tr", { class: this.focus === c ? "sel" : "", tabindex: "0" }, [
        el("td", { class: "clu-heat-row" }, [el("i", { class: "clu-sw", style: `--sw: var(${clusterColorVar(c)})` }), ` ${c + 1}`]),
        ...effects.map((effect, j) => {
          const share = Math.min(Math.abs(effect) / 2, 1) * 48;
          return el(
            "td",
            {
              class: j < used ? "" : "off",
              style: `background: color-mix(in srgb, var(${effect >= 0 ? "--clu-hi" : "--clu-lo"}) ${share.toFixed(0)}%, var(--panel))`,
              title: `${names[j]}: median ${shortValue(result.medians[c][j])} vs ${shortValue(result.overallMedians[j])} overall`,
            },
            [Math.abs(effect) < 0.05 ? "0.0" : `${effect > 0 ? "+" : ""}${effect.toFixed(1)}`],
          );
        }),
      ]);
      tr.addEventListener("click", () => this.setFocus(c));
      body.append(tr);
    });
    const heat = el("div", { class: "clu-heat-wrap" }, [el("table", { class: "clu-heat" }, [el("thead", {}, [head]), body])]);
    const why = el("p", { class: "clu-why" }, ["Each number is how far the cluster's average sits from everyone's, in standard deviations. Clusters have no target column, so there is nothing for SHAP to explain: each card compares the cluster with all other rows and gives the simplest rule that picks it out."]);
    const cards = el("div", { class: "clu-cards" });
    for (let c = 0; c < result.model.k; c++) cards.append(this.card(result, c, names));
    this.profiles.replaceChildren(el("h2", {}, ["What makes each cluster different"]), heat, why, cards);
  }

  private card(result: ClusterAnalysisMessage, c: number, names: readonly string[]): HTMLElement {
    const effects = result.effects[c];
    const count = result.tableCounts[c] ?? 0;
    const name = el("input", { type: "text", class: "clu-cname", value: this.names[c] ?? "", "aria-label": `Name for cluster ${c + 1}`, spellcheck: "false" }) as HTMLInputElement;
    name.addEventListener("input", () => {
      this.names[c] = name.value.trim() || `Cluster ${c + 1}`;
      this.added = false;
      this.renderAddButton();
      this.renderStage();
    });
    const traits = el("ul", { class: "clu-traits" });
    const top = result.columns
      .map((_, j) => j)
      .filter((j) => Math.abs(effects[j]) >= 0.4)
      .sort((a, b) => Math.abs(effects[b]) - Math.abs(effects[a]))
      .slice(0, 3);
    if (top.length === 0) traits.append(el("li", { class: "clu-note" }, ["Within half a standard deviation of everyone on every grouped column."]));
    for (const j of top) {
      const up = effects[j] > 0;
      traits.append(
        el("li", {}, [
          el("span", {}, [`${up ? "High" : "Low"} ${names[j]}`]),
          el("span", { class: `clu-es ${up ? "up" : "dn"}` }, [`${up ? "+" : ""}${effects[j].toFixed(1)} SD`]),
          el("span", { class: "clu-trait-m" }, [`median ${shortValue(result.medians[c][j])} vs ${shortValue(result.overallMedians[j])}`]),
        ]),
      );
    }
    const card = el("article", { class: `clu-ccard${this.focus === c ? " sel" : ""}`, style: `--sw: var(${clusterColorVar(c)})` }, [
      el("header", {}, [el("i", { class: "clu-sw" }), name, el("span", { class: "clu-mono" }, [`#${c + 1}`])]),
      el("div", { class: "clu-size" }, [el("span", {}, [el("b", {}, [count.toLocaleString()]), ` rows · ${percent(count, this.rowCount)}`]), el("span", { class: "clu-bar" }, [el("i", { style: `width:${Math.min(100, (count / Math.max(1, this.rowCount)) * 100).toFixed(1)}%` })])]),
      traits,
    ]);
    const rule = result.rules[c];
    if (rule !== null && rule !== undefined) {
      card.append(
        el("div", { class: "clu-rule" }, [
          el("span", { class: "clu-label" }, ["Rule"]),
          el("code", {}, [rule.parts.map((part) => `${names[part.column]} ${part.op === "<=" ? "≤" : ">"} ${shortValue(part.threshold)}`).join(" and ")]),
          el("span", {}, [`Finds ${Math.round(rule.recall * 100)}% of this cluster · ${Math.round(rule.precision * 100)}% of the rows it finds belong here`]),
        ]),
      );
    }
    card.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest("input") === null) this.setFocus(c);
    });
    return card;
  }

  // ---------- add to table ----------

  private buildOp(state: { name: string; choice: string; extras: Set<string> }): ClusterOp | null {
    const result = this.result;
    if (result === null) return null;
    return {
      kind: "cluster",
      columns: result.columns.slice(),
      model: result.model,
      name: state.name,
      values: state.choice === "number" ? "number" : state.choice === "name" ? "name" : "both",
      names: result.effects.map((_, c) => this.names[c] ?? `Cluster ${c + 1}`),
      ...(state.extras.has("distance") ? { distanceName: "distance_to_centre" } : {}),
      ...(state.extras.has("confidence") && result.model.method === "gmm" ? { confidenceName: "cluster_confidence" } : {}),
    };
  }

  private openAdd(): void {
    const result = this.result;
    if (result === null) return;
    const replace = this.added;
    const filtered = this.visible < this.rowCount;
    openAddToTableDialog({
      title: "Add cluster info to the table",
      intro: `Every one of the ${this.rowCount.toLocaleString()} rows gets a value${result.visualRows.length < this.rowCount ? `, not only the ${result.visualRows.length.toLocaleString()} on the plot` : ""}.${filtered ? ` The model was fitted on the ${this.visible.toLocaleString()} filtered rows.` : ""}`,
      defaultName: "cluster",
      choiceLabel: "Values",
      choices: [
        { value: "both", label: "Number and name" },
        { value: "number", label: "Number" },
        { value: "name", label: "Name" },
      ],
      choice: "both",
      extras: [
        { id: "distance", code: "distance_to_centre", label: "to sort rows from typical to borderline", checked: false },
        ...(result.model.method === "gmm" ? [{ id: "confidence", code: "cluster_confidence", label: "the probability of the assigned cluster", checked: false }] : []),
      ],
      footnote: "The Recipe stores the fitted model (columns, scaling, method and centres), so the same column comes back when the file reloads, and the pandas and Polars scripts rebuild it. Rows with a missing value, and DBSCAN's noise rows, get an empty cell.",
      addLabel: replace ? "Update column" : "Add column",
      preview: async (state) => this.preview(state, replace),
      onAdd: (state) => {
        const op = this.buildOp(state);
        if (op === null) return;
        this.options.apply(op, replace);
        this.added = true;
        this.renderAddButton();
      },
    });
  }

  private async preview(state: { name: string; choice: string; extras: Set<string> }, replace: boolean): Promise<AddToTablePreview | null> {
    const result = this.result;
    const op = this.buildOp(state);
    if (result === null || op === null) return null;
    const message = await this.options.preview(op, replace);
    const after = message.after;
    if (after === undefined) return null;
    const added = 1 + (op.values === "both" ? 1 : 0) + (op.distanceName !== undefined ? 1 : 0) + (op.confidenceName !== undefined ? 1 : 0);
    const total = after.columns.length;
    const firstNew = total - added;
    const keep = [0, ...result.columns.slice(0, 2)].filter((index, i, all) => index < firstNew && all.indexOf(index) === i);
    const pick = [...keep, ...Array.from({ length: added }, (_, i) => firstNew + i)];
    const summary = result.effects.map((_, c) => ({ label: op.values === "number" ? String(c + 1) : op.values === "both" ? `${c + 1} · ${op.names[c] ?? ""}` : (op.names[c] ?? ""), count: result.tableCounts[c] ?? 0, swatch: clusterColor(c) }));
    if (result.tableNoise > 0) summary.push({ label: "(empty) noise", count: result.tableNoise, swatch: clusterColor(-1) });
    if (result.tableMissing > 0) summary.push({ label: "(empty) a value is missing", count: result.tableMissing, swatch: clusterColor(-1) });
    return {
      columns: pick.map((index) => after.columns[index] ?? ""),
      added,
      rows: after.rows.map((row) => pick.map((index) => row[index] ?? "")),
      rowNumbers: after.rowNumbers,
      summary,
    };
  }
}
