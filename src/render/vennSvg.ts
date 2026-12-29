import type { AnyNode, FlowEdge, VnAreaData, VnPictureData } from "../model/types";
import { paletteOf, themeOf, type Paint } from "./paint";
import { VN, VN_FONT, vnColour } from "./venn";
import { esc, n } from "./svgText";

/**
 * A Venn diagram: each set's circle in its colour with its name, the
 * styled overlaps, every written overlap's label, the text nodes and the
 * title. Places from venn.js by way of the nodes, which the canvas draws
 * with too.
 */
export function vennMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const ink = paletteOf(theme).text;
  const text = (x: number, y: number, s: string, size: number, fill: string, weight = 400) =>
    `<text x="${n(x)}" y="${n(y + size * 0.35)}" text-anchor="middle" font-size="${size}" font-weight="${weight}" font-family="${esc(VN_FONT)}" style="fill:${fill}">${esc(s)}</text>`;
  const out: string[] = [];
  const labels: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    if (node.type === "vnpicture") {
      const d = node.data as VnPictureData;
      for (const f of d.fills) {
        out.push(
          `<path d="${esc(f.path)}" transform="translate(${n(b.x)} ${n(b.y + f.dy)})" style="fill:${f.fill}"/>`,
        );
      }
      for (const t of d.texts)
        labels.push(text(b.x + t.x, b.y + t.y, t.text, VN.text * 0.7, ink));
      if (d.title) labels.push(text(b.x + d.w / 2, b.y + 16, d.title, 16, ink, 600));
      continue;
    }
    if (node.type !== "vnset" && node.type !== "vnunion") continue;
    const d = node.data as VnAreaData;
    const colour = d.colour || vnColour(d.hue, theme);
    if (node.type === "vnset") {
      const r = b.w / 2;
      out.push(
        `<g data-id="${esc(node.id)}"><circle cx="${n(b.x + r)}" cy="${n(b.y + r)}" r="${n(r - VN.stroke / 2)}" style="fill:${colour};fill-opacity:${d.opacity};stroke:${d.stroke || colour};stroke-width:${VN.stroke};stroke-opacity:0.95"/></g>`,
      );
    }
    if (d.label)
      labels.push(
        text(
          b.x + d.tx,
          b.y + d.ty,
          d.label,
          VN.label,
          d.ink || (node.type === "vnset" && !themeOf(theme) ? colour : ink),
        ),
      );
  }
  return out.join("") + labels.join("");
}
