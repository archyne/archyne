import type { AnyNode, FlowEdge, PiPictureData, PiSliceData } from "../model/types";
import { onSlice, paletteOf, type Paint } from "./paint";
import { PI, PI_FONT, piColour, piRim } from "./pie";
import { esc, n } from "./svgText";

/**
 * A pie chart: each slice's wedge with its share, the ring round them, the
 * title over them and the legend beside them. Geometry from `render/pie.ts`
 * by way of the nodes, which the canvas draws with too.
 */
export function pieMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const c = paletteOf(theme);
  const font = `font-family="${esc(PI_FONT)}"`;
  const wedges: string[] = [];
  const rest: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `transform="translate(${n(b.x)} ${n(b.y)})"`;
    if (node.type === "pislice") {
      const d = node.data as PiSliceData;
      if (!d.path) continue;
      wedges.push(
        `<g data-id="${esc(node.id)}" ${at}><path d="${d.path}" style="fill:${piColour(d.colour, theme, d.own)};stroke:${piRim(d.colour, theme, d.own)};stroke-width:2"/>` +
          `<text x="${n(d.tx)}" y="${n(d.ty + 6)}" text-anchor="middle" font-size="17" ${font} style="fill:${onSlice(theme, d.own)}">${esc(d.share)}</text></g>`,
      );
    }
    if (node.type === "pipicture") {
      const d = node.data as PiPictureData;
      const m = PI.size / 2;
      rest.push(
        `<g ${at}><circle cx="${m}" cy="${m}" r="${m - PI.margin + 1}" style="fill:none;stroke:${c.text};stroke-width:2"/>`,
      );
      if (d.title)
        rest.push(
          `<text x="${m}" y="25" text-anchor="middle" font-size="25" ${font} style="fill:${c.text}">${esc(d.title)}</text>`,
        );
      d.legend.forEach((l, k) =>
        rest.push(
          `<rect x="${n(l.x)}" y="${n(l.y)}" width="${PI.legendBox}" height="${PI.legendBox}" style="fill:${piColour(k, theme, l.own)}"/>` +
            `<text x="${n(l.x + PI.legendBox + PI.legendGap)}" y="${n(l.y + PI.legendBox - PI.legendGap)}" font-size="17" ${font} style="fill:${c.text}">${esc(l.text)}</text>`,
        ),
      );
      rest.push("</g>");
    }
  }
  return wedges.join("") + rest.join("");
}
