import type { AnyNode, FlowEdge, TvNodeData, TvTreeData } from "../model/types";
import { PALETTE, type PaletteName } from "./boxModel";
import { TV, TV_FONT } from "./treeview";
import { esc, n } from "./svgText";

/**
 * A tree view: the highlight bands, the lines, each name — folders and
 * files — and the descriptions in their column. Geometry from
 * `render/treeview.ts` by way of the nodes, which the canvas draws with.
 */
export function treeviewMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = PALETTE[theme];
  const font = `font-size="${TV.font}" font-family="${esc(TV_FONT)}"`;
  const out: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "tvtree" || !b) continue;
    const p = (node.data as TvTreeData).picture;
    for (const r of p.bands) {
      out.push(
        `<rect x="${n(b.x + r.x)}" y="${n(b.y + r.y)}" width="${n(r.w)}" height="${n(r.h)}" rx="3" style="fill:${c.nodeStroke};opacity:0.18"/>`,
      );
    }
    for (const l of p.lines) {
      out.push(
        `<path d="M${n(b.x + l.x1)},${n(b.y + l.y1)} L${n(b.x + l.x2)},${n(b.y + l.y2)}" style="stroke:${c.text};stroke-width:${TV.line}"/>`,
      );
    }
    for (const d of p.descs) {
      out.push(
        `<text x="${n(b.x + d.x)}" y="${n(b.y + d.y + 5)}" ${font} style="fill:${c.edge}">${esc(d.text)}</text>`,
      );
    }
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "tvnode" || !b) continue;
    const d = node.data as TvNodeData;
    const x = b.x + TV.padX + (d.icon ? TV.icon + TV.iconGap : 0);
    const icon = d.icon
      ? `<rect x="${n(b.x + TV.padX)}" y="${n(b.y + b.h / 2 - 7)}" width="14" height="14" rx="2" style="fill:none;stroke:${c.text};stroke-width:1.5"/>`
      : "";
    out.push(
      `<g data-id="${esc(node.id)}">${icon}<text x="${n(x)}" y="${n(b.y + b.h / 2 + 5)}" ${font} style="fill:${c.text}">${esc(d.label)}</text></g>`,
    );
  }
  return out.join("");
}
