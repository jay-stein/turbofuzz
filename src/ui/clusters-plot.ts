/**
 * The Clusters page's map: the plotted sample on the first two principal components, coloured by
 * cluster, with numbered centres, optional column arrows, hover details and a pinned row. Scroll
 * zooms about the pointer, drag pans, double-click resets. `paint` draws at any size so the PNG and
 * web-page exports are the same picture.
 */
import { el } from "./dom.js";
import type { ClusterAnalysisMessage } from "../worker/protocol.js";

export const CLUSTER_SWATCHES = 8;

/** A cluster's colour token: eight hues that repeat, and grey for noise. */
export function clusterColorVar(cluster: number): string {
  return cluster < 0 ? "--clu-noise" : `--clu-c${(cluster % CLUSTER_SWATCHES) + 1}`;
}

export function clusterColor(cluster: number): string {
  return readVar(clusterColorVar(cluster), cluster < 0 ? "#9aa4b1" : "#2563eb");
}

function readVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

/** A value in a short, readable form: 12,400 · 3.42 · 0.071. */
export function shortValue(value: number): string {
  if (!Number.isFinite(value)) return "–";
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 3;
  return value.toLocaleString(undefined, { maximumFractionDigits: digits });
}

export interface PlotView {
  result: ClusterAnalysisMessage;
  names: readonly string[];
  /** Names of the profile columns, the grouped ones first. */
  columnNames: readonly string[];
  focus: number | null;
  arrows: boolean;
}

export interface PlotHit {
  x: number;
  y: number;
  /** Position in the plotted sample. */
  index: number;
}

interface Frame {
  width: number;
  height: number;
  mx: number;
  my: number;
  scale: number;
}

export class ClustersPlot {
  readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly tip: HTMLElement;
  private readonly pin: HTMLElement;
  private view: PlotView | null = null;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private hover = -1;
  private pinned = -1;
  private frame: Frame | null = null;
  private raf = 0;
  private drag: { x: number; y: number; panX: number; panY: number; moved: boolean } | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(private readonly hooks: { onPin: (index: number | null) => void; pinCard: (index: number) => HTMLElement; tipLines: (index: number) => { title: string; sub: string; lines: [string, string][] } }) {
    this.canvas = el("canvas", { class: "clu-canvas", role: "img", "aria-label": "Rows on the first two principal components, coloured by cluster" }) as HTMLCanvasElement;
    this.tip = el("div", { class: "clu-tip hidden", role: "status" });
    this.pin = el("div", { class: "clu-pin hidden" });
    this.element = el("div", { class: "clu-plot" }, [this.canvas, this.tip, this.pin]);
    this.element.addEventListener("pointerdown", (event) => this.onDown(event));
    this.element.addEventListener("pointermove", (event) => this.onMove(event));
    this.element.addEventListener("pointerup", (event) => this.onUp(event));
    this.element.addEventListener("pointerleave", () => {
      this.hover = -1;
      this.tip.classList.add("hidden");
      this.request();
    });
    this.element.addEventListener("wheel", (event) => this.onWheel(event), { passive: false });
    this.element.addEventListener("dblclick", () => this.resetView());
    if (typeof ResizeObserver === "function") {
      this.resizeObserver = new ResizeObserver(() => this.request());
      this.resizeObserver.observe(this.element);
    }
    // Colours are read from the theme as the map draws, so a theme change redraws it.
    if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => this.request());
    if (typeof MutationObserver === "function") new MutationObserver(() => this.request()).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  set(view: PlotView, keepPin = false): void {
    const changed = this.view?.result !== view.result;
    this.view = view;
    if (changed && !keepPin) this.setPinned(-1);
    else if (this.pinned >= 0) this.renderPin();
    this.request();
  }

  resetView(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.request();
  }

  setPinned(index: number): void {
    this.pinned = index;
    this.renderPin();
    this.request();
  }

