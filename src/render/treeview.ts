/**
 * A tree view's picture, as data, for both drawings — the canvas adapts it,
 * `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: a row per node, the root `/` first, each
 * level indented by the same step, a line from each node back to its
 * parent's stem and a stem down from each folder to its last child;
 * descriptions in a column of their own to the right of every name; a
 * highlighted node on a band to the right edge.
 */
import type { TextMetrics } from "../textMetrics";

export const TV = {
  indent: 10,
  padX: 5,
  padY: 5,
  line: 1,
  font: 16,
  icon: 14,
  iconGap: 4,
  descGap: 16,
} as const;

export const TV_FONT = '"Segoe UI", system-ui, sans-serif';

export interface TvIn {
  id: string;
  name: string;
  depth: number;
  icon: boolean;
  desc?: string;
  highlight: boolean;
  children: TvIn[];
}

export interface TvRow {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TvPicture {
  w: number;
  h: number;
  lines: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  descs: Array<{ x: number; y: number; text: string }>;
  bands: Array<{ x: number; y: number; w: number; h: number }>;
}

/** Every row's box, and the lines, descriptions and highlights around them. */
export function treeView(
  root: TvIn,
  metrics: TextMetrics,
): { rows: TvRow[]; picture: TvPicture } {
  const rows: TvRow[] = [];
  const lines: TvPicture["lines"] = [];
  const at = new Map<string, TvRow & { right: number; mid: number }>();
  let y = 0;
  let w = 0;
  const visit = (n: TvIn) => {
    const x = n.depth * (TV.indent + TV.padX);
    const size = metrics.measure(n.name || " ", { family: TV_FONT, size: TV.font });
    const iconW = n.icon ? TV.icon + TV.iconGap : 0;
    const h = size.height + TV.padY * 2;
    const row = { id: n.id, x, y, w: size.width + TV.padX * 2 + iconW, h };
    rows.push(row);
    at.set(n.id, { ...row, right: x + TV.padX + iconW + size.width, mid: y + h / 2 });
    if (n.depth > 0) lines.push({ x1: x - TV.indent, y1: y + h / 2, x2: x, y2: y + h / 2 });
    w = Math.max(w, x + row.w);
    y += h;
    n.children.forEach(visit);
    if (n.children.length) {
      const last = at.get(n.children[n.children.length - 1].id)!;
      lines.push({
        x1: x + TV.padX,
        y1: row.y + h,
        x2: x + TV.padX,
        y2: last.mid + TV.line / 2,
      });
    }
  };
  visit(root);
  // The root has no line into it: Mermaid draws one, off the left of its picture.
  const descs: TvPicture["descs"] = [];
  const all: TvIn[] = [];
  const walk = (n: TvIn) => {
    all.push(n);
    n.children.forEach(walk);
  };
  walk(root);
  if (all.some((n) => n.desc)) {
    const x = Math.max(...[...at.values()].map((r) => r.right)) + TV.descGap;
    for (const n of all) {
      if (!n.desc) continue;
      descs.push({ x, y: at.get(n.id)!.mid, text: n.desc });
      w = Math.max(
        w,
        x + metrics.measure(n.desc, { family: TV_FONT, size: TV.font }).width + TV.padX,
      );
    }
  }
  const bands = all
    .filter((n) => n.highlight)
    .map((n) => {
      const r = at.get(n.id)!;
      return { x: r.x, y: r.y + 1, w: w - r.x + 8, h: r.h - 2 };
    });
  for (const b of bands) w = Math.max(w, b.x + b.w + 2);
  return { rows, picture: { w, h: y, lines, descs, bands } };
}
