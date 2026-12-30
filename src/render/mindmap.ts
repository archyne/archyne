/**
 * A mindmap's picture, as data: the outlines, the links, the type sizes and
 * the branch colours.
 *
 * One module for both drawings — the canvas (`components/mindmap/`) adapts
 * these to React, the emitter (`renderSvg.ts`) writes them as SVG — so the
 * exported mindmap and the one on screen cannot come apart. The colours live
 * here rather than in a stylesheet for the same reason: an exported SVG has
 * no stylesheet to ask, so the canvas takes them from here too.
 */
import type { MindmapShape } from "../model/types";
import type { PaletteName } from "./boxModel";
import { nth, paletteOf, themeOf, type Paint } from "./paint";

/** The root's colour, then eight for the branches, cycled as Mermaid cycles them. */
const BRANCH: Record<PaletteName, { root: string; branches: string[] }> = {
  dark: {
    root: "#7e8bdd",
    branches: [
      "#e8956a",
      "#6fb4c9",
      "#8ec07c",
      "#d38b8b",
      "#b48ead",
      "#d8a657",
      "#5fb3a1",
      "#c7b65c",
    ],
  },
  light: {
    root: "#4f5fc4",
    branches: [
      "#c8602f",
      "#2f87a3",
      "#4f8f3a",
      "#b24f4f",
      "#8a5c86",
      "#a6771f",
      "#2d8573",
      "#8f7f1f",
    ],
  },
};

/** Mix two `#rrggbb` colours, `t` of the first. */
export function mix(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(channel(a, i) * t + channel(b, i) * (1 - t)));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * A node's (or a link's) colours: its branch's line — `own` where the file
 * gives the branch one — and its fill over the ground.
 */
export function branchColours(
  branch: number,
  theme: Paint,
  own?: string,
): { line: string; fill: string; rootFill: string } {
  const { bg, edge, nodeFill } = paletteOf(theme);
  const given = themeOf(theme);
  if (given) {
    if (branch < 0) return { line: edge, fill: bg, rootFill: nodeFill };
    const line = own ?? nth(branch, given.lines);
    return { line, fill: mix(line, bg, given.wash), rootFill: mix(line, bg, given.wash * 1.6) };
  }
  const set = BRANCH[theme as PaletteName];
  const line = own ?? (branch < 0 ? set.root : nth(branch, set.branches));
  return { line, fill: mix(line, bg, 0.22), rootFill: mix(line, bg, 0.4) };
}

/** Type size and weight by depth, as Mermaid steps them down from the root. */
export function mindmapFont(depth: number) {
  return {
    family: '"Segoe UI", system-ui, sans-serif',
    size: depth === 0 ? 18 : depth === 1 ? 15 : 13,
    weight: depth === 0 ? 600 : 400,
  };
}

/** The stroke a link is drawn with: thicker near the root. */
export function linkWidth(childDepth: number): number {
  return Math.max(1.5, 5 - childDepth);
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A link from a parent to its child: a curve leaving the parent on the side
 * the child is on and arriving at the child's near side, so a branch on the
 * left grows leftwards. A bare node is its underline, so a link leaves from,
 * and arrives at, the line rather than the middle of the words.
 */
export function linkPath(
  from: Box,
  to: Box,
  parentShape: MindmapShape,
  childShape: MindmapShape,
): string {
  const rightward = to.x + to.w / 2 >= from.x + from.w / 2;
  const sx = rightward ? from.x + from.w : from.x;
  const sy = parentShape === "default" ? from.y + from.h - 1 : from.y + from.h / 2;
  const ex = rightward ? to.x : to.x + to.w;
  const ey = childShape === "default" ? to.y + to.h - 1 : to.y + to.h / 2;
  const bend = Math.max(24, Math.abs(ex - sx) / 2);
  const r = (v: number) => Math.round(v * 10) / 10;
  return (
    `M ${r(sx)},${r(sy)} C ${r(sx + (rightward ? bend : -bend))},${r(sy)} ` +
    `${r(ex + (rightward ? -bend : bend))},${r(ey)} ${r(ex)},${r(ey)}`
  );
}

/** The outline of a shape in a w×h box, as an SVG path. */
export function shapePath(shape: MindmapShape, w: number, h: number): string {
  const r = (x: number) => Math.round(x * 10) / 10;
  switch (shape) {
    case "default":
      // Mermaid draws a bare node as its text over a line.
      return `M 0,${r(h - 1)} L ${r(w)},${r(h - 1)}`;
    case "rect":
      return `M 1,1 H ${r(w - 1)} V ${r(h - 1)} H 1 Z`;
    case "rounded": {
      const k = Math.min(12, h / 2);
      return (
        `M ${k},1 H ${r(w - k)} Q ${r(w - 1)},1 ${r(w - 1)},${k} V ${r(h - k)} ` +
        `Q ${r(w - 1)},${r(h - 1)} ${r(w - k)},${r(h - 1)} H ${k} Q 1,${r(h - 1)} 1,${r(h - k)} V ${k} Q 1,1 ${k},1 Z`
      );
    }
    case "circle": {
      // Two half circles: one arc from a point back to itself draws nothing.
      const c = w / 2;
      const k = r(c - 1);
      return `M 1,${r(c)} A ${k},${k} 0 1 1 ${r(w - 1)},${r(c)} A ${k},${k} 0 1 1 1,${r(c)} Z`;
    }
    case "hexagon": {
      const k = Math.min(h / 2, 14);
      return `M ${k},1 H ${r(w - k)} L ${r(w - 1)},${r(h / 2)} L ${r(w - k)},${r(h - 1)} H ${k} L 1,${r(h / 2)} Z`;
    }
    case "cloud": {
      // Scalloped edge: bumps along each side.
      const bumps = (
        from: [number, number],
        to: [number, number],
        n: number,
        out: [number, number],
      ) => {
        let d = "";
        for (let i = 1; i <= n; i++) {
          const x = from[0] + ((to[0] - from[0]) * i) / n;
          const y = from[1] + ((to[1] - from[1]) * i) / n;
          const mx = from[0] + ((to[0] - from[0]) * (i - 0.5)) / n + out[0];
          const my = from[1] + ((to[1] - from[1]) * (i - 0.5)) / n + out[1];
          d += ` Q ${r(mx)},${r(my)} ${r(x)},${r(y)}`;
        }
        return d;
      };
      const i = 6;
      const nx = Math.max(2, Math.round(w / 40));
      const ny = Math.max(1, Math.round(h / 30));
      return (
        `M ${i},${i}` +
        bumps([i, i], [w - i, i], nx, [0, -i]) +
        bumps([w - i, i], [w - i, h - i], ny, [i, 0]) +
        bumps([w - i, h - i], [i, h - i], nx, [0, i]) +
        bumps([i, h - i], [i, i], ny, [-i, 0]) +
        " Z"
      );
    }
    case "bang": {
      // A starburst: points out between the corners of an inner box.
      const pts: string[] = [];
      const n = 14;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const out = k % 2 === 0 ? 1 : 0.78;
        pts.push(
          `${r(w / 2 + (Math.cos(a) * w * out) / 2)},${r(h / 2 + (Math.sin(a) * h * out) / 2)}`,
        );
      }
      return `M ${pts.join(" L ")} Z`;
    }
  }
}
