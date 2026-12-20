import type { MindmapShape } from "../../model/types";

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
