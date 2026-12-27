/**
 * What a drawing comes to in a program that holds shapes and connectors: the
 * decisions both formats need made, and that neither should make alone.
 */
import type { Colour } from "./colour";
import { type Box, type Pt, type Step } from "./path";
import {
  holds,
  readScene,
  widthOf,
  type Item,
  type Part,
  type PathItem,
  type Scene,
  type TextItem,
  type TextRun,
} from "./scene";

/** The corners of a line made of straight stretches, its rounding undone. */
export function cornersOf(steps: Step[]): Pt[] | null {
  const out: Pt[] = [];
  let pen: Pt | null = null;
  for (const s of steps) {
    if (s.op === "Z") return null;
    if (s.op === "C") {
      if (!pen) return null;
      // A rounded corner is a quadratic curve about the corner itself.
      const q = { x: pen.x + 1.5 * (s.a.x - pen.x), y: pen.y + 1.5 * (s.a.y - pen.y) };
      const other = { x: s.to.x + 1.5 * (s.b.x - s.to.x), y: s.to.y + 1.5 * (s.b.y - s.to.y) };
      if (Math.hypot(q.x - other.x, q.y - other.y) > 0.5) return null;
      out.push(q);
    } else out.push(s.to);
    pen = s.to;
  }
  const last = steps[steps.length - 1];
  if (last.op === "C") out.push(last.to);
  // Points along a straight stretch are not corners.
  return out.filter((p, i) => {
    const [a, b] = [out[i - 1], out[i + 1]];
    if (!a) return true;
    if (Math.hypot(p.x - a.x, p.y - a.y) < 0.05) return false;
    if (!b) return true;
    const cross = (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x);
    const along = (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y);
    return Math.abs(cross) > 0.1 * Math.hypot(b.x - a.x, b.y - a.y) + 1e-6 || along < 0;
  });
}

export interface Figure {
  /** The outline and what is drawn on it in the same ink: one shape. */
  outline: PathItem[];
  /** Its words, when it has one block of them. */
  label?: TextItem;
  rest: Item[];
}

/** A part as one shape with words in it, and whatever does not go into one. */
export function figureOf(part: Part): Figure {
  const [first, ...others] = part.items;
  if (first?.type !== "path" || !(first.paint.fill || first.paint.stroke)) {
    return { outline: [], rest: part.items };
  }
  const outline: PathItem[] = [first];
  let i = 0;
  for (; i < others.length; i++) {
    const item = others[i];
    const same =
      item.type === "path" &&
      !item.start &&
      !item.end &&
      holds(first.box, item.box) &&
      JSON.stringify([item.paint.stroke, item.paint.width, item.paint.dash]) ===
        JSON.stringify([first.paint.stroke, first.paint.width, first.paint.dash]) &&
      (!item.paint.fill ||
        JSON.stringify(item.paint.fill) === JSON.stringify(first.paint.fill));
    if (!same) break;
    outline.push(item as PathItem);
  }
  const rest = others.slice(i);
  const words = rest.filter((r) => r.type === "text");
  const only = words.length === 1 && words[0].angle === 0 && holds(first.box, words[0].box);
  if (!only) return { outline, rest };
  return { outline, label: words[0], rest: rest.filter((r) => r !== words[0]) };
}

/* ---------- the page ---------- */

/** One diagram, for a page or a slide. */
export interface Page {
  name: string;
  scene: Scene;
  /** What the diagram connects. */
  edges: Array<{ id: string; source: string; target: string }>;
  /** Which frame a node is in, by id. */
  within: Map<string, string>;
}

/** What `renderSvg` drew of a graph, with what of the graph it does not say. */
export function pageOf(
  name: string,
  svg: string,
  nodes: Array<{ id: string; parentId?: string }>,
  edges: Array<{ id: string; source: string; target: string }>,
): Page {
  const within = nodes.flatMap(({ id, parentId }) =>
    parentId === undefined ? [] : [[id, parentId] as const],
  );
  return {
    name,
    scene: readScene(svg),
    edges: edges.map(({ id, source, target }) => ({ id, source, target })),
    within: new Map(within),
  };
}

/** An end held by a shape, at a point given as parts of its box. */
export interface Hold {
  /** Where on the part of it that is held, in parts of that one's box. */
  on: Pt;
  key: string;
  at: Pt;
}

export interface Name {
  text: TextItem;
  ground: Colour | null;
}

export interface LineThing {
  type: "line";
  key: string;
  path: PathItem;
  /** The stretches it is made of, when they are straight. */
  corners: Pt[] | null;
  /** How round the corners are. */
  radius: number;
  from?: Hold;
  to?: Hold;
  names: Name[];
  link?: string;
}

