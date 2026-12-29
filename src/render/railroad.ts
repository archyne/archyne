/**
 * A railroad diagram's picture, as data, for both drawings — the canvas
 * adapts it, `renderSvg` writes it — so they cannot disagree.
 *
 * Laid out as Mermaid lays one out, rule by rule: the rule's name and a
 * start marker, its definition as a track — terminals in rounded boxes,
 * non-terminals in square ones, specials between question marks, a choice
 * branching and joining with arcs, an optional part with a bypass over it,
 * a repetition with its loop under it — and an end marker.
 */
import { currentFace, type TextMetrics } from "../textMetrics";
import { isLight, themeOf, type Paint } from "./paint";

export const RR = {
  pad: 10,
  vsep: 8,
  hsep: 10,
  arc: 10,
  font: 14,
  marker: 5,
} as const;

export const RR_FONT = '"Cascadia Code", Consolas, monospace';

/** The diagram's own font where it names one, as Mermaid has it, or `RR_FONT`. */
export const rrFont = (): string => currentFace() ?? RR_FONT;

export type RrExpr =
  | { type: "terminal"; value: string }
  | { type: "nonterminal"; name: string }
  | { type: "special"; text: string }
  | { type: "sequence"; elements: RrExpr[] }
  | { type: "choice"; alternatives: RrExpr[] }
  | { type: "optional"; element: RrExpr }
  | { type: "repetition"; element: RrExpr; min: number };

