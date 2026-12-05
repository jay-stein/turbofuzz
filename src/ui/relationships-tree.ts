/**
 * Relationships page: "Hierarchies", the tentacle tree. A chain of columns that nest (country › province › region)
 * drawn left to right: every value a dot, every branch a curved tentacle as thick as its share of the whole. Click a
 * value (or press Enter on it) to open or close what sits inside it. Sized by rows, or by the sum of a number column.
 *
 * Chains come from the network's links: clean roll-ups, plus rules that hold on 97%+ of rows (a region filed under
 * two provinces is real data, and the tree shows it). Colours by class, sizes by SVG attribute: the CSP blocks
 * style attributes.
 */

import type { HierNode } from "../data/hierarchy.js";
import { rollupChains } from "../data/hierarchy.js";
import type { ColumnMeta, HierarchyMessage } from "../worker/protocol.js";
import { el } from "./dom.js";
import type { Link } from "./relationships-links.js";

const SVG = "http://www.w3.org/2000/svg";
/** Children drawn per open value; the rest are summed into one "N more" tip. */
const SHOWN = 10;
const ROW = 24, COL = 210, PAD = 14, MAX_W = 26;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const fmt = (v: number): string => (Math.abs(v) >= 10_000 ? compact.format(v) : Math.round(v).toLocaleString());
const share = (x: number): string => (x >= 0.995 ? "all" : x < 0.001 ? "<0.1%" : `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`);

/**
 * Chains of nested columns from the network's links, top level first. A parent must have clearly fewer values than
 * its child (half or fewer): 19 tasters on 15 handles is a lookup, not a hierarchy.
 */
export function hierarchyChains(links: readonly Link[], metas: readonly ColumnMeta[]): number[][] {
  const distinct = (c: number): number => metas[c]?.stats.distinct ?? 0;
  const pairs = links
    .filter((l) => l.kind === "rollup" || (l.kind === "rule" && l.strength >= 0.97))
    .filter((l) => distinct(l.a) >= 2 * distinct(l.b) && distinct(l.b) >= 2)
    .map((l) => ({ child: l.a, parent: l.b }));
  return rollupChains(pairs);
}

interface Placed { node: HierNode; path: string; depth: number; x: number; y: number; open: boolean; parent: Placed | null }

export class HierarchyTree {
  readonly element = el("section", { class: "rel-section rel-tree", "aria-labelledby": "rel-tree-title" });
  private chains: number[][] = [];
  private chain = 0;
  private measure: number | null = null;
  private root: HierNode | null = null;
  private opened = new Set<string>();
  private token = 0;
  private metas: readonly ColumnMeta[] = [];
  private measures: number[] = [];
  private readonly figure = el("div", { class: "rel-panel rel-tree-fig" });
  private readonly controls = el("div", { class: "rel-tree-controls" });

  constructor(private readonly request: (columns: number[], measure?: number) => Promise<HierarchyMessage | null>) {}

  /** chains: top level first; measures: number columns that may size the branches. */
  set(chains: number[][] | null, loading: boolean, metas: readonly ColumnMeta[] = [], measures: number[] = []): void {
    this.token++;
    this.metas = metas;
    this.measures = measures;
    this.chains = chains ?? [];
    if (this.chain >= this.chains.length) this.chain = 0;
    if (this.measure !== null && !measures.includes(this.measure)) this.measure = null;
    const box = this.element;
    box.replaceChildren(el("h2", { class: "rel-h2", id: "rel-tree-title" }, ["Hierarchies"]));
    if (this.chains.length === 0) {
      box.hidden = !loading;
      if (loading) box.append(el("p", { class: "rel-note" }, ["Looking for columns that nest inside each other…"]));
      return;
    }
    box.hidden = false;
    box.append(
      el("p", { class: "rel-note" }, ["Columns that nest: every value below sits inside exactly one value above it. Each tentacle is as thick as its share. Click a value to open it."]),
      this.controls,
      this.figure,
    );
    this.renderControls();
    void this.load(true);
  }

  private name(c: number): string { return this.metas[c]?.name ?? `Column ${c + 1}`; }

