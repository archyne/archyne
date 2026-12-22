import type { AnyNode, FlowEdge, PkBlockData, PkChartData } from "../model/types";
import type { PaletteName } from "./boxModel";
import { pkColours } from "./packet";
import { esc, n } from "./svgText";

const FONT = `font-family="Segoe UI, system-ui, sans-serif"`;

/**
 * A packet diagram: each field's box with its label, its first and last
 * bit over it, and the title under the rows. Places from `render/packet.ts`
 * by way of the nodes, which the canvas draws with too.
 */
export function packetMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = pkColours(theme);
  const text = (x: number, y: number, s: string | number, size: number, anchor: string) =>
    `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" font-size="${size}" ${FONT} style="fill:${c.ink}">${esc(String(s))}</text>`;
  const out: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    if (node.type === "pkchart") {
      const d = node.data as PkChartData;
      if (d.title) out.push(text(b.x + d.w / 2, b.y + d.titleY + 5, d.title, 14, "middle"));
      continue;
    }
    if (node.type !== "pkblock") continue;
    const d = node.data as PkBlockData;
    let s = `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" style="fill:${c.fill};stroke:${c.stroke}"/>`;
    s += text(b.x + b.w / 2, b.y + b.h / 2 + 4, d.label, 12, "middle");
    if (d.showBits) {
      if (d.lead === d.trail) s += text(b.x + b.w / 2, b.y - 3, d.lead, 10, "middle");
      else
        s +=
          text(b.x, b.y - 3, d.lead, 10, "start") +
          text(b.x + b.w, b.y - 3, d.trail, 10, "end");
    }
    out.push(`<g data-id="${esc(node.id)}">${s}</g>`);
  }
  return out.join("");
}
