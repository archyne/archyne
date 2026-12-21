import type { AnyNode, FlowEdge, GitBranchData, GitCommitData } from "../model/types";
import { textMetrics } from "../textMetrics";
import { PALETTE, type PaletteName } from "./boxModel";
import {
  GT,
  GT_FONTS,
  commitParts,
  inkOn,
  laneColour,
  linkPath,
  shownTag,
  type Part,
} from "./gitgraph";
import { esc, n } from "./svgText";

/** A commit's mark, as SVG, centred on (`x`, `y`). */
function partsMarkup(parts: Part[], x: number, y: number): string {
  return parts
    .map((p) => {
      if (p.tag === "circle") {
        const stroke = p.stroke ? `;stroke:${p.stroke};stroke-width:2` : "";
        return `<circle cx="${n(x + p.cx)}" cy="${n(y + p.cy)}" r="${n(p.r)}" style="fill:${p.fill}${stroke}"/>`;
      }
      if (p.tag === "rect") {
        return `<rect x="${n(x + p.x)}" y="${n(y + p.y)}" width="${n(p.w)}" height="${n(p.h)}" style="fill:${p.fill}"/>`;
      }
      return `<path transform="translate(${n(x)},${n(y)})" d="${p.d}" style="fill:none;stroke:${p.stroke};stroke-width:1.5"/>`;
    })
    .join("");
}

/**
 * A git graph: every lane from its branch's label, every link, every commit
 * with its id under it (beside it when the history runs down) and its tag
 * over it, and the labels. Geometry from `render/gitgraph.ts` and the places
 * the layout gave, which the canvas draws with too. Ids and tags reach past
 * the commits, so how far the drawing reaches is returned with it.
 */
export function gitMarkup(
  nodes: AnyNode[],
  edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: PaletteName,
  vertical: boolean,
  reversed: boolean,
): { markup: string; extent: Array<[number, number]> } {
  const metrics = textMetrics();
  const c = PALETTE[theme];
  const extent: Array<[number, number]> = [];
  const centre = (id: string) => {
    const b = boxes.get(id);
    return b ? { x: b.x + GT.r, y: b.y + GT.r } : null;
  };
  /** One line of text, its middle at (`x`, `mid`). */
  const text = (
    s: string,
    x: number,
    mid: number,
    font: { family: string; size: number; weight: number },
    anchor: "start" | "middle",
    fill: string,
  ) => {
    const m = metrics.measure(s, font);
    const left = anchor === "middle" ? x - m.width / 2 : x;
    extent.push([left, mid - m.height / 2], [left + m.width, mid + m.height / 2]);
    return (
      `<text x="${n(x)}" y="${n(mid - m.height / 2 + m.ascent)}" font-size="${font.size}" font-family="${esc(font.family)}"` +
      ` font-weight="${font.weight}"${anchor === "middle" ? ` text-anchor="middle"` : ""} style="fill:${fill}">${esc(s)}</text>`
    );
  };

  const lanes: string[] = [];
  const labels: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (node.type !== "gtbranch" || !b) continue;
    const d = node.data as GitBranchData;
    const colour = laneColour(d.lane, theme);
    // The lane, from the label on, the way the history runs.
    const [x1, y1, x2, y2] = vertical
      ? reversed
        ? [b.x + b.w / 2, b.y, b.x + b.w / 2, b.y - d.length]
        : [b.x + b.w / 2, b.y + b.h, b.x + b.w / 2, b.y + b.h + d.length]
      : [b.x + b.w, b.y + b.h / 2, b.x + b.w + d.length, b.y + b.h / 2];
    lanes.push(
      `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" style="stroke:${colour};stroke-width:2;opacity:0.35"/>`,
    );
    extent.push([x2, y2]);
    labels.push(
      `<rect data-id="${esc(node.id)}" x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" rx="4" style="fill:${colour}"/>` +
        text(d.label, b.x + b.w / 2, b.y + b.h / 2, GT_FONTS.branch, "middle", inkOn(colour)),
    );
  }

  const links = edges
    .map((e) => {
      const a = centre(e.source);
      const b = centre(e.target);
      const gt = e.data?.gt;
      if (!a || !b || !gt) return "";
      const dash = gt.mode === "pick" ? ";stroke-dasharray:4 4" : "";
      return `<path data-id="${esc(e.id)}" d="${linkPath(a, b, gt.cross ?? "target", vertical)}" style="fill:none;stroke:${laneColour(gt.lane, theme)};stroke-width:2${dash}"/>`;
    })
    .join("");

  const commits: string[] = [];
  for (const node of nodes) {
    const at = centre(node.id);
    if (node.type !== "gtcommit" || !at) continue;
    const d = node.data as GitCommitData;
    const colour = laneColour(d.lane, theme);
    let out = `<g data-id="${esc(node.id)}">${partsMarkup(commitParts(d.kind, d.commitType, colour, theme), at.x, at.y)}`;
    if (d.label) {
      out += vertical
        ? text(d.label, at.x + GT.r + 8, at.y, GT_FONTS.id, "start", c.text)
        : text(
            d.label,
            at.x,
            at.y + GT.r + 4 + GT_FONTS.id.size * 0.7,
            GT_FONTS.id,
            "middle",
            c.text,
          );
    }
    const tag = shownTag(d);
    if (tag) {
      const m = metrics.measure(tag, GT_FONTS.tag);
      const w = m.width + 12;
      const h = m.height + 4;
      const top = at.y - GT.r - 6 - h;
      out +=
        `<rect x="${n(at.x - w / 2)}" y="${n(top)}" width="${n(w)}" height="${n(h)}" rx="3" style="fill:${c.nodeFill};stroke:${colour};stroke-width:1"/>` +
        text(tag, at.x, top + h / 2, GT_FONTS.tag, "middle", c.text);
      extent.push([at.x - w / 2, top]);
    }
    commits.push(out + "</g>");
  }
  return { markup: lanes.join("") + links + commits.join("") + labels.join(""), extent };
}
