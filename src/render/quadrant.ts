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
export function qdColours(theme: "dark" | "light") {
  return theme === "light"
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
