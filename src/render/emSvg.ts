import type { AnyNode, EmFrameData, EmLanesData, FlowEdge } from "../model/types";
import { textMetrics } from "../textMetrics";
import { isLight, paletteOf, themeOf, type Paint } from "./paint";
import { EM, EM_COLOURS, EM_FONTS, arrowHead, frameText, relationLine } from "./eventmodeling";
import { esc, n } from "./svgText";

/**
 * An event model: the lanes, the relations, then the frames in Mermaid's
 * colours with their names and data. Geometry from
 * `render/eventmodeling.ts` by way of the nodes the layout placed, which
 * the canvas draws with too.
 */
export function emMarkup(
  nodes: AnyNode[],
  edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const c = paletteOf(theme);
  const metrics = textMetrics();
  const lane = themeOf(theme)
    ? [c.panel2, c.border]
    : isLight(theme)
      ? ["#fafafa", "#f0f0f0"]
      : ["#1a1c24", "#262935"];
  const font = (f: { family: string; size: number; weight: number }) =>
    ` font-size="${f.size}" font-family="${esc(f.family)}" font-weight="${f.weight}"`;
  const out: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "emlanes" || !b) continue;
    const d = node.data as EmLanesData;
    for (const l of d.lanes) {
      out.push(
        `<rect x="${n(b.x)}" y="${n(b.y + l.y)}" width="${n(d.width)}" height="${n(l.height)}" rx="3" style="fill:${lane[0]};stroke:${lane[1]}"/>` +
          `<text x="${n(b.x + EM.labelX)}" y="${n(b.y + l.y + EM.labelY)}"${font(EM_FONTS.lane)} style="fill:${c.text}">${esc(l.label)}</text>`,
      );
    }
  }
  for (const e of edges) {
    const s = boxes.get(e.source);
    const t = boxes.get(e.target);
    if (!s || !t) continue;
    const l = relationLine(s, t);
    out.push(
      `<path d="M${n(l.x1)},${n(l.y1)} L${n(l.x2)},${n(l.y2)}" style="fill:none;stroke:${c.edge};stroke-width:1.25"/>` +
        `<path d="${arrowHead(l)}" style="fill:${c.edge}"/>`,
    );
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "emframe" || !b) continue;
    const d = node.data as EmFrameData;
    const col = EM_COLOURS[d.entity];
    const text = frameText({ name: d.label, data: d.data }, metrics);
    const nameH = metrics.measure("X", EM_FONTS.name);
    const dataH = metrics.measure("X", EM_FONTS.data);
    // The text block centred in the box, as the canvas's flex box centres it.
    let y = b.y + (b.h - text.h) / 2;
    const parts: string[] = [];
    for (const line of text.name) {
      parts.push(
        `<text x="${n(b.x + b.w / 2)}" y="${n(y + nameH.ascent)}" text-anchor="middle"${font(EM_FONTS.name)} style="fill:#161827">${esc(line)}</text>`,
      );
      y += nameH.height;
    }
    if (text.data.length) y += 8;
    const left = b.x + EM.boxPad + EM.textPad;
    for (const line of text.data) {
      parts.push(
        `<text x="${n(left)}" y="${n(y + dataH.ascent)}"${font(EM_FONTS.data)} style="fill:#161827;white-space:pre">${esc(line)}</text>`,
      );
      y += dataH.height;
    }
    out.push(
      `<g data-id="${esc(node.id)}">` +
        `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="3" style="fill:${col.fill};stroke:${col.stroke};stroke-width:${d.reset ? 2 : 1}${d.reset ? ";stroke-dasharray:6 4" : ""}"/>` +
        parts.join("") +
        "</g>",
    );
  }
  return out.join("");
}
