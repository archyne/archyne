/**
 * A diagram as a draw.io file, made of draw.io's own shapes and connectors.
 *
 * Every shape is one there: a rectangle that can be rounded, an ellipse, a
 * rhombus, and for any other outline a stencil written into the file, which is
 * draw.io's own way of holding a shape it has no name for. Nothing refers to a
 * library that may not be loaded.
 */
import { deflateSync, strToU8 } from "fflate";
import type { Colour } from "./colour";
import type { Box, Step } from "./path";
import {
  nearestOn,
  paragraphs,
  roomy,
  thingsOf,
  type LineThing,
  type Name,
  type Page,
  type ShapeThing,
} from "./plan";
import type { Paint, PathItem, PictureItem, Scene, TextItem, TextRun } from "./scene";

const num = (v: number) => String(Math.round(v * 100) / 100);
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "&#10;");

type Look = Record<string, string | number>;
const written = (look: Look) =>
  Object.entries(look)
    .map(([k, v]) => `${k}=${typeof v === "number" ? num(v) : v};`)
    .join("");

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

/* ---------- paint ---------- */

const faint = (c: Colour, key: string): Look =>
  c.alpha < 0.995 ? { [key]: Math.round(c.alpha * 100) } : {};

function ink(paint: Paint): Look {
  const { fill, stroke } = paint;
  return {
    fillColor: fill ? `#${fill.hex}` : "none",
    ...(fill ? faint(fill, "fillOpacity") : {}),
    ...(paint.fade
      ? { gradientColor: `#${paint.fade[1].hex}`, gradientDirection: "east" }
      : {}),
    ...line(stroke, paint),
  };
}

function line(stroke: Colour | null, paint: Paint): Look {
  if (!stroke) return { strokeColor: "none" };
  return {
    strokeColor: `#${stroke.hex}`,
    ...faint(stroke, "strokeOpacity"),
    strokeWidth: paint.width,
    // Lengths, where draw.io would have them as so many widths of the line.
    ...(paint.dash.length > 0
      ? { dashed: 1, fixDash: 1, dashPattern: paint.dash.map(num).join(" ") }
      : {}),
  };
}

/** An outline draw.io has no name for, drawn in the file itself. */
function stencil(outline: PathItem[], box: Box): string {
  const at = (p: { x: number; y: number }, n = "") =>
    `x${n}="${num(p.x - box.x)}" y${n}="${num(p.y - box.y)}"`;
  const step = (s: Step) => {
    if (s.op === "Z") return "<close/>";
    if (s.op === "C") return `<curve ${at(s.a, "1")} ${at(s.b, "2")} ${at(s.to, "3")}/>`;
    return s.op === "M" ? `<move ${at(s.to)}/>` : `<line ${at(s.to)}/>`;
  };
  const paths = outline.map(({ steps, paint }) => {
    const how = paint.fill ? (paint.stroke ? "fillstroke" : "fill") : "stroke";
    return `<path>${steps.map(step).join("")}</path><${how}/>`;
  });
  const xml =
    `<shape w="${num(box.w)}" h="${num(box.h)}" aspect="variable" strokewidth="inherit">` +
    `<foreground>${paths.join("")}</foreground></shape>`;
  return `stencil(${base64(deflateSync(strToU8(encodeURIComponent(xml))))})`;
}

function outlined(outline: PathItem[], box: Box): Look {
  const [first, ...more] = outline;
  const known = more.length === 0 ? first.known : undefined;
  if (known?.shape === "rect") {
    return known.radius > 0
      ? { rounded: 1, absoluteArcSize: 1, arcSize: known.radius * 2 }
      : { rounded: 0 };
  }
  if (known?.shape === "ellipse") return { shape: "ellipse", perimeter: "ellipsePerimeter" };
  if (known?.shape === "diamond") return { shape: "rhombus", perimeter: "rhombusPerimeter" };
  return { shape: stencil(outline, box) };
}

/* ---------- words ---------- */

const SANS = "Segoe UI";
const MONO = "Consolas";

/**
 * Letters in several strengths, on what they are written on. draw.io has one
 * opacity for all the words of a shape, so theirs goes into the colour.
 */
