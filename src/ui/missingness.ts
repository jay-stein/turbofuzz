import type { MissingnessMessage } from "../worker/protocol.js";
import { hexToRgb } from "./chart-utils.js";
import { el } from "./dom.js";

/** Matrix height grows with the number of row blocks, capped like a figure. */
const MATRIX_MIN_HEIGHT = 96;
const MATRIX_MAX_HEIGHT = 420;
const BUCKET_HEIGHT = 1.4;
/** Header band above the map: column name, then its share missing. */
const HEAD_HEIGHT = 34;
const SPARK_GAP = 8;
const MIN_SPARK_BARS = 26;
/**
 * Present data is a soft green, a gap a strong red: read at a glance as "fine" and "missing". The red is
 * also far darker (light theme) or brighter (dark theme) than the green, so the gaps still stand out
 * to someone who cannot tell red from green.
 */
const MISSING_LIGHT: readonly [number, number, number] = [220, 38, 38];
const MISSING_DARK: readonly [number, number, number] = [248, 113, 113];
const PRESENT_LIGHT: readonly [number, number, number] = [22, 163, 74];
const PRESENT_DARK: readonly [number, number, number] = [34, 197, 94];
const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

function mix(a: readonly number[], b: readonly number[], t: number): [number, number, number] {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as [number, number, number];
}

/** How strongly a block shows a gap: any missing cell is clearly visible, more is stronger. */
export function gapIntensity(ratio: number): number {
  return ratio <= 0 ? 0 : Math.min(1, 0.5 + 0.5 * Math.sqrt(ratio));
}

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== "function") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 2 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

export interface NullityProfile {
  /** Missing share per row block, 0–1. */
  ratios: Float64Array;
  /** Columns with at least one missing value per row block. */
  affected: Uint16Array;
  /** Block with the most missing values. */
  maxBucket: number;
  maxRatio: number;
  /** Block with the fewest missing values. */
  minBucket: number;
  minRatio: number;
}

/** Number of rows covered by one sparkline row block (mirrors the worker). */
export function blockRows(totalRows: number, buckets: number, bucket: number): number {
  const start = Math.floor((bucket * totalRows) / buckets);
  const end = Math.max(start + 1, Math.floor(((bucket + 1) * totalRows) / buckets));
  return end - start;
}

/** Row-wise nullity from the binned grid — the sparkline's shape. */
export function nullityProfile(
  cells: ArrayLike<number>,
  buckets: number,
  columns: number,
  totalRows: number,
): NullityProfile {
  const ratios = new Float64Array(buckets);
  const affected = new Uint16Array(buckets);
  let maxBucket = 0;
  let maxRatio = -1;
  let minBucket = 0;
  let minRatio = 2;
  for (let bucket = 0; bucket < buckets; bucket++) {
    let sum = 0;
    let count = 0;
    for (let column = 0; column < columns; column++) {
      const value = cells[bucket * columns + column] ?? 0;
      sum += value;
      if (value > 0) count++;
    }
    affected[bucket] = count;
    const cellsInBlock = blockRows(totalRows, buckets, bucket) * columns;
    const ratio = cellsInBlock === 0 ? 0 : Math.min(1, sum / cellsInBlock);
    ratios[bucket] = ratio;
    if (ratio > maxRatio) {
      maxRatio = ratio;
      maxBucket = bucket;
    }
    if (ratio < minRatio) {
      minRatio = ratio;
      minBucket = bucket;
    }
  }
  return { ratios, affected, maxBucket, minRatio: Math.max(0, minRatio), minBucket, maxRatio };
}

/**
 * Hover text for one row block of the sparkline, e.g.
 * "Rows 2,101–2,125 · 12 missing cells of 300 · 96.0% available". Every number
 * comes from the hovered rows: exact missing cells, the block's cell count and
 * its cell-level availability.
 */
export function bucketTooltip(
  cells: ArrayLike<number>,
  columns: number,
  buckets: number,
  totalRows: number,
  bucket: number,
): string {
  let missingCells = 0;
  for (let column = 0; column < columns; column++) {
    missingCells += cells[bucket * columns + column] ?? 0;
  }
  const start = Math.floor((bucket * totalRows) / buckets);
  const end = Math.max(start + 1, Math.floor(((bucket + 1) * totalRows) / buckets));
  const rows =
    start + 1 === end
      ? `Row ${(start + 1).toLocaleString()}`
      : `Rows ${(start + 1).toLocaleString()}–${end.toLocaleString()}`;
  const totalCells = (end - start) * columns;
  const available = totalCells === 0 ? 100 : (1 - missingCells / totalCells) * 100;
  const availableText = available >= 99.95 ? "100%" : `${available.toFixed(1)}%`;
  return `${rows} · ${missingCells.toLocaleString()} missing ${
    missingCells === 1 ? "cell" : "cells"
  } of ${totalCells.toLocaleString()} · ${availableText} available`;
}

