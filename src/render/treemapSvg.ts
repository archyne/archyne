import type { AnyNode, FlowEdge, TmBoxData } from "../model/types";
import { onSlice, paletteOf, type Paint } from "./paint";
import { TM, tmColour, tmValue, tmWash } from "./treemap";
import { NODE_FONT, textMetrics } from "../textMetrics";
import { esc, n } from "./svgText";

const FONT = `font-family="Segoe UI, system-ui, sans-serif"`;

/** As much of `text` as fits, with an ellipsis for the rest; none if nothing does. */
function fitted(text: string, size: number, weight: number, room: number): string {
  const wide = (s: string) =>
    textMetrics().measure(s, { family: NODE_FONT.family, size, weight }).width;
  if (wide(text) <= room) return text;
  const letters = [...text];
  while (letters.length > 0 && wide(`${letters.join("")}…`) > room) letters.pop();
  return letters.length > 0 ? `${letters.join("")}…` : "";
}

/**
 * A treemap: the title, each section's box with its header — name and
 * total — and each leaf's box with its name and value, sized to fit as the
 * canvas sizes them. Places from the treemap layout by way of the nodes.
 */
export function treemapMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const text = (x: number, y: number, s: string, size: number, extra = "") =>
    `<text x="${n(x)}" y="${n(y)}" font-size="${size}" ${FONT}${extra} style="fill:${ink}">${esc(s)}</text>`;
  let ink = paletteOf(theme).text;
  const out: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    if (node.type === "tmtitle") {
      out.push(
        text(
          b.x + b.w / 2,
          b.y + b.h / 2 + 5,
          String(node.data.label),
          16,
          ` text-anchor="middle" font-weight="600"`,
        ),
      );
      continue;
    }
    if (node.type !== "tmsection" && node.type !== "tmleaf") continue;
    const d = node.data as TmBoxData;
    const c = tmColour(d.colour, theme, d.own);
    ink = d.own ? onSlice(theme, d.own) : paletteOf(theme).text;
    const box = (fill: number, stroke: number, width: number) =>
      `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" style="fill:${c};fill-opacity:${fill};stroke:${c};stroke-opacity:${stroke};stroke-width:${width}"/>`;
    let s: string;
    if (node.type === "tmsection") {
      // The name gives way to the total, as it does on the canvas.
      const total = d.showValues ? tmValue(d.total) : "";
      const taken = total
        ? textMetrics().measure(total, { family: NODE_FONT.family, size: 10 }).width + 6
        : 0;
      s =
        box(0.12, 0.4, 2) +
        `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${TM.header}" style="fill:${c};fill-opacity:${tmWash(0.6, d.own)}"/>` +
        text(
          b.x + 6,
          b.y + 17,
          fitted(d.label, 12, 700, b.w - 16 - taken),
          12,
          ` font-weight="700"`,
        ) +
        (d.showValues
          ? text(b.x + b.w - 10, b.y + 16, total, 10, ` text-anchor="end" font-style="italic"`)
          : "");
    } else {
      s = box(tmWash(0.3, d.own), 1, 3);
      if (d.size > 0) {
        const vs = Math.max(6, Math.round(d.size * 0.6));
        const both = d.showValues && d.value !== null;
        const mid = b.y + b.h / 2;
        s += text(
          b.x + b.w / 2,
          both ? mid : mid + d.size * 0.35,
          d.label,
          d.size,
          ` text-anchor="middle"`,
        );
        if (both)
          s += text(
            b.x + b.w / 2,
            mid + vs + 2,
            tmValue(d.value!),
            vs,
            ` text-anchor="middle"`,
          );
      }
    }
    out.push(`<g data-id="${esc(node.id)}">${s}</g>`);
  }
  return out.join("");
}
