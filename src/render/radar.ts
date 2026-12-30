/**
 * A radar chart's picture, as data, for both drawings — the canvas adapts it,
 * `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: a 600-square chart in 50 of margin, its
 * centre at (350, 350); the rings (circles, or polygons through the axes)
 * at even steps out to the radius, an axis line per axis clockwise from
 * twelve o'clock with its label just past the end, each curve through its
 * values — a closed round curve on circles, a polygon on polygons — the
 * title over it and the legend at its top right.
 */

import { nth, themeOf, type Paint } from "./paint";

export const RD = {
  width: 600,
  height: 600,
  margin: 50,
  axisLabelFactor: 1.05,
  tension: 0.17,
  legendRow: 20,
  legendBox: 12,
} as const;

export const RD_FONT = '"Segoe UI", system-ui, sans-serif';

/** The whole picture's side, and its centre. */
export const RD_SIZE = RD.width + 2 * RD.margin;
export const RD_C = RD.margin + RD.width / 2;
export const RD_R = Math.min(RD.width, RD.height) / 2;

/** A hit area round a curve's point: it is the node, its middle the point. */
export const RD_DOT = 7;

const HUES = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1"];

export const rdColour = (k: number, paint: Paint, own?: string) =>
  own ?? nth(k, themeOf(paint)?.plots ?? HUES);

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Axis `i` of `n`'s direction, clockwise from twelve o'clock. */
export function rdAngle(i: number, n: number): number {
  return (2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2;
}

/** How far out a value sits, clipped to the scale as Mermaid clips it. */
export function rdRadius(value: number, min: number, max: number): number {
  const v = Math.min(Math.max(value, min), max);
  return max > min ? (RD_R * (v - min)) / (max - min) : 0;
}

/** The point, in the picture, of `value` on axis `i` of `n`. */
export function rdPoint(value: number, i: number, n: number, min: number, max: number) {
  const r = rdRadius(value, min, max);
  const a = rdAngle(i, n);
  return { x: r2(RD_C + r * Math.cos(a)), y: r2(RD_C + r * Math.sin(a)) };
}

/** A curve through its points: Mermaid's closed round curve, or a polygon. */
export function rdCurvePath(points: Array<{ x: number; y: number }>, polygon: boolean): string {
  if (points.length === 0) return "";
  if (polygon) return `M${points.map((p) => `${p.x},${p.y}`).join(" L")} Z`;
  const n = points.length;
  const t = RD.tension;
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const c1 = { x: r2(p1.x + (p2.x - p0.x) * t), y: r2(p1.y + (p2.y - p0.y) * t) };
    const c2 = { x: r2(p2.x - (p3.x - p1.x) * t), y: r2(p2.y - (p3.y - p1.y) * t) };
    d += ` C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`;
  }
  return `${d} Z`;
}

/** The rings: a circle's radius each, or a polygon's points. */
export function rdRings(n: number, ticks: number, polygon: boolean): string[] {
  return Array.from({ length: ticks }, (_, k) => {
    const r = (RD_R * (k + 1)) / ticks;
    if (!polygon) return String(r2(r));
    return Array.from({ length: n }, (_, j) => {
      const a = rdAngle(j, n);
      return `${r2(RD_C + r * Math.cos(a))},${r2(RD_C + r * Math.sin(a))}`;
    }).join(" ");
  });
}

/** An axis's line end and its label's place and alignment, as Mermaid sets them. */
export function rdAxis(i: number, n: number) {
  const a = rdAngle(i, n);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const out = RD_R * RD.axisLabelFactor + 4;
  return {
    x2: r2(RD_C + RD_R * cos),
    y2: r2(RD_C + RD_R * sin),
    lx: r2(RD_C + out * cos),
    ly: r2(RD_C + out * sin),
    anchor: cos > 0.01 ? "start" : cos < -0.01 ? "end" : "middle",
    baseline: sin > 0.01 ? "hanging" : sin < -0.01 ? "auto" : "central",
  } as const;
}

/** The legend's top left. */
export const RD_LEGEND = {
  x: RD_C + ((RD.width / 2 + RD.margin) * 3) / 4,
  y: RD_C - ((RD.height / 2 + RD.margin) * 3) / 4,
};

/** The value at a point dropped at (x, y) in the picture, along axis `i` of `n`. */
export function rdValueAt(
  x: number,
  y: number,
  i: number,
  n: number,
  min: number,
  max: number,
): number {
  const a = rdAngle(i, n);
  const along = (x - RD_C) * Math.cos(a) + (y - RD_C) * Math.sin(a);
  return min + (Math.max(0, along) / RD_R) * (max - min);
}
