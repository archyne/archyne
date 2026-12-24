import type { AnyNode, FlowEdge, SankeyNodeData } from "../model/types";
import { textMetrics } from "../textMetrics";
import type { PaletteName } from "./boxModel";
import {
  SK,
  SK_FONT,
  bandColours,
  bandPath,
  loopColour,
  nodeColour,
  valueText,
} from "./sankey";
import { esc, n } from "./svgText";

/**
 * A sankey diagram: every flow a band, coloured from its source to its
 * target, then the bars, then each bar's name and what passes through it —
 * beside the bar, before it in the last half. Geometry from `render/sankey.ts`
 * and the places the layout gave, which the canvas draws with too. A name
 * reaches past its bar, so how far the drawing reaches is returned with it.
 */
export function sankeyMarkup(
  nodes: AnyNode[],
  edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): { markup: string; minX: number; maxX: number } {
  const metrics = textMetrics();
  const data = new Map(
    nodes.filter((nd) => nd.type === "sknode").map((nd) => [nd.id, nd.data as SankeyNodeData]),
  );
  const defs: string[] = [];
  const bands: string[] = [];
  edges.forEach((e, i) => {
    const sk = e.data?.sk;
    const a = boxes.get(e.source);
    const b = boxes.get(e.target);
    const from = data.get(e.source);
    const to = data.get(e.target);
    if (!sk || !a || !b || !from || !to) return;
    const d = bandPath(a.x + SK.nodeW, a.y + (sk.sy ?? 0), b.x, b.y + (sk.ty ?? 0), sk.w ?? 1);
    const colours = bandColours(from.colour, to.colour, theme);
    if (sk.looped) {
      bands.push(
        `<path data-id="${esc(e.id)}" d="${d}" style="fill:${loopColour(theme)};fill-opacity:0.8"/>`,
      );
      return;
    }
    defs.push(
      `<linearGradient id="skg${i}" gradientUnits="userSpaceOnUse" x1="${n(a.x + SK.nodeW)}" x2="${n(b.x)}" y1="0" y2="0">` +
        `<stop offset="0" stop-color="${colours.from}"/><stop offset="1" stop-color="${colours.to}"/></linearGradient>`,
    );
    bands.push(
      `<path data-id="${esc(e.id)}" d="${d}" style="fill:url(#skg${i});fill-opacity:${colours.opacity}"/>`,
    );
  });
  let minX = Infinity;
  let maxX = -Infinity;
  const bars: string[] = [];
  const names: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    const d = data.get(node.id);
    if (!b || !d) continue;
    bars.push(
      `<rect class="sk" data-id="${esc(node.id)}" x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="2" style="fill:${nodeColour(d.colour, theme)}"/>`,
    );
    const value = valueText(Math.max(d.inflow, d.outflow));
    const text = `${d.label} ${value}`;
    const m = metrics.measure(text, SK_FONT);
    const x = d.labelBefore ? b.x - SK.labelGap : b.x + b.w + SK.labelGap;
    const baseline = b.y + b.h / 2 - m.height / 2 + m.ascent;
    minX = Math.min(minX, d.labelBefore ? x - m.width : b.x);
    maxX = Math.max(maxX, d.labelBefore ? b.x + b.w : x + m.width);
    names.push(
      `<text class="t" x="${n(x)}" y="${n(baseline)}" font-size="${SK_FONT.size}" font-family="${esc(SK_FONT.family)}"` +
        `${d.labelBefore ? ` text-anchor="end"` : ""}>${esc(d.label)} <tspan opacity="0.7">${esc(value)}</tspan></text>`,
    );
  }
  return {
    markup: `<defs>${defs.join("")}</defs>` + bands.join("") + bars.join("") + names.join(""),
    minX,
    maxX,
  };
}