  request(): void {
    if (this.raf !== 0 || typeof requestAnimationFrame !== "function") return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  private draw(): void {
    const rect = this.element.getBoundingClientRect();
    const width = Math.max(200, Math.round(rect.width));
    const height = Math.max(200, Math.round(rect.height));
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    const ctx = this.canvas.getContext("2d");
    if (ctx === null || this.view === null) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.frame = this.paint(ctx, width, height, { zoom: this.zoom, panX: this.panX, panY: this.panY, hover: this.hover, pinned: this.pinned });
  }

  /** Draws the map; returns the frame used, so points can be found again. */
  paint(ctx: CanvasRenderingContext2D, width: number, height: number, at: { zoom: number; panX: number; panY: number; hover: number; pinned: number }, background?: string): Frame | null {
    const view = this.view;
    if (view === null) return null;
    const { result } = view;
    ctx.clearRect(0, 0, width, height);
    if (background !== undefined) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    const n = result.visualX.length;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, result.visualX[i]);
      x1 = Math.max(x1, result.visualX[i]);
      y0 = Math.min(y0, result.visualY[i]);
      y1 = Math.max(y1, result.visualY[i]);
    }
    if (!(x1 > x0)) [x0, x1] = [x0 - 1, x0 + 1];
    if (!(y1 > y0)) [y0, y1] = [y0 - 1, y0 + 1];
    // One scale for both axes: distances on screen are distances between rows.
    const frame: Frame = { width, height, mx: (x0 + x1) / 2, my: (y0 + y1) / 2, scale: Math.min((width - 64) / (x1 - x0), (height - 56) / (y1 - y0)) * at.zoom };
    const sx = (x: number): number => width / 2 + (x - frame.mx) * frame.scale + at.panX;
    const sy = (y: number): number => height / 2 - (y - frame.my) * frame.scale + at.panY;
    const text = readVar("--text", "#1c2430");
    const dim = readVar("--text-dim", "#556170");
    const border = readVar("--border", "#d8dde3");
    const panel = readVar("--panel", "#ffffff");

    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(sx(0), 0);
    ctx.lineTo(sx(0), height);
    ctx.moveTo(0, sy(0));
    ctx.lineTo(width, sy(0));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = dim;
    ctx.font = "500 11px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(`PC1 · ${Math.round(result.pcaShare[0] * 100)}% of variation →`, width - 12, height - 10);
    ctx.save();
    ctx.translate(16, 12);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`PC2 · ${Math.round(result.pcaShare[1] * 100)}% of variation →`, 0, 0);
    ctx.restore();

    const radius = Math.min(4, 1.7 + at.zoom * 0.45);
    const groups = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const c = result.visualLabels[i];
      const list = groups.get(c);
      if (list === undefined) groups.set(c, [i]);
      else list.push(i);
    }
    const order = [...groups.keys()].sort((a, b) => a - b);
    for (const c of order) {
      const dimmed = view.focus !== null && view.focus !== c;
      ctx.globalAlpha = dimmed ? 0.07 : c < 0 ? 0.5 : 0.72;
      ctx.fillStyle = clusterColor(c);
      ctx.beginPath();
      for (const i of groups.get(c) ?? []) {
        const x = sx(result.visualX[i]);
        const y = sy(result.visualY[i]);
        if (x < -5 || y < -5 || x > width + 5 || y > height + 5) continue;
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (view.arrows && result.loadings[0].length > 0) {
      const extent = (Math.min(x1 - x0, y1 - y0) * 0.42);
      let longest = 0;
      result.columns.forEach((_, j) => (longest = Math.max(longest, Math.hypot(result.loadings[0][j], result.loadings[1][j] ?? 0))));
      ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
      result.columns.forEach((_, j) => {
        const ex = (result.loadings[0][j] / (longest || 1)) * extent;
        const ey = ((result.loadings[1][j] ?? 0) / (longest || 1)) * extent;
        const ax = sx(0);
        const ay = sy(0);
        const bx = sx(ex);
        const by = sy(ey);
        const angle = Math.atan2(by - ay, bx - ax);
        ctx.strokeStyle = text;
        ctx.fillStyle = text;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - 7 * Math.cos(angle - 0.4), by - 7 * Math.sin(angle - 0.4));
        ctx.lineTo(bx - 7 * Math.cos(angle + 0.4), by - 7 * Math.sin(angle + 0.4));
        ctx.closePath();
        ctx.fill();
        const label = view.columnNames[j] ?? "";
        ctx.textAlign = Math.cos(angle) >= 0 ? "left" : "right";
        const lx = bx + Math.cos(angle) * 6;
        const ly = by + Math.sin(angle) * 6 + 4;
        ctx.lineWidth = 3;
        ctx.strokeStyle = panel;
        ctx.strokeText(label, lx, ly);
        ctx.fillText(label, lx, ly);
      });
    }

    for (const c of order) {
      if (c < 0) continue;
      const list = groups.get(c) ?? [];
      if (list.length === 0) continue;
      let ax = 0;
      let ay = 0;
      for (const i of list) {
        ax += result.visualX[i];
        ay += result.visualY[i];
      }
      const x = sx(ax / list.length);
      const y = sy(ay / list.length);
      ctx.globalAlpha = view.focus !== null && view.focus !== c ? 0.25 : 1;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fillStyle = panel;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = clusterColor(c);
      ctx.stroke();
      ctx.fillStyle = text;
      ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = "center";
      ctx.fillText(String(c + 1), x, y + 4);
    }
    ctx.globalAlpha = 1;
    for (const [index, line] of [
      [at.hover, 2],
      [at.pinned, 2.5],
    ] as const) {
      if (index < 0 || index >= n) continue;
      ctx.beginPath();
      ctx.arc(sx(result.visualX[index]), sy(result.visualY[index]), radius + 4, 0, Math.PI * 2);
      ctx.lineWidth = line;
      ctx.strokeStyle = text;
      ctx.stroke();
    }
    return frame;
  }

  /** Where each plotted point is drawn at an export size (for the web page's hover). */
  pointsAt(width: number, height: number): PlotHit[] {
    const ctx = document.createElement("canvas").getContext("2d");
    if (ctx === null || this.view === null) return [];
    const frame = this.paint(ctx, width, height, { zoom: 1, panX: 0, panY: 0, hover: -1, pinned: -1 });
    if (frame === null) return [];
    const { result } = this.view;
    const out: PlotHit[] = [];
    for (let i = 0; i < result.visualX.length; i++) {
      if (this.view.focus !== null && result.visualLabels[i] !== this.view.focus) continue;
      out.push({ index: i, x: width / 2 + (result.visualX[i] - frame.mx) * frame.scale, y: height / 2 - (result.visualY[i] - frame.my) * frame.scale });
    }
    return out;
  }

  private nearest(mx: number, my: number): number {
    const view = this.view;
    const frame = this.frame;
    if (view === null || frame === null) return -1;
    const { result } = view;
    let best = -1;
    let bestDistance = 100;
    for (let i = 0; i < result.visualX.length; i++) {
      if (view.focus !== null && result.visualLabels[i] !== view.focus) continue;
      const dx = frame.width / 2 + (result.visualX[i] - frame.mx) * frame.scale + this.panX - mx;
      const dy = frame.height / 2 - (result.visualY[i] - frame.my) * frame.scale + this.panY - my;
      const d = dx * dx + dy * dy;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }
    return best;
  }

  private local(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private onDown(event: PointerEvent): void {
    if ((event.target as HTMLElement).closest(".clu-pin") !== null) return;
    this.drag = { x: event.clientX, y: event.clientY, panX: this.panX, panY: this.panY, moved: false };
    this.element.setPointerCapture?.(event.pointerId);
  }

  private onMove(event: PointerEvent): void {
    if (this.drag !== null) {
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        this.drag.moved = true;
        this.element.classList.add("grab");
      }
      if (this.drag.moved) {
        this.panX = this.drag.panX + dx;
        this.panY = this.drag.panY + dy;
        this.tip.classList.add("hidden");
        this.request();
        return;
      }
    }
    if ((event.target as HTMLElement).closest(".clu-pin") !== null) return;
    const { x, y } = this.local(event);
    const index = this.nearest(x, y);
    if (index !== this.hover) {
      this.hover = index;
      this.request();
    }
    this.showTip(index, x, y);
  }

  private onUp(event: PointerEvent): void {
    this.element.classList.remove("grab");
    const drag = this.drag;
    this.drag = null;
    if (drag === null || drag.moved || (event.target as HTMLElement).closest(".clu-pin") !== null) return;
    const { x, y } = this.local(event);
    const index = this.nearest(x, y);
    this.setPinned(index);
    this.hooks.onPin(index < 0 ? null : index);
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    const { x, y } = this.local(event);
    const next = Math.min(40, Math.max(0.5, this.zoom * Math.exp(-event.deltaY * 0.0015)));
    const factor = next / this.zoom;
    const rect = this.element.getBoundingClientRect();
    this.panX = x - rect.width / 2 - (x - rect.width / 2 - this.panX) * factor;
    this.panY = y - rect.height / 2 - (y - rect.height / 2 - this.panY) * factor;
    this.zoom = next;
    this.tip.classList.add("hidden");
    this.request();
  }

  private showTip(index: number, x: number, y: number): void {
    if (index < 0) {
      this.tip.classList.add("hidden");
      return;
    }
    const content = this.hooks.tipLines(index);
    this.tip.replaceChildren(
      el("div", { class: "clu-tip-title" }, [content.title]),
      el("div", { class: "clu-tip-sub" }, [content.sub]),
      el("div", { class: "clu-kv" }, content.lines.flatMap(([k, v]) => [el("span", {}, [k]), el("span", {}, [v])])),
      el("div", { class: "clu-tip-hint" }, ["Click to pin"]),
    );
    this.tip.classList.remove("hidden");
    const rect = this.element.getBoundingClientRect();
    const w = this.tip.offsetWidth;
    const h = this.tip.offsetHeight;
    let left = x + 14;
    let top = y + 14;
    if (left + w > rect.width - 6) left = x - w - 14;
    if (top + h > rect.height - 6) top = y - h - 14;
    this.tip.style.left = `${Math.max(6, left)}px`;
    this.tip.style.top = `${Math.max(6, top)}px`;
  }

  private renderPin(): void {
    if (this.pinned < 0 || this.view === null) {
      this.pin.classList.add("hidden");
      this.pin.replaceChildren();
      return;
    }
    this.tip.classList.add("hidden");
    const close = el("button", { type: "button", class: "icon-btn clu-pin-close", "aria-label": "Unpin" }, ["×"]);
    close.addEventListener("click", () => {
      this.setPinned(-1);
      this.hooks.onPin(null);
    });
    this.pin.replaceChildren(close, this.hooks.pinCard(this.pinned));
    this.pin.classList.remove("hidden");
  }
}
