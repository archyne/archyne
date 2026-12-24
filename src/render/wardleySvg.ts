import type { AnyNode, FlowEdge, WlMapData, WlNodeData } from "../model/types";
import type { PaletteName } from "./boxModel";
import { WL, WL_FONT, acceleratorPath, between, wlColours } from "./wardley";
import { esc, n } from "./svgText";

/**
 * A Wardley map: axes, stages, pipelines, evolve arrows and the rest of
 * the frame, then the links, then each component's mark and name and each
 * note. Geometry from `render/wardley.ts` by way of the nodes the layout
 * placed, which the canvas draws with too.
 */
export function wardleyMarkup(
  nodes: AnyNode[],
  edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
): string {
  const c = wlColours(theme);
  const out: string[] = [];
  const font = (size: number, weight = 400) =>
    `font-size="${size}" font-weight="${weight}" font-family="${esc(WL_FONT)}"`;
  const text = (
    x: number,
    y: number,
    s: string,
    size: number,
    weight = 400,
    anchor = "middle",
  ) =>
    `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" ${font(size, weight)} style="fill:${c.ink}">${esc(s)}</text>`;
  const line = (l: { x1: number; y1: number; x2: number; y2: number }, style: string) =>
    `<path d="M${n(l.x1)},${n(l.y1)} L${n(l.x2)},${n(l.y2)}" style="fill:none;${style}"/>`;
  const head = (l: { x1: number; y1: number; x2: number; y2: number }, colour: string) => {
    const a = Math.atan2(l.y2 - l.y1, l.x2 - l.x1);
    const p = (s: number) =>
      `${n(l.x2 - Math.cos(a + s) * 7)},${n(l.y2 - Math.sin(a + s) * 7)}`;
    return `<path d="M${n(l.x2)},${n(l.y2)} L${p(0.45)} L${p(-0.45)} Z" style="fill:${colour}"/>`;
  };
  const centre = new Map<string, { x: number; y: number }>();
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (b) centre.set(node.id, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    if (node.type !== "wlmap" || !b) continue;
    const d = node.data as WlMapData;
    const m = d.map;
    const P = WL.pad;
    const o = (l: { x1: number; y1: number; x2: number; y2: number }) => ({
      x1: b.x + l.x1,
      y1: b.y + l.y1,
      x2: b.x + l.x2,
      y2: b.y + l.y2,
    });
    out.push(line(o({ x1: P, y1: m.h - P, x2: m.w - P, y2: m.h - P }), `stroke:${c.line}`));
    out.push(line(o({ x1: P, y1: P, x2: P, y2: m.h - P }), `stroke:${c.line}`));
    for (const x of m.bounds) {
      out.push(
        line(
          o({ x1: x, y1: P, x2: x, y2: m.h - P }),
          `stroke:${c.line};stroke-dasharray:5 5;opacity:0.6`,
        ),
      );
    }
    for (const s of m.stages)
      out.push(text(b.x + s.x, b.y + m.h - P / 1.5, s.label, WL.axisFont - 2));
    out.push(text(b.x + m.w / 2, b.y + m.h - P / 4, d.xLabel, WL.axisFont, 700));
    out.push(
      `<g transform="rotate(-90 ${n(b.x + P / 3)} ${n(b.y + m.h / 2)})">${text(b.x + P / 3, b.y + m.h / 2, d.yLabel, WL.axisFont, 700)}</g>`,
    );
    if (m.title) out.push(text(b.x + m.w / 2, b.y + P / 2, m.title, WL.axisFont * 1.05, 700));
    for (const p of m.pipelines) {
      out.push(
        `<rect x="${n(b.x + p.x)}" y="${n(b.y + p.y)}" width="${n(p.w)}" height="${n(p.h)}" rx="4" style="fill:none;stroke:${c.line};stroke-width:1.5"/>`,
      );
    }
    for (const s of m.steps) out.push(line(o(s), `stroke:${c.line};stroke-dasharray:4 4`));
    for (const t of m.trends) {
      out.push(line(o(t), `stroke:${c.evolve};stroke-dasharray:4 4`) + head(o(t), c.evolve));
    }
    for (const a of m.accelerators) {
      out.push(
        `<path d="${acceleratorPath(b.x + a.x, b.y + a.y, a.de)}" style="fill:none;stroke:${c.line}"/>` +
          text(b.x + a.x + 30, b.y + a.y + 30, a.label, WL.labelFont),
      );
    }
    for (const a of m.annotations) {
      out.push(
        `<circle cx="${n(b.x + a.x)}" cy="${n(b.y + a.y)}" r="10" style="fill:${c.fill};stroke:${c.line};stroke-width:1.5"/>` +
          text(b.x + a.x, b.y + a.y + 3.5, String(a.n), 10, 700),
      );
    }
  }
  for (const e of edges) {
    const a = centre.get(e.source);
    const b = centre.get(e.target);
    const wl = e.data?.wl;
    if (!a || !b || !wl) continue;
    const r = (id: string) =>
      nodes.find((x) => x.id === id)?.data.role === "pipeline"
        ? (WL.r * 1.6) / Math.SQRT2
        : WL.r;
    const l = between(a, b, r(e.source), r(e.target));
    let s = line(l, `stroke:${c.line}${wl.dashed ? ";stroke-dasharray:6 6" : ""}`);
    if (wl.flow === "forward" || wl.flow === "bidirectional") s += head(l, c.line);
    if (wl.flow === "backward" || wl.flow === "bidirectional") {
      s += head({ x1: l.x2, y1: l.y2, x2: l.x1, y2: l.y1 }, c.line);
    }
    if (wl.label) s += text((l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2 - 6, wl.label, WL.labelFont);
    out.push(s);
  }
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    if (node.type === "wlnote") {
      out.push(text(b.x, b.y + 13, String(node.data.label), WL.noteFont, 700, "start"));
      continue;
    }
    if (node.type !== "wlnode") continue;
    const d = node.data as WlNodeData;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const parts: string[] = [];
    if (d.role === "anchor") {
      parts.push(text(cx, cy + 3.5, d.label, WL.labelFont, 700));
    } else {
      if (d.strategy) {
        const fill = {
          build: "#eeeeee",
          buy: "#cccccc",
          outsource: "#666666",
          market: "#ffffff",
        }[d.strategy];
        parts.push(
          `<circle cx="${n(cx)}" cy="${n(cy)}" r="${WL.r * 2}" style="fill:${fill};stroke:${c.line}"/>`,
        );
      }
      const s = WL.r * 1.6;
      parts.push(
        d.role === "pipeline"
          ? `<rect x="${n(cx - s / 2)}" y="${n(cy - s / 2)}" width="${n(s)}" height="${n(s)}" style="fill:${c.fill};stroke:${c.line}"/>`
          : `<circle cx="${n(cx)}" cy="${n(cy)}" r="${WL.r}" style="fill:${c.fill};stroke:${c.line}"/>`,
      );
      if (d.inertia) {
        const x = cx + WL.r + 15 + (d.strategy ? WL.r + 10 : 0);
        parts.push(
          `<path d="M${n(x)},${n(cy - WL.r)} V${n(cy + WL.r)}" style="stroke:${c.line};stroke-width:6"/>`,
        );
      }
      parts.push(text(cx + d.dx, cy + d.dy, d.label, WL.labelFont, 400, "start"));
    }
    out.push(`<g data-id="${esc(node.id)}">${parts.join("")}</g>`);
  }
  return out.join("");
}