export interface ShapeThing {
  type: "shape";
  key: string;
  /** The frame it moves with. */
  within?: string;
  figure: Figure;
  /** The outline's, or whatever is drawn when there is none. */
  box: Box;
  link?: string;
  /** A frame that others are in. */
  frame: boolean;
}

export type Thing = LineThing | ShapeThing;

/** Points along a path, close enough together to measure to. */
function along(steps: Step[]): Pt[] {
  const out: Pt[] = [];
  let pen: Pt | null = null;
  let first: Pt | null = null;
  const go = (at: (t: number) => Pt, parts: number) => {
    for (let i = 1; i <= parts; i++) out.push(at(i / parts));
  };
  for (const s of steps) {
    if (s.op === "M" || !pen) {
      if (s.op === "Z") continue;
      out.push(s.to);
      first = s.to;
      pen = s.to;
      continue;
    }
    const from: Pt = pen;
    const to: Pt = s.op === "Z" ? first! : s.to;
    if (s.op === "C") {
      const mix = (t: number, k: "x" | "y") =>
        (1 - t) ** 3 * from[k] +
        3 * (1 - t) ** 2 * t * s.a[k] +
        3 * (1 - t) * t * t * s.b[k] +
        t ** 3 * to[k];
      go((t) => ({ x: mix(t, "x"), y: mix(t, "y") }), 16);
    } else {
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const at = (t: number) => ({
        x: from.x + t * (to.x - from.x),
        y: from.y + t * (to.y - from.y),
      });
      go(at, Math.min(400, Math.max(1, Math.ceil(length / 4))));
    }
    pen = to;
  }
  return out;
}

/** The point of a line nearest to another: where it is, and how far along. */
export function nearestOn(steps: Step[], p: Pt): { at: Pt; along: number } {
  const points = along(steps);
  const total = points.reduce(
    (sum, q, i) => (i ? sum + Math.hypot(q.x - points[i - 1].x, q.y - points[i - 1].y) : 0),
    0,
  );
  let best = { at: points[0], along: 0 };
  let least = Infinity;
  let gone = 0;
  points.forEach((q, i) => {
    if (i) gone += Math.hypot(q.x - points[i - 1].x, q.y - points[i - 1].y);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < least) {
      least = d;
      best = { at: q, along: total ? gone / total : 0 };
    }
  });
  return best;
}

/** A box for a line, which has none: a shape of no width is not drawn. */
export const roomy = ({ x, y, w, h }: Box): Box => ({
  x: w < 1 ? x - (1 - w) / 2 : x,
  y: h < 1 ? y - (1 - h) / 2 : y,
  w: Math.max(w, 1),
  h: Math.max(h, 1),
});

/** How far from an outline an end may stop and still be a connection to it. */
const REACH = 6;
/** The same for what has none: its lines stop at the room it was given. */
const FRAMELESS_REACH = 24;

/** What a line holds on to of a shape without an outline: its picture, before its name. */
export const gripOf = ({ rest }: Figure): Item | undefined =>
  rest.find((i) => i.type === "picture") ?? rest.find((i) => i.type === "path") ?? rest[0];

const distanceTo = (b: Box, p: Pt) =>
  Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));

