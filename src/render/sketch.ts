/**
 * Lines as a hand draws them: a little off, bowed, and gone over twice.
 *
 * The same line always comes out the same way, since how far it is off comes
 * from where it is and not from chance.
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

/** A path's strokes, straight ones apart from round ones: gone over twice, unless it is to be once. */
export function sketchPath(d: string, seed: string, passes = 2): string {
  const roll = dice(seed + d);
  let out = "";
  for (let pass = 0; pass < passes; pass++) {
    let pen: P = { x: 0, y: 0 };
    let first = pen;
    let round: P[] = [];
    // A small corner is drawn as surely as it is small.
    let off = 0.8;
    const flush = () => {
      if (round.length > 1) out += wavy(round, roll, off);
      round = [];
      off = 0.8;
    };
    for (const s of stepsOf(d)) {
      if (s.op === "C") {
        if (!round.length) round = [pen];
        const size = Math.hypot(s.to.x - pen.x, s.to.y - pen.y);
        const n = Math.max(3, Math.round(size / 16));
        off = Math.min(off, size / n / 5);
        round.push(...curve(pen, s.a, s.b, s.to, n));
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

type Unpainted<T> = T extends unknown ? Omit<T, "paint"> : never;

/** The path a primitive is, to be drawn over by hand. */
export function pathOf(p: Unpainted<Primitive>): string {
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
      if (r < 7) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      const a = `A${r} ${r} 0 0 1`;
      return `M${x + r} ${y}H${x + w - r}${a} ${x + w} ${y + r}V${y + h - r}${a} ${x + w - r} ${y + h}H${x + r}${a} ${x} ${y + h - r}V${y + r}${a} ${x + r} ${y}Z`;
    }
  }
}

/**
 * What the outline of an SVG element is by hand, `get` telling its attributes:
 * a shape is gone over twice, a line drawn once. Nothing for one too small.
 */
export function sketchElement(
  tag: string,
  get: (name: string) => unknown,
  seed: string,
): { d: string; closed: boolean } | undefined {
  const v = (name: string) => Number(get(name) ?? 0);
  const plain = (): string => {
    switch (tag) {
      case "path":
        return String(get("d") ?? "");
      case "line":
        return pathOf({ kind: "line", x1: v("x1"), y1: v("y1"), x2: v("x2"), y2: v("y2") });
      case "polygon":
        return `M${String(get("points")).trim().split(/\s+/).join("L")}Z`;
      case "rect":
        return pathOf({
          kind: "rect",
          x: v("x"),
          y: v("y"),
          width: v("width"),
          height: v("height"),
          rx: v("rx"),
        });
      case "circle":
      case "ellipse": {
        const rx = v("r") || v("rx");
        const ry = v("r") || v("ry");
        return rx < 10 ? "" : pathOf({ kind: "ellipse", cx: v("cx"), cy: v("cy"), rx, ry });
      }
    }
    return "";
  };
  const d = plain();
  if (!d) return undefined;
  const closed = tag !== "line" && (tag !== "path" || /z\s*$/i.test(d));
  return { d: sketchPath(d, seed, closed ? 2 : 1), closed };
}

/**
 * A family's drawing, its borders and lines gone over by hand. What is only
 * filled stays as it is, but for the bars and boxes marked `hb`: those are
 * given a border, in `ink`.
 */
export function sketchMarkup(markup: string, ink: string): string {
  let nth = 0;
  return markup.replace(
    /<(rect|circle|ellipse|line|path|polygon) ([^>]*?)\/>/g,
    (whole, tag: string, attrs: string) => {
      const get = (name: string) =>
        new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1] ?? undefined;
      const style = get("style") ?? "";
      const says = (name: string) => new RegExp(`(?:^|;)${name}:([^;]*)`).exec(style)?.[1];
      const cls = get("class") ?? "";
      // These have their colours from the document's own styles.
      const box = /^(s[fl]|seq-block)$/.test(cls);
      const stroke = says("stroke") ?? (cls === "hb" ? ink : undefined);
      if (!box && (!stroke || stroke === "none" || says("opacity"))) return whole;
      const drawn = sketchElement(tag, get, `${nth++}`);
      if (!drawn) return whole;
      const lines = style
        .split(";")
        .filter((s) => s && !/^(fill|fill-opacity|stroke):/.test(s))
        .filter((s) => !drawn.closed || !s.startsWith("stroke-width"));
      const over =
        `<path${box ? ` class="${cls === "sf" ? "sl" : cls}"` : ""}${get("transform") ? ` transform="${get("transform")}"` : ""} d="${drawn.d}" ` +
        `style="${["fill:none", ...(stroke ? [`stroke:${stroke}`] : []), ...(drawn.closed ? ["stroke-width:1.3"] : []), "stroke-linecap:round", ...lines].join(";")}"/>`;
      const id = get("data-id");
      const body = box || (says("fill") ?? "none") !== "none";
      if (!body) return id ? `<g data-id="${id}">${over}</g>` : over;
      const under = `<${tag} ${attrs.replace(/\s?style="[^"]*"/, "")} style="${style}${style ? ";" : ""}stroke:none"/>`;
      return id ? `<g data-id="${id}">${under}${over}</g>` : under + over;
    },
  );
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
