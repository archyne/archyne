/**
 * An XY chart's picture, as data, for both drawings — the canvas adapts it,
 * `renderSvg` writes it — so they cannot disagree.
 *
 * Laid out by Mermaid's own chart builder (its database's drawable
 * elements): the title, the axes with their labels, ticks and titles, the
 * legend, each bar's rectangle and each line's path. Taken apart here into
 * what is behind (the picture), what is picked (a bar, a point on a line)
 * and the scale that turns a place along the value axis back into a value.
 */

import { nth, themeOf, type Paint } from "./paint";

export const XY_FONT = '"Segoe UI", system-ui, sans-serif';

/** A hit area round a point on a line: it is the node, its middle the point. */
export const XY_DOT = 7;

const HUES = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1"];

export const xyColour = (k: number, paint: Paint, own?: string) =>
  own ?? nth(k, themeOf(paint)?.series ?? themeOf(paint)?.plots ?? HUES);

export interface XyText {
  x: number;
  y: number;
  text: string;
  size: number;
  anchor: "start" | "middle" | "end";
  /** Hanging from the point, else centred on it. */
  hang: boolean;
  rotate: number;
  /** A series' colour, for a point's label; the text colour otherwise. */
  plot: number | null;
}

export interface XyPath {
  d: string;
  width: number;
  plot: number | null;
}

export interface XyRect {
  x: number;
  y: number;
  w: number;
  h: number;
  plot: number;
}

/** What is behind the bars and lines: titles, axes, legend. */
export interface XyBack {
  texts: XyText[];
  paths: XyPath[];
  rects: XyRect[];
}

/** A value axis's scale, from two of its ticks: pixel `p0` is `v0`, `p1` is `v1`. */
export interface XyScale {
  p0: number;
  v0: number;
  p1: number;
  v1: number;
  step: number;
}

interface Drawable {
  groupTexts: string[];
  type: "rect" | "path" | "text";
  data: Array<Record<string, unknown>>;
}

export interface XyPlotIn {
  type: "bar" | "line";
  fill?: string;
  strokeFill?: string;
}

export interface XyLaid {
  back: XyBack;
  /** Per plot, in the order written: its bars, or its line and its points. */
  plots: Array<{ rects: XyRect[]; path: string; points: Array<[number, number]> }>;
  scale: XyScale | null;
}

const num = (v: unknown) => Number(v) || 0;

/** Mermaid's drawable elements, sorted into the picture, the plots and the value scale. */
export function xyLaid(elems: Drawable[], plots: XyPlotIn[], horizontal: boolean): XyLaid {
  const byColour = new Map<string, number>();
  plots.forEach((p, k) => {
    const c = p.type === "bar" ? p.fill : p.strokeFill;
    if (c && !byColour.has(c)) byColour.set(c, k);
  });
  const back: XyBack = { texts: [], paths: [], rects: [] };
  const out: XyLaid["plots"] = plots.map(() => ({ rects: [], path: "", points: [] }));
  const ticks: Array<[number, number]> = [];
  for (const g of elems) {
    const plot = /^(?:bar|line)-plot-(\d+)$/.exec(g.groupTexts[1] ?? "");
    const k = plot ? Number(plot[1]) : null;
    const isLabels = g.groupTexts[2] === "labels";
    for (const d of g.data) {
      if (g.type === "rect") {
        const r = { x: num(d.x), y: num(d.y), w: num(d.width), h: Math.max(0, num(d.height)) };
        if (k !== null && out[k]) out[k].rects.push({ ...r, plot: k });
        else back.rects.push({ ...r, plot: byColour.get(String(d.fill)) ?? 0 });
      } else if (g.type === "path") {
        const path = String(d.path);
        if (k !== null && out[k] && !isLabels) {
          out[k].path = path;
          out[k].points = [...path.matchAll(/[ML]\s*(-?[\d.e+-]+)[ ,](-?[\d.e+-]+)/g)].map(
            (m) => [Number(m[1]), Number(m[2])],
          );
        } else {
          const marker = g.groupTexts[0] === "legend";
          back.paths.push({
            d: path,
            width: num(d.strokeWidth) || 1,
            plot: marker ? (byColour.get(String(d.strokeFill)) ?? 0) : null,
          });
        }
      } else {
        const h = String(d.horizontalPos);
        const text: XyText = {
          x: num(d.x),
          y: num(d.y),
          text: String(d.text ?? ""),
          size: num(d.fontSize) || 14,
          anchor: h === "left" ? "start" : h === "right" ? "end" : "middle",
          hang: d.verticalPos === "top",
          rotate: num(d.rotation),
          plot: k,
        };
        back.texts.push(text);
        const axis = g.groupTexts[0];
        const valueAxis = horizontal ? /^(top|bottom)-axis$/ : /^left-axis$/;
        if (valueAxis.test(axis) && g.groupTexts[1] === "label") {
          const v = Number(text.text);
          if (text.text.trim() !== "" && Number.isFinite(v))
            ticks.push([horizontal ? text.x : text.y, v]);
        }
      }
    }
  }
  let scale: XyScale | null = null;
  if (ticks.length >= 2) {
    const [a, b] = [ticks[0], ticks[ticks.length - 1]];
    if (a[0] !== b[0] && a[1] !== b[1])
      scale = {
        p0: a[0],
        v0: a[1],
        p1: b[0],
        v1: b[1],
        step: Math.abs(ticks[1][1] - ticks[0][1]),
      };
  }
  return { back, plots: out, scale };
}

/** The value at pixel `p` along the value axis. */
export const xyValueAt = (s: XyScale, p: number) =>
  s.v0 + ((p - s.p0) * (s.v1 - s.v0)) / (s.p1 - s.p0);
