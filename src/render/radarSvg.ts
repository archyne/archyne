import type { AnyNode, FlowEdge, RdCurveData, RdPictureData } from "../model/types";
import { paletteOf, type Paint } from "./paint";
import { RD, RD_C, RD_FONT, RD_LEGEND, rdAxis, rdColour, rdRings } from "./radar";
import { esc, n } from "./svgText";

/**
 * A radar chart: the rings, the axes with their labels, each curve, the
 * title and the legend. Geometry from `render/radar.ts` by way of the
 * nodes, which the canvas draws with too; the points the canvas drags a
 * curve by are not drawn, as Mermaid draws none.
 */
export function radarMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const c = paletteOf(theme);
  const font = `font-family="${esc(RD_FONT)}"`;
  const back: string[] = [];
  const shapes: string[] = [];
  const front: string[] = [];
  const text = (x: number, y: number, size: number, attrs: string, s: string) =>
    `<text x="${n(x)}" y="${n(y)}" font-size="${size}" ${font} ${attrs} style="fill:${c.text}">${esc(s)}</text>`;
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `transform="translate(${n(b.x)} ${n(b.y)})"`;
    if (node.type === "rdpicture") {
      const d = node.data as RdPictureData;
      const ring = `style="fill:${c.text};fill-opacity:0.05;stroke:${c.text};stroke-opacity:0.3"`;
      back.push(`<g ${at}>`);
      for (const r of rdRings(d.axes.length, d.ticks, d.polygon))
        back.push(
          d.polygon
            ? `<polygon points="${r}" ${ring}/>`
            : `<circle cx="${RD_C}" cy="${RD_C}" r="${r}" ${ring}/>`,
        );
      d.axes.forEach((label, i) => {
        const a = rdAxis(i, d.axes.length);
        back.push(
          `<line x1="${RD_C}" y1="${RD_C}" x2="${n(a.x2)}" y2="${n(a.y2)}" style="stroke:${c.text};stroke-width:2"/>`,
          text(
            a.lx,
            a.ly,
            12,
            `text-anchor="${a.anchor}" dominant-baseline="${a.baseline}"`,
            label,
          ),
        );
      });
      back.push("</g>");
      front.push(`<g ${at}>`);
      if (d.title)
        front.push(
          text(RD_C, 0, 16, `text-anchor="middle" dominant-baseline="hanging"`, d.title),
        );
      d.legend.forEach((label, k) => {
        const y = RD_LEGEND.y + k * RD.legendRow;
        front.push(
          `<rect x="${n(RD_LEGEND.x)}" y="${n(y)}" width="${RD.legendBox}" height="${RD.legendBox}" style="fill:${rdColour(k, theme, d.own?.[k])};fill-opacity:0.5;stroke:${rdColour(k, theme, d.own?.[k])}"/>`,
          text(RD_LEGEND.x + 16, y, 12, `dominant-baseline="hanging"`, label),
        );
      });
      front.push("</g>");
    }
    if (node.type === "rdcurve") {
      const d = node.data as RdCurveData;
      if (d.path)
        shapes.push(
          `<g data-id="${esc(node.id)}" ${at}><path d="${d.path}" style="fill:${rdColour(d.curve, theme, d.own)};fill-opacity:0.5;stroke:${rdColour(d.curve, theme, d.own)};stroke-width:2"/></g>`,
        );
    }
  }
  return back.join("") + shapes.join("") + front.join("");
}
