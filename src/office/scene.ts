/**
 * A drawing, read back as the things in it.
 *
 * PowerPoint and draw.io hold shapes, words and connectors. The renderer has
 * already worked out what each diagram's are, for thirty families, and says it
 * in one language: the SVG that every export is made of. So that is what is read
 * here, once, instead of each family being drawn again for each format. A family
 * the renderer learns to draw comes out of both without a line written for it.
 *
 * What makes the result something to edit, and not a picture taken apart, is
 * what the renderer marks: `data-id` on a node and on a connection, `data-for`
 * on the name of one. The rest of the drawing keeps its place and its paint.
 */
import { fontName, fontStack } from "../model/fonts";
import { textMetrics } from "../textMetrics";
import { colourOf, type Colour } from "./colour";
import {
  angleOf,
  apply,
  boxAround,
  boxOf,
  IDENTITY,
  matrixOf,
  moved,
  scaleOf,
  stepsOf,
  times,
  type Box,
  type Matrix,
  type Pt,
  type Step,
} from "./path";

export interface Paint {
  fill: Colour | null;
  /** Left to right, where there are two. */
  fade?: [Colour, Colour];
  stroke: Colour | null;
  width: number;
  dash: number[];
}

/** An outline that both formats have a shape of their own for. */
export type Known =
  { shape: "rect"; radius: number } | { shape: "ellipse" } | { shape: "diamond" };

export interface PathItem {
  type: "path";
  steps: Step[];
  box: Box;
  paint: Paint;
  known?: Known;
  /** Marker names, as `markers.ts` has them. */
  start?: string;
  end?: string;
}

export interface TextRun {
  text: string;
  size: number;
  /** The one font it names: neither program takes a list. */
  face: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Raised or lowered, as a part of the size. */
  rise: number;
  colour: Colour;
}

export interface TextItem {
  type: "text";
  lines: TextRun[][];
  anchor: "start" | "middle" | "end";
  /** Around the words, as the renderer measured them. */
  box: Box;
  /** From one baseline to the next. */
  pitch: number;
  /** Turned about the middle of the box, in degrees. */
  angle: number;
}

export interface PictureItem {
  type: "picture";
  /** A drawing of its own, or the address (or data) of a picture. */
  svg?: string;
  href?: string;
  box: Box;
}

export type Item = PathItem | TextItem | PictureItem;

export interface Part {
  /** The node or the connection it is, in the diagram's own terms. */
  id?: string;
  /** The connection it is the name of. */
  of?: string;
  link?: string;
  items: Item[];
  box: Box;
}

export interface Scene {
  width: number;
  height: number;
  background: Colour | null;
  parts: Part[];
  /** What a marker is drawn with, at the end of a line that arrives there. */
  marker: (line: PathItem, end: "start" | "end") => PathItem[];
}

type Style = Record<string, string>;
const INHERITED = [
  "color",
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-dasharray",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
  "text-decoration",
];
const OWN = ["opacity", "display", "visibility", "marker-start", "marker-end", "vector-effect"];

const declarations = (text: string): Array<[string, string]> =>
  text.split(";").flatMap((d) => {
    const at = d.indexOf(":");
    return at > 0 ? [[d.slice(0, at).trim(), d.slice(at + 1).trim()] as [string, string]] : [];
  });

interface Rule {
  selector: string;
  set: Array<[string, string]>;
}

function rulesOf(root: Element): Rule[] {
  const css = [...root.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");
  // Keyframes and media queries, whose braces hold braces, are not about a page.
  const plain = css.replace(/@[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector.trim(),
    set: declarations(body),
  }));
}

/** What an element is painted with: its attributes, the stylesheet, its own style. */
function styleOf(el: Element, parent: Style, rules: Rule[]): Style {
  const style: Style = {};
  for (const k of INHERITED) if (parent[k] !== undefined) style[k] = parent[k];
  for (const k of [...INHERITED, ...OWN]) {
    const v = el.getAttribute(k);
    if (v !== null) style[k] = v;
  }
  for (const rule of rules) {
    if (el.matches(rule.selector)) for (const [k, v] of rule.set) style[k] = v;
  }
  for (const [k, v] of declarations(el.getAttribute("style") ?? "")) style[k] = v;
  for (const k of Object.keys(style)) if (style[k] === "inherit") style[k] = parent[k] ?? "";
  return style;
}

