import type {
  AnyNode,
  FlowEdge,
  JyFaceData,
  JyPictureData,
  JySectionData,
  JyTaskData,
} from "../model/types";
import { onSlice, paletteOf, type Paint } from "./paint";
import { JY, JY_FONT, jyActorColour, jyMouth, jySectionFill } from "./journey";
import { esc, n } from "./svgText";

/** Lines of text centred in a w × h box. */
function lines(text: string[], w: number, h: number, ink: string): string {
  const first = 0.35 - (text.length - 1) * 0.6;
  return (
    `<text x="${n(w / 2)}" y="${n(h / 2)}" text-anchor="middle" font-size="${JY.fontSize}" style="fill:${ink}">` +
    text
      .map(
        (l, i) =>
          `<tspan x="${n(w / 2)}" dy="${i === 0 ? `${n(first)}em` : "1.2em"}">${esc(l)}</tspan>`,
      )
      .join("") +
    "</text>"
  );
}

/**
 * A user journey: the title and actors' legend, each section's band, each
 * task's box with its actors' dots, its dashed line down to its face, and
 * the arrow of time. Geometry from `render/journey.ts` by way of the nodes,
 * which the canvas draws with too.
 */
export function journeyMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const c = paletteOf(theme);
  const back: string[] = [];
  const front: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `transform="translate(${n(b.x)} ${n(b.y)})"`;
    if (node.type === "jypicture") {
      const d = node.data as JyPictureData;
      back.push(`<g ${at}>`);
      if (d.title)
        back.push(
          `<text x="${n(d.left)}" y="25" font-size="20" font-weight="bold" style="fill:${c.text}">${esc(d.title)}</text>`,
        );
      d.actors.forEach((a, k) => {
        const y = JY.legendY + k * JY.legendRow;
        back.push(
          `<circle cx="20" cy="${y}" r="7" style="fill:${jyActorColour(k)};stroke:#000"/>`,
          `<text x="40" y="${y + 5}" font-size="14" style="fill:${c.text}">${esc(a)}</text>`,
        );
      });
      for (const x of d.drops)
        back.push(
          `<line x1="${n(x)}" y1="${JY.taskY}" x2="${n(x)}" y2="${JY.bottom}" stroke-dasharray="4 2" style="stroke:${c.text};stroke-opacity:0.5"/>`,
        );
      const e = d.arrowEnd;
      const y = JY.arrowY;
      back.push(
        `<path d="M${n(d.left)},${y} H${n(e)} M${n(e - 10)},${y - 7} L${n(e + 2)},${y} L${n(e - 10)},${y + 7}" style="fill:none;stroke:${c.text};stroke-width:4"/>`,
        "</g>",
      );
    } else if (node.type === "jysection" || node.type === "jytask") {
      const d = node.data as JySectionData | JyTaskData;
      const people =
        node.type === "jytask"
          ? (d as JyTaskData).people
              .map(
                (p, k) =>
                  `<circle cx="${14 + k * 10}" cy="0" r="7" style="fill:${jyActorColour(p.colour)};stroke:#000"/>`,
              )
              .join("")
          : "";
      front.push(
        `<g data-id="${esc(node.id)}" ${at} font-family="${esc(JY_FONT)}"><rect class="hb" width="${n(b.w)}" height="${n(b.h)}" rx="3" style="fill:${jySectionFill(d.fill, theme, d.own)}"/>${people}${lines(d.lines, b.w, b.h, onSlice(theme, d.own))}</g>`,
      );
    } else if (node.type === "jyface") {
      const d = node.data as JyFaceData;
      const r = JY.faceR;
      front.push(
        `<g transform="translate(${n(b.x + r)} ${n(b.y + r)})"><circle r="${r - 1}" style="fill:#fff8dc;stroke:#999999;stroke-width:2"/>` +
          `<circle cx="${n(-r / 3)}" cy="${n(-r / 3)}" r="1.5" style="fill:#666666"/><circle cx="${n(r / 3)}" cy="${n(-r / 3)}" r="1.5" style="fill:#666666"/>` +
          `<path d="${jyMouth(d.score)}" style="fill:none;stroke:#666666;stroke-width:1.5"/></g>`,
      );
    }
  }
  return back.join("") + front.join("");
}
