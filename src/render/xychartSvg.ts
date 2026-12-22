import type { AnyNode, FlowEdge, XyLineData, XyPictureData, XyPointData } from "../model/types";
import { PALETTE, type PaletteName } from "./boxModel";
import { XY_FONT, xyColour } from "./xychart";
import { esc, n } from "./svgText";

/**
 * An XY chart: the titles, axes and legend, each bar and each line, in the
 * order the chart writes them. Geometry from Mermaid's chart builder by way
 * of the nodes (see `render/xychart.ts`), which the canvas draws with too;
 * the points the canvas picks a line by are not drawn, as Mermaid draws none.
 */
export function xychartMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = PALETTE[theme];
  const ink = (plot: number | null) => (plot === null ? c.text : xyColour(plot));
  const out: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `transform="translate(${n(b.x)} ${n(b.y)})"`;
    if (node.type === "xypicture") {
      const { texts, paths, rects } = (node.data as XyPictureData).back;
      out.push(`<g ${at} font-family="${esc(XY_FONT)}">`);
      for (const p of paths)
        out.push(
          `<path d="${esc(p.d)}" style="fill:none;stroke:${ink(p.plot)};stroke-width:${n(p.width)}"/>`,
        );
      for (const r of rects)
        out.push(
          `<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" style="fill:${xyColour(r.plot)}"/>`,
        );
      for (const t of texts)
        out.push(
          `<text transform="translate(${n(t.x)} ${n(t.y)}) rotate(${n(t.rotate)})" font-size="${n(t.size)}" text-anchor="${t.anchor}" dominant-baseline="${t.hang ? "text-before-edge" : "middle"}" style="fill:${ink(t.plot)}">${esc(t.text)}</text>`,
        );
      out.push("</g>");
    } else if (node.type === "xyline") {
      const d = node.data as XyLineData;
      out.push(
        `<path ${at} d="${esc(d.path)}" style="fill:none;stroke:${xyColour(d.plot)};stroke-width:2"/>`,
      );
    } else if (node.type === "xybar") {
      const d = node.data as XyPointData;
      out.push(
        `<g data-id="${esc(node.id)}" ${at}><rect x="${n(d.rx)}" y="${n(d.ry)}" width="${n(d.rw)}" height="${n(d.rh)}" style="fill:${xyColour(d.plot)}"/></g>`,
      );
    }
  }
  return out.join("");
}
