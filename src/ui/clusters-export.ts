/** The Clusters map as a PNG or an interactive web page: the map, a legend, and every point's hover. */
import { clusterColor, type ClustersPlot } from "./clusters-plot.js";
import { downloadScatterPng, drawLegendRow, openScatterHtml, type ScatterExport } from "./plot-export.js";
import { CLUSTER_METHOD_LABELS } from "../data/cluster.js";
import type { ClusterAnalysisMessage } from "../worker/protocol.js";

export interface ClusterExportSource {
  plot: ClustersPlot;
  result: ClusterAnalysisMessage;
  names: readonly string[];
  columnNames: readonly string[];
  datasetName: string;
  tipLines: (index: number) => { title: string; sub: string; lines: [string, string][] };
}

const WIDTH = 1200;
const PLOT_HEIGHT = 720;
const LEGEND = 40;

function css(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

function build(source: ClusterExportSource): ScatterExport {
  const { result } = source;
  const legend = [
    ...source.names.map((name, c) => ({ label: `${c + 1} · ${name}`, color: clusterColor(c) })),
    ...(result.noise > 0 ? [{ label: "Noise", color: clusterColor(-1) }] : []),
  ];
  const method = CLUSTER_METHOD_LABELS[result.model.method];
  return {
    datasetName: source.datasetName,
    fileTag: "clusters",
    title: `${result.model.k} clusters (${method})`,
    subtitle: `${source.datasetName} · grouped on ${result.columns.map((_, j) => source.columnNames[j]).join(", ")} · ${result.visualRows.length.toLocaleString()} rows plotted`,
    width: WIDTH,
    height: PLOT_HEIGHT + LEGEND,
    background: css("--panel", "#ffffff"),
    draw: (ctx) => {
      source.plot.paint(ctx, WIDTH, PLOT_HEIGHT, { zoom: 1, panX: 0, panY: 0, hover: -1, pinned: -1 });
      drawLegendRow(ctx, legend, 16, PLOT_HEIGHT + LEGEND / 2, WIDTH - 32, css("--text", "#1c2430"));
    },
    points: () =>
      source.plot.pointsAt(WIDTH, PLOT_HEIGHT).map((hit) => {
        const tip = source.tipLines(hit.index);
        const cluster = result.visualLabels[hit.index];
        const label = cluster < 0 ? "Noise (no cluster)" : `${cluster + 1} · ${source.names[cluster] ?? ""}`;
        return { x: hit.x, y: hit.y, color: clusterColor(cluster), lines: [tip.title, `Cluster: ${label}`, ...tip.lines.map(([k, v]) => `${k}: ${v}`)] };
      }),
    details: [`${method}, ${result.fitNote}`, `PC1 ${Math.round(result.pcaShare[0] * 100)}% · PC2 ${Math.round(result.pcaShare[1] * 100)}% of variation`],
  };
}

export function exportClusterPng(source: ClusterExportSource): void {
  downloadScatterPng(build(source));
}

export function exportClusterHtml(source: ClusterExportSource): void {
  openScatterHtml(build(source));
}
