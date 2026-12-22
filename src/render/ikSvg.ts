import type { AnyNode, IkBonesData, IkNodeData } from "../model/types";
import { textMetrics } from "../textMetrics";
import { PALETTE, type PaletteName } from "./boxModel";
import { IK_FONTS } from "./ishikawa";
import { esc, n } from "./svgText";

/**
 * A fishbone diagram: the spine with its arrowhead at the head, the bones
 * and ticks, then the head's box, each category's, and the causes as text.
 * Geometry from `render/ishikawa.ts` by way of the nodes the layout placed,
 * which the canvas draws with too.
 */
export function ikMarkup(
  nodes: AnyNode[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = PALETTE[theme];
  const metrics = textMetrics();
  const text = (
    s: string,
    x: number,
    mid: number,
    font: { family: string; size: number; weight: number },
    anchor: "middle" | "end",
  ) => {
    const m = metrics.measure(s || " ", font);
    return (
      `<text class="t" x="${n(x)}" y="${n(mid - m.height / 2 + m.ascent)}" text-anchor="${anchor}"` +
      ` font-size="${font.size}" font-family="${esc(font.family)}" font-weight="${font.weight}">${esc(s)}</text>`
    );
  };
  const out: string[] = [];
  for (const node of nodes) {
    if (node.type !== "ikbones") continue;
    for (const s of (node.data as IkBonesData).strokes) {
      out.push(
        `<line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" style="stroke:${c.edge};stroke-width:${s.role === "tick" ? 1.25 : 2}"/>`,
      );
      if (s.role === "spine") {
        out.push(`<path d="M${n(s.x2)},${n(s.y2)} l-12,-6 v12 Z" style="fill:${c.edge}"/>`);
      }
    }
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "iknode" || !b) continue;
    const d = node.data as IkNodeData;
    const at = `<g data-id="${esc(node.id)}">`;
    if (d.role === "cause") {
      out.push(at + text(d.label, b.x + b.w, b.y + b.h / 2, IK_FONTS.cause, "end") + "</g>");
      continue;
    }
    const font = d.role === "head" ? IK_FONTS.head : IK_FONTS.category;
    out.push(
      at +
        `<rect class="sf" x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="${d.role === "head" ? 8 : 4}"/>` +
        text(d.label, b.x + b.w / 2, b.y + b.h / 2, font, "middle") +
        "</g>",
    );
  }
  return out.join("");
}