  private renderControls(): void {
    const parts: HTMLElement[] = [];
    if (this.chains.length > 1) {
      const group = el("div", { class: "rel-tree-chains", role: "group", "aria-label": "Hierarchy" });
      this.chains.forEach((chain, i) => {
        const b = el("button", { type: "button", class: "rel-tree-chain", "aria-pressed": String(i === this.chain) }, [chain.map((c) => this.name(c)).join(" › ")]);
        b.addEventListener("click", () => { if (i !== this.chain) { this.chain = i; this.renderControls(); void this.load(true); } });
        group.append(b);
      });
      parts.push(group);
    } else {
      parts.push(el("span", { class: "rel-tree-chain-one" }, [this.chains[0]!.map((c) => this.name(c)).join(" › ")]));
    }
    const all = el("button", { type: "button", class: "button rel-tree-all" }, ["Open all"]);
    all.addEventListener("click", () => {
      if (this.root === null) return;
      if (this.allOpen()) {
        this.opened = new Set(["0"]);
      } else {
        // Every value that has values inside it, as far as each branch's shown children go.
        const walk = (node: HierNode, path: string): void => {
          if (node.children.length === 0 || node.more !== undefined) return;
          this.opened.add(path);
          this.visibleChildren(node).forEach((c, i) => walk(c, `${path}/${i}`));
        };
        walk(this.root, "0");
      }
      this.draw();
    });
    parts.push(all);
    if (this.measures.length > 0) {
      const select = el("select", { "aria-label": "Size by" }) as HTMLSelectElement;
      select.append(el("option", { value: "" }, ["Rows"]), ...this.measures.map((m) => el("option", { value: String(m) }, [`Sum of ${this.name(m)}`])));
      select.value = this.measure === null ? "" : String(this.measure);
      select.addEventListener("change", () => { this.measure = select.value === "" ? null : Number(select.value); void this.load(false); });
      parts.push(el("label", { class: "rel-tree-size" }, ["Size by ", select]));
    }
    this.controls.replaceChildren(...parts);
  }

  private async load(reset: boolean): Promise<void> {
    const token = ++this.token;
    const chain = this.chains[this.chain];
    if (chain === undefined) return;
    if (this.root === null || reset) this.figure.replaceChildren(el("p", { class: "rel-note" }, ["Adding up the branches…"]));
    const message = await this.request(chain, this.measure ?? undefined).catch(() => null);
    if (token !== this.token) return;
    if (message === null) { this.figure.replaceChildren(el("p", { class: "rel-note" }, ["The tree could not be worked out."])); return; }
    this.root = message.root;
    if (reset) {
      // Open the whole first level and the biggest value on it, so the tentacles show at a glance.
      this.opened = new Set(["0"]);
      if (this.root.children.length > 0 && chain.length > 1) this.opened.add("0/0");
    }
    this.draw();
  }

  /** Whether every value with values inside it is open. */
  private allOpen(): boolean {
    if (this.root === null) return false;
    const check = (node: HierNode, path: string): boolean =>
      node.children.length === 0 || node.more !== undefined || (this.opened.has(path) && this.visibleChildren(node).every((c, i) => check(c, `${path}/${i}`)));
    return check(this.root, "0");
  }

  /** What a value's open branch shows: its biggest children and one tip summing the rest. */
  private visibleChildren(node: HierNode): HierNode[] {
    if (node.children.length <= SHOWN) return node.children;
    const rest = node.children.slice(SHOWN);
    const count = rest.reduce((s, c) => s + (c.more ?? 1), 0);
    return [...node.children.slice(0, SHOWN), { label: `${count.toLocaleString()} more`, value: rest.reduce((s, c) => s + c.value, 0), rows: rest.reduce((s, c) => s + c.rows, 0), children: [], more: count }];
  }

