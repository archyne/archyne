/**
 * A Venn diagram's colours and type, for both drawings — the canvas adapts
 * them, `renderSvg` writes them — so they cannot disagree.
 *
 * The places are worked out where the file is read (`kinds/venn.ts`), with
 * the layout Mermaid uses (venn.js) at Mermaid's size: each set a circle
 * as near as can be to its size, each overlap where the circles cross.
 * Mermaid sizes its type for a 1600-wide picture drawn at 800: halved.
 */

import { nth, themeOf, type Paint } from "./paint";

export const VN = {
  width: 800,
  height: 450,
  title: 24,
  label: 24,
  text: 20,
  stroke: 2.5,
  fillOpacity: 0.1,
} as const;

export const VN_FONT = '"Segoe UI", system-ui, sans-serif';

const HUES = [
  "#4e79a7",
  "#f28e2b",
  "#59a14f",
  "#e15759",
  "#b07aa1",
  "#76b7b2",
  "#edc948",
  "#ff9da7",
];

/** A set's colour, by its place among the sets. */
export function vnColour(k: number, paint: Paint): string {
  return nth(k, themeOf(paint)?.plots ?? HUES);
}
