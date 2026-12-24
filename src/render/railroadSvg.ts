import type { AnyNode, FlowEdge, RrRuleData } from "../model/types";
import type { PaletteName } from "./boxModel";
import { RR, RR_FONT, rrColours } from "./railroad";
import { esc, n } from "./svgText";

/**
 * A railroad diagram: the title, then each rule — its name, markers and
 * track, boxes for terminals, non-terminals and specials. Geometry from
 * `render/railroad.ts` by way of the nodes, which the canvas draws with.
 */
export function railroadMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = rrColours(theme);
  const font = `font-size="${RR.font}" font-family="${esc(RR_FONT)}"`;
  const out: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    if (node.type === "rrtitle") {
      out.push(
        `<text x="${n(b.x)}" y="${n(b.y + 17)}" font-size="16" font-weight="600" font-family="Segoe UI, system-ui, sans-serif" style="fill:${c.ink}">${esc(String(node.data.label))}</text>`,
      );
      continue;
    }
    if (node.type !== "rrrule") continue;
    const d = (node.data as RrRuleData).drawing;
    const g: string[] = [];
    for (const l of d.lines)
      g.push(`<path d="${l}" style="fill:none;stroke:${c.line};stroke-width:2"/>`);
    for (const x of d.boxes) {
      g.push(
        `<rect x="${n(x.x)}" y="${n(x.y)}" width="${n(x.w)}" height="${n(x.h)}" rx="${x.kind === "terminal" ? 10 : 0}" style="fill:${c[x.kind]};stroke:${x.kind === "special" ? c.specialStroke : c.line};stroke-width:2"/>` +
          `<text x="${n(x.x + x.w / 2)}" y="${n(x.y + x.h / 2 + RR.font * 0.35)}" text-anchor="middle" ${font} style="fill:${c.ink}">${esc(x.text)}</text>`,
      );
    }
    for (const m of d.markers)
      g.push(`<circle cx="${n(m.x)}" cy="${n(m.y)}" r="${RR.marker}" style="fill:${c.line}"/>`);
    g.push(
      `<text x="${n(d.name.x)}" y="${n(d.name.y + RR.font * 0.35)}" ${font} font-weight="700" style="fill:${c.name}">${esc(d.name.text)}</text>`,
    );
    out.push(
      `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)} ${n(b.y)})">${g.join("")}</g>`,
    );
  }
  return out.join("");
}
