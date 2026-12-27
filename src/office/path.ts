/** Paths as absolute points, whatever an SVG says them with. */

export interface Pt {
  x: number;
  y: number;
}

/** A path of three kinds of step, which every other is made of. */
export type Step = { op: "M" | "L"; to: Pt } | { op: "C"; a: Pt; b: Pt; to: Pt } | { op: "Z" };

/** `a c e / b d f`, as in an SVG matrix. */
export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export const apply = (m: Matrix, p: Pt): Pt => ({
  x: m[0] * p.x + m[2] * p.y + m[4],
  y: m[1] * p.x + m[3] * p.y + m[5],
});

/** How much a matrix makes things larger, and how far it turns them, in degrees. */
export const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
export const angleOf = (m: Matrix) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

export function matrixOf(transform: string | null): Matrix {
  let out = IDENTITY;
  for (const [, name, args] of (transform ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = args
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    const [a = 0, b, c] = v;
    if (name === "translate") out = times(out, [1, 0, 0, 1, a, b ?? 0]);
    else if (name === "scale") out = times(out, [a, 0, 0, b ?? a, 0, 0]);
    else if (name === "matrix" && v.length === 6) out = times(out, v as Matrix);
    else if (name === "rotate") {
      const r = (a * Math.PI) / 180;
      const [cos, sin] = [Math.cos(r), Math.sin(r)];
      out = times(out, [1, 0, 0, 1, b ?? 0, c ?? 0]);
      out = times(out, [cos, sin, -sin, cos, 0, 0]);
      out = times(out, [1, 0, 0, 1, -(b ?? 0), -(c ?? 0)]);
    }
  }
  return out;
}

/** An SVG arc as curves, a quarter turn at most to each. */
function arc(
  from: Pt,
  rx: number,
  ry: number,
  tilt: number,
  large: boolean,
  sweep: boolean,
  to: Pt,
): Step[] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [{ op: "L", to }];
  const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  const dx = (from.x - to.x) / 2;
  const dy = (from.y - to.y) / 2;
  const x = cos * dx + sin * dy;
  const y = -sin * dx + cos * dy;
  const over = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry));
  if (over > 1) {
    rx *= over;
    ry *= over;
  }
  const below = rx * rx * y * y + ry * ry * x * x;
  if (!below) return [];
  const k =
    (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / below));
  const cx = (k * rx * y) / ry;
  const cy = (-k * ry * x) / rx;
  const start = Math.atan2((y - cy) / ry, (x - cx) / rx);
  let turn = Math.atan2((-y - cy) / ry, (-x - cx) / rx) - start;
  if (sweep && turn < 0) turn += Math.PI * 2;
  if (!sweep && turn > 0) turn -= Math.PI * 2;
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const at = (px: number, py: number): Pt => ({
    x: cos * (cx + rx * px) - sin * (cy + ry * py) + mid.x,
    y: sin * (cx + rx * px) + cos * (cy + ry * py) + mid.y,
  });
  const parts = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6));
  const each = turn / parts;
  const t = (4 / 3) * Math.tan(each / 4);
  return Array.from({ length: parts }, (_, i): Step => {
    const [u, v] = [start + i * each, start + (i + 1) * each];
    return {
      op: "C",
      a: at(Math.cos(u) - t * Math.sin(u), Math.sin(u) + t * Math.cos(u)),
      b: at(Math.cos(v) + t * Math.sin(v), Math.sin(v) - t * Math.cos(v)),
      to: i === parts - 1 ? to : at(Math.cos(v), Math.sin(v)),
    };
  });
}

const ARGS: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

/** The numbers of a command. An arc's two flags may be written with nothing between. */
function numbers(command: string, text: string): number[] {
  const out: number[] = [];
  const num = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
  let at = 0;
  while (at < text.length) {
    if (/[\s,]/.test(text[at])) {
      at++;
      continue;
    }
    const place = out.length % 7;
    if (command === "A" && (place === 3 || place === 4)) {
      out.push(Number(text[at++]));
      continue;
    }
    num.lastIndex = at;
    const m = num.exec(text);
    if (!m) break;
    out.push(Number(m[0]));
    at = num.lastIndex;
  }
  return out;
}

