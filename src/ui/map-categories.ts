/**
 * A map's dots by a text column: a colour for each of its most common values (the rest one grey "Other"), a
 * shape for each value of a second column (or the same one), a split dot for a place whose rows hold several
 * values, and the key that names them. On screen the key sits above the map: a value's name shows or hides
 * it and its swatch picks its colour. An export draws the same key on the picture.
 */
import { MAP_COLOR_TOP, NO_CODE, type SeriesPoints } from "../data/chart-series.js";
import type { ChartCard } from "./chart-card.js";
import type { Frame } from "./chart-card-types.js";
import { markColor, openSeriesColours } from "./chart-mark-colors.js";
import { darkerColor } from "./chart-utils.js";
import { el } from "./dom.js";

/** Shapes told apart at a glance, in the order values get them. The last stands for Other when a column has more values. */
export const MAP_SHAPES = ["circle", "square", "triangle", "diamond", "triangle-down", "star", "plus", "cross"] as const;
export type MapShape = (typeof MAP_SHAPES)[number];

/** The grey "Other" is drawn in: the values past the most common ones. */
export const OTHER_GREY = "#9aa1ab";

/** A row with no value in the colour column. */
export const NO_VALUE_GREY = "#c5cad1";

function polygon(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], x: number, y: number): void {
  points.forEach(([px, py], index) => (index === 0 ? ctx.moveTo(x + px, y + py) : ctx.lineTo(x + px, y + py)));
  ctx.closePath();
}

/** A plus with arms `arm` long and `half` half-wide, turned by `turn` radians. */
function plusPoints(r: number, turn: number): [number, number][] {
  const arm = r * 1.25, half = r * 0.42;
  const base: [number, number][] = [[-half, -arm], [half, -arm], [half, -half], [arm, -half], [arm, half], [half, half], [half, arm], [-half, arm], [-half, half], [-arm, half], [-arm, -half], [-half, -half]];
  const cos = Math.cos(turn), sin = Math.sin(turn);
  return base.map(([px, py]) => [px * cos - py * sin, px * sin + py * cos]);
}