/**
 * Hover text for one column of the map, e.g.
 * "“Car” · 3 missing cells of 2,000 (0.2%)". The column labels are drawn tiny
 * (they must fit hundreds of columns), so hovering the band or its label is
 * the reliable way to read the name.
 */
export function columnTooltip(
  cells: ArrayLike<number>,
  columns: number,
  buckets: number,
  totalRows: number,
  names: readonly (string | null | undefined)[],
  column: number,
): string {
  const name = names[column] ?? `Column ${column + 1}`;
  let missing = 0;
  for (let bucket = 0; bucket < buckets; bucket++) {
    missing += cells[bucket * columns + column] ?? 0;
  }
  if (missing === 0) return `“${name}” · complete — no missing cells`;
  const percent = totalRows === 0 ? 0 : (missing / totalRows) * 100;
  const percentText = percent >= 1 ? percent.toFixed(1) : percent.toFixed(2);
  return `“${name}” · ${missing.toLocaleString()} missing ${
    missing === 1 ? "cell" : "cells"
  } of ${totalRows.toLocaleString()} (${percentText}%)`;
}

/**
 * Missingno-style map: the whole table as a nullity matrix (blue where data
 * is present, darker where a run of rows has missing values) with a
 * completeness sparkline in the right gutter so the rows with the most and
 * least nullity stand out at a glance.
 */
