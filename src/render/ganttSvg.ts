import type { AnyNode, FlowEdge, GnChartData, GnTaskData } from "../model/types";
import { PALETTE, type PaletteName } from "./boxModel";
import { GN, bandColour, taskColours } from "./gantt";
import { esc, n } from "./svgText";

/**
 * A gantt chart: the section bands, excluded days, grid and axis, the
 * section names and title, then each task's bar (a milestone's diamond)
 * with its name inside or beside it. Geometry from `render/gantt.ts` by way
 * of the nodes the layout placed, which the canvas draws with too.
 */
export function ganttMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = PALETTE[theme];
  const out: string[] = [];
  const font = `font-family="Segoe UI, system-ui, sans-serif"`;
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "gnchart" || !b) continue;
    const ch = (node.data as GnChartData).chart;
    const at = (x: number, y: number) => `x="${n(b.x + x)}" y="${n(b.y + y)}"`;
    for (const band of ch.bands) {
      out.push(
        `<rect ${at(0, band.y)} width="${n(ch.w)}" height="${n(band.h)}" style="fill:${bandColour(band.style, theme)}"/>`,
      );
    }
    for (const e of ch.excluded) {
      out.push(
        `<rect ${at(e.x, GN.top - GN.gap)} width="${n(e.w)}" height="${n(ch.axisY - GN.top)}" style="fill:${c.text};opacity:0.1"/>`,
      );
    }
    for (const t of ch.ticks) {
      out.push(
        `<path d="M${n(b.x + t.x)},${n(b.y + GN.top - GN.gap)} V${n(b.y + ch.axisY)}" style="stroke:${c.text};stroke-opacity:0.25"/>` +
          `<text ${at(t.x, ch.axisY + 16)} text-anchor="middle" font-size="10" ${font} style="fill:${c.text}">${esc(t.label)}</text>`,
      );
    }
    for (const s of ch.sections) {
      out.push(
        `<text ${at(10, s.y + 4)} font-size="11" font-weight="600" ${font} style="fill:${c.text}">${esc(s.label)}</text>`,
      );
    }
    if (ch.title) {
      out.push(
        `<text ${at(ch.w / 2, GN.titleY)} text-anchor="middle" font-size="18" font-weight="600" ${font} style="fill:${c.text}">${esc(ch.title)}</text>`,
      );
    }
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "gntask" || !b) continue;
    const d = node.data as GnTaskData;
    const col = taskColours(d);
    const paint = `style="fill:${col.fill};stroke:${col.stroke}"`;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const shape = d.milestone
      ? `<rect x="${n(b.x + 3)}" y="${n(b.y + 3)}" width="${n(b.w - 6)}" height="${n(b.h - 6)}" rx="2" transform="rotate(45 ${n(cx)} ${n(cy)})" ${paint}/>`
      : `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="${d.vert ? 1 : 3}" ${paint}/>`;
    const [x, anchor, ink]: [number, string, string] = d.vert
      ? [cx, "middle", c.text]
      : d.labelAt === "in"
        ? [cx, "middle", col.ink]
        : d.labelAt === "left"
          ? [b.x - 5, "end", c.text]
          : [b.x + b.w + 5, "start", c.text];
    out.push(
      `<g data-id="${esc(node.id)}">${shape}<text x="${n(x)}" y="${n(d.vert ? b.y - 4 : cy + 4)}" text-anchor="${anchor}" font-size="${GN.font}" ${font} style="fill:${ink}">${esc(d.label)}</text></g>`,
    );
  }
  return out.join("");
}