export interface RrBox {
  kind: "terminal" | "nonterminal" | "special";
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

export interface RrDrawing {
  lines: string[];
  boxes: RrBox[];
  markers: Array<{ x: number; y: number }>;
  name: { x: number; y: number; text: string };
  w: number;
  h: number;
}

interface Laid {
  lines: string[];
  boxes: RrBox[];
  w: number;
  h: number;
  up: number;
}

const r = (v: number) => Math.round(v * 100) / 100;
const shift = (l: Laid, dx: number, dy: number): Laid => ({
  ...l,
  lines: l.lines.map((d) =>
    d
      .replace(/([MLA])([^MLA]*)/g, (_, c: string, args: string) => {
        const n = args.trim().split(/\s+/).map(Number);
        if (c === "A") {
          n[5] += dx;
          n[6] += dy;
        } else {
          n[0] += dx;
          n[1] += dy;
        }
        return `${c} ${n.map(r).join(" ")} `;
      })
      .trim(),
  ),
  boxes: l.boxes.map((b) => ({ ...b, x: r(b.x + dx), y: r(b.y + dy) })),
});
const arc = (x: number, y: number, sweep: boolean) =>
  `A ${RR.arc} ${RR.arc} 0 0 ${sweep ? 1 : 0} ${r(x)} ${r(y)}`;
const L = (x: number, y: number) => `L ${r(x)} ${r(y)}`;
const M = (x: number, y: number) => `M ${r(x)} ${r(y)}`;

/** Every part of a rule's track, laid out as Mermaid's RailroadRenderer lays it out. */
export function railroadRule(name: string, def: RrExpr, metrics: TextMetrics): RrDrawing {
  const family = rrFont();
  const measure = (s: string) => metrics.measure(s || " ", { family, size: RR.font });
  const box = (kind: RrBox["kind"], text: string): Laid => {
    const m = measure(text);
    const w = m.width + RR.pad * 2;
    const h = m.height + RR.pad * 2;
    return { lines: [], boxes: [{ kind, x: 0, y: 0, w, h, text }], w, h, up: h / 2 };
  };
  const a = RR.arc;
  const lay = (e: RrExpr): Laid => {
    switch (e.type) {
      case "terminal":
        return box("terminal", e.value);
      case "nonterminal":
        return box("nonterminal", e.name);
      case "special":
        return box("special", `? ${e.text} ?`);
      case "sequence": {
        const parts = e.elements.map(lay);
        const up = Math.max(...parts.map((p) => p.up));
        const down = Math.max(...parts.map((p) => p.h - p.up));
        const out: Laid = { lines: [], boxes: [], w: 0, h: up + down, up };
        let x = 0;
        parts.forEach((p, i) => {
          const s = shift(p, x, up - p.up);
          out.lines.push(...s.lines);
          out.boxes.push(...s.boxes);
          if (i < parts.length - 1)
            out.lines.push(`${M(x + p.w, up)} ${L(x + p.w + RR.hsep, up)}`);
          x += p.w + RR.hsep;
        });
        out.w = x - RR.hsep;
        return out;
      }
      case "choice": {
        const parts = e.alternatives.map(lay);
        const maxW = Math.max(...parts.map((p) => p.w));
        const total = parts.reduce((s, p) => s + p.h, 0) + (parts.length - 1) * RR.vsep;
        const W = maxW + a * 4;
        const cy = total / 2;
        const out: Laid = { lines: [], boxes: [], w: W, h: total, up: cy };
        let y = 0;
        for (const p of parts) {
          const ex = a * 2 + (maxW - p.w) / 2;
          const ey = y + p.up;
          const s = shift(p, ex, y);
          out.lines.push(...s.lines);
          out.boxes.push(...s.boxes);
          const below = ey > cy;
          const d = below ? a : -a;
          out.lines.push(
            ey === cy
              ? `${M(0, cy)} ${L(ex, ey)}`
              : `${M(0, cy)} ${arc(a, cy + d, below)} ${L(a, ey - d)} ${arc(a * 2, ey, !below)} ${L(ex, ey)}`,
          );
          out.lines.push(
            ey === cy
              ? `${M(ex + p.w, ey)} ${L(W, cy)}`
              : `${M(ex + p.w, ey)} ${L(W - a * 2, ey)} ${arc(W - a, ey - d, !below)} ${L(W - a, cy + d)} ${arc(W, cy, below)}`,
          );
          y += p.h + RR.vsep;
        }
        return out;
      }
      case "optional":
      case "repetition": {
        const inner = lay(e.element);
        const W = inner.w + a * 4;
        const loop = e.type === "repetition";
        const bypass = !loop || e.min === 0;
        const ey = bypass ? a * 2 : 0;
        const h = inner.h + (bypass ? a * 2 : 0) + (loop ? a * 2 : 0);
        const cy = ey + inner.up;
        const s = shift(inner, a * 2, ey);
        const out: Laid = { lines: [...s.lines], boxes: [...s.boxes], w: W, h, up: cy };
        out.lines.push(`${M(0, cy)} ${L(a * 2, cy)}`, `${M(a * 2 + inner.w, cy)} ${L(W, cy)}`);
        if (bypass) {
          out.lines.push(
            `${M(0, cy)} ${arc(a, cy - a, false)} ${L(a, a)} ${arc(a * 2, 0, true)} ${L(W - a * 2, 0)} ` +
              `${arc(W - a, a, true)} ${L(W - a, cy - a)} ${arc(W, cy, false)}`,
          );
        }
        if (loop) {
          const right = a * 2 + inner.w;
          const ly = ey + inner.h + a;
          out.lines.push(
            `${M(right, cy)} ${arc(right + a, cy + a, true)} ${L(right + a, ly)} ${arc(right, ly + a, true)} ` +
              `${L(a * 2, ly + a)} ${arc(a, ly, true)} ${L(a, cy + a)} ${arc(a * 2, cy, true)}`,
          );
        }
        return out;
      }
    }
  };
  const label = `${name} =`;
  const nameW = measure(label).width + 20;
  const dx = nameW + 20;
  const laid = lay(def);
  const base = Math.max(20, laid.up);
  const placed = shift(laid, dx, base - laid.up);
  const endX = dx + laid.w + 10;
  return {
    lines: [
      ...placed.lines,
      `${M(nameW + RR.marker, base)} ${L(dx, base)}`,
      `${M(dx + laid.w, base)} ${L(endX - RR.marker, base)}`,
    ],
    boxes: placed.boxes,
    markers: [
      { x: nameW, y: base },
      { x: endX, y: base },
    ],
    name: { x: 0, y: base, text: label },
    w: endX + RR.marker,
    h: Math.max(40, base - laid.up + laid.h + RR.pad * 2),
  };
}

/** Mermaid's colours for a railroad diagram, for the theme. */
export function rrColours(paint: Paint) {
  const own = themeOf(paint)?.colours;
  const base = isLight(paint)
    ? {
        terminal: "#FFFFC0",
        nonterminal: "#FFFFFF",
        special: "#F0E0FF",
        specialStroke: "#8800CC",
        line: "#000000",
        ink: "#000000",
        name: "#000066",
      }
    : {
        terminal: "#4a4a1f",
        nonterminal: "#1c1f2b",
        special: "#3a2a4a",
        specialStroke: "#c58cff",
        line: "#c9ccd6",
        ink: "#e6e9f0",
        name: "#9fb3ff",
      };
  return own
    ? {
        ...base,
        terminal: own.nodeFill,
        nonterminal: own.bg,
        line: own.edge,
        ink: own.text,
        name: own.text,
      }
    : base;
}