export function thingsOf(page: Page): Thing[] {
  const edges = new Map(page.edges.map((e) => [e.id, e]));
  const frames = new Set(page.within.values());
  const names = new Map<string, Name[]>();
  const lines = new Set<string>();
  const things: Thing[] = [];
  const used = new Set<string>();
  const keyOf = (part: Part) => {
    const wanted = part.id ?? (part.of === undefined ? "drawn" : `${part.of}-name`);
    let key = wanted;
    for (let n = 2; used.has(key); n++) key = `${wanted}-${n}`;
    used.add(key);
    return key;
  };

  const isLine = (part: Part): boolean => {
    const [only] = part.items;
    if (part.items.length !== 1 || only.type !== "path" || only.paint.fill) return false;
    if (!only.paint.stroke || only.known) return false;
    const moves = only.steps.filter((s) => s.op === "M").length;
    return moves === 1 && only.steps.length > 1 && only.steps.every((s) => s.op !== "Z");
  };
  for (const part of page.scene.parts) {
    if (part.id !== undefined && edges.has(part.id) && isLine(part)) lines.add(part.id);
  }

  for (const part of page.scene.parts) {
    if (part.of !== undefined && lines.has(part.of)) {
      const words = part.items.filter((i) => i.type === "text");
      const ground = part.items.filter((i) => i.type === "path");
      if (
        words.length === 1 &&
        words[0].angle === 0 &&
        ground.length <= 1 &&
        words.length + ground.length === part.items.length &&
        !ground[0]?.paint.stroke
      ) {
        const name = { text: words[0], ground: ground[0]?.paint.fill ?? null };
        names.set(part.of, [...(names.get(part.of) ?? []), name]);
        continue;
      }
    }
    if (isLine(part)) {
      const path = part.items[0] as PathItem;
      const bend = path.steps.find((s) => s.op === "C");
      const before = bend ? path.steps[path.steps.indexOf(bend) - 1] : undefined;
      const corners = cornersOf(path.steps);
      things.push({
        type: "line",
        key: keyOf(part),
        path,
        corners,
        // From where the corner starts to the corner: two thirds of it is the handle.
        radius:
          corners && bend?.op === "C" && before && before.op !== "Z"
            ? 1.5 * Math.hypot(bend.a.x - before.to.x, bend.a.y - before.to.y)
            : 0,
        names: [],
        ...(part.link ? { link: part.link } : {}),
      });
      continue;
    }
    const figure = figureOf(part);
    const box = roomy(figure.outline[0]?.box ?? part.box);
    const within = part.id === undefined ? undefined : page.within.get(part.id);
    things.push({
      type: "shape",
      key: keyOf(part),
      figure,
      box,
      ...(within !== undefined ? { within } : {}),
      ...(part.link ? { link: part.link } : {}),
      frame: part.id !== undefined && frames.has(part.id),
    });
  }

  const part = (by: number, of: number) => (of > 0 ? by / of : 0.5);
  const shapes = new Map(
    things.flatMap((t) => (t.type === "shape" ? [[t.key, t] as const] : [])),
  );
  for (const t of things) {
    if (t.type === "shape") {
      if (t.within !== undefined && !shapes.has(t.within)) delete t.within;
      continue;
    }
    const edge = edges.get(t.key);
    if (!edge) continue;
    t.names = names.get(t.key) ?? [];
    const hold = (id: string, p: Pt): Hold | undefined => {
      const shape = shapes.get(id);
      if (!shape) return undefined;
      const [outline] = shape.figure.outline;
      const grip = outline ?? gripOf(shape.figure);
      if (!grip) return undefined;
      if (outline) {
        const { at } = nearestOn(outline.steps, p);
        if (Math.hypot(at.x - p.x, at.y - p.y) > REACH) return undefined;
      } else if (distanceTo(grip.box, p) > FRAMELESS_REACH) return undefined;
      const within = (b: Box): Pt => ({ x: part(p.x - b.x, b.w), y: part(p.y - b.y, b.h) });
      return { key: shape.key, at: within(shape.box), on: within(grip.box) };
    };
    const ends = t.path.steps.filter((s) => s.op !== "Z");
    const from = hold(edge.source, ends[0].to);
    const to = hold(edge.target, ends[ends.length - 1].to);
    if (from) t.from = from;
    if (to) t.to = to;
  }
  return things;
}

/* ---------- lines of words ---------- */

/**
 * The words as paragraphs, for a shape that wraps them itself.
 *
 * The renderer has broken them into lines already. A line that would break at
 * the same word again is given back whole, so that the words can be edited and
 * still wrap; one that would not was broken on purpose, and stays broken.
 */
export function paragraphs(
  text: TextItem,
  room: number,
): { lines: TextRun[][]; wraps: boolean; room: number } {
  const widest = Math.max(...text.lines.map(widthOf));
  const again = (width: number) =>
    text.lines.slice(1).every((line, i) => {
      const [first] = line;
      const last = text.lines[i][text.lines[i].length - 1];
      // A line in other letters is a line of its own: a name under its kind.
      if (last.size !== first.size || last.bold !== first.bold) return false;
      const word: TextRun = { ...first, text: ` ${first.text.trimStart().split(" ")[0]}` };
      return widthOf([...text.lines[i], word]) > width * 1.04;
    });
  const whole = () => [
    text.lines.flatMap((line, i) =>
      i === 0 ? line : [{ ...line[0], text: ` ${line[0].text.trimStart()}` }, ...line.slice(1)],
    ),
  ];
  // Another program's letters are a little wider, or its font another one.
  const least = widest * 1.05 + 2;
  if (least > room) return { lines: text.lines, wraps: false, room };
  if (text.lines.length === 1) return { lines: text.lines, wraps: true, room };
  if (again(room)) return { lines: whole(), wraps: true, room };
  if (again(least)) return { lines: whole(), wraps: true, room: least };
  return { lines: text.lines, wraps: false, room };
}