const px = (v: string | null | undefined, otherwise = 0) => {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? n : otherwise;
};
/** A length that may be given in parts of the size of the letters. */
const em = (v: string | null, size: number) => px(v) * (v?.trim().endsWith("em") ? size : 1);

const faded = (c: Colour | null, by: number): Colour | null =>
  c && c.alpha * by > 0.004 ? { ...c, alpha: c.alpha * by } : null;

interface Context {
  rules: Rule[];
  root: Element;
  css: string;
}

function paintOf(style: Style, opacity: number, scale: number, ctx: Context): Paint {
  const resolve = (v: string | undefined) => colourOf(v === "currentColor" ? style.color : v);
  const read = (
    value: string,
    part: string,
  ): { flat: Colour | null; two?: [Colour, Colour] } => {
    const by = opacity * px(style[part], 1);
    const named = /^url\(["']?#([^"')]+)/.exec(value)?.[1];
    if (!named) return { flat: faded(resolve(value), by) };
    const stops = [...(ctx.root.querySelector(`[id="${named}"]`)?.children ?? [])]
      .map((stop) => {
        const own = styleOf(stop, {}, ctx.rules);
        const colour = own["stop-color"] ?? stop.getAttribute("stop-color") ?? "";
        const through = px(own["stop-opacity"] ?? stop.getAttribute("stop-opacity"), 1);
        return faded(resolve(colour), by * through);
      })
      .filter((c): c is Colour => c !== null);
    if (stops.length === 0) return { flat: null };
    return { flat: stops[0], two: [stops[0], stops[stops.length - 1]] };
  };
  const fill = read(style.fill ?? "#000", "fill-opacity");
  const stroke = read(style.stroke ?? "none", "stroke-opacity");
  const thin = style["vector-effect"] === "non-scaling-stroke" ? 1 : scale;
  const width = px(style["stroke-width"], 1) * thin;
  const dash = (style["stroke-dasharray"] ?? "none")
    .split(/[\s,]+/)
    .map((v) => parseFloat(v) * thin)
    .filter((v) => Number.isFinite(v));
  return {
    fill: fill.flat,
    ...(fill.two ? { fade: fill.two } : {}),
    stroke: width > 0 ? stroke.flat : null,
    width,
    dash,
  };
}

/** An ellipse as four curves. */
function ellipse(cx: number, cy: number, rx: number, ry: number): Step[] {
  const d = `M${cx - rx},${cy} A${rx},${ry} 0 0 1 ${cx + rx},${cy} A${rx},${ry} 0 0 1 ${cx - rx},${cy} Z`;
  return stepsOf(d);
}

const upright = (m: Matrix) => Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6;

/** The outline of a basic shape, and whether the formats have it ready made. */
function outlineOf(el: Element, m: Matrix): { steps: Step[]; known?: Known } | null {
  const a = (name: string) => px(el.getAttribute(name));
  const own = <T extends Known>(known: T) => (upright(m) ? { known } : {});
  switch (el.localName) {
    case "path":
      return { steps: stepsOf(el.getAttribute("d") ?? "") };
    case "line":
      return { steps: stepsOf(`M${a("x1")},${a("y1")} L${a("x2")},${a("y2")}`) };
    case "polyline":
    case "polygon": {
      const v = (el.getAttribute("points") ?? "").split(/[\s,]+/).filter(Boolean);
      if (v.length < 4) return null;
      const steps = stepsOf(`M${v.join(" ")}${el.localName === "polygon" ? "Z" : ""}`);
      return { steps, ...(isDiamond(steps) ? own({ shape: "diamond" }) : {}) };
    }
    case "rect": {
      const [x, y, w, h] = [a("x"), a("y"), a("width"), a("height")];
      if (w <= 0 || h <= 0) return null;
      const given = el.getAttribute("rx") ?? el.getAttribute("ry");
      const r = Math.min(px(given), w / 2, h / 2);
      const steps = r
        ? stepsOf(
            `M${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r} V${y + h - r}` +
              ` A${r},${r} 0 0 1 ${x + w - r},${y + h} H${x + r} A${r},${r} 0 0 1 ${x},${y + h - r}` +
              ` V${y + r} A${r},${r} 0 0 1 ${x + r},${y} Z`,
          )
        : stepsOf(`M${x},${y} H${x + w} V${y + h} H${x} Z`);
      return { steps, ...own({ shape: "rect", radius: r * scaleOf(m) }) };
    }
    case "circle":
    case "ellipse": {
      const rx = el.localName === "circle" ? a("r") : a("rx");
      const ry = el.localName === "circle" ? rx : a("ry");
      if (rx <= 0 || ry <= 0) return null;
      return { steps: ellipse(a("cx"), a("cy"), rx, ry), ...own({ shape: "ellipse" }) };
    }
    default:
      return null;
  }
}

function isDiamond(steps: Step[]): boolean {
  const points = steps.flatMap((s) => (s.op === "Z" ? [] : [s.to]));
  if (points.length !== 4) return false;
  const b = boxAround(points);
  const mid = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const near = (p: Pt, x: number, y: number) => Math.hypot(p.x - x, p.y - y) < 0.5;
  return (
    points.some((p) => near(p, mid.x, b.y)) &&
    points.some((p) => near(p, b.x + b.w, mid.y)) &&
    points.some((p) => near(p, mid.x, b.y + b.h)) &&
    points.some((p) => near(p, b.x, mid.y))
  );
}

/* ---------- words ---------- */

/** A stretch of words with a place of its own. */
interface Piece {
  x: number;
  y: number;
  anchor: string;
  runs: TextRun[];
}

const PLAIN = "Segoe UI";

/** What each family stands for where a font has to be named. */
const LIKE: Record<string, string> = {
  serif: "Georgia",
  monospace: "Consolas",
  cursive: "Comic Sans MS",
  "sans-serif": PLAIN,
  "system-ui": PLAIN,
  // The editor's own, which few machines have.
  "Cascadia Code": "Consolas",
};
const faceOf = (family: string | undefined): string => {
  const name = fontName(fontStack(family) ?? PLAIN);
  return LIKE[name] ?? name;
};

export const fontOf = (r: TextRun) => ({
  family: fontStack(r.face)!,
  size: r.size,
  weight: r.bold ? 600 : 400,
});
export const widthOf = (runs: TextRun[]) =>
  runs.reduce((w, r) => w + textMetrics().measure(r.text, fontOf(r)).width, 0);

function textOf(
  el: Element,
  base: Style,
  m: Matrix,
  opacity: number,
  ctx: Context,
): TextItem[] {
  const pieces: Piece[] = [];
  const hung = base["dominant-baseline"] ?? "";
  const read = (node: Element, style: Style, through: number) => {
    const placed = ["x", "y", "dy"].some((k) => node.hasAttribute(k));
    if (placed || pieces.length === 0) {
      const last = pieces[pieces.length - 1];
      pieces.push({
        x: px(node.getAttribute("x"), last?.x ?? 0),
        y:
          px(node.getAttribute("y"), last?.y ?? 0) +
          em(node.getAttribute("dy"), px(style["font-size"], 16)),
        anchor: style["text-anchor"] ?? "start",
        runs: [],
      });
    }
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = (child.textContent ?? "").replace(/\s+/g, " ");
        if (!text) continue;
        const paint = paintOf(style, through, 1, ctx).fill;
        const lines = style["text-decoration"] ?? "";
        const weight = style["font-weight"] ?? "";
        pieces[pieces.length - 1].runs.push({
          text,
          size: px(style["font-size"], 16),
          face: faceOf(style["font-family"]),
          bold: weight === "bold" || px(weight) >= 600,
          italic: /italic|oblique/.test(style["font-style"] ?? ""),
          underline: lines.includes("underline"),
          strike: lines.includes("line-through"),
          rise: 0,
          colour: paint ?? { hex: "000000", alpha: 0 },
        });
      } else if (child.nodeType === 1 && (child as Element).localName === "tspan") {
        const own = styleOf(child as Element, style, ctx.rules);
        read(child as Element, own, through * px(own.opacity, 1));
      }
    }
  };
  read(el, base, opacity);

  // Side by side on one line, and each with a place of its own: how a line that
  // holds more than plain words is set. It is one line all the same.
  interface Line extends Piece {
    end: number;
  }
  const lines: Line[] = [];
  for (const p of pieces) {
    if (!p.runs.some((r) => r.text.trim())) continue;
    const width = widthOf(p.runs);
    const last = lines[lines.length - 1];
    const size = last ? Math.max(...last.runs.map((r) => r.size)) : 0;
    const gap = last ? p.x - last.end : Infinity;
    if (
      last &&
      p.anchor === "start" &&
      last.anchor === "start" &&
      Math.abs(p.y - last.y) < size * 0.5 &&
      gap > -size * 0.3 &&
      gap < size * 0.7
    ) {
      const rise = (last.y - p.y) / size;
      if (gap > size * 0.12) last.runs[last.runs.length - 1].text += " ";
      last.runs.push(...p.runs.map((r) => ({ ...r, rise: Math.abs(rise) < 0.02 ? 0 : rise })));
      last.end = p.x + width;
      continue;
    }
    lines.push({ ...p, runs: [...p.runs], end: p.x + width });
  }
  // Set from its left, and centred all the same: the <text> says how.
  if (base["text-anchor"] === "middle") {
    for (const line of lines) {
      if (line.anchor !== "start") continue;
      line.x = (line.x + line.end) / 2;
      line.anchor = "middle";
    }
  }

  const scale = scaleOf(m);
  const angle = angleOf(m);
  const out: TextItem[] = [];
  let block: Line[] = [];
  const close = () => {
    if (block.length === 0) return;
    const tallest = (l: Line) => {
      const font = fontOf(l.runs.reduce((a, r) => (r.size > a.size ? r : a)));
      return textMetrics().measure("x", font);
    };
    const first = tallest(block[0]);
    const last = tallest(block[block.length - 1]);
    // From the point the words are placed at, down to what they stand on.
    const drop = /central|middle/.test(hung) ? 0.35 : hung === "hanging" ? 0.8 : 0;
    const lift = hung.endsWith("before-edge")
      ? 0
      : hung.endsWith("after-edge")
        ? first.height
        : first.ascent - block[0].runs[0].size * drop;
    const width = Math.max(...block.map((l) => widthOf(l.runs)));
    const { x, anchor } = block[0];
    const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
    const top = block[0].y - lift;
    const span = block[block.length - 1].y - block[0].y;
    const height = span + first.ascent + (last.height - last.ascent);
    const middle = apply(m, { x: left + width / 2, y: top + height / 2 });
    const [w, h] = [width * scale, height * scale];
    out.push({
      type: "text",
      lines: block.map((l) => l.runs.map((r) => ({ ...r, size: r.size * scale }))),
      anchor: anchor === "middle" || anchor === "end" ? anchor : "start",
      box: { x: middle.x - w / 2, y: middle.y - h / 2, w, h },
      pitch: (block.length > 1 ? span / (block.length - 1) : first.height) * scale,
      angle: Math.abs(angle) < 0.01 ? 0 : angle,
    });
    block = [];
  };
  for (const line of lines) {
    const prev = block[block.length - 1];
    if (prev) {
      const step = line.y - prev.y;
      const size = Math.max(...prev.runs.map((r) => r.size));
      const together =
        Math.abs(line.x - prev.x) < 0.6 &&
        line.anchor === prev.anchor &&
        step > size * 0.7 &&
        step < size * 2;
      if (!together) close();
    }
    block.push(line);
  }
  close();
  return out;
}