export function stepsOf(d: string): Step[] {
  const out: Step[] = [];
  let pen: Pt = { x: 0, y: 0 };
  let first = pen;
  /** Where the last curve was heading, for one that goes on from it. */
  let lead: Pt | null = null;
  let leadOf = "";
  for (const [, letter, rest] of d.matchAll(/([a-z])([^a-df-z]*)/gi)) {
    let op = letter.toUpperCase();
    const rel = letter !== op;
    const size = ARGS[op];
    if (size === undefined) continue;
    if (op === "Z") {
      out.push({ op: "Z" });
      pen = first;
      lead = null;
      continue;
    }
    const v = numbers(op, rest);
    for (let i = 0; i + size <= v.length; i += size) {
      const from = pen;
      const pt = (k: number): Pt =>
        rel
          ? { x: from.x + v[i + k], y: from.y + v[i + k + 1] }
          : { x: v[i + k], y: v[i + k + 1] };
      const ahead = (kinds: string): Pt =>
        lead && kinds.includes(leadOf)
          ? { x: 2 * from.x - lead.x, y: 2 * from.y - lead.y }
          : from;
      const quad = (q: Pt, to: Pt): Step => ({
        op: "C",
        a: { x: from.x + (2 / 3) * (q.x - from.x), y: from.y + (2 / 3) * (q.y - from.y) },
        b: { x: to.x + (2 / 3) * (q.x - to.x), y: to.y + (2 / 3) * (q.y - to.y) },
        to,
      });
      let next: Pt | null = null;
      if (op === "M") {
        pen = pt(0);
        first = pen;
        out.push({ op: "M", to: pen });
        // More pairs after a move are lines.
        op = "L";
      } else if (op === "L") {
        pen = pt(0);
        out.push({ op: "L", to: pen });
      } else if (op === "H" || op === "V") {
        const to = v[i];
        pen =
          op === "H"
            ? { x: rel ? from.x + to : to, y: from.y }
            : { x: from.x, y: rel ? from.y + to : to };
        out.push({ op: "L", to: pen });
      } else if (op === "C" || op === "S") {
        const a = op === "C" ? pt(0) : ahead("CS");
        next = pt(op === "C" ? 2 : 0);
        pen = pt(op === "C" ? 4 : 2);
        out.push({ op: "C", a, b: next, to: pen });
      } else if (op === "Q" || op === "T") {
        next = op === "Q" ? pt(0) : ahead("QT");
        pen = pt(op === "Q" ? 2 : 0);
        out.push(quad(next, pen));
      } else if (op === "A") {
        pen = pt(5);
        out.push(...arc(from, v[i], v[i + 1], v[i + 2], !!v[i + 3], !!v[i + 4], pen));
      }
      lead = next;
      leadOf = op;
    }
  }
  return out;
}

export function moved(steps: Step[], m: Matrix): Step[] {
  return steps.map((s) =>
    s.op === "Z"
      ? s
      : s.op === "C"
        ? { op: "C", a: apply(m, s.a), b: apply(m, s.b), to: apply(m, s.to) }
        : { op: s.op, to: apply(m, s.to) },
  );
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxAround(points: Pt[]): Box {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Where a path reaches: a curve's own extremes, not its handles'. */
export function boxOf(steps: Step[]): Box {
  const points: Pt[] = [];
  let pen: Pt = { x: 0, y: 0 };
  for (const s of steps) {
    if (s.op === "Z") continue;
    points.push(s.to);
    if (s.op === "C") {
      for (const axis of ["x", "y"] as const) {
        const [p0, p1, p2, p3] = [pen[axis], s.a[axis], s.b[axis], s.to[axis]];
        const a = -p0 + 3 * p1 - 3 * p2 + p3;
        const b = 2 * (p0 - 2 * p1 + p2);
        const c = p1 - p0;
        const roots =
          Math.abs(a) < 1e-9
            ? Math.abs(b) < 1e-9
              ? []
              : [-c / b]
            : [1, -1].map((sign) => (-b + sign * Math.sqrt(b * b - 4 * a * c)) / (2 * a));
        for (const t of roots) {
          if (!(t > 0 && t < 1)) continue;
          const at = (k: "x" | "y") =>
            (1 - t) ** 3 * pen[k] +
            3 * (1 - t) ** 2 * t * s.a[k] +
            3 * (1 - t) * t * t * s.b[k] +
            t ** 3 * s.to[k];
          points.push({ x: at("x"), y: at("y") });
        }
      }
    }
    pen = s.to;
  }
  return points.length > 0 ? boxAround(points) : { x: 0, y: 0, w: 0, h: 0 };
}
