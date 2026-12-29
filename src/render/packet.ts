/**
 * A packet diagram's picture, as data, for both drawings — the canvas
 * adapts it, `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: rows of so many bits (32 unless the file's
 * config says otherwise), each field a box as wide as its bits, a field
 * that runs past the end of a row carried on into the next, the first and
 * last bit numbered above each box, the title under the rows.
 */

import { isLight, themeOf, type Paint } from "./paint";

export interface PkConfig {
  rowHeight: number;
  paddingX: number;
  paddingY: number;
  bitWidth: number;
  bitsPerRow: number;
  showBits: boolean;
  descending: boolean;
}

export interface PkBlock {
  start: number;
  end: number;
  label: string;
}

export interface PkBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** The bit numbers over it: first and last, as the bit order reads them. */
  lead: number;
  trail: number;
}

/** Where each block goes, row by row, and how big the whole is. */
export function packetLayout(
  rows: PkBlock[][],
  c: PkConfig,
  titled: boolean,
): { boxes: PkBox[][]; w: number; h: number; titleY: number } {
  const total = c.rowHeight + c.paddingY;
  const boxes = rows.map((row, r) => {
    const y = r * total + c.paddingY;
    return row.map((b) => {
      const bits = b.end - b.start + 1;
      const first = b.start % c.bitsPerRow;
      const column = c.descending ? c.bitsPerRow - first - bits : first;
      return {
        x: column * c.bitWidth + 1,
        y,
        w: bits * c.bitWidth - c.paddingX,
        h: c.rowHeight,
        lead: c.descending ? b.end : b.start,
        trail: c.descending ? b.start : b.end,
      };
    });
  });
  const h = total * (rows.length + 1) - (titled ? 0 : c.rowHeight);
  return { boxes, w: c.bitWidth * c.bitsPerRow + 2, h, titleY: h - total / 2 };
}

/** Mermaid's colours for a packet, for the theme. */
export function pkColours(paint: Paint) {
  const own = themeOf(paint)?.colours;
  if (own) return { fill: own.nodeFill, stroke: own.nodeStroke, ink: own.text };
  return isLight(paint)
    ? { fill: "#efefef", stroke: "#000000", ink: "#000000" }
    : { fill: "#262a38", stroke: "#8b91a3", ink: "#e6e9f0" };
}