/* ---------- the drawing ---------- */

const samePaint = (a: Paint, b: Paint) => JSON.stringify(a) === JSON.stringify(b);

/** Letters of a formula, strokes of a sign: one shape, not a heap of them. */
function joined(items: Item[]): Item[] {
  const out: Item[] = [];
  for (const item of items) {
    const last = out[out.length - 1];
    const plain = (i: Item | undefined): i is PathItem =>
      i?.type === "path" && !i.known && !i.start && !i.end && !i.paint.stroke;
    if (plain(last) && plain(item) && samePaint(last.paint, item.paint)) {
      const steps = [...last.steps, ...item.steps];
      out[out.length - 1] = { ...last, steps, box: boxOf(steps) };
    } else out.push(item);
  }
  return out;
}

export const around = (items: Item[]): Box =>
  boxAround(
    items.flatMap(({ box: b }) => [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
    ]),
  );

export const holds = (outer: Box, inner: Box) =>
  inner.x >= outer.x - 1 &&
  inner.y >= outer.y - 1 &&
  inner.x + inner.w <= outer.x + outer.w + 1 &&
  inner.y + inner.h <= outer.y + outer.h + 1;

/** An SVG that `renderSvg` wrote, as what is drawn in it. */
export function readScene(svg: string): Scene {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (root.localName !== "svg") throw new Error("this is not a drawing");
  const css = [...root.querySelectorAll("style")].map((s) => s.textContent ?? "").join("");
  const ctx: Context = { rules: rulesOf(root), root, css };
  const parts: Part[] = [];
  let background: Colour | null = null;

  type Open = { items: Item[]; id?: string; of?: string; link?: string };
  const shut = (p: Open, loose: boolean) => {
    const items = joined(p.items);
    if (items.length === 0) return;
    const box = around(items);
    const last = parts[parts.length - 1];
    // Words written on the shape just before them are that shape's.
    if (
      loose &&
      last &&
      last.id === undefined &&
      last.of === undefined &&
      items.every((i) => i.type === "text") &&
      last.items[0].type === "path" &&
      last.items[0].paint.fill &&
      holds(last.items[0].box, box)
    ) {
      last.items.push(...items);
      return;
    }
    parts.push({ ...p, items, box });
  };

  const draw = (
    el: Element,
    above: Style,
    m: Matrix,
    through: number,
    into: Open | null,
    link?: string,
  ) => {
    if (
      /^(defs|style|title|desc|marker|linearGradient|clipPath|metadata)$/.test(el.localName)
    ) {
      return;
    }
    const style = styleOf(el, above, ctx.rules);
    if (style.display === "none" || style.visibility === "hidden") return;
    const opacity = through * px(style.opacity, 1);
    const here = times(m, matrixOf(el.getAttribute("transform")));
    const own: Open | null = into
      ? null
      : {
          items: [],
          ...(link ? { link } : {}),
          ...(el.hasAttribute("data-id") ? { id: el.getAttribute("data-id")! } : {}),
          ...(el.hasAttribute("data-for") ? { of: el.getAttribute("data-for")! } : {}),
        };

    if (el.localName === "a" || el.localName === "g") {
      const href = el.localName === "a" ? (el.getAttribute("href") ?? undefined) : link;
      // A group that is a thing, or holds none: whatever is in it goes together.
      const whole =
        own &&
        (el.hasAttribute("data-id") ||
          el.hasAttribute("data-for") ||
          (el.localName === "g" && !el.querySelector("[data-id],[data-for],g")));
      const to = into ?? (whole ? own : null);
      for (const child of el.children) draw(child, style, here, opacity, to, href);
      if (whole) shut(own, own.id === undefined && own.of === undefined);
      return;
    }

    const to = into ?? own!;
    const add = (item: Item) => to.items.push(item);
    if (el.localName === "text") {
      textOf(el, style, here, opacity, ctx).forEach(add);
    } else if (el.localName === "svg" || el.localName === "image") {
      const size = { x: px(el.getAttribute("x")), y: px(el.getAttribute("y")) };
      const [w, h] = [px(el.getAttribute("width")), px(el.getAttribute("height"))];
      const at = apply(here, size);
      const scale = scaleOf(here);
      const box = { ...at, w: w * scale, h: h * scale };
      const href = el.getAttribute("href") ?? el.getAttribute("xlink:href");
      if (box.w > 0 && box.h > 0) {
        if (el.localName === "svg")
          add({ type: "picture", svg: alone(el, style, opacity, ctx), box });
        else if (href) add({ type: "picture", href, box });
      }
    } else if (el.localName === "rect" && el.getAttribute("width") === "100%") {
      background = paintOf(style, opacity, 1, ctx).fill;
    } else {
      const outline = outlineOf(el, here);
      if (outline && outline.steps.length > 1) {
        const steps = moved(outline.steps, here);
        const paint = paintOf(style, opacity, scaleOf(here), ctx);
        const named = (v: string | undefined) => /#([^"')]+)/.exec(v ?? "")?.[1];
        const start = named(style["marker-start"]);
        const end = named(style["marker-end"]);
        if (paint.fill || paint.stroke) {
          add({
            type: "path",
            steps,
            box: boxOf(steps),
            paint,
            ...(outline.known ? { known: outline.known } : {}),
            ...(start ? { start } : {}),
            ...(end ? { end } : {}),
          });
        }
      }
    }
    if (!into) shut(own!, own!.id === undefined);
  };
  const base = styleOf(root, {}, ctx.rules);
  for (const child of root.children) draw(child, base, IDENTITY, 1, null);

  const marker = (line: PathItem, which: "start" | "end"): PathItem[] => {
    const el = root.querySelector(`marker[id="${line[which] ?? ""}"]`);
    const ends = tangents(line.steps);
    if (!el || !ends) return [];
    const [vx, vy, vw] = (el.getAttribute("viewBox") ?? "0 0 1 1").split(/\s+/).map(Number);
    const unit = el.getAttribute("markerUnits") === "userSpaceOnUse" ? 1 : line.paint.width;
    const by = (px(el.getAttribute("markerWidth"), 3) / (vw || 1)) * unit;
    const { at, angle } = ends[which];
    let m: Matrix = [1, 0, 0, 1, at.x, at.y];
    m = times(m, matrixOf(`rotate(${angle}) scale(${by})`));
    m = times(m, [
      1,
      0,
      0,
      1,
      -px(el.getAttribute("refX")) - vx,
      -px(el.getAttribute("refY")) - vy,
    ]);
    return [...el.children].flatMap((child): PathItem[] => {
      const outline = outlineOf(child, m);
      if (!outline) return [];
      const steps = moved(outline.steps, m);
      const style = styleOf(child, {}, ctx.rules);
      return [{ type: "path", steps, box: boxOf(steps), paint: paintOf(style, 1, by, ctx) }];
    });
  };

  return {
    width: px(root.getAttribute("width")),
    height: px(root.getAttribute("height")),
    background,
    parts,
    marker,
  };
}