export class MissingnessChart {
  private readonly root: HTMLElement;
  private readonly wrap: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly caption: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly tooltip: HTMLElement;
  private message: MissingnessMessage | null = null;
  private profile: NullityProfile | null = null;
  private geometry: { matrixW: number; matrixHeight: number; top: number } | null = null;
  private hoverBucket: number | null = null;
  private hoverColumn: number | null = null;
  private observer: ResizeObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private schemeQuery: MediaQueryList | null = null;
  private readonly onSchemeChange = (): void => this.schedule();
  private queued = false;
  private disposed = false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.classList.add("overview-section", "missingness-section");
    const head = el("div", { class: "overview-heading-row" });
    head.append(el("h2", { class: "overview-heading" }, ["Missing values"]));
    this.summary = el("div", { class: "missingness-summary" });
    const wrap = el("div", { class: "missingness-wrap" });
    this.wrap = wrap;
    this.canvas = el("canvas", {
      class: "missingness-canvas",
      role: "img",
      "aria-label": "Missing values map",
    }) as HTMLCanvasElement;
    this.tooltip = el("div", {
      class: "missingness-tooltip hidden",
      role: "tooltip",
    });
    this.canvas.addEventListener("pointermove", (event) =>
      this.onPointerMove(event as PointerEvent),
    );
    this.canvas.addEventListener("pointerleave", () => this.clearHover());
    wrap.append(this.canvas, this.tooltip);
    this.caption = el("div", { class: "missingness-caption" }, [""]);
    // The summary, map and caption share one card; the heading stays outside it like other sections.
    root.append(head, el("div", { class: "missingness-card" }, [this.summary, wrap, this.caption]));
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => this.schedule());
      this.observer.observe(wrap);
    }
    // The canvas reads its colours from the theme when it draws, so a theme switch redraws it.
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      this.themeObserver = new MutationObserver(() => this.schedule());
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.schemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
      this.schemeQuery.addEventListener?.("change", this.onSchemeChange);
    }
  }

  setData(message: MissingnessMessage): void {
    this.message = message;
    const profile = nullityProfile(
      message.cells,
      message.buckets,
      message.columns,
      message.totalRows,
    );
    this.profile = profile;
    this.hoverBucket = null;
    this.hoverColumn = null;
    this.tooltip.classList.add("hidden");
    const affected = this.affectedColumns(message);

    let totalMissing = 0;
    for (let bucket = 0; bucket < message.buckets; bucket++) {
      for (let column = 0; column < message.columns; column++) {
        totalMissing += message.cells[bucket * message.columns + column] ?? 0;
      }
    }
    const totalCells = message.columns * message.totalRows;
    const complete = totalCells === 0 ? 1 : 1 - totalMissing / totalCells;
    this.renderSummary(complete, totalMissing, affected);

    const parts = [
      `${message.columns.toLocaleString()} columns × ${message.totalRows.toLocaleString()} rows`,
    ];
    if (message.buckets < message.totalRows) {
      const perBlock = Math.max(1, Math.round(message.totalRows / message.buckets));
      parts.push(`≈ ${perBlock.toLocaleString()} rows per block`);
    }
    parts.push("green = data · red = missing");
    if (affected > 0) {
      parts.push(
        `${affected.toLocaleString()} ${affected === 1 ? "column" : "columns"} affected`,
      );
    }
    this.caption.textContent = parts.join(" · ");
    const worst =
      profile.maxRatio > 0
        ? `; worst run of rows is ${Math.round(profile.maxRatio * 100)}% missing`
        : "";
    this.canvas.setAttribute(
      "aria-label",
      `Missing values map of ${message.columns} columns and ${message.totalRows} rows` +
        (affected === 0
          ? "; no missing values"
          : affected === 1
            ? `; 1 column has missing values${worst}`
            : `; ${affected} columns have missing values${worst}`),
    );
    this.syncVisible();
    this.schedule();
  }

  /** One-line completeness; the map itself is shown whenever cells are missing. */
  private renderSummary(complete: number, totalMissing: number, affected: number): void {
    const message = this.message;
    if (message === null) return;
    const pct = complete >= 0.99995 ? "100%" : `${(complete * 100).toFixed(1)}%`;
    this.summary.textContent =
      affected === 0
        ? "100% complete · no missing cells"
        : `${pct} complete · ${totalMissing.toLocaleString()} missing ${
            totalMissing === 1 ? "cell" : "cells"
          } in ${affected.toLocaleString()} of ${message.columns.toLocaleString()} columns`;
  }

  /** The map is always expanded; hide it only when there is nothing to show. */
  private syncVisible(): void {
    const showMap = this.message !== null && this.message.totalRows > 0 && this.hasMissing();
    this.wrap.classList.toggle("hidden", !showMap);
    this.caption.classList.toggle("hidden", !showMap);
    if (!showMap) this.clearHover();
  }

  private hasMissing(): boolean {
    const affected = this.message === null ? 0 : this.affectedColumns(this.message);
    return affected > 0;
  }

  dispose(): void {
    this.disposed = true;
    this.observer?.disconnect();
    this.observer = null;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.schemeQuery?.removeEventListener?.("change", this.onSchemeChange);
    this.schemeQuery = null;
    this.root.remove();
  }

  private affectedColumns(message: MissingnessMessage): number {
    let affected = 0;
    for (let column = 0; column < message.columns; column++) {
      for (let bucket = 0; bucket < message.buckets; bucket++) {
        if (message.cells[bucket * message.columns + column] > 0) {
          affected++;
          break;
        }
      }
    }
    return affected;
  }

  private schedule(): void {
    if (this.queued || this.disposed) return;
    this.queued = true;
    const run = (): void => {
      this.queued = false;
      if (!this.disposed) this.render();
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(run);
    } else {
      window.setTimeout(run, 16);
    }
  }

  private render(): void {
    const message = this.message;
    if (message === null || message.columns === 0 || message.totalRows === 0) return;
    const wrap = this.canvas.parentElement;
    const wrapWidth = wrap?.clientWidth ?? 0;
    // Skip while the Overview is hidden (display:none) so off-screen draws
    // cannot affect anything else.
    if (wrap === null || wrapWidth <= 0) return;
    const width = Math.max(1, Math.round(wrapWidth));
    const gutter = Math.round(Math.min(96, Math.max(56, width * 0.12)));
    const matrixW = Math.max(40, width - gutter);
    const buckets = message.buckets;
    const matrixHeight = Math.min(
      MATRIX_MAX_HEIGHT,
      Math.max(MATRIX_MIN_HEIGHT, Math.round(buckets * BUCKET_HEIGHT)),
    );
    const showLabels = message.columns <= 32 && matrixW / message.columns >= 26;
    const top = showLabels ? HEAD_HEIGHT : 0;
    const height = top + matrixHeight;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    const ctx = this.canvas.getContext("2d");
    if (ctx === null) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.geometry = { matrixW, matrixHeight, top };

    const panel = hexToRgb(cssVar("--panel", "#ffffff"));
    const dim = hexToRgb(cssVar("--text-dim", "#62707f"));
    const dark = panel[0] + panel[1] + panel[2] < 384;
    // Present cells are a light green wash so the red gaps carry the picture.
    const data = mix(panel, dark ? PRESENT_DARK : PRESENT_LIGHT, dark ? 0.32 : 0.22);
    const gap = dark ? MISSING_DARK : MISSING_LIGHT;
    const cellW = matrixW / message.columns;

    if (showLabels) this.drawHeaders(ctx, message, cellW, dim);
    ctx.translate(0, top);
    const cellH = matrixHeight / buckets;

    for (let bucket = 0; bucket < buckets; bucket++) {
      const y = bucket * cellH;
      const rowsInBucket = Math.max(1, blockRows(message.totalRows, buckets, bucket));
      for (let column = 0; column < message.columns; column++) {
        const ratio = Math.min(
          1,
          (message.cells[bucket * message.columns + column] ?? 0) / rowsInBucket,
        );
        // Any gap leaves the green entirely: blending green into red would read as a muddy brown.
        const c = ratio > 0 ? mix(panel, gap, gapIntensity(ratio)) : data;
        ctx.fillStyle = `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
        ctx.fillRect(column * cellW, y, cellW + 0.5, cellH + 0.5);
      }
    }

    // Thin separators keep the column bands readable, like missingno's lines.
    if (cellW >= 6) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = cssVar("--panel", "#ffffff");
      for (let column = 1; column < message.columns; column++) {
        ctx.fillRect(column * cellW, 0, 1, matrixHeight);
      }
      ctx.globalAlpha = 1;
    }

    // Ring the hovered column so the tiny label and the tooltip correlate.
    if (this.hoverColumn !== null && this.hoverColumn < message.columns) {
      ctx.strokeStyle = cssVar("--accent", "#2563eb");
      ctx.lineWidth = 1;
      ctx.strokeRect(this.hoverColumn * cellW + 0.5, 0.5, cellW - 1, matrixHeight - 1);
    }

    this.drawSparkline(ctx, message, matrixW, gutter, matrixHeight);
    ctx.translate(0, -top);
  }

  /** Above each strip: the column's name, then its share of missing cells, in monospace. */
  private drawHeaders(
    ctx: CanvasRenderingContext2D,
    message: MissingnessMessage,
    cellW: number,
    dim: readonly number[],
  ): void {
    const ink = cssVar("--text", "#1c2430");
    const accent = cssVar("--accent", "#2563eb");
    ctx.textAlign = "center";
    message.columnNames.forEach((name, column) => {
      let missing = 0;
      for (let bucket = 0; bucket < message.buckets; bucket++) missing += message.cells[bucket * message.columns + column] ?? 0;
      const share = message.totalRows === 0 ? 0 : missing / message.totalRows;
      const hot = column === this.hoverColumn;
      const x = (column + 0.5) * cellW;
      ctx.font = `600 11px ${MONO}`;
      ctx.fillStyle = hot ? accent : ink;
      ctx.fillText(fit(ctx, name, Math.max(8, cellW - 6)), x, 13);
      ctx.font = `400 11px ${MONO}`;
      ctx.fillStyle = share > 0 ? cssVar("--danger", "#b42318") : `rgb(${dim[0]}, ${dim[1]}, ${dim[2]})`;
      const text = share === 0 ? "0%" : share < 0.001 ? "<0.1%" : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
      ctx.fillText(text, x, 28);
    });
    ctx.textAlign = "left";
  }

  /**
   * Sparkline: the per-block nullity profile drawn as a line chart in the
   * right gutter, with one filled accent marker on the worst run of rows and
   * a ringed marker wherever the pointer is. No axis text — the tooltip,
   * caption and aria label carry the numbers.
   */
  private drawSparkline(
    ctx: CanvasRenderingContext2D,
    message: MissingnessMessage,
    matrixW: number,
    gutter: number,
    matrixHeight: number,
  ): void {
    const profile =
      this.profile ??
      nullityProfile(message.cells, message.buckets, message.columns, message.totalRows);
    if (profile.maxRatio <= 0) return;
    const barsX = matrixW + SPARK_GAP;
    const barsW = Math.max(MIN_SPARK_BARS, gutter - SPARK_GAP * 2);
    const cellH = matrixHeight / message.buckets;
    const span = profile.maxRatio - profile.minRatio;
    const xOf = (ratio: number): number =>
      barsX + barsW * (span > 0 ? (ratio - profile.minRatio) / span : 0);
    const yOf = (bucket: number): number => bucket * cellH + cellH / 2;

    ctx.beginPath();
    for (let bucket = 0; bucket < message.buckets; bucket++) {
      const x = xOf(profile.ratios[bucket]);
      const y = yOf(bucket);
      if (bucket === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = cssVar("--text-dim", "#62707f");
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.2;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.globalAlpha = 1;

    // One filled marker: the row block with the most missing values.
    ctx.fillStyle = cssVar("--accent", "#2563eb");
    ctx.beginPath();
    ctx.arc(xOf(profile.maxRatio), yOf(profile.maxBucket), Math.max(2.6, cellH * 0.9), 0, Math.PI * 2);
    ctx.fill();

    // Hover marker: a ringed dot at the block under the pointer.
    if (this.hoverBucket !== null && this.hoverBucket < message.buckets) {
      ctx.beginPath();
      ctx.arc(
        xOf(profile.ratios[this.hoverBucket]),
        yOf(this.hoverBucket),
        Math.max(3.2, cellH * 1.2),
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = cssVar("--accent", "#2563eb");
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = cssVar("--panel", "#ffffff");
      ctx.stroke();
    }
  }

  /** Column hover (band or label) and row-block hover (gutter) share the tooltip. */
  private onPointerMove(event: PointerEvent): void {
    const message = this.message;
    const geometry = this.geometry;
    if (message === null || geometry === null || message.columns === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const yRaw = event.clientY - rect.top;
    const y = yRaw - geometry.top;
    // Matrix or label strip: name the column — the labels are tiny (they have
    // to fit hundreds of columns), so hover is the readable path.
    const inLabels = yRaw >= 0 && yRaw < geometry.top;
    if (x < geometry.matrixW && (inLabels || (y >= 0 && y <= geometry.matrixHeight))) {
      const cellW = geometry.matrixW / message.columns;
      const column = Math.max(0, Math.min(message.columns - 1, Math.floor(x / cellW)));
      this.tooltip.textContent = columnTooltip(
        message.cells,
        message.columns,
        message.buckets,
        message.totalRows,
        message.columnNames,
        column,
      );
      this.tooltip.classList.remove("hidden");
      this.positionTooltip(event);
      let needsDraw = false;
      if (this.hoverBucket !== null) {
        this.hoverBucket = null;
        needsDraw = true;
      }
      if (this.hoverColumn !== column) {
        this.hoverColumn = column;
        needsDraw = true;
      }
      if (needsDraw) this.schedule();
      return;
    }
    if (
      x < geometry.matrixW ||
      y < 0 ||
      y > geometry.matrixHeight ||
      message.buckets === 0
    ) {
      this.clearHover();
      return;
    }
    const bucket = Math.max(
      0,
      Math.min(message.buckets - 1, Math.floor((y / geometry.matrixHeight) * message.buckets)),
    );
    this.tooltip.textContent = bucketTooltip(
      message.cells,
      message.columns,
      message.buckets,
      message.totalRows,
      bucket,
    );
    this.tooltip.classList.remove("hidden");
    this.positionTooltip(event);
    let needsDraw = false;
    if (this.hoverColumn !== null) {
      this.hoverColumn = null;
      needsDraw = true;
    }
    if (this.hoverBucket !== bucket) {
      this.hoverBucket = bucket;
      needsDraw = true;
    }
    if (needsDraw) this.schedule();
  }

  private clearHover(): void {
    if (
      this.hoverColumn === null &&
      this.hoverBucket === null &&
      this.tooltip.classList.contains("hidden")
    ) {
      return;
    }
    this.hoverBucket = null;
    this.hoverColumn = null;
    this.tooltip.classList.add("hidden");
    this.schedule();
  }

  private positionTooltip(event: PointerEvent): void {
    const wrap = this.canvas.parentElement;
    if (wrap === null) return;
    const rect = wrap.getBoundingClientRect();
    const width = this.tooltip.offsetWidth;
    const left = Math.min(
      Math.max(4, event.clientX - rect.left + 12),
      Math.max(4, wrap.clientWidth - width - 4),
    );
    const top = Math.max(4, event.clientY - rect.top + 14);
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }
}
