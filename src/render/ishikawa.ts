/**
 * A fishbone (Ishikawa) diagram's picture, as data, for both drawings — the
 * canvas adapts it, `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: the effect in the head on the right, the
 * spine running left from it, each category a bone slanting off the spine —
 * the first above, the next below, and so on in pairs — and its causes along
 * the bone, written to its left, a cause's own causes indented under it.
 */
import type { TextMetrics } from "../textMetrics";

const FAMILY = '"Segoe UI", system-ui, sans-serif';
export const IK_FONTS = {
  head: { family: FAMILY, size: 14, weight: 600 },
  category: { family: FAMILY, size: 13, weight: 600 },
  cause: { family: FAMILY, size: 12, weight: 400 },
} as const;

export const IK = {
  /** One cause's row along a bone. */
  rowH: 24,
  /** A bone's least height off the spine. */
  boneMin: 96,
  /** How far a bone leans back for each unit it rises. */
  slant: 0.45,
  /** From the spine to the first bone; between one pair's writing and the next bone. */
  lead: 40,
  pairGap: 36,
  /** From a bone to the end of a cause's tick, and the indent of a cause's own causes. */
  tick: 10,
  indent: 16,
  headPadX: 14,
  headH: 44,
  catPadX: 10,
  catH: 28,
} as const;

/** A node of the tree, as the layout needs it. */
export interface IkTree {
  id: string;
  text: string;
  children: IkTree[];
}

export interface IkBox {
  x: number;
  y: number;
  w: number;
  h: number;
  role: "head" | "category" | "cause";
  depth: number;
}

export type IkLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  role: "spine" | "bone" | "tick";
};

/**
 * Where everything goes: a box for every node, and the lines between —
 * the spine, a bone per category, a tick per cause.
 */
export function fishbone(
  root: IkTree,
  metrics: TextMetrics,
): { boxes: Map<string, IkBox>; lines: IkLine[] } {
  const boxes = new Map<string, IkBox>();
  const lines: IkLine[] = [];
  const width = (text: string, font: { family: string; size: number; weight: number }) =>
    Math.ceil(metrics.measure(text || " ", font).width);

  const headW = width(root.text, IK_FONTS.head) + IK.headPadX * 2;
  boxes.set(root.id, { x: 0, y: -IK.headH / 2, w: headW, h: IK.headH, role: "head", depth: 0 });

  /** A category's causes, in order, each with how deep it is under the category. */
  const rowsOf = (cat: IkTree) => {
    const rows: Array<{ node: IkTree; depth: number }> = [];
    const walk = (n: IkTree, depth: number) => {
      rows.push({ node: n, depth });
      n.children.forEach((c) => walk(c, depth + 1));
    };
    cat.children.forEach((c) => walk(c, 1));
    return rows;
  };
  const cats = root.children;
  const heightOf = (side: number) =>
    Math.max(
      IK.boneMin,
      ...cats
        .filter((_, i) => i % 2 === side)
        .map((c) => (rowsOf(c).length + 1) * IK.rowH + 16),
    );
  const H = [heightOf(0), heightOf(1)];

  let rootX = -IK.lead;
  let left = rootX;
  for (let p = 0; p * 2 < cats.length; p++) {
    let leftmost = rootX;
    for (const side of [0, 1]) {
      const cat = cats[p * 2 + side];
      if (!cat) continue;
      const h = H[side];
      const dir = side === 0 ? -1 : 1;
      const dx = h * IK.slant;
      const tipX = rootX - dx;
      lines.push({ x1: rootX, y1: 0, x2: tipX, y2: dir * h, role: "bone" });
      const cw = width(cat.text, IK_FONTS.category) + IK.catPadX * 2;
      const catY = side === 0 ? -h - IK.catH : h;
      boxes.set(cat.id, {
        x: tipX - cw / 2,
        y: catY,
        w: cw,
        h: IK.catH,
        role: "category",
        depth: 1,
      });
      leftmost = Math.min(leftmost, tipX - cw / 2);
      rowsOf(cat).forEach(({ node, depth }, k) => {
        // From the category down the bone towards the spine, a row each.
        const rise = h - (k + 1) * IK.rowH;
        const boneX = rootX - dx * (rise / h);
        const end = boneX - IK.tick - (depth - 1) * IK.indent;
        const w = width(node.text, IK_FONTS.cause) + 4;
        const y = dir * rise;
        lines.push({ x1: end, y1: y, x2: boneX, y2: y, role: "tick" });
        boxes.set(node.id, {
          x: end - w,
          y: y - IK.rowH / 2,
          w,
          h: IK.rowH,
          role: "cause",
          depth: depth + 1,
        });
        leftmost = Math.min(leftmost, end - w);
      });
      leftmost = Math.min(leftmost, tipX);
    }
    left = leftmost;
    rootX = leftmost - IK.pairGap;
  }
  lines.unshift({ x1: Math.min(left, -IK.lead) - 12, y1: 0, x2: 0, y2: 0, role: "spine" });
  return { boxes, lines };
}
