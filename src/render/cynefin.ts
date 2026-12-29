/**
 * A Cynefin framework's picture, as data, for both drawings — the canvas
 * adapts it, `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one: four domains in their quarters — complex
 * and complicated over chaotic and clear — the wavy fold and boundary
 * between them, the cliff down to chaotic, Confusion in the middle; each
 * domain's name and what is done there, its items as badges under it, and
 * transitions as curved arrows between domains. Mermaid's boundaries wave
 * from a seed; this one is fixed, so the picture stays put as it is edited.
 */

import { isLight, themeOf, type Paint } from "./paint";

export const CF = {
  width: 800,
  height: 600,
  pad: 40,
  amplitude: 8,
  itemH: 26,
  itemGap: 4,
  itemPadX: 10,
  domainFont: 16,
  itemFont: 12,
  maxConfusion: 3,
} as const;

export const CF_FONT = '"Segoe UI", system-ui, sans-serif';

export type CfDomain = "complex" | "complicated" | "chaotic" | "clear" | "confusion";
export const CF_DOMAINS: CfDomain[] = [
  "complex",
  "complicated",
  "chaotic",
  "clear",
  "confusion",
];

export const CF_META: Record<CfDomain, { model: string; practice: string }> = {
  complex: { model: "Probe → Sense → Respond", practice: "Emergent Practices" },
  complicated: { model: "Sense → Analyse → Respond", practice: "Good Practices" },
  clear: { model: "Sense → Categorise → Respond", practice: "Best Practices" },
  chaotic: { model: "Act → Sense → Respond", practice: "Novel Practices" },
  confusion: { model: "", practice: "Disorder" },
};

/** Each domain's box and middle, inside the padding. */
export function cfLayout(w: number, h: number) {
  const hw = w / 2;
  const hh = h / 2;
  return {
    complex: { cx: hw / 2, cy: hh / 2, x: 0, y: 0, w: hw, h: hh },
    complicated: { cx: hw + hw / 2, cy: hh / 2, x: hw, y: 0, w: hw, h: hh },
    chaotic: { cx: hw / 2, cy: hh + hh / 2, x: 0, y: hh, w: hw, h: hh },
    clear: { cx: hw + hw / 2, cy: hh + hh / 2, x: hw, y: hh, w: hw, h: hh },
    confusion: { cx: hw, cy: hh, x: hw * 0.7, y: hh * 0.7, w: hw * 0.6, h: hh * 0.6 },
  } satisfies Record<
    CfDomain,
    { cx: number; cy: number; x: number; y: number; w: number; h: number }
  >;
}

/** Mermaid's seeded random: the same waves for the same seed. */
function rnd(seed: number): number {
  let t = (seed + 1831565813) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const r = (v: number) => Math.round(v * 10) / 10;

/** A wavy line across (`vertical` false) or down the middle, as Mermaid's boundaries are. */
function wave(w: number, h: number, seed: number, amp: number, vertical: boolean): string {
  const n = 7;
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const j = rnd(seed + i * (vertical ? 17 : 23)) * amp * 2 - amp;
    return vertical ? { x: w / 2 + j, y: (i * h) / n } : { x: (i * w) / n, y: h / 2 + j };
  });
  let d = `M${r(pts[0].x)},${r(pts[0].y)}`;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const off =
      amp * 1.5 * (i % 2 ? -1 : 1) * rnd(seed + i * (vertical ? 31 : 37) + (vertical ? 7 : 11));
    d += vertical
      ? ` C${r(a.x + off)},${r((a.y + b.y) / 2)} ${r(b.x - off)},${r((a.y + b.y) / 2)} ${r(b.x)},${r(b.y)}`
      : ` C${r((a.x + b.x) / 2)},${r(a.y + off)} ${r((a.x + b.x) / 2)},${r(b.y - off)} ${r(b.x)},${r(b.y)}`;
  }
  return d;
}

export function cfPaths(w: number, h: number, seed: number, amp: number = CF.amplitude) {
  const cx = w / 2;
  const top = h * 0.5;
  const a = w * 0.03;
  const at = (f: number) => r(top + (h - top) * f);
  return {
    fold: wave(w, h, seed, amp, true),
    boundary: wave(w, h, seed + 100, amp, false),
    cliff:
      `M${cx},${top} C${r(cx + a)},${at(0.2)} ${r(cx - a * 1.5)},${at(0.55)} ${r(cx + a * 0.5)},${at(0.75)} ` +
      `C${r(cx - a)},${at(0.85)} ${r(cx + a * 0.3)},${at(0.95)} ${cx},${h}`,
    confusion: (() => {
      const rx = w * 0.15;
      const ry = h * 0.15;
      return `M${cx - rx},${h / 2} A${rx},${ry} 0 1,1 ${cx + rx},${h / 2} A${rx},${ry} 0 1,1 ${cx - rx},${h / 2} Z`;
    })(),
  };
}

/** A transition's curve between two domains' middles, bowed to its left, and where its label goes. */
export function cfArrow(a: { cx: number; cy: number }, b: { cx: number; cy: number }) {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const len = Math.hypot(dx, dy) || 1;
  const cpx = (a.cx + b.cx) / 2 + (-dy / len) * len * 0.15;
  const cpy = (a.cy + b.cy) / 2 + (dx / len) * len * 0.15;
  return {
    d: `M${a.cx},${a.cy} Q${r(cpx)},${r(cpy)} ${b.cx},${b.cy}`,
    lx: cpx,
    ly: cpy - 6,
    cpx,
    cpy,
  };
}

/** The domains' colours: Mermaid's default theme's for light, deeper washes for dark. */
export function cfColours(
  paint: Paint,
): Record<CfDomain, string> & { line: string; ink: string } {
  const own = themeOf(paint)?.colours;
  const base = isLight(paint)
    ? {
        complex: "#E8F5E9",
        complicated: "#E3F2FD",
        chaotic: "#FBE9E7",
        clear: "#FFF8E1",
        confusion: "#F3E5F5",
        line: "#333333",
        ink: "#222222",
      }
    : {
        complex: "#1f3a26",
        complicated: "#1d3046",
        chaotic: "#43261f",
        clear: "#3f3a1d",
        confusion: "#352540",
        line: "#c9ccd6",
        ink: "#e6e9f0",
      };
  return own ? { ...base, line: own.edge, ink: own.text } : base;
}

/** Which domain a point (inside the padding) is in: Confusion first, then the quarters. */
export function cfDomainAt(w: number, h: number, x: number, y: number): CfDomain {
  const dx = (x - w / 2) / (w * 0.15);
  const dy = (y - h / 2) / (h * 0.15);
  if (dx * dx + dy * dy <= 1) return "confusion";
  const right = x >= w / 2;
  const low = y >= h / 2;
  return low ? (right ? "clear" : "chaotic") : right ? "complicated" : "complex";
}