  private draw(): void {
    const root = this.root!;
    const chain = this.chains[this.chain]!;
    const placed: Placed[] = [];
    let leaf = 0;
    const place = (node: HierNode, path: string, depth: number, parent: Placed | null): Placed => {
      const open = this.opened.has(path) && node.children.length > 0;
      const me: Placed = { node, path, depth, x: PAD + 6 + depth * COL, y: 0, open, parent };
      placed.push(me);
      if (open) {
        const kids = this.visibleChildren(node).map((c, i) => place(c, `${path}/${i}`, depth + 1, me));
        me.y = (kids[0]!.y + kids[kids.length - 1]!.y) / 2;
      } else {
        me.y = PAD + 10 + leaf++ * ROW;
      }
      return me;
    };
    place(root, "0", 0, null);
    const deepest = Math.max(...placed.map((p) => p.depth));
    const W = PAD * 2 + deepest * COL + 200, H = PAD * 2 + Math.max(1, leaf) * ROW;
    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "rel-tree-svg", role: "tree", "aria-label": `${["All rows", ...chain.map((c) => this.name(c))].join(" › ")}` });
    const total = root.value || 1;
    // Column headings along the top of each level.
    const heads = svg("g", { class: "rel-tree-heads" });
    for (let d = 1; d <= deepest; d++) {
      const t = svg("text", { x: PAD + 6 + d * COL, y: 10 });
      t.textContent = this.name(chain[d - 1]!);
      heads.append(t);
    }
    // Tentacles first, so dots and labels sit on top.
    for (const p of placed) {
      if (p.parent === null) continue;
      const a = p.parent, w = Math.max(1.2, (Math.max(0, p.node.value) / total) * MAX_W), mid = (a.x + p.x) / 2;
      g.append(svg("path", { d: `M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${p.y} ${p.x} ${p.y}`, "stroke-width": w.toFixed(1), class: `rel-tree-link d${Math.min(p.depth, 4)}${p.node.more === undefined ? "" : " more"}` }));
    }
    g.append(heads);
    for (const p of placed) {
      const canOpen = p.node.children.length > 0 && p.node.more === undefined;
      const parentValue = p.parent?.node.value ?? total;
      const label = p.node.label.length > 24 ? `${p.node.label.slice(0, 23)}…` : p.node.label;
      const group = svg("g", {
        class: `rel-tree-node d${Math.min(p.depth, 4)}${canOpen ? " can-open" : ""}${p.open ? " open" : ""}${p.node.more === undefined ? "" : " more"}`,
        "data-path": p.path,
        ...(canOpen ? { tabindex: 0, role: "treeitem", "aria-expanded": String(p.open) } : { role: "treeitem" }),
        "aria-label": `${p.node.label}: ${fmt(p.node.value)}, ${share(p.node.value / (parentValue || 1))} of ${p.parent === null ? "the total" : p.parent.node.label}`,
      });
      const title = svg("title");
      title.textContent = `${p.node.label}\n${fmt(p.node.value)}${this.measure === null ? " rows" : ` (${p.node.rows.toLocaleString()} rows)`}\n${share(p.node.value / total)} of all${p.parent !== null && p.parent.parent !== null ? `, ${share(p.node.value / (parentValue || 1))} of ${p.parent.node.label}` : ""}`;
      group.append(title, svg("circle", { cx: p.x, cy: p.y, r: p.depth === 0 ? 7 : canOpen ? 5.5 : 4 }));
      if (canOpen) {
        const sign = svg("text", { x: p.x, y: p.y + 3.5, "text-anchor": "middle", class: "sign" });
        sign.textContent = p.open ? "−" : "+";
        group.append(sign);
      }
      // An open value's tentacles leave to its right, so its label sits above the dot instead.
      const text = p.open ? svg("text", { x: p.x - 6, y: p.y - 11 }) : svg("text", { x: p.x + 10, y: p.y + 4 });
      const value = svg("tspan", { class: "v" });
      value.textContent = `  ${fmt(p.node.value)}`;
      text.append(document.createTextNode(label), value);
      group.append(text);
      if (canOpen) {
        const toggle = (): void => { this.opened.has(p.path) ? this.opened.delete(p.path) : this.opened.add(p.path); this.draw(); (this.figure.querySelector(`[data-path="${p.path}"]`) as SVGGElement | null)?.focus(); };
        group.addEventListener("click", toggle);
        group.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      }
      g.append(group);
    }
    this.figure.replaceChildren(g);
    const all = this.controls.querySelector(".rel-tree-all");
    if (all !== null) all.textContent = this.allOpen() ? "Close all" : "Open all";
  }
}
