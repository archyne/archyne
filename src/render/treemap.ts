/**
 * A treemap's colours and type, for both drawings — the canvas adapts them,
 * `renderSvg` writes them — so they cannot disagree.
 *
 * The places are worked out where the file is read (`kinds/treemap.ts`),
 * with d3's treemap as Mermaid sets it up: the same size, the same room
 * for a section's header and around what it holds, the same squarified
 * tiling, largest first. Here are the colours — a section's own, its
 * leaves in a paler wash of it — and how a value is written.
 */

import { nth, themeOf, type Paint } from "./paint";

export const TM = {
  width: 960,
  height: 500,
  header: 25,
  inner: 10,
  title: 30,
} as const;

/** A colour per section, by the order Mermaid's ordinal scale meets them. */
const HUES = [
  "#4e79a7",
  "#f28e2b",
  "#e15759",
  "#76b7b2",
  "#59a14f",
  "#edc948",
  "#b07aa1",
  "#ff9da7",
  "#9c755f",
  "#86bcb6",
  "#d37295",
  "#8cd17d",
];

/**
 * What a part's colour is laid on with: a header's, or a leaf's, wash of the
 * scale's colour. One picked for it is drawn as it was picked, as in Mermaid.
 */
export const tmWash = (wash: number, own?: string): number => (own ? 1 : wash);

export function tmColour(k: number, paint: Paint, own?: string): string {
  if (own) return own;
  return k < 0 ? "transparent" : nth(k, themeOf(paint)?.plots ?? HUES);
}

/** A value as Mermaid's default `,` format writes it: grouped in thousands. */
export function tmValue(v: number): string {
  return v.toLocaleString("en-US", { maximumFractionDigits: 6 });
}
