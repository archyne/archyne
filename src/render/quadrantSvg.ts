import type { AnyNode, FlowEdge, QdChartData, QdPointData } from "../model/types";
import type { PaletteName } from "./boxModel";
import { QD_FONT, qdColours, type QdText } from "./quadrant";
import { esc, n } from "./svgText";

/**
 * A quadrant chart: the quadrants in their colours, the border, the labels
 * and title where Mermaid put them, and each point with its name under it.
 * Places from Mermaid's QuadrantBuilder by way of the nodes, which the
 * canvas draws with too.
 */
export function quadrantMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = qdColours(theme);
  const out: string[] = [];
  const label = (t: QdText, ox: number, oy: number, weight = 400) => {
    const x = ox + t.x;
    const y = oy + t.y + t.size * 0.8;
    const turn = t.rotation
      ? ` transform="rotate(${t.rotation} ${n(ox + t.x)} ${n(oy + t.y)})"`
      : "";
    return `<text x="${n(x)}" y="${n(y)}"${turn} text-anchor="middle" font-size="${t.size}" font-weight="${weight}" font-family="${esc(QD_FONT)}" style="fill:${c.ink}">${esc(t.text)}</text>`;
  };
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "qdchart" || !b) continue;
    const ch = (node.data as QdChartData).chart;
    ch.quadrants.forEach((q, i) =>
      out.push(
        `<rect x="${n(b.x + q.x)}" y="${n(b.y + q.y)}" width="${n(q.w)}" height="${n(q.h)}" style="fill:${c.fills[i]}"/>`,
      ),
    );
    for (const l of ch.borders) {
      out.push(
        `<path d="M${n(b.x + l.x1)},${n(b.y + l.y1)} L${n(b.x + l.x2)},${n(b.y + l.y2)}" style="stroke:${c.border};stroke-width:${l.width}"/>`,
      );
    }
    for (const q of ch.quadrants) out.push(label(q.text, b.x, b.y));
    for (const a of ch.axes) out.push(label(a, b.x, b.y));
    if (ch.title) out.push(label(ch.title, b.x, b.y, 600));
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "qdpoint" || !b) continue;
    const d = node.data as QdPointData;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    out.push(
      `<g data-id="${esc(node.id)}"><circle cx="${n(cx)}" cy="${n(cy)}" r="${n(d.radius)}" style="fill:${d.fill || c.point}"/>` +
        `<text x="${n(cx)}" y="${n(cy + d.radius + 13)}" text-anchor="middle" font-size="12" font-family="${esc(QD_FONT)}" style="fill:${c.ink}">${esc(d.label)}</text></g>`,
    );
  }
  return out.join("");
}