/** Where a line starts and ends, and which way it points out of the drawing there. */
function tangents(steps: Step[]) {
  const drawn = steps.filter((s) => s.op !== "Z");
  const [a, b] = drawn;
  const z = drawn[drawn.length - 1];
  const y = drawn[drawn.length - 2];
  if (!b) return null;
  const angle = (from: Pt, to: Pt) =>
    (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return {
    start: { at: a.to, angle: angle(b.op === "C" ? b.a : b.to, a.to) },
    end: { at: z.to, angle: angle(z.op === "C" ? z.b : y.to, z.to) },
  };
}

/** A drawing inside the drawing — an icon — as a file of its own. */
function alone(el: Element, style: Style, opacity: number, ctx: Context): string {
  const copy = el.cloneNode(true) as Element;
  for (const k of ["x", "y"]) copy.removeAttribute(k);
  for (const k of ["color", "fill", "stroke", "stroke-width"]) {
    if (style[k] && !copy.hasAttribute(k)) copy.setAttribute(k, style[k]);
  }
  if (opacity < 1) copy.setAttribute("opacity", String(opacity));
  if (copy.querySelector("[class]")) {
    const sheet = copy.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "style");
    sheet.textContent = ctx.css;
    copy.insertBefore(sheet, copy.firstChild);
  }
  return new XMLSerializer().serializeToString(copy);
}
