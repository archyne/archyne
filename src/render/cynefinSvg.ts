import type { AnyNode, CfItemData, CfPictureData, FlowEdge } from "../model/types";
import type { PaletteName } from "./boxModel";
import { CF, CF_FONT, CF_META, cfColours, cfLayout, type CfDomain } from "./cynefin";
import { esc, n } from "./svgText";

const QUARTERS: CfDomain[] = ["complex", "complicated", "chaotic", "clear"];

/**
 * A Cynefin framework: the domains in their colours, the fold, boundary
 * and cliff, Confusion, every domain's name and what is done there, the
 * transitions' arrows, and each item's badge. Geometry from
 * `render/cynefin.ts` by way of the nodes, which the canvas draws with too.
 */
export function cynefinMarkup(
  nodes: AnyNode[],
  _edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = cfColours(theme);
  const out: string[] = [];
  const text = (x: number, y: number, s: string, size: number, extra = "") =>
    `<text x="${n(x)}" y="${n(y + size * 0.35)}" text-anchor="middle" font-size="${size}" font-family="${esc(CF_FONT)}"${extra} style="fill:${c.ink}">${esc(s)}</text>`;
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "cfpicture" || !b) continue;
    const d = node.data as CfPictureData;
    const L = cfLayout(d.w, d.h);
    const g: string[] = [];
    for (const q of QUARTERS) {
      const l = L[q];
      g.push(
        `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" style="fill:${c[q]};fill-opacity:0.4"/>`,
      );
    }
    g.push(
      `<path d="${d.paths.fold}" style="fill:none;stroke:${c.line};stroke-width:2;stroke-dasharray:6 3"/>`,
      `<path d="${d.paths.boundary}" style="fill:none;stroke:${c.line};stroke-width:2;stroke-dasharray:6 3"/>`,
      `<path d="${d.paths.cliff}" style="fill:none;stroke:${c.line};stroke-width:4"/>`,
      `<path d="${d.paths.confusion}" style="fill:${c.confusion};fill-opacity:0.5;stroke:${c.line};stroke-width:1.5;stroke-dasharray:4 2"/>`,
    );
    for (const q of QUARTERS) {
      const l = L[q];
      g.push(
        text(
          l.cx,
          d.described ? l.cy - 30 : l.cy,
          q[0].toUpperCase() + q.slice(1),
          CF.domainFont,
          ` font-weight="700"`,
        ),
      );
      if (d.described) {
        g.push(
          text(l.cx, l.cy - 10, CF_META[q].model, CF.itemFont - 1, ` font-style="italic"`),
        );
        g.push(
          text(l.cx, l.cy + 5, CF_META[q].practice, CF.itemFont - 1, ` font-style="italic"`),
        );
      }
    }
    g.push(
      text(
        d.w / 2,
        d.described ? d.h / 2 - 10 : d.h / 2,
        "Confusion",
        CF.domainFont,
        ` font-weight="700"`,
      ),
    );
    if (d.described)
      g.push(
        text(
          d.w / 2,
          d.h / 2 + 8,
          CF_META.confusion.practice,
          CF.itemFont - 1,
          ` font-style="italic"`,
        ),
      );
    for (const o of d.overflow) {
      g.push(
        `<rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${CF.itemH}" rx="4" style="fill:${c[o.domain]};fill-opacity:0.6;stroke:${c.line};stroke-dasharray:3 2"/>` +
          text(o.x + o.w / 2, o.y + CF.itemH / 2, o.text, CF.itemFont),
      );
    }
    for (const a of d.arrows) {
      // The head drawn at the end, along the curve's last stretch.
      const m = /Q([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)$/.exec(a.d);
      let head = "";
      if (m) {
        const [qx, qy, ex, ey] = m.slice(1).map(Number);
        const t = Math.atan2(ey - qy, ex - qx);
        const p = (s: number) =>
          `${n(ex - Math.cos(t + s) * 8)},${n(ey - Math.sin(t + s) * 8)}`;
        head = `<path d="M${n(ex)},${n(ey)} L${p(0.45)} L${p(-0.45)} Z" style="fill:${c.line}"/>`;
      }
      g.push(`<path d="${a.d}" style="fill:none;stroke:${c.line};stroke-width:1.5"/>${head}`);
      if (a.label) g.push(text(a.lx, a.ly - 4, a.label, CF.itemFont - 1));
    }
    if (d.title)
      g.push(text(d.w / 2, -d.pad / 2, d.title, CF.domainFont + 2, ` font-weight="700"`));
    out.push(`<g transform="translate(${n(b.x + d.pad)} ${n(b.y + d.pad)})">${g.join("")}</g>`);
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "cfitem" || !b) continue;
    const d = node.data as CfItemData;
    out.push(
      `<g data-id="${esc(node.id)}"><rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="4" style="fill:${c[d.domain]};fill-opacity:0.95;stroke:${c.line}"/>` +
        text(b.x + b.w / 2, b.y + b.h / 2, d.label, CF.itemFont) +
        "</g>",
    );
  }
  return out.join("");
}
