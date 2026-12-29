/**
 * Lines as a hand draws them: a little off, bowed, and gone over twice.
 *
 * The same line always comes out the same way, on the canvas and in every
 * export, since how far it is off comes from where it is and not from chance.
 */
import { stepsOf } from "../office/path";
import type { Primitive } from "./shapes";

type P = { x: number; y: number };

function dice(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return ((h >>> 0) / 4294967296) * 2 - 1;
  };
}

const f = (v: number) => String(Math.round(v * 100) / 100);

/** One straight stroke: it starts and ends a little off, and bows on the way. */
function stroke(a: P, b: P, roll: () => number): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 0.5) return "";
  const off = Math.min(1.5, len / 14);
  const bow = Math.min(2.2, len / 60) * roll();
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const at = (t: number, k: number) => ({
    x: a.x + (b.x - a.x) * t + nx * k + roll() * off * 0.4,
    y: a.y + (b.y - a.y) * t + ny * k + roll() * off * 0.4,
  });
  const [s, c, d, e] = [at(0, roll() * off), at(0.35, bow), at(0.7, bow), at(1, roll() * off)];
  return `M${f(s.x)} ${f(s.y)}C${f(c.x)} ${f(c.y)} ${f(d.x)} ${f(d.y)} ${f(e.x)} ${f(e.y)}`;
}

/** A round line through these points, wavering slowly. */
function wavy(points: P[], roll: () => number, off = 1.1): string {
  const ps = points.map((p) => ({ x: p.x + roll() * off, y: p.y + roll() * off }));
  let d = `M${f(ps[0].x)} ${f(ps[0].y)}`;
  for (let i = 0; i < ps.length - 1; i++) {
    const [p, a, b, q] = [ps[i - 1] ?? ps[i], ps[i], ps[i + 1], ps[i + 2] ?? ps[i + 1]];
    d += `C${f(a.x + (b.x - p.x) / 6)} ${f(a.y + (b.y - p.y) / 6)} ${f(b.x - (q.x - a.x) / 6)} ${f(b.y - (q.y - a.y) / 6)} ${f(b.x)} ${f(b.y)}`;
  }
  return d;
}

const curve = (from: P, a: P, b: P, to: P, n: number): P[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n;
    const u = 1 - t;
    const mix = (k: "x" | "y") =>
      u * u * u * from[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t * t * t * to[k];
    return { x: mix("x"), y: mix("y") };
  });

/** A path's strokes, straight ones apart from round ones, gone over twice. */
export function sketchPath(d: string, seed: string): string {
  const roll = dice(seed + d);
  let out = "";
  for (let pass = 0; pass < 2; pass++) {
    let pen: P = { x: 0, y: 0 };
    let first = pen;
    let round: P[] = [];
    const flush = () => {
      if (round.length > 1) out += wavy(round, roll, 0.8);
      round = [];
    };
    for (const s of stepsOf(d)) {
      if (s.op === "C") {
        if (!round.length) round = [pen];
        const size = Math.hypot(s.to.x - pen.x, s.to.y - pen.y);
        round.push(...curve(pen, s.a, s.b, s.to, Math.max(1, Math.round(size / 16))));
        pen = s.to;
        continue;
      }
      flush();
      const to = s.op === "Z" ? first : s.to;
      if (s.op === "M") first = to;
      else out += stroke(pen, to, roll);
      pen = to;
    }
    flush();
  }
  return out;
}

/** The path a primitive is, to be drawn over by hand. */
export function pathOf(p: Primitive): string {
  switch (p.kind) {
    case "path":
      return p.d;
    case "line":
      return `M${p.x1} ${p.y1}L${p.x2} ${p.y2}`;
    case "polygon":
      return `M${p.points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
    case "ellipse":
      return `M${p.cx - p.rx} ${p.cy}A${p.rx} ${p.ry} 0 1 1 ${p.cx + p.rx} ${p.cy}A${p.rx} ${p.ry} 0 1 1 ${p.cx - p.rx} ${p.cy}Z`;
    case "rect": {
      const { x, y, width: w, height: h } = p;
      const r = Math.min(p.rx ?? 0, w / 2, h / 2);
      // A corner this small is one a hand does not round.
      if (r < 5) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      const a = `A${r} ${r} 0 0 1`;
      return `M${x + r} ${y}H${x + w - r}${a} ${x + w} ${y + r}V${y + h - r}${a} ${x + w - r} ${y + h}H${x + r}${a} ${x} ${y + h - r}V${y + r}${a} ${x + r} ${y}Z`;
    }
  }
}

/** A link: one stroke all along, its ends where its boxes are. */
export function sketchLine(points: P[], seed: string): string {
  if (points.length < 2) return "";
  const roll = dice(seed);
  const last = points.length - 1;
  const off = points.map((p, i) =>
    i === 0 || i >= last - 1 ? p : { x: p.x + roll() * 1.1, y: p.y + roll() * 1.1 },
  );
  return wavy(off, roll, 0);
}
