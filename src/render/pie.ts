/**
 * A pie chart's picture, as data, for both drawings — the canvas adapts it,
 * `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: a 450-square pie, slices clockwise from
 * twelve o'clock in the order written (a slice under 1% left out of the
 * pie, kept in the legend), each with its share at three quarters of the
 * radius, a ring round it, the title above and the legend to the right.
 */

import { nth, paletteOf, themeOf, type Paint } from "./paint";

export const PI = {
  size: 450,
  margin: 40,
  legendBox: 18,
  legendGap: 4,
  textAt: 0.75,
} as const;

export const PI_FONT = '"Segoe UI", system-ui, sans-serif';

export interface PiSlice {
  path: string;
  /** Where its share is written, and the share. */
  tx: number;
  ty: number;
  share: string;
}

const HUES = [
  "#4e79a7",
  "#f28e2b",
  "#e15759",
  "#76b7b2",
  "#59a14f",
  "#edc948",
  "#b07aa1",
  "#ff9da7",
  "#9c755f",
  "#bab0ac",
  "#86bcb6",
  "#d37295",
];

/** What parts a slice from the next: the ground, or in a theme its own border. */
export const piRim = (k: number, paint: Paint, own?: string): string => {
  const theme = themeOf(paint);
  return theme ? (theme.rim ?? own ?? nth(k, theme.plots)) : paletteOf(paint).bg;
};

export const piColour = (k: number, paint: Paint, own?: string) =>
  own ?? nth(k, themeOf(paint)?.slices ?? HUES);

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Each slice's wedge and share, by value in the order given; null for one too small to draw. */
export function pieSlices(values: number[], donut = 0): Array<PiSlice | null> {
  const sum = values.reduce((s, v) => s + v, 0);
  const c = PI.size / 2;
  const R = PI.size / 2 - PI.margin;
  const inner = donut > 0 && donut <= 0.9 ? donut * R : 0;
  const drawn = values.map((v) => sum > 0 && (v / sum) * 100 >= 1);
  const total = values.reduce((s, v, k) => s + (drawn[k] ? v : 0), 0);
  let a = 0;
  const at = (angle: number, r: number) => [
    r2(c + Math.sin(angle) * r),
    r2(c - Math.cos(angle) * r),
  ];
  return values.map((v, k) => {
    if (!drawn[k] || (v / sum) * 100 < 0.5) return null;
    const span = (v / total) * Math.PI * 2;
    const a0 = a;
    const a1 = a + span;
    a = a1;
    const large = span > Math.PI ? 1 : 0;
    const [x0, y0] = at(a0, R);
    const [x1, y1] = at(a1, R);
    let path: string;
    if (span >= Math.PI * 2 - 1e-9) {
      path = `M${c},${c - R} A${R},${R} 0 1 1 ${c},${c + R} A${R},${R} 0 1 1 ${c},${c - R} Z`;
    } else if (inner) {
      const [i0x, i0y] = at(a0, inner);
      const [i1x, i1y] = at(a1, inner);
      path = `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${i1x},${i1y} A${inner},${inner} 0 ${large} 0 ${i0x},${i0y} Z`;
    } else {
      path = `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${c},${c} Z`;
    }
    const [tx, ty] = at((a0 + a1) / 2, R * PI.textAt);
    return { path, tx, ty, share: `${((v / sum) * 100).toFixed(0)}%` };
  });
}

/** The legend's rows, to the right of the pie, centred on it as Mermaid centres them. */
export function pieLegend(count: number): Array<{ x: number; y: number }> {
  const row = PI.legendBox + PI.legendGap;
  const top = PI.size / 2 - (row * count) / 2;
  return Array.from({ length: count }, (_, k) => ({
    x: PI.size / 2 + 12 * PI.legendBox,
    y: top + k * row,
  }));
}