function settled(text: TextItem, ground: Colour | null): TextItem {
  const [first] = text.lines[0];
  if (text.lines.flat().every((r) => r.colour.alpha === first.colour.alpha)) return text;
  const byte = (hex: string, i: number) => parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const mixed = ({ hex, alpha }: Colour): Colour => ({
    hex: [0, 1, 2]
      .map((i) => byte(hex, i) * alpha + byte(ground?.hex ?? "ffffff", i) * (1 - alpha))
      .map((v) => Math.round(v).toString(16).padStart(2, "0"))
      .join(""),
    alpha: 1,
  });
  return {
    ...text,
    lines: text.lines.map((l) => l.map((r) => ({ ...r, colour: mixed(r.colour) }))),
  };
}

function lettering(run: TextRun): Look {
  const kind =
    (run.bold ? 1 : 0) + (run.italic ? 2 : 0) + (run.underline ? 4 : 0) + (run.strike ? 8 : 0);
  return {
    fontFamily: run.mono ? MONO : SANS,
    fontSize: run.size,
    fontColor: `#${run.colour.hex}`,
    ...faint(run.colour, "textOpacity"),
    ...(kind ? { fontStyle: kind } : {}),
  };
}

/** The words as draw.io keeps them: HTML, with what differs from the first said. */
function html(lines: TextRun[][]): string {
  const [base] = lines[0];
  const run = (r: TextRun): string => {
    const css = [
      ...(Math.abs(r.size - base.size) > 0.1 && !r.rise ? [`font-size: ${num(r.size)}px`] : []),
      ...(r.mono !== base.mono ? [`font-family: ${r.mono ? MONO : SANS}`] : []),
      ...(r.colour.hex !== base.colour.hex ? [`color: #${r.colour.hex}`] : []),
      ...(base.bold && !r.bold ? ["font-weight: normal"] : []),
      ...(base.italic && !r.italic ? ["font-style: normal"] : []),
    ].join("; ");
    const tags = [
      ...(r.bold && !base.bold ? ["b"] : []),
      ...(r.italic && !base.italic ? ["i"] : []),
      ...(r.underline && !base.underline ? ["u"] : []),
      ...(r.strike && !base.strike ? ["s"] : []),
      ...(r.rise > 0 ? ["sup"] : r.rise < 0 ? ["sub"] : []),
    ];
    let out = esc(r.text).replace(/&#10;/g, " ");
    for (const tag of tags) out = `<${tag}>${out}</${tag}>`;
    return css ? `<span style="${esc(css)}">${out}</span>` : out;
  };
  return lines.map((runs) => runs.map(run).join("").trim()).join("<br>");
}

const ALIGN = { start: "left", middle: "center", end: "right" } as const;

/** The words of a shape, where they are on it. */
function worded(text: TextItem, box: Box): { value: string; look: Look } {
  const { lines, wraps, room } = paragraphs(text, box.w - 4);
  const left = text.box.x - box.x;
  const right = box.x + box.w - text.box.x - text.box.w;
  const down = text.box.y + text.box.h / 2 - box.y - box.h / 2;
  const across = (left - right) / 2;
  const look: Look = {
    whiteSpace: wraps ? "wrap" : "nowrap",
    html: 1,
    align: ALIGN[text.anchor],
    verticalAlign: "middle",
    spacing: 0,
    ...lettering(text.lines[0][0]),
  };
  const side = (at: "Left" | "Right" | "Top" | "Bottom", by: number) => {
    if (Math.abs(by) >= 0.5) look[`spacing${at}`] = Math.round(by);
  };
  if (text.anchor === "start") side("Left", left);
  else if (text.anchor === "end") side("Right", right);
  else {
    const spare = wraps ? Math.max(0, (box.w - room) / 2 - 2) : 0;
    side("Left", spare + Math.max(0, 2 * across));
    side("Right", spare + Math.max(0, -2 * across));
  }
  if (Math.abs(down) > 1.5) side(down > 0 ? "Top" : "Bottom", Math.abs(2 * down));
  return { value: html(lines), look };
}

/* ---------- lines ---------- */

/**
 * Each of the renderer's markers, and the arrow that means it in draw.io. A
 * crow's foot there is longer than its size.
 */
const ARROWS: Record<string, [name: string, filled: 0 | 1, sizes?: number]> = {
  "arch-arrow": ["block", 1],
  "seq-arrow": ["block", 1],
  "seq-open": ["open", 0],
  "seq-cross": ["cross", 0],
  "flow-circle": ["oval", 1],
  "uc-circle": ["oval", 0],
  "cls-extension": ["block", 0],
  "cls-composition": ["diamondThin", 1],
  "cls-aggregation": ["diamondThin", 0],
  "cls-dependency": ["open", 0],
  "er-one": ["ERone", 0, 1.6],
  "er-zero-one": ["ERzeroToOne", 0, 1.6],
  "er-zero-more": ["ERzeroToMany", 0, 1.6],
  "er-one-more": ["ERoneToMany", 0, 1.6],
  "req-contains": ["circlePlus", 0, 2],
};

function headed(path: PathItem, end: "start" | "end", scene: Scene): Look {
  const known = ARROWS[(path[end] ?? "").replace(/__.*$/, "")];
  if (!known) return { [`${end}Arrow`]: "none" };
  const drawn = scene.marker(path, end);
  const long = Math.max(...drawn.map((d) => Math.max(d.box.w, d.box.h)), 4);
  return {
    [`${end}Arrow`]: known[0],
    [`${end}Fill`]: known[1],
    [`${end}Size`]: Math.max(2, Math.round((long - 2.6 * path.paint.width) / (known[2] ?? 1))),
  };
}

/** Whether every stretch goes along the page or down it. */
const squared = (points: Array<{ x: number; y: number }>) =>
  points.length > 2 &&
  points.every((p, i) => {
    const q = points[i + 1];
    return !q || Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5;
  });

/* ---------- the file ---------- */

function pageXml(page: Page, index: number): string {
  const { scene } = page;
  const things = thingsOf(page);
  const ids = new Map<string, string>();
  const taken = new Set(["0", "1"]);
  /** An id of the diagram's own where there is one: a script may look for it. */
  const idOf = (key: string) => {
    let id = ids.get(key);
    if (id === undefined) {
      id = key;
      for (let n = 2; taken.has(id); n++) id = `${key}-${n}`;
      taken.add(id);
      ids.set(key, id);
    }
    return id;
  };
  /** And one for what is drawn on it, which nothing refers to. */
  const freshId = (key: string, n: number) => {
    let id = `${key}.${n}`;
    while (taken.has(id)) id += "-";
    taken.add(id);
    return id;
  };
  const cells: string[] = [];
  const add = (
    id: string,
    parent: string,
    kind: "vertex" | "edge",
    look: Look | string,
    geometry: string,
    value = "",
    link?: string,
  ) => {
    const style = typeof look === "string" ? look : written(look);
    const cell = (attrs: string) =>
      `<mxCell ${attrs}style="${esc(style)}" parent="${esc(parent)}" ${kind}="1"${geometry}</mxCell>`;
    cells.push(
      link
        ? `<UserObject id="${esc(id)}" label="${esc(value)}" link="${esc(link)}">${cell("")}</UserObject>`
        : cell(`id="${esc(id)}" value="${esc(value)}" `),
    );
  };
  const at = (box: Box, from: Box | null, extra = "") =>
    `${extra}><mxGeometry x="${num(box.x - (from?.x ?? 0))}" y="${num(box.y - (from?.y ?? 0))}" ` +
    `width="${num(box.w)}" height="${num(box.h)}" as="geometry"/>`;
  const boxes = new Map(things.flatMap((t) => (t.type === "shape" ? [[t.key, t.box]] : [])));

  const wordsAlone = (
    raw: TextItem,
    id: string,
    parent: string,
    from: Box | null,
    more: Look,
    ground: Colour | null = scene.background,
  ) => {
    const text = settled(raw, ground);
    const look: Look = {
      text: "",
      html: 1,
      whiteSpace: "nowrap",
      strokeColor: "none",
      fillColor: "none",
      align: ALIGN[text.anchor],
      verticalAlign: "middle",
      spacing: 0,
      ...(text.angle ? { rotation: text.angle } : {}),
      ...lettering(text.lines[0][0]),
      ...more,
    };
    const style = written(look).replace(/^text=;/, "text;");
    return { id, parent, style, geometry: at(text.box, from), value: html(text.lines) };
  };

  const picture = (item: PictureItem): Look | null => {
    const data = item.svg
      ? `data:image/svg+xml,${base64(new TextEncoder().encode(item.svg))}`
      : // A style ends at a semicolon, so draw.io writes data without its own.
        item.href?.replace(/^(data:image\/[\w+.-]+);base64,/, "$1,");
    if (!data || data.includes(";")) return null;
    // One from elsewhere has proportions of its own, and is not stretched.
    return { shape: "image", imageAspect: item.svg ? 0 : 1, aspect: "fixed", image: data };
  };

  const shape = (t: ShapeThing) => {
    const { outline, label, rest } = t.figure;
    const ground = outline[0]?.paint.fill ?? scene.background;
    const id = idOf(t.key);
    const parent = t.within === undefined ? "1" : idOf(t.within);
    const from = t.within === undefined ? null : boxes.get(t.within)!;
    if (outline.length === 0 && rest.length === 1) {
      const [only] = rest;
      if (only.type === "text") {
        const w = wordsAlone(only, id, parent, from, {});
        return add(w.id, w.parent, "vertex", w.style, w.geometry, w.value, t.link);
      }
      const look = only.type === "picture" ? picture(only) : null;
      if (look) add(id, parent, "vertex", look, at(only.box, from), "", t.link);
      return;
    }
    const words = label ? worded(settled(label, ground), t.box) : null;
    const look: Look =
      outline.length > 0
        ? {
            ...outlined(outline, t.box),
            ...ink(outline[0].paint),
            ...(words?.look ?? { html: 1 }),
          }
        : { group: "" };
    if (t.frame) Object.assign(look, { container: 1, collapsible: 0, recursiveResize: 0 });
    const style = written(look).replace(/^group=;/, "group;");
    add(id, parent, "vertex", style, at(t.box, from), words?.value ?? "", t.link);
    // What is drawn on it moves with it, and a click on it is a click on the shape.
    rest.forEach((item, i) => {
      const own = freshId(t.key, i + 1);
      const on: Look = { part: 1, connectable: 0 };
      if (item.type === "text") {
        const w = wordsAlone(item, own, id, t.box, on, ground);
        add(w.id, w.parent, "vertex", w.style, w.geometry, w.value);
      } else if (item.type === "picture") {
        const drawn = picture(item);
        if (drawn) add(own, id, "vertex", { ...drawn, ...on }, at(item.box, t.box));
      } else {
        const box = roomy(item.box);
        const drawn = { ...outlined([item], box), ...ink(item.paint), ...on };
        add(own, id, "vertex", drawn, at(box, t.box));
      }
    });
  };

  const connector = (t: LineThing) => {
    const { path, corners, from, to } = t;
    const id = idOf(t.key);
    const ends = path.steps.filter((s) => s.op !== "Z").map((s) => s.to);
    const [first, last] = [ends[0], ends[ends.length - 1]];
    let bends = corners?.slice(1, -1) ?? [];
    const look: Look = { html: 1 };
    if (corners) {
      if (squared(corners)) look.edgeStyle = "orthogonalEdgeStyle";
      if (t.radius > 0) Object.assign(look, { rounded: 1, arcSize: t.radius * 2 });
      else look.rounded = 0;
    } else {
      // draw.io bends a line around its points, meeting it halfway between two.
      look.curved = 1;
      let pen = first;
      for (const s of path.steps) {
        if (s.op === "Z") continue;
        const near = (p: typeof pen, q: typeof pen) => ({
          x: p.x + 0.75 * (q.x - p.x),
          y: p.y + 0.75 * (q.y - p.y),
        });
        if (s.op === "C") bends.push(near(pen, s.a), near(s.to, s.b));
        pen = s.to;
      }
      bends = bends.filter(
        (p, i) => !i || Math.hypot(p.x - bends[i - 1].x, p.y - bends[i - 1].y) > 1,
      );
    }
    Object.assign(look, line(path.paint.stroke, path.paint));
    Object.assign(look, headed(path, "start", scene), headed(path, "end", scene));
    if (from) Object.assign(look, { exitX: from.at.x, exitY: from.at.y, exitPerimeter: 0 });
    if (to) Object.assign(look, { entryX: to.at.x, entryY: to.at.y, entryPerimeter: 0 });

    const place = ({ text }: Name) => {
      const mid = { x: text.box.x + text.box.w / 2, y: text.box.y + text.box.h / 2 };
      const near = nearestOn(path.steps, mid);
      return { along: near.along * 2 - 1, dx: mid.x - near.at.x, dy: mid.y - near.at.y };
    };
    const lettered = ({ text, ground }: Name): Look => ({
      align: "center",
      verticalAlign: "middle",
      labelBackgroundColor: ground ? `#${ground.hex}` : "none",
      ...lettering(text.lines[0][0]),
    });
    const spot = (p: ReturnType<typeof place>) =>
      `<mxPoint x="${num(p.dx)}" y="${num(p.dy)}" as="offset"/>`;
    // The one nearest the middle is the line's own; the others hang from it.
    const names = [...t.names].sort(
      (a, b) => Math.abs(place(a).along) - Math.abs(place(b).along),
    );
    const [name, ...others] = names;
    const where = name ? place(name) : null;
    if (name) Object.assign(look, lettered(name));
    const point = (p: { x: number; y: number }, as = "") =>
      `<mxPoint x="${num(p.x)}" y="${num(p.y)}"${as ? ` as="${as}"` : ""}/>`;
    const tied =
      (from ? ` source="${esc(idOf(from.key))}"` : "") +
      (to ? ` target="${esc(idOf(to.key))}"` : "");
    add(
      id,
      "1",
      "edge",
      look,
      `${tied}><mxGeometry${where ? ` x="${num(where.along)}"` : ""} relative="1" as="geometry">` +
        point(first, "sourcePoint") +
        point(last, "targetPoint") +
        (bends.length > 0
          ? `<Array as="points">${bends.map((p) => point(p)).join("")}</Array>`
          : "") +
        (where ? spot(where) : "") +
        `</mxGeometry>`,
      name ? html(name.text.lines) : "",
      t.link,
    );
    others.forEach((other, i) => {
      const p = place(other);
      add(
        freshId(t.key, i + 1),
        id,
        "vertex",
        `edgeLabel;${written({ html: 1, resizable: 0, ...lettered(other) })}`,
        ` connectable="0"><mxGeometry x="${num(p.along)}" relative="1" as="geometry">${spot(p)}</mxGeometry>`,
        html(other.text.lines),
      );
    });
  };

  // Ids first, so that a shape drawn later keeps its own whoever names it sooner.
  for (const t of things) idOf(t.key);
  // A frame before what is in it: draw.io reads a parent before its children.
  const waiting = new Map<string, ShapeThing[]>();
  const done = new Set<string>();
  const put = (t: ShapeThing) => {
    if (t.within !== undefined && !done.has(t.within)) {
      waiting.set(t.within, [...(waiting.get(t.within) ?? []), t]);
      return;
    }
    shape(t);
    done.add(t.key);
    for (const child of waiting.get(t.key) ?? []) put(child);
  };
  for (const t of things) {
    if (t.type === "line") connector(t);
    else put(t);
  }

  const { width, height, background } = scene;
  return (
    `<diagram id="page-${index + 1}" name="${esc(page.name)}">` +
    `<mxGraphModel dx="0" dy="0" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" ` +
    `arrows="1" fold="1" page="1" pageScale="1" pageWidth="${Math.ceil(width)}" ` +
    `pageHeight="${Math.ceil(height)}"${background ? ` background="#${background.hex}"` : ""} ` +
    `math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join("")}</root>` +
    `</mxGraphModel></diagram>`
  );
}

/** The file, a page to each diagram. */
export function toDrawio(pages: Page[]): string {
  return `<mxfile host="archyne">${pages.map(pageXml).join("")}</mxfile>\n`;
}
