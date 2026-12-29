/**
 * A quadrant chart's picture, as data, for both drawings — the canvas
 * adapts it, `renderSvg` writes it — so they cannot disagree.
 *
 * The places are Mermaid's own: its QuadrantBuilder works out where the
 * quadrants, their labels, the axes' labels, the border and every point
 * go, and the canvas takes them as they come. The colours are chosen here,
 * for each theme: Mermaid's are worked out from its theme's, which the
 * canvas does not use.
 */

import { mix } from "./mindmap";
import { isLight, themeOf, type Paint } from "./paint";

export interface QdText {
  text: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
}

export interface QdChart {
  w: number;
  h: number;
  quadrants: Array<{ x: number; y: number; w: number; h: number; text: QdText }>;
  axes: QdText[];
  borders: Array<{ x1: number; y1: number; x2: number; y2: number; width: number }>;
  title: QdText | null;
  /** Where the plot is: a point's place is read off it. */
  plot: { x: number; y: number; w: number; h: number };
}

export const QD_FONT = '"Segoe UI", system-ui, sans-serif';

/** Quadrant 1 to 4's fills and the ink on them, for the theme — Mermaid's for the light one. */
export function qdColours(paint: Paint) {
  const own = themeOf(paint)?.colours;
  if (own)
    return {
      fills: [1, 0.75, 0.5, 0.25].map((t) => mix(own.nodeFill, own.bg, t)),
      ink: own.text,
      border: own.nodeStroke,
      point: own.edge,
    };
  return isLight(paint)
    ? {
        fills: ["#ececff", "#f1f1ff", "#f6f6ff", "#fbfbff"],
        ink: "#131300",
        border: "#c7c7f1",
        point: "#6464d8",
      }
    : {
        fills: ["#2a2d45", "#25283d", "#212435", "#1d1f2e"],
        ink: "#e6e9f0",
        border: "#4b4f72",
        point: "#9aa3ff",
      };
}
