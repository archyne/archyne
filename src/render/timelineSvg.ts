import type { AnyNode, TimelinePeriodData, TimelineSectionData } from "../model/types";
import { paletteOf, type Paint } from "./paint";
import type { TextStack } from "./renderSvg";
import { esc, n } from "./svgText";
import { periodParts, sectionColours, TL, TL_FONTS } from "./timeline";

/**
 * A timeline: each period's name, its stretch of the axis, its dot and its
 * events; each section's band; the title. Geometry from `render/timeline.ts`,
 * which the canvas draws with too; colours inline, as for the mindmap.
 */
export function timelineMarkup(
  nodes: AnyNode[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
  textStack: TextStack,
): string {
  const c = paletteOf(theme);
  const box = (r: { x: number; y: number; w: number; h: number }, style: string) =>
    `<rect class="mmo" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" rx="6" style="${style}"/>`;
  const words = (
    text: string,
    r: { x: number; y: number; w: number; h: number },
    font: { family: string; size: number; weight: number },
    align: "middle" | "start" = "middle",
  ) =>
    textStack([{ text, font, align }], {
      x: r.x + TL.padX,
      width: r.w - TL.padX * 2,
      top: r.y,
      height: r.h,
      place: "centre",
    });

  // Lines first, so a neighbour's stretch of axis never crosses a name.
  const lines: string[] = [];
  const drawn: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)},${n(b.y)})">`;
    if (node.type === "tlperiod") {
      const d = node.data as TimelinePeriodData;
      const colour = sectionColours(d.sectionIndex, theme, d.own);
      const parts = periodParts(b.w, d.events.length, d.direction, d.headerW ?? TL.minWidth);
      const [x1, y1, x2, y2] = parts.axis;
      lines.push(
        `<g transform="translate(${n(b.x)},${n(b.y)})">` +
          `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" style="stroke:${c.edge};stroke-width:2"/>` +
          (parts.connector
            ? `<line x1="${n(parts.connector[0])}" y1="${n(parts.connector[1])}" x2="${n(parts.connector[2])}" y2="${n(parts.connector[3])}" style="stroke:${colour.line};stroke-width:1.5;stroke-dasharray:3 3"/>`
            : "") +
          `<circle cx="${n(parts.dot[0])}" cy="${n(parts.dot[1])}" r="5" style="fill:${colour.line};stroke:${c.bg};stroke-width:2"/>` +
          `</g>`,
      );
      const events = parts.events
        .map(
          (r, i) =>
            box(r, `fill:${c.nodeFill};stroke:${colour.line};stroke-width:1`) +
            words(d.events[i] ?? "", r, TL_FONTS.event),
        )
        .join("");
      drawn.push(
        at +
          box(parts.header, `fill:${colour.fill};stroke:${colour.line};stroke-width:2`) +
          words(d.label, parts.header, TL_FONTS.period) +
          events +
          `</g>`,
      );
    } else if (node.type === "tlsection") {
      const d = node.data as TimelineSectionData;
      const colour = sectionColours(d.sectionIndex, theme, d.own);
      const r = { x: 0, y: 0, w: b.w, h: b.h };
      drawn.push(
        at +
          box(r, `fill:${colour.rootFill};stroke:none`) +
          `<line x1="3" y1="${n(b.h - 1.5)}" x2="${n(b.w - 3)}" y2="${n(b.h - 1.5)}" style="stroke:${colour.line};stroke-width:3"/>` +
          words(d.label, r, TL_FONTS.section, "start") +
          `</g>`,
      );
    } else if (node.type === "tltitle") {
      drawn.push(
        at +
          words(String(node.data.label), { x: 0, y: 0, w: b.w, h: b.h }, TL_FONTS.title) +
          `</g>`,
      );
    }
  }
  return lines.join("") + drawn.join("");
}
