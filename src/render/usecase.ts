/**
 * A use case diagram's pieces, as data, for both drawings — the canvas
 * adapts them, `renderSvg` writes them — so they cannot disagree: an actor's
 * figure and how much room its name takes, a use case's box and its size.
 */
import type { TextMetrics } from "../textMetrics";
import { FONTS } from "./boxModel";

export const UC = {
  /** An actor's figure, and the gap under it before its name. */
  figureW: 30,
  figureH: 52,
  nameGap: 6,
  nameLineH: 18,
  minActorW: 64,
  /** A use case's room round its name, and its least size. */
  casePadX: 36,
  caseH: 56,
  rectH: 48,
  minCaseW: 120,
  maxCaseW: 260,
} as const;

/**
 * The stick figure Mermaid draws for an actor, centred across `w`, from the
 * top: a head, a body, arms, legs. One path, so it takes one stroke.
 */
export function actorFigure(w: number): {
  head: { cx: number; cy: number; r: number };
  body: string;
} {
  const cx = w / 2;
  const r = 8;
  const neck = r * 2 + 2;
  const hip = UC.figureH - 18;
  const arms = neck + 10;
  const half = UC.figureW / 2;
  const n = (v: number) => Math.round(v * 100) / 100;
  return {
    head: { cx: n(cx), cy: r + 1, r },
    body:
      `M${n(cx)},${neck} V${hip} ` +
      `M${n(cx - half)},${arms} H${n(cx + half)} ` +
      `M${n(cx - half + 4)},${UC.figureH} L${n(cx)},${hip} L${n(cx + half - 4)},${UC.figureH}`,
  };
}

/** How big an actor is: its figure, and its name under it. */
export function actorSize(
  label: string,
  metrics: TextMetrics,
): { width: number; height: number } {
  const lines = label.split("\n");
  const widest = Math.max(0, ...lines.map((l) => metrics.measure(l, FONTS.label).width));
  return {
    width: Math.max(UC.minActorW, Math.ceil(widest + 12)),
    height: UC.figureH + UC.nameGap + lines.length * UC.nameLineH,
  };
}

/** How big a use case is: its name with room round it — an ellipse more than a rectangle. */
export function caseSize(
  label: string,
  shape: "ellipse" | "rect",
  metrics: TextMetrics,
): { width: number; height: number } {
  const text = metrics.measure(label.replace(/\n/g, " "), FONTS.label).width;
  const want = shape === "ellipse" ? text * 1.25 + UC.casePadX : text + UC.casePadX;
  const width = Math.max(UC.minCaseW, Math.min(UC.maxCaseW, Math.ceil(want)));
  // A name too long for the widest box wraps, and the box grows a line a time.
  const lines = Math.max(1, Math.ceil(want / UC.maxCaseW));
  const base = shape === "ellipse" ? UC.caseH : UC.rectH;
  return { width, height: base + (lines - 1) * UC.nameLineH };
}
