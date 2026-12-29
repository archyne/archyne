/**
 * A sankey diagram's picture, as data, for both drawings — the canvas adapts
 * it, `renderSvg` writes it — so they cannot disagree: the sizes, a band's
 * outline, where a name goes, and the colours.
 *
 * Drawn as Mermaid draws it (d3-sankey under its default settings): nodes as
 * thin bars in columns, each as tall as what passes through it, and every
 * flow a band as wide as its value, coloured from its source to its target.
 */
import { nth, paletteOf, themeOf, type Paint } from "./paint";
import { branchColours, mix } from "./mindmap";

export const SK = {
  /** A bar's width. */
  nodeW: 14,
  /** From one column of bars to the next. */
  columnGap: 190,
  /** Between two bars in a column. */
  pad: 14,
  /** How tall the tallest column is drawn. */
  height: 420,
  /** No bar is thinner than this, so a node of nothing can still be picked. */
  minH: 6,
  /** From a bar to its name. */
  labelGap: 6,
} as const;

export const SK_FONT = { family: '"Segoe UI", system-ui, sans-serif', size: 13, weight: 400 };

/** A node's colour: the canvas's categorical set, by the order it is first named in, or its own. */
export function nodeColour(node: { colour: number; own?: string }, theme: Paint): string {
  const { colour, own } = node;
  const set = themeOf(theme);
  return own ?? (set ? nth(colour, set.plots) : branchColours(colour, theme).line);
}

/** A band's ends, faded as Mermaid fades its links. */
export function bandColours(
  from: { colour: number; own?: string },
  to: { colour: number; own?: string },
  theme: Paint,
): { from: string; to: string; opacity: number } {
  return { from: nodeColour(from, theme), to: nodeColour(to, theme), opacity: 0.45 };
}

/** The colour a looped flow is drawn in: it is a mistake, and should look like one. */
export function loopColour(theme: Paint): string {
  return mix("#e5484d", paletteOf(theme).bg, 0.9);
}

/**
 * A band from the right side of a bar to the left side of another, as one
 * filled shape: its top from (x0, y0) to (x1, y1), `w` deep. Bent as d3's
 * `sankeyLinkHorizontal` bends a link, halfway between the two.
 */
export function bandPath(x0: number, y0: number, x1: number, y1: number, w: number): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  const xm = r((x0 + x1) / 2);
  const [a, b, c, d] = [r(x0), r(y0), r(x1), r(y1)];
  const h = r(w);
  return (
    `M${a},${b} C${xm},${b} ${xm},${d} ${c},${d} ` +
    `L${c},${r(d + h)} C${xm},${r(d + h)} ${xm},${r(b + h)} ${a},${r(b + h)} Z`
  );
}

/** The value as drawn beside a name: no more than two decimals, no trailing zeros. */
export function valueText(v: number): string {
  return String(Math.round(v * 100) / 100);
}
