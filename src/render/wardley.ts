/**
 * A Wardley map's picture, as data, for both drawings — the canvas adapts
 * it, `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: evolution along the bottom, visibility up the
 * side, the stages of evolution between dashed lines; each component a
 * circle at its place with its name above right, an anchor its name in
 * bold, a pipeline a box round its components under a square, a component
 * evolving a dashed red arrow to where it is going, a note in bold where it
 * is written.
 */

import { isLight, themeOf, type Paint } from "./paint";

export const WL = {
  width: 900,
  height: 600,
  pad: 48,
  r: 6,
  labelOffset: 8,
  axisFont: 12,
  labelFont: 10,
  noteFont: 11,
} as const;

export const WL_FONT = '"Segoe UI", system-ui, sans-serif';

export const WL_STAGES = ["Genesis", "Custom Built", "Product", "Commodity"];

/** The map's frame: its size, and how a place on it is a point on the page. */
export interface WlFrame {
  w: number;
  h: number;
}

/** Where a component at (evolution, visibility), each 0–100, is on the page. */
export function project(f: WlFrame, evolution: number, visibility: number) {
  const cw = f.w - WL.pad * 2;
  const ch = f.h - WL.pad * 2;
  return { x: WL.pad + (evolution / 100) * cw, y: f.h - WL.pad - (visibility / 100) * ch };
}

/** The other way: what evolution and visibility (0–1) a point on the page is. */
export function unproject(f: WlFrame, x: number, y: number) {
  const cw = f.w - WL.pad * 2;
  const ch = f.h - WL.pad * 2;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return { evolution: clamp((x - WL.pad) / cw), visibility: clamp((f.h - WL.pad - y) / ch) };
}

export interface WlMap {
  w: number;
  h: number;
  title: string;
  stages: Array<{ x: number; label: string }>;
  /** The dashed lines between stages. */
  bounds: number[];
  pipelines: Array<{ x: number; y: number; w: number; h: number }>;
  /** Dashed lines between a pipeline's components, left to right. */
  steps: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  /** Evolve arrows: dashed, red, ending short of where the component is going. */
  trends: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  annotations: Array<{ x: number; y: number; n: number }>;
  accelerators: Array<{ x: number; y: number; de: boolean; label: string }>;
}

/** The stages along the bottom: evenly, unless every one says where it ends. */
export function stagesOf(f: WlFrame, stages: string[], boundaries: number[]) {
  const cw = f.w - WL.pad * 2;
  const ends =
    boundaries.length === stages.length
      ? boundaries
      : stages.map((_, i) => (i + 1) / stages.length);
  let start = 0;
  return stages.map((label, i) => {
    const s = { x: WL.pad + ((start + ends[i]) / 2) * cw, label, from: WL.pad + start * cw };
    start = ends[i];
    return s;
  });
}

/** A straight line between two points, each end short by its radius. */
export function between(
  a: { x: number; y: number },
  b: { x: number; y: number },
  ra: number,
  rb: number,
) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  return {
    x1: a.x + (dx / d) * ra,
    y1: a.y + (dy / d) * ra,
    x2: b.x - (dx / d) * rb,
    y2: b.y - (dy / d) * rb,
  };
}

/** The colours Mermaid gives a map, for the theme. */
export function wlColours(paint: Paint) {
  const own = themeOf(paint)?.colours;
  const base = isLight(paint)
    ? { ink: "#222222", line: "#000000", fill: "#ffffff", evolve: "#dc3545" }
    : { ink: "#e6e9f0", line: "#c9ccd6", fill: "#1c1f2b", evolve: "#ff6b7a" };
  return own ? { ...base, ink: own.text, line: own.edge, fill: own.nodeFill } : base;
}

/** An accelerator's arrow (a deaccelerator's points back), from Mermaid's shape. */
export function acceleratorPath(x: number, y: number, de: boolean): string {
  const w = 60;
  const h = 30;
  const head = 20;
  const s = de ? -1 : 1;
  const ox = de ? x + w : x;
  const p = (dx: number, dy: number) => `${(ox + s * dx).toFixed(1)},${(y + dy).toFixed(1)}`;
  return (
    `M${p(0, -h / 2)} L${p(w - head, -h / 2)} L${p(w - head, -h / 2 - 8)} L${p(w, 0)} ` +
    `L${p(w - head, h / 2 + 8)} L${p(w - head, h / 2)} L${p(0, h / 2)} Z`
  );
}