/** Adds one marker's outline to the current path, about the same area whatever the shape. */
export function addMapShapePath(ctx: CanvasRenderingContext2D, shape: MapShape, x: number, y: number, r: number): void {
  switch (shape) {
    case "square":
      ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
      return;
    case "triangle":
      polygon(ctx, [[0, -r * 1.3], [r * 1.2, r * 0.9], [-r * 1.2, r * 0.9]], x, y);
      return;
    case "triangle-down":
      polygon(ctx, [[0, r * 1.3], [r * 1.2, -r * 0.9], [-r * 1.2, -r * 0.9]], x, y);
      return;
    case "diamond":
      polygon(ctx, [[0, -r * 1.3], [r * 1.3, 0], [0, r * 1.3], [-r * 1.3, 0]], x, y);
      return;
    case "star": {
      const points: [number, number][] = [];
      for (let k = 0; k < 10; k++) {
        const reach = k % 2 === 0 ? r * 1.45 : r * 0.62;
        const angle = -Math.PI / 2 + (k * Math.PI) / 5;
        points.push([Math.cos(angle) * reach, Math.sin(angle) * reach]);
      }
      polygon(ctx, points, x, y);
      return;
    }
    case "plus":
      polygon(ctx, plusPoints(r, 0), x, y);
      return;
    case "cross":
      polygon(ctx, plusPoints(r, Math.PI / 4), x, y);
      return;
    default:
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

/** The same shapes as SVG, for the key's swatches (a 16×16 box). */
export function shapeSvg(shape: MapShape, fill: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "-8 -8 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("map-key-glyph");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", shapePathData(shape));
  path.setAttribute("fill", fill);
  path.setAttribute("stroke", darkerColor(fill, 0.35));
  path.setAttribute("stroke-width", "1");
  svg.append(path);
  return svg;
}

/** A shape's SVG path, radius 5 about the origin (for a -8 -8 16 16 box). */
export function shapePathData(shape: MapShape): string {
  const r = 5;
  const pts = (list: readonly (readonly [number, number])[]): string => `M${list.map(([px, py]) => `${px.toFixed(2)} ${py.toFixed(2)}`).join("L")}Z`;
  const star = Array.from({ length: 10 }, (_, k) => {
    const reach = k % 2 === 0 ? r * 1.45 : r * 0.62;
    const angle = -Math.PI / 2 + (k * Math.PI) / 5;
    return [Math.cos(angle) * reach, Math.sin(angle) * reach] as const;
  });
  const d: Record<MapShape, string> = {
    circle: `M${r} 0A${r} ${r} 0 1 1 ${-r} 0A${r} ${r} 0 1 1 ${r} 0Z`,
    square: pts([[-r * 0.9, -r * 0.9], [r * 0.9, -r * 0.9], [r * 0.9, r * 0.9], [-r * 0.9, r * 0.9]]),
    triangle: pts([[0, -r * 1.3], [r * 1.2, r * 0.9], [-r * 1.2, r * 0.9]]),
    "triangle-down": pts([[0, r * 1.3], [r * 1.2, -r * 0.9], [-r * 1.2, -r * 0.9]]),
    diamond: pts([[0, -r * 1.3], [r * 1.3, 0], [0, r * 1.3], [-r * 1.3, 0]]),
    star: pts(star),
    plus: pts(plusPoints(r, 0)),
    cross: pts(plusPoints(r, Math.PI / 4)),
  };
  return d[shape];
}

/** Columns a map colours or shapes value by value (the worker's rule too): everything else is a number to shade. */
export function isTextType(type: string): boolean {
  return type === "category" || type === "boolean" || type === "string";
}

/**
 * The Shape choice for a map: one shape for every dot, or "by a column" for each text column. Kept in the one
 * dropdown, so "every dot a star" and "a shape per bird" are picked in the same place.
 */
export function syncShapeChoices(card: ChartCard): void {
  const select = card.dotShapeSelect;
  const map = card.config.kind === "map";
  select.querySelector("optgroup")?.remove();
  const shapeColumn = card.config.shapeColumn ?? -1;
  if (map) {
    const group = el("optgroup", { label: "A shape for each value of" }) as HTMLOptGroupElement;
    card.columns.forEach((meta, index) => {
      if (isTextType(meta.type)) group.append(el("option", { value: `column:${index}` }, [meta.name]));
    });
    if (group.children.length > 0) select.append(group);
  }
  select.value = map && shapeColumn >= 0 && shapeColumn < card.columns.length ? `column:${shapeColumn}` : (card.config.markerShape ?? "circle");
  select.title = map ? "One shape for every dot, or a shape for each value of a text column (up to 8; the rest share one)" : "The shape of each dot";
}

/** A Shape choice: a column refetches the dots with their shape values; a plain shape is drawing only. */
export function applyShapeChoice(card: ChartCard, value: string): void {
  if (value.startsWith("column:")) {
    card.config.shapeColumn = Number(value.slice("column:".length));
    card.hiddenShapes.clear();
    card.generation++;
    card.refreshSeries();
    card.refreshAnimation();
    return;
  }
  const hadColumn = (card.config.shapeColumn ?? -1) >= 0;
  card.config.markerShape = value as NonNullable<ChartCard["config"]["markerShape"]>;
  card.config.shapeColumn = -1;
  card.hiddenShapes.clear();
  if (hadColumn) {
    card.generation++;
    card.refreshSeries();
    card.refreshAnimation();
  }
  card.render();
}

/** A map or a scatter colours its values (a text column: top values and Other) rather than shading a number. */
export function categoricalColour(card: ChartCard, result: SeriesPoints): boolean {
  return (card.config.kind === "map" || card.config.kind === "scatter") && result.colorCodes !== null && card.seriesLabels !== null;
}

/** "Other" is the folded rest only when the column had more values than get colours. */
function isOther(labels: readonly string[], index: number, top: number): boolean {
  return labels.length > top && index === labels.length - 1;
}

/** One colour per value, in key order; a colour the person chose for a value wins. */
export function categoryColours(card: ChartCard, labels: readonly string[]): string[] {
  const palette = card.paletteColors(MAP_COLOR_TOP);
  return labels.map((label, index) => markColor(card, isOther(labels, index, MAP_COLOR_TOP) ? OTHER_GREY : (palette[index % palette.length] ?? card.primaryColor()), null, label));
}

/** Each point's shape: by the shape column's value, else the one shape chosen for every dot. */
export function shapeOf(card: ChartCard, result: SeriesPoints): (index: number) => MapShape {
  const fixed = (card.config.markerShape ?? "circle") as MapShape;
  const codes = result.shapeCodes;
  if (codes == null || card.shapeLabels === null) return () => fixed;
  return (index) => {
    const code = codes[index] ?? NO_CODE;
    return code === NO_CODE ? fixed : (MAP_SHAPES[code % MAP_SHAPES.length] ?? fixed);
  };
}

/** Whether a point is drawn: values switched off in the key are not. Null when nothing is switched off. */
export function visibleOf(card: ChartCard, result: SeriesPoints): ((index: number) => boolean) | null {
  const colours = categoricalColour(card, result) && card.hiddenSplit.size > 0 ? card.seriesLabels : null;
  const shapes = result.shapeCodes != null && card.hiddenShapes.size > 0 ? card.shapeLabels : null;
  if (colours === null && shapes === null) return null;
  const mix = result.colorMix ?? null;
  return (index) => {
    if (shapes !== null) {
      const code = result.shapeCodes![index]!;
      if (code !== NO_CODE && card.hiddenShapes.has(shapes[code] ?? "")) return false;
    }
    if (colours === null) return true;
    if (mix !== null) {
      // A place stays while any of its values is shown.
      for (let k = mix.offsets[index]!; k < mix.offsets[index + 1]!; k++) if (!card.hiddenSplit.has(colours[mix.codes[k]!] ?? "")) return true;
      return mix.offsets[index + 1] === mix.offsets[index];
    }
    const code = result.colorCodes![index]!;
    return code === NO_CODE || !card.hiddenSplit.has(colours[code] ?? "");
  };
}

/** A place whose rows hold more than one shown value: drawn split. */
export function isMixed(card: ChartCard, result: SeriesPoints, index: number): boolean {
  const mix = result.colorMix;
  if (mix == null || card.seriesLabels === null) return false;
  let shown = 0;
  for (let k = mix.offsets[index]!; k < mix.offsets[index + 1]!; k++) if (!card.hiddenSplit.has(card.seriesLabels[mix.codes[k]!] ?? "") && ++shown > 1) return true;
  return false;
}

/** A place drawn as slices of its values' colours, each as wide as its share of the rows, inside the place's shape. */
export function drawSplitDot(card: ChartCard, ctx: CanvasRenderingContext2D, result: SeriesPoints, index: number, shape: MapShape, x: number, y: number, r: number, colours: readonly string[], alpha: number): void {
  const mix = result.colorMix!;
  const labels = card.seriesLabels ?? [];
  const slices: [string, number][] = [];
  let total = 0;
  for (let k = mix.offsets[index]!; k < mix.offsets[index + 1]!; k++) {
    const code = mix.codes[k]!;
    if (card.hiddenSplit.has(labels[code] ?? "")) continue;
    slices.push([colours[code] ?? card.primaryColor(), mix.counts[k]!]);
    total += mix.counts[k]!;
  }
  ctx.save();
  ctx.beginPath();
  addMapShapePath(ctx, shape, x, y, r);
  ctx.clip();
  let angle = -Math.PI / 2;
  const reach = r * 1.6;
  ctx.globalAlpha = alpha;
  for (const [colour, count] of slices) {
    const sweep = (count / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, reach, angle, angle + sweep);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    angle += sweep;
  }
  ctx.restore();
  ctx.beginPath();
  addMapShapePath(ctx, shape, x, y, r);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = darkerColor(slices[0]?.[0] ?? card.primaryColor(), 0.45);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** "rob 4 · tom 1": the values at a place, most common first. */
export function mixLine(card: ChartCard, result: SeriesPoints, index: number): string | null {
  const mix = result.colorMix;
  if (mix == null || card.seriesLabels === null) return null;
  const parts: string[] = [];
  const from = mix.offsets[index]!, to = mix.offsets[index + 1]!;
  for (let k = from; k < Math.min(to, from + 4); k++) parts.push(`${card.seriesLabels[mix.codes[k]!] ?? ""} ${mix.counts[k]!.toLocaleString()}`);
  if (to - from > 4) parts.push(`+${to - from - 4} more`);
  return parts.length === 0 ? null : parts.join(" · ");
}

interface KeyEntry {
  label: string;
  colour: string | null;
  shape: MapShape;
  rows: number;
  hidden: boolean;
  toggle: () => void;
  pick: (() => void) | null;
}

interface KeyGroup {
  title: string;
  entries: KeyEntry[];
}

/** Rows behind each value among what is drawn: from each place's tally, or one per point. */
function tally(codes: Uint16Array | null | undefined, size: number, result: SeriesPoints, mix: SeriesPoints["colorMix"]): number[] {
  const counts = new Array<number>(size).fill(0);
  if (mix != null) {
    for (let k = 0; k < mix.codes.length; k++) counts[mix.codes[k]!]! += mix.counts[k]!;
    return counts;
  }
  if (codes == null) return counts;
  for (let i = 0; i < result.shown; i++) {
    const code = codes[i]!;
    if (code !== NO_CODE && code < size) counts[code]! += result.counts?.[i] ?? 1;
  }
  return counts;
}

/** What the key lists: the colour values, the shape values, or both in one list when the same column does both. */
export function mapKeyGroups(card: ChartCard, result: SeriesPoints): KeyGroup[] {
  const groups: KeyGroup[] = [];
  const colourLabels = categoricalColour(card, result) ? (card.seriesLabels ?? []) : null;
  const shapeLabels = result.shapeCodes != null ? card.shapeLabels : null;
  const colourName = card.meta(card.config.colorColumn)?.name ?? "";
  const shapeName = card.meta(card.config.shapeColumn ?? -1)?.name ?? "";
  const fixed = (card.config.markerShape ?? "circle") as MapShape;
  const redraw = (): void => card.render();
  if (colourLabels !== null) {
    const colours = categoryColours(card, colourLabels);
    const rows = tally(result.colorCodes, colourLabels.length, result, result.colorMix);
    // The same column as colour and shape: one list, each value its colour and its shape.
    const same = shapeLabels !== null && card.config.shapeColumn === card.config.colorColumn;
    groups.push({
      title: same ? `${colourName} (colour and shape)` : colourName,
      entries: colourLabels.map((label, index) => ({
        label,
        colour: colours[index] ?? null,
        // A value past the shapes there are has Other's shape (the last).
        shape: same ? (MAP_SHAPES[shapeLabels.includes(label) ? shapeLabels.indexOf(label) : shapeLabels.length - 1] ?? fixed) : fixed,
        rows: rows[index] ?? 0,
        hidden: card.hiddenSplit.has(label),
        toggle: () => {
          if (card.hiddenSplit.has(label)) card.hiddenSplit.delete(label);
          else card.hiddenSplit.add(label);
          redraw();
        },
        pick: () => {
          openSeriesColours(card, label);
          // The bar opens in a strip a map does not show by itself: draw again so it makes room.
          card.render();
        },
      })),
    });
    if (same) return groups;
  }
  if (shapeLabels !== null) {
    const rows = tally(result.shapeCodes, shapeLabels.length, result, null);
    groups.push({
      title: shapeName,
      entries: shapeLabels.map((label, index) => ({
        label,
        colour: null,
        shape: MAP_SHAPES[index % MAP_SHAPES.length] ?? fixed,
        rows: rows[index] ?? 0,
        hidden: card.hiddenShapes.has(label),
        toggle: () => {
          if (card.hiddenShapes.has(label)) card.hiddenShapes.delete(label);
          else card.hiddenShapes.add(label);
          redraw();
        },
        pick: null,
      })),
    });
  }
  return groups;
}

/** The key above the map: each value with its colour and shape; the name shows or hides it, the swatch picks its colour. */
export function syncMapKey(card: ChartCard, result: SeriesPoints | null): void {
  const groups = result === null || card.regionsOn() || card.config.mapMode === "heat" ? [] : mapKeyGroups(card, result);
  card.legendEl.classList.toggle("hidden", groups.length === 0);
  card.legendEl.classList.toggle("map-key", groups.length > 0);
  card.legendEl.replaceChildren();
  // A shape list beside a colour list is drawn in grey, so its swatches are not read as one of the colours.
  const neutral = groups.some((group) => group.entries.some((entry) => entry.colour !== null)) ? OTHER_GREY : card.primaryColor();
  for (const group of groups) {
    const row = el("div", { class: "map-key-group", role: "group", "aria-label": `Key: ${group.title}` }, [el("span", { class: "map-key-title" }, [group.title])]);
    for (const entry of group.entries) {
      const glyph = shapeSvg(entry.shape, entry.colour ?? neutral);
      const swatch = entry.pick === null
        ? el("span", { class: "map-key-swatch" }, [glyph])
        : el("button", { class: "map-key-swatch", type: "button", title: `Colour of ${entry.label}`, "aria-label": `Colour of ${entry.label}` }, [glyph]);
      if (entry.pick !== null) swatch.addEventListener("click", entry.pick);
      const name = el(
        "button",
        { class: "map-key-name", type: "button", "aria-pressed": entry.hidden ? "false" : "true", title: `${entry.hidden ? "Show" : "Hide"} ${entry.label} · ${entry.rows.toLocaleString()} rows` },
        [entry.label],
      );
      name.addEventListener("click", entry.toggle);
      row.append(el("span", { class: `map-key-entry${entry.hidden ? " off" : ""}` }, [swatch, name]));
    }
    card.legendEl.append(row);
  }
}

/** The key drawn on an exported picture, in the top-right corner: the values shown, each with its colour and shape. */
export function drawMapKey(card: ChartCard, ctx: CanvasRenderingContext2D, frame: Frame, result: SeriesPoints): void {
  const groups = mapKeyGroups(card, result).map((group) => ({ ...group, entries: group.entries.filter((entry) => !entry.hidden) })).filter((group) => group.entries.length > 0);
  if (groups.length === 0) return;
  const ui = frame.ui;
  const line = 15 * ui;
  let inner = 0;
  for (const group of groups) {
    // Titles are drawn bold: measured bold, or they are cut short.
    card.font(ctx, ui, 10, "600");
    inner = Math.max(inner, ctx.measureText(group.title).width);
    card.font(ctx, ui, 10);
    for (const entry of group.entries) inner = Math.max(inner, ctx.measureText(entry.label).width + 18 * ui);
  }
  inner = Math.min(inner, frame.plotW * 0.4);
  const rows = groups.reduce((sum, group) => sum + 1 + group.entries.length, 0);
  const boxW = inner + 16 * ui;
  const boxH = rows * line + 10 * ui;
  const x = frame.left + frame.plotW - boxW - 6 * ui;
  let y = frame.top + 6 * ui;
  ctx.fillStyle = card.plateColor();
  ctx.globalAlpha = 0.92;
  ctx.fillRect(x, y, boxW, boxH);
  ctx.globalAlpha = 1;
  y += 5 * ui;
  const neutral = groups.some((group) => group.entries.some((entry) => entry.colour !== null)) ? OTHER_GREY : card.primaryColor();
  for (const group of groups) {
    card.font(ctx, ui, 10, "600");
    ctx.fillStyle = frame.text;
    ctx.fillText(card.fit(ctx, group.title, inner), x + 8 * ui, y + 11 * ui);
    y += line;
    card.font(ctx, ui, 10);
    for (const entry of group.entries) {
      const colour = entry.colour ?? neutral;
      ctx.beginPath();
      addMapShapePath(ctx, entry.shape, x + 13 * ui, y + 7.5 * ui, 4.2 * ui);
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.strokeStyle = darkerColor(colour, 0.35);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = frame.dim;
      ctx.fillText(card.fit(ctx, entry.label, inner - 18 * ui), x + 24 * ui, y + 11 * ui);
      y += line;
    }
  }
}
