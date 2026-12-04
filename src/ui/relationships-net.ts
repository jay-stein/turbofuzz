/**
 * Relationships page, lead feature: "The whole table as a network". Every column with a relationship is a node,
 * every relationship a line drawn in its own style (see relationships-links.ts). A force layout settles it; drag a
 * column to move it, hover to light up its neighbours, click a line or a column to read it in plain words, and
 * switch kinds of link on or off. The same links are listed below the picture for the keyboard and screen readers.
 *
 * Colours come from CSS classes and sizes from SVG attributes, never style attributes, which the deployed
 * Content-Security-Policy blocks.
 */

import { createForceLayout, reheat, stepForceLayout, type ForceLayout, type ForceOptions } from "../data/force-layout.js";
import { el } from "./dom.js";
import { LINK_KINDS, type Link, type LinkKind, type LinkNode } from "./relationships-links.js";

const W = 760, H = 440;
const FORCE: ForceOptions = { width: W, height: H, margin: 46, floor: 0 };
/** A busy table shows its strongest links only; the list below holds every one. */
const MAX_LINKS = 40;
const SVG = "http://www.w3.org/2000/svg";
const DIRECTED = new Set<LinkKind>(["rollup", "rule", "drives"]);
const ROLE_LABEL = { number: "Number", category: "Category", text: "Text", date: "Date", code: "Code" } as const;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** A small seeded generator, so a table always settles into the same picture. */
function seeded(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export class ColumnNetwork {
  readonly element = el("section", { class: "rel-section rel-net", "aria-labelledby": "rel-net-title" });
  private nodes: LinkNode[] = [];
  private links: Link[] = [];
  private shown: Link[] = [];
  private off = new Set<LinkKind>();
  private layout: ForceLayout | null = null;
  private hover: number | null = null;
  private picked: { link: Link } | { column: number } | null = null;
  private drag: { column: number; pointer: number } | null = null;
  private raf = 0;
  private readonly svgEl = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "rel-net-svg", role: "img", "aria-label": "Network of the columns and their relationships" });
  private readonly detail = el("div", { class: "rel-panel rel-net-detail", "aria-live": "polite" });
  private readonly filters = el("div", { class: "rel-net-filters", role: "group", "aria-label": "Kinds of link" });
  private readonly list = el("ul", { class: "rel-net-list" });

  constructor() {
    this.svgEl.addEventListener("pointerdown", (e) => this.down(e));
    this.svgEl.addEventListener("pointermove", (e) => this.move(e));
    this.svgEl.addEventListener("pointerup", (e) => this.up(e));
    this.svgEl.addEventListener("pointerleave", () => { if (this.drag === null && this.hover !== null) { this.hover = null; this.draw(); } });
  }

  set(model: { nodes: LinkNode[]; links: Link[] } | null, loading: boolean): void {
    cancelAnimationFrame(this.raf);
    this.nodes = model?.nodes ?? [];
    this.links = model?.links ?? [];
    this.picked = null;
    this.hover = null;
    this.layout = null;
    const box = this.element;
    box.replaceChildren(el("h2", { class: "rel-h2 rel-lead", id: "rel-net-title" }, ["The whole table as a network"]));
    if (model === null || this.links.length === 0) {
      box.hidden = !loading && model === null;
      box.append(el("p", { class: "rel-note" }, [loading ? "Finding how the columns connect…" : "No column here depends on, rolls up into or moves with another."]));
      return;
    }
    box.hidden = false;
    box.append(
      el("p", { class: "rel-note" }, ["Every column with a relationship and every link found: what rolls up into what, codes and their names, the same number twice, rules with exceptions, and what drives a number. Drag a column, hover to light up its neighbours, click a line or a column to read it."]),
      this.filters,
      el("div", { class: "rel-net-body" }, [el("div", { class: "rel-panel rel-net-fig" }, [this.svgEl]), this.detail]),
      el("details", { class: "rel-net-all" }, [el("summary", {}, [`All ${this.links.length} links as a list`]), this.list]),
    );
    this.relayout();
  }

  /** The links on screen: kinds switched on, the strongest first, at most MAX_LINKS. */
  private relayout(): void {
    this.shown = this.links.filter((l) => !this.off.has(l.kind)).slice(0, MAX_LINKS);
    const ids = [...new Set(this.shown.flatMap((l) => [l.a, l.b]))];
    const previous = new Map((this.layout?.nodes ?? []).map((n) => [n.id, { x: n.x, y: n.y }]));
    // The layout pulls a pair closer the stronger its link; capped so even the strongest pair keeps its labels apart
    // (rest length runs from about 0.8 to 0.5 of the canvas scale instead of down to 0.2).
    this.layout = createForceLayout(ids, this.shown.map((l) => ({ a: l.a, b: l.b, strength: 0.15 + l.strength * 0.45 })), FORCE, previous);
    const random = seeded(ids.reduce((s, id) => s * 31 + id + 7, 17));
    for (let i = 0; i < 320 && this.layout.alpha > 0.002; i++) stepForceLayout(this.layout, FORCE, random);
    this.renderFilters();
    this.renderList();
    this.draw();
  }

  private renderFilters(): void {
    const present = new Set(this.links.map((l) => l.kind));
    this.filters.replaceChildren(...LINK_KINDS.filter((k) => present.has(k.kind)).map(({ kind, label }) => {
      const b = el("button", { type: "button", class: `rel-net-filter k-${kind}`, "aria-pressed": String(!this.off.has(kind)) }, [el("i", { "aria-hidden": "true" }), label]);
      b.addEventListener("click", () => { this.off.has(kind) ? this.off.delete(kind) : this.off.add(kind); this.picked = null; this.relayout(); });
      return b;
    }));
    const more = this.links.filter((l) => !this.off.has(l.kind)).length - this.shown.length;
    if (more > 0) this.filters.append(el("span", { class: "rel-note" }, [`The ${this.shown.length} strongest of ${this.shown.length + more} links: switch kinds off to see the rest.`]));
  }

  private renderList(): void {
    const name = (c: number): string => this.nodes.find((n) => n.column === c)?.label ?? "";
    this.list.replaceChildren(...this.links.map((link) => {
      const kind = LINK_KINDS.find((k) => k.kind === link.kind)!.label;
      const b = el("button", { type: "button", class: "rel-net-item" }, [el("b", {}, [`${name(link.a)} ${DIRECTED.has(link.kind) ? "→" : "↔"} ${name(link.b)}`]), ` · ${kind}`]);
      b.addEventListener("click", () => { this.picked = { link }; this.draw(); this.detail.scrollIntoView({ block: "nearest" }); });
      return el("li", {}, [b]);
    }));
  }

  private pos(column: number): { x: number; y: number } {
    const n = this.layout?.nodes.find((node) => node.id === column);
    return n === undefined ? { x: W / 2, y: H / 2 } : { x: n.x, y: n.y };
  }

  private degree(column: number): number {
    return this.shown.filter((l) => l.a === column || l.b === column).length;
  }

  private draw(): void {
    const g = this.svgEl;
    g.replaceChildren();
    const defs = svg("defs");
    for (const kind of DIRECTED) {
      const m = svg("marker", { id: `rel-arrow-${kind}`, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 9, markerHeight: 9, markerUnits: "userSpaceOnUse", orient: "auto-start-reverse", class: `rel-net-arrow k-${kind}` });
      m.append(svg("path", { d: "M0 0L10 5L0 10z" }));
      defs.append(m);
    }
    g.append(defs);
    const near = this.hover === null ? null : new Set(this.shown.filter((l) => l.a === this.hover || l.b === this.hover).flatMap((l) => [l.a, l.b]));
    const picked = this.picked !== null && "link" in this.picked ? this.picked.link : null;
    const radius = (c: number): number => 7 + Math.min(10, this.degree(c) * 1.8);
    for (const link of this.shown) {
      const a = this.pos(link.a), b = this.pos(link.b), d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const end = { x: b.x - ((b.x - a.x) / d) * (radius(link.b) + 3), y: b.y - ((b.y - a.y) / d) * (radius(link.b) + 3) };
      const dim = this.hover !== null && link.a !== this.hover && link.b !== this.hover;
      const cls = `rel-net-link k-${link.kind}${link.kind === "moves" ? (link.sign! < 0 ? " neg" : " pos") : ""}${dim ? " dim" : ""}${link === picked ? " picked" : ""}`;
      const width = link.kind === "drives" ? 2 + link.strength * 9 : link.kind === "moves" || link.kind === "linked" ? 1.5 + link.strength * 4 : link.kind === "same" ? 7 : 2.5;
      const group = svg("g", { class: cls });
      group.append(svg("line", { x1: a.x, y1: a.y, x2: end.x, y2: end.y, class: "hit" }));
      const line = svg("line", { x1: a.x, y1: a.y, x2: DIRECTED.has(link.kind) ? end.x : b.x, y2: DIRECTED.has(link.kind) ? end.y : b.y, "stroke-width": width.toFixed(1), class: "stroke" });
      if (DIRECTED.has(link.kind)) line.setAttribute("marker-end", `url(#rel-arrow-${link.kind})`);
      group.append(line);
      if (link.kind === "same") group.append(svg("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, "stroke-width": 2.5, class: "gap" }));
      group.addEventListener("click", () => { this.picked = { link }; this.draw(); });
      g.append(group);
    }
    for (const node of this.nodes) {
      if (this.layout?.nodes.find((n) => n.id === node.column) === undefined) continue;
      const { x, y } = this.pos(node.column), r = radius(node.column);
      const dim = near !== null && !near.has(node.column);
      const group = svg("g", { class: `rel-net-node r-${node.role}${dim ? " dim" : ""}`, "data-column": node.column });
      group.append(node.role === "number" ? svg("circle", { cx: x, cy: y, r }) : svg("rect", { x: x - r, y: y - r, width: 2 * r, height: 2 * r, rx: node.role === "code" ? 2 : 6 }));
      const label = svg("text", { x, y: y + r + 14, "text-anchor": "middle" });
      label.textContent = node.label.length > 26 ? `${node.label.slice(0, 25)}…` : node.label;
      group.append(label);
      g.append(group);
    }
    this.renderDetail();
  }

  private renderDetail(): void {
    const name = (c: number): string => this.nodes.find((n) => n.column === c)?.label ?? "";
    const p = this.picked, box = this.detail;
    if (p === null) {
      const top = this.shown[0];
      box.replaceChildren(
        el("h3", {}, [`${this.nodes.length} columns, ${this.links.length} links`]),
        el("p", { class: "rel-note" }, ["Click a line to read what it says, or a column to see everything it connects to."]),
        ...(top === undefined ? [] : [el("p", {}, [el("b", {}, ["Strongest: "]), top.text])]),
      );
      return;
    }
    if ("link" in p) {
      const kind = LINK_KINDS.find((k) => k.kind === p.link.kind)!.label;
      box.replaceChildren(
        el("span", { class: `rel-net-kind k-${p.link.kind}` }, [kind]),
        el("h3", {}, [`${name(p.link.a)} ${DIRECTED.has(p.link.kind) ? "→" : "↔"} ${name(p.link.b)}`]),
        el("p", {}, [p.link.text]),
      );
      return;
    }
    const node = this.nodes.find((n) => n.column === p.column);
    const mine = this.links.filter((l) => l.a === p.column || l.b === p.column);
    box.replaceChildren(
      el("span", { class: "rel-net-kind" }, [ROLE_LABEL[node?.role ?? "text"]]),
      el("h3", {}, [node?.label ?? ""]),
      el("ul", { class: "rel-net-mine" }, mine.map((l) => el("li", {}, [l.text]))),
    );
  }

  // ---- dragging: the dropped column stays where it is put; the rest settle around it
  private point(e: PointerEvent): { x: number; y: number } {
    const ctm = this.svgEl.getScreenCTM();
    if (ctm === null) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: Math.max(20, Math.min(W - 20, p.x)), y: Math.max(20, Math.min(H - 20, p.y)) };
  }

  private down(e: PointerEvent): void {
    const target = (e.target as Element).closest(".rel-net-node");
    if (target === null || this.layout === null) return;
    const column = Number(target.getAttribute("data-column"));
    this.drag = { column, pointer: e.pointerId };
    this.svgEl.setPointerCapture(e.pointerId);
    const node = this.layout.nodes.find((n) => n.id === column);
    if (node !== undefined) node.fixed = true;
    this.picked = { column };
    this.draw();
  }

  private move(e: PointerEvent): void {
    if (this.drag === null) {
      const target = (e.target as Element).closest(".rel-net-node");
      const column = target === null ? null : Number(target.getAttribute("data-column"));
      if (column !== this.hover) { this.hover = column; this.draw(); }
      return;
    }
    const node = this.layout?.nodes.find((n) => n.id === this.drag!.column);
    if (node === undefined || this.layout === null) return;
    const p = this.point(e);
    node.x = p.x; node.y = p.y; node.vx = 0; node.vy = 0;
    reheat(this.layout, 0.3);
    this.animate();
  }

  private up(e: PointerEvent): void {
    if (this.drag === null) return;
    if (this.svgEl.hasPointerCapture(e.pointerId)) this.svgEl.releasePointerCapture(e.pointerId);
    this.drag = null;
  }

  private animate(): void {
    if (this.raf !== 0) return;
    const random = seeded(Date.now());
    const tick = (): void => {
      this.raf = 0;
      if (this.layout === null) return;
      for (let i = 0; i < 3; i++) stepForceLayout(this.layout, FORCE, random);
      this.draw();
      if (this.layout.alpha > 0.01 || this.drag !== null) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
}
