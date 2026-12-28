/**
 * Diagrams as a PowerPoint file, one to a slide, made of shapes and connectors.
 *
 * The outlines PowerPoint has are its own, the others drawn point by point; a
 * connector is tied to the two shapes it joins, so that moving one takes the
 * line along. The parts of the file are the least that PowerPoint, Keynote,
 * LibreOffice and Google Slides all open without a word.
 */
import { strToU8, zipSync, type Zippable } from "fflate";
import type { Colour } from "./colour";
import { boxAround, type Box, type Pt, type Step } from "./path";
import { sizeOfBytes, sizeOfSvg, type Size } from "./picture";
import {
  gripOf,
  paragraphs,
  roomy,
  thingsOf,
  type Hold,
  type LineThing,
  type Page,
  type ShapeThing,
} from "./plan";
import { faceOf } from "./scene";
import type { Known, Paint, PathItem, PictureItem, Scene, TextItem, TextRun } from "./scene";

/** Makes a PNG of an SVG, at a size in pixels. */
export type Rasterise = (svg: string, width: number, height: number) => Promise<Uint8Array>;

/** English Metric Units in a CSS pixel: 914400 to the inch, 96 pixels to it. */
const EMU = 9525;
/** A slide as PowerPoint makes them now: 13.333 inches by 7.5. */
const SLIDE = { w: 1280, h: 720 };
const MARGIN = 40;
/** A diagram of two boxes does not have to fill a wall. */
const LARGEST = 1.6;

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const emu = (px: number) => Math.round(px * EMU);

/* ---------- paint ---------- */

const solid = (c: Colour) => {
  const alpha = c.alpha < 0.995 ? `<a:alpha val="${Math.round(c.alpha * 100000)}"/>` : "";
  return `<a:solidFill><a:srgbClr val="${c.hex}">${alpha}</a:srgbClr></a:solidFill>`;
};

function filled({ fill, fade }: Paint): string {
  if (!fill) return "<a:noFill/>";
  if (!fade) return solid(fill);
  const stop = (at: number, c: Colour) =>
    `<a:gs pos="${at}"><a:srgbClr val="${c.hex}"><a:alpha val="${Math.round(c.alpha * 100000)}"/></a:srgbClr></a:gs>`;
  return `<a:gradFill><a:gsLst>${stop(0, fade[0])}${stop(100000, fade[1])}</a:gsLst><a:lin ang="0" scaled="0"/></a:gradFill>`;
}

/**
 * The line ends PowerPoint has. Any other is drawn beside the line, its diamond
 * and its dot too: those it centres on the end, half of them under the shape.
 */
const ENDS: Record<string, string> = {
  "arch-arrow": "triangle",
  "seq-arrow": "triangle",
  "seq-open": "arrow",
  "cls-dependency": "arrow",
};
const plain = (marker: string | undefined) => (marker ?? "").replace(/__.*$/, "");

/**
 * How long the three sizes of an end are, in widths of its line. No line counts
 * as thinner than two points: its ends would not be seen.
 */
const LENGTHS = { sm: 2, med: 3, lg: 5 };
const THINNEST = 8 / 3;

/** What a line ends in, and at which of the three sizes there are. */
interface Ends {
  start?: { type: string; size: string };
  end?: { type: string; size: string };
}

function endsOf(path: PathItem, scene: Scene, scale: number): Ends {
  const one = (which: "start" | "end") => {
    const type = ENDS[plain(path[which])];
    if (!type) return {};
    const long = Math.max(...scene.marker(path, which).map((d) => Math.max(d.box.w, d.box.h)));
    // One longer than the last stretch of its line would pull that askew.
    const widths = (long * scale) / Math.max(path.paint.width * scale, THINNEST);
    const off = (size: keyof typeof LENGTHS) => Math.abs(LENGTHS[size] - widths);
    const sizes = Object.keys(LENGTHS) as Array<keyof typeof LENGTHS>;
    const size = sizes.reduce((best, s) => (off(s) < off(best) ? s : best));
    return { [which]: { type, size } };
  };
  return { ...one("start"), ...one("end") };
}

function stroked(paint: Paint, scale: number, ends: Ends = {}) {
  if (!paint.stroke) return "<a:ln><a:noFill/></a:ln>";
  const width = Math.max(paint.width * scale, 0.1);
  // In thousandths of the width of the line, as PowerPoint counts them.
  const lengths = paint.dash.map((v) => Math.max(1, Math.round((v * scale * 100000) / width)));
  const pairs: string[] = [];
  for (let i = 0; i < lengths.length; i += 2) {
    pairs.push(`<a:ds d="${lengths[i]}" sp="${lengths[i + 1] ?? lengths[i]}"/>`);
  }
  const dash = pairs.length > 0 ? `<a:custDash>${pairs.join("")}</a:custDash>` : "";
  const end = (tag: "headEnd" | "tailEnd", at: Ends["end"]) =>
    at ? `<a:${tag} type="${at.type}" w="${at.size}" len="${at.size}"/>` : "";
  return (
    `<a:ln w="${emu(width)}">${solid(paint.stroke)}${dash}<a:miter lim="800000"/>` +
    `${end("headEnd", ends.start)}${end("tailEnd", ends.end)}</a:ln>`
  );
}

/* ---------- outlines ---------- */

const preset = (name: string, guides: Array<[string, number]> = []) =>
  `<a:prstGeom prst="${name}"><a:avLst>` +
  guides.map(([n, v]) => `<a:gd name="${n}" fmla="val ${Math.round(v)}"/>`).join("") +
  `</a:avLst></a:prstGeom>`;

function ready(known: Known, box: Box): string {
  if (known.shape === "ellipse") return preset("ellipse");
  if (known.shape === "diamond") return preset("diamond");
  if (known.radius <= 0) return preset("rect");
  const part = (known.radius / Math.min(box.w, box.h)) * 100000;
  return preset("roundRect", [["adj", Math.min(50000, part)]]);
}

/** An outline point by point, with the four middles of its box to connect to. */
function drawn(paths: Array<{ steps: Step[]; fill: boolean; stroke: boolean }>, box: Box) {
  const [w, h] = [emu(box.w), emu(box.h)];
  const pt = (p: Pt) => `<a:pt x="${emu(p.x - box.x)}" y="${emu(p.y - box.y)}"/>`;
  const step = (s: Step) => {
    if (s.op === "Z") return "<a:close/>";
    if (s.op === "C") return `<a:cubicBezTo>${pt(s.a)}${pt(s.b)}${pt(s.to)}</a:cubicBezTo>`;
    return s.op === "M" ? `<a:moveTo>${pt(s.to)}</a:moveTo>` : `<a:lnTo>${pt(s.to)}</a:lnTo>`;
  };
  const site = (ang: number, x: string, y: string) =>
    `<a:cxn ang="${ang}"><a:pos x="${x}" y="${y}"/></a:cxn>`;
  return (
    `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst>` +
    `${site(16200000, "hc", "t")}${site(10800000, "l", "vc")}${site(5400000, "hc", "b")}${site(0, "r", "vc")}` +
    `</a:cxnLst><a:rect l="l" t="t" r="r" b="b"/><a:pathLst>` +
    paths
      .map(
        (p) =>
          `<a:path w="${w}" h="${h}"${p.fill ? "" : ' fill="none"'}${p.stroke ? "" : ' stroke="0"'}>` +
          `${p.steps.map(step).join("")}</a:path>`,
      )
      .join("") +
    `</a:pathLst></a:custGeom>`
  );
}

const outlined = (outline: PathItem[], box: Box) => {
  const [first, ...more] = outline;
  if (first.known && more.length === 0) return ready(first.known, box);
  return drawn(
    outline.map(({ steps, paint }) => ({ steps, fill: !!paint.fill, stroke: !!paint.stroke })),
    box,
  );
};

/** The part of a shape its words may take, which is not all of a round one. */
function inside(outline: PathItem[], box: Box): Box {
  const known = outline.length === 1 ? outline[0].known : undefined;
  const by =
    known?.shape === "ellipse"
      ? { x: box.w * 0.1464, y: box.h * 0.1464 }
      : known?.shape === "diamond"
        ? { x: box.w / 4, y: box.h / 4 }
        : known?.shape === "rect"
          ? { x: known.radius * 0.2929, y: known.radius * 0.2929 }
          : { x: 0, y: 0 };
  return { x: box.x + by.x, y: box.y + by.y, w: box.w - 2 * by.x, h: box.h - 2 * by.y };
}

/** Which of a shape's own points an end is nearest: PowerPoint numbers them. */
function siteOf(hold: Hold, known: Known | undefined): number {
  const { x, y } = hold.on;
  const sides = [y, x, 1 - y, 1 - x].map(Math.abs);
  const side = sides.indexOf(Math.min(...sides));
  // An ellipse has the four corners between them as well.
  return known?.shape === "ellipse" ? side * 2 : side;
}

/* ---------- words ---------- */

const ALIGN = { start: "l", middle: "ctr", end: "r" } as const;

function run(r: TextRun, scale: number): string {
  const flags =
    `${r.bold ? ' b="1"' : ""}${r.italic ? ' i="1"' : ""}${r.underline ? ' u="sng"' : ""}` +
    `${r.strike ? ' strike="sngStrike"' : ""}` +
    `${r.rise ? ` baseline="${Math.round(Math.sign(r.rise) * (r.rise > 0 ? 30000 : 25000))}"` : ""}`;
  // A raised letter is made small by being raised.
  const size = r.rise ? r.size / 0.7 : r.size;
  const face = faceOf(r);
  const points = Math.max(100, Math.round(size * scale * 75));
  return (
    `<a:r><a:rPr lang="en-US" sz="${points}"${flags} dirty="0">${solid(r.colour)}` +
    `<a:latin typeface="${face}"/><a:cs typeface="${face}"/></a:rPr><a:t>${esc(r.text)}</a:t></a:r>`
  );
}

function body(text: TextItem, room: Box, scale: number, tag = "p:txBody"): string {
  const said = paragraphs(text, (room.w - 4) / scale);
  const left = text.box.x - room.x;
  const right = room.x + room.w - text.box.x - text.box.w;
  const down = text.box.y + text.box.h / 2 - room.y - room.h / 2;
  let [l, r, t, b] = [0, 0, 0, 0];
  if (text.anchor === "start") l = Math.max(0, left);
  else if (text.anchor === "end") r = Math.max(0, right);
  else {
    const spare = said.wraps ? Math.max(0, (room.w - said.room * scale) / 2 - 2) : 0;
    l = spare + Math.max(0, left - right);
    r = spare + Math.max(0, right - left);
  }
  if (Math.abs(down) > 1) [t, b] = down > 0 ? [2 * down, 0] : [0, -2 * down];
  // One line sits as its own letters have it; several, as far apart as drawn.
  const several = text.lines.length > 1;
  const even = text.lines.every((line) => line[0].size === text.lines[0][0].size);
  const pitch =
    several && even
      ? `<a:lnSpc><a:spcPts val="${Math.round(text.pitch * scale * 75)}"/></a:lnSpc>`
      : "";
  return (
    `<${tag}><a:bodyPr wrap="${said.wraps ? "square" : "none"}" lIns="${emu(l)}" tIns="${emu(t)}" ` +
    `rIns="${emu(r)}" bIns="${emu(b)}" rtlCol="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/>` +
    said.lines
      .map(
        (line) =>
          `<a:p><a:pPr algn="${ALIGN[text.anchor]}">${pitch}</a:pPr>${line.map((x) => run(x, scale)).join("")}</a:p>`,
      )
      .join("") +
    `</${tag}>`
  );
}

/* ---------- connectors ---------- */

interface Placed {
  xfrm: string;
  geometry: string;
}

const xfrm = (box: Box, how: { rot?: number; flipH?: boolean; flipV?: boolean } = {}) =>
  `<a:xfrm${how.rot ? ` rot="${Math.round(((how.rot + 360) % 360) * 60000)}"` : ""}` +
  `${how.flipH ? ' flipH="1"' : ""}${how.flipV ? ' flipV="1"' : ""}>` +
  `<a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.w)}" cy="${emu(box.h)}"/></a:xfrm>`;

/**
 * A line of square corners as one of PowerPoint's elbow connectors, which has
 * at most five stretches and always sets out along its own width: one that sets
 * out down the page is turned a quarter, and the rest is mirroring.
 */
function elbow(corners: Pt[], kind: "bent" | "curved" = "bent"): Placed | null {
  const count = corners.length - 1;
  if (count < 1 || count > 5) return null;
  const [first, last] = [corners[0], corners[count]];
  const mid = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
  if (count === 1) {
    const box = {
      x: Math.min(first.x, last.x),
      y: Math.min(first.y, last.y),
      w: Math.abs(last.x - first.x),
      h: Math.abs(last.y - first.y),
    };
    const how = { flipH: last.x < first.x, flipV: last.y < first.y };
    return { xfrm: xfrm(box, how), geometry: preset("straightConnector1") };
  }
  const level = corners.slice(1).map((p, i) => {
    const [dx, dy] = [Math.abs(p.x - corners[i].x), Math.abs(p.y - corners[i].y)];
    return dy < 0.6 && dx >= 0.6 ? true : dx < 0.6 && dy >= 0.6 ? false : null;
  });
  if (level.some((l, i) => l === null || (i > 0 && l === level[i - 1]))) return null;
  const turned = !level[0];
  // As seen by the connector before it is turned.
  const local = corners.map((p) => {
    const [x, y] = [p.x - mid.x, p.y - mid.y];
    return turned ? { x: y, y: -x } : { x, y };
  });
  const flipH = local[count].x < local[0].x;
  const flipV = local[count].y < local[0].y;
  const seen = local.map((p) => ({ x: flipH ? -p.x : p.x, y: flipV ? -p.y : p.y }));
  // Both ends on one line leave no width to say where a corner is in parts of.
  const w = Math.max(seen[count].x - seen[0].x, 1);
  const h = Math.max(seen[count].y - seen[0].y, 1);
  const part = (i: number) =>
    i % 2 === 1 ? ((seen[i].x + w / 2) / w) * 100000 : ((seen[i].y + h / 2) / h) * 100000;
  const guides = corners
    .slice(1, count - 1)
    .map((_, i) => [`adj${i + 1}`, part(i + 1)] as [string, number]);
  const box = { x: mid.x - w / 2, y: mid.y - h / 2, w, h };
  return {
    xfrm: xfrm(box, { ...(turned ? { rot: 90 } : {}), flipH, flipV }),
    geometry: preset(`${kind}Connector${count}`, count === 2 ? [] : guides),
  };
}

/**
 * The same, for a curve that leaves along the page, or down it, and arrives so:
 * PowerPoint's curved connectors go where its elbows do.
 */
function bow(steps: Step[]): Placed | null {
  const [start, curve, ...more] = steps;
  if (start?.op !== "M" || curve?.op !== "C" || more.length > 0) return null;
  const [p, a, b, q] = [start.to, curve.a, curve.b, curve.to];
  const level = (u: Pt, v: Pt) => Math.abs(u.y - v.y) < 0.6;
  const upright = (u: Pt, v: Pt) => Math.abs(u.x - v.x) < 0.6;
  if (level(p, a) && level(b, q)) {
    if (level(p, q)) return elbow([p, q]);
    const x = (a.x + b.x) / 2;
    return elbow([p, { x, y: p.y }, { x, y: q.y }, q], "curved");
  }
  if (upright(p, a) && upright(b, q)) {
    if (upright(p, q)) return elbow([p, q]);
    const y = (a.y + b.y) / 2;
    return elbow([p, { x: p.x, y }, { x: q.x, y }, q], "curved");
  }
  if (level(p, a) && upright(b, q)) return elbow([p, { x: q.x, y: p.y }, q], "curved");
  if (upright(p, a) && level(b, q)) return elbow([p, { x: p.x, y: q.y }, q], "curved");
  return null;
}

/* ---------- a slide ---------- */

interface Media {
  name: string;
  bytes: Uint8Array;
}

/** As large as it can be in the room it is given, in its middle and not stretched. */
function fitted(room: Box, size: Size | null): Box {
  if (!size) return room;
  const by = Math.min(room.w / size.w, room.h / size.h);
  const [w, h] = [size.w * by, size.h * by];
  return { x: room.x + (room.w - w) / 2, y: room.y + (room.h - h) / 2, w, h };
}

/** A drawing at another size: what it says of its own is what it is made at. */
function sized(svg: string, width: number, height: number): string {
  return svg.replace(/<svg\b[^>]*>/i, (opening) => {
    const side = (name: string) =>
      new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)`, "i").exec(opening)?.[1];
    const [w, h] = [side("width"), side("height")];
    const seen = /\sviewBox\s*=/i.test(opening) || !w || !h ? "" : ` viewBox="0 0 ${w} ${h}"`;
    return opening
      .replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")
      .replace(/^<svg/i, `<svg width="${width}" height="${height}"${seen}`);
  });
}

/** Where a slide's shapes say which file, or address, they mean. */
class Relations {
  readonly list: string[] = [];
  private readonly known = new Map<string, string>();
  add(type: string, target: string, external = false): string {
    const had = this.known.get(target);
    if (had) return had;
    const id = `rId${this.list.length + 1}`;
    this.known.set(target, id);
    this.list.push(
      `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" ` +
        `Target="${esc(target)}"${external ? ' TargetMode="External"' : ""}/>`,
    );
    return id;
  }
}

async function slide(
  page: Page,
  media: Media[],
  rasterise: Rasterise,
): Promise<{ xml: string; relations: string }> {
  const { scene } = page;
  const relations = new Relations();
  relations.add("slideLayout", "../slideLayouts/slideLayout1.xml");
  // What is drawn, without the margin a picture of it has: a slide has its own.
  const all =
    scene.parts.length > 0
      ? roomy(
          boxAround(scene.parts.flatMap(({ box: b }) => [b, { x: b.x + b.w, y: b.y + b.h }])),
        )
      : { x: 0, y: 0, w: scene.width, h: scene.height };
  const scale = Math.min(
    LARGEST,
    (SLIDE.w - 2 * MARGIN) / all.w,
    (SLIDE.h - 2 * MARGIN) / all.h,
  );
  const off = {
    x: (SLIDE.w - all.w * scale) / 2 - all.x * scale,
    y: (SLIDE.h - all.h * scale) / 2 - all.y * scale,
  };
  const to = (p: Pt): Pt => ({ x: p.x * scale + off.x, y: p.y * scale + off.y });
  const boxTo = (b: Box): Box => ({ ...to(b), w: b.w * scale, h: b.h * scale });
  const pathTo = (item: PathItem): PathItem => ({
    ...item,
    box: boxTo(item.box),
    steps: item.steps.map((s) =>
      s.op === "Z"
        ? s
        : s.op === "C"
          ? { op: "C", a: to(s.a), b: to(s.b), to: to(s.to) }
          : { op: s.op, to: to(s.to) },
    ),
    ...(item.known?.shape === "rect"
      ? { known: { shape: "rect", radius: item.known.radius * scale } }
      : {}),
  });
  // The words keep the renderer's own measure, and are made larger as they are written.
  const textTo = (t: TextItem): TextItem => ({ ...t, box: boxTo(t.box) });

  const things = thingsOf(page);
  let next = 2;
  const ids = new Map(things.map((t) => [t.key, next++]));
  const shapes = new Map(
    things.flatMap((t) => (t.type === "shape" ? [[t.key, t] as const] : [])),
  );
  const named = (id: number, name: string, link?: string) => {
    const click = link
      ? `<a:hlinkClick r:id="${relations.add("hyperlink", link, true)}"/>`
      : "";
    return `<p:cNvPr id="${id}" name="${esc(name)}"${click ? `>${click}</p:cNvPr>` : "/>"}`;
  };

  const picture = async (item: PictureItem, id: number, name: string, link?: string) => {
    let box = boxTo(item.box);
    let svg = item.svg;
    let bytes: Uint8Array | null = null;
    let kind = "png";
    const data = /^data:([\w/+.-]+)((?:;[\w=-]+)*),(.*)$/s.exec(item.href ?? "");
    if (data) {
      const text = data[2].includes(";base64") ? atob(data[3]) : null;
      const raw = text
        ? Uint8Array.from(text, (c) => c.charCodeAt(0))
        : strToU8(decodeURIComponent(data[3]));
      if (data[1] === "image/svg+xml") svg = new TextDecoder().decode(raw);
      else if (/^image\/(png|jpeg|gif)$/.test(data[1])) {
        bytes = raw;
        kind = data[1].slice(6);
      }
    }
    if (!item.svg) box = fitted(box, svg ? sizeOfSvg(svg) : bytes && sizeOfBytes(bytes));
    if (svg) {
      // A picture of the drawing for what cannot show the drawing itself.
      const [w, h] = [Math.ceil(box.w * 3), Math.ceil(box.h * 3)];
      bytes = await rasterise(sized(svg, w, h), w, h).catch(() => null);
    }
    if (!bytes) return "";
    const file = (content: Uint8Array, extension: string) => {
      const same = media.find(
        (m) =>
          m.name.endsWith(extension) &&
          m.bytes.length === content.length &&
          m.bytes.every((v, i) => v === content[i]),
      );
      if (same) return same.name;
      const made = `image${media.length + 1}.${extension}`;
      media.push({ name: made, bytes: content });
      return made;
    };
    const flat = relations.add("image", `../media/${file(bytes, kind)}`);
    const also = svg
      ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip ` +
        `xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" ` +
        `r:embed="${relations.add("image", `../media/${file(strToU8(svg), "svg")}`)}"/></a:ext></a:extLst>`
      : "";
    return (
      `<p:pic><p:nvPicPr>${named(id, name, link)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="${flat}">${also}</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${xfrm(box)}${preset("rect")}</p:spPr></p:pic>`
    );
  };

  const words = (raw: TextItem, id: number, name: string, link?: string, ground?: Colour) => {
    const text = textTo(raw);
    const box = ground
      ? { x: text.box.x - 3, y: text.box.y, w: text.box.w + 6, h: text.box.h }
      : text.box;
    const paint = ground ? solid(ground) : "<a:noFill/>";
    return (
      `<p:sp><p:nvSpPr>${named(id, name, link)}<p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr>${xfrm(box, text.angle ? { rot: text.angle } : {})}${preset("rect")}${paint}</p:spPr>` +
      `${body(text, box, scale)}</p:sp>`
    );
  };

  const figure = (
    outline: PathItem[],
    label: TextItem | undefined,
    id: number,
    name: string,
    link?: string,
    ends: Ends = {},
  ) => {
    const items = outline.map(pathTo);
    const box = roomy(items[0].box);
    return (
      `<p:sp><p:nvSpPr>${named(id, name, link)}<p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr>${xfrm(box)}${outlined(items, box)}${filled(items[0].paint)}${stroked(items[0].paint, scale, ends)}</p:spPr>` +
      `${label ? body(textTo(label), inside(items, box), scale) : ""}</p:sp>`
    );
  };

  const said = (t: ShapeThing) => {
    const text = [t.figure.label, ...t.figure.rest].find((i) => i?.type === "text");
    const [line] = text?.type === "text" ? text.lines : [];
    return (
      line
        ?.map((r) => r.text)
        .join("")
        .trim() || t.key
    );
  };

  const shape = async (t: ShapeThing): Promise<string> => {
    const { outline, label, rest } = t.figure;
    const id = ids.get(t.key)!;
    const name = said(t);
    const own =
      outline.length > 0
        ? figure(outline, label, rest.length > 0 ? next++ : id, name, t.link)
        : "";
    if (own && rest.length === 0) return own;
    // The outline of a group is what a line holds on to.
    if (own) ids.set(t.key, next - 1);
    const more: string[] = [];
    const grip = own ? undefined : gripOf(t.figure);
    for (const item of rest) {
      const at = rest.length === 1 && !own ? id : next++;
      const link = own ? undefined : t.link;
      // A line holds on to no group, but to what is in it.
      if (item === grip) ids.set(t.key, at);
      if (item.type === "text") more.push(words(item, at, name, link));
      else if (item.type === "picture") more.push(await picture(item, at, name, link));
      else more.push(figure([item], undefined, at, name, link));
    }
    if (!own && rest.length === 1) return more[0];
    const all = [
      ...outline.map((o) => o.box),
      ...rest.map((r) => (r.type === "text" ? r.box : roomy(r.box))),
    ].map(boxTo);
    const x = Math.min(...all.map((b) => b.x));
    const y = Math.min(...all.map((b) => b.y));
    const size = {
      x,
      y,
      w: Math.max(...all.map((b) => b.x + b.w)) - x,
      h: Math.max(...all.map((b) => b.y + b.h)) - y,
    };
    const place = xfrm(size).replace(
      "</a:xfrm>",
      `<a:chOff x="${emu(x)}" y="${emu(y)}"/><a:chExt cx="${emu(size.w)}" cy="${emu(size.h)}"/></a:xfrm>`,
    );
    return (
      `<p:grpSp><p:nvGrpSpPr>${named(id, name)}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr>${place}</p:grpSpPr>${own}${more.join("")}</p:grpSp>`
    );
  };

  const connector = (t: LineThing): string => {
    const id = ids.get(t.key)!;
    const name = t.names[0]?.text.lines[0].map((r) => r.text).join("") || t.key;
    const path = pathTo(t.path);
    // PowerPoint's elbows are sharp. One that holds on to nothing gains nothing
    // from being one, and keeps its round corners.
    const round = t.radius > 0 && !t.from && !t.to;
    const placed = !t.corners ? bow(path.steps) : round ? null : elbow(t.corners.map(to));
    const tie = (tag: "stCxn" | "endCxn", hold: Hold | undefined) => {
      const known = hold && shapes.get(hold.key)?.figure;
      const outline = known?.outline.length === 1 ? known.outline[0].known : undefined;
      return hold ? `<a:${tag} id="${ids.get(hold.key)}" idx="${siteOf(hold, outline)}"/>` : "";
    };
    const out: string[] = [];
    // A line no connector can follow is drawn, and holds on to nothing:
    // PowerPoint opens no file with a connector of another shape.
    if (!placed)
      out.push(figure([t.path], undefined, id, name, t.link, endsOf(t.path, scene, scale)));
    else {
      out.push(
        `<p:cxnSp><p:nvCxnSpPr>${named(id, name, t.link)}<p:cNvCxnSpPr>${tie("stCxn", t.from)}${tie("endCxn", t.to)}</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr>` +
          `<p:spPr>${placed.xfrm}${placed.geometry}<a:noFill/>${stroked(path.paint, scale, endsOf(t.path, scene, scale))}</p:spPr></p:cxnSp>`,
      );
    }
    for (const end of ["start", "end"] as const) {
      if (!t.path[end] || ENDS[plain(t.path[end])]) continue;
      for (const ink of scene.marker(t.path, end)) {
        out.push(figure([ink], undefined, next++, name));
      }
    }
    for (const { text, ground } of t.names) {
      out.push(words(text, next++, name, undefined, ground ?? undefined));
    }
    return out.join("");
  };

  // Shapes first, for the ids their lines hold on to; written in their order.
  const written = new Map<string, string>();
  for (const t of things) if (t.type === "shape") written.set(t.key, await shape(t));
  for (const t of things) if (t.type === "line") written.set(t.key, connector(t));
  const ground = scene.background
    ? `<p:bg><p:bgPr>${solid(scene.background)}<a:effectLst/></p:bgPr></p:bg>`
    : "";
  const xml =
    `${HEAD}<p:sld ${SPACES}><p:cSld name="${esc(page.name)}">${ground}<p:spTree>${ROOT}` +
    `${things.map((t) => written.get(t.key)).join("")}</p:spTree></p:cSld>` +
    `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  return { xml, relations: related(relations.list) };
}

/* ---------- the file ---------- */

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SPACES =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  `xmlns:r="${OFFICE}" ` +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const ROOT =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>' +
  '<a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const related = (list: string[]) =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join("")}</Relationships>`;
const relation = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${target}"/>`;

/** The colours and fonts of a deck: PowerPoint opens no file without them. */
function theme(): string {
  const colour = (name: string, hex: string) =>
    `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`;
  const colours = [
    ["dk1", "161827"],
    ["lt1", "FFFFFF"],
    ["dk2", "3B4252"],
    ["lt2", "F6F6FA"],
    ["accent1", "3F51C5"],
    ["accent2", "2E86A4"],
    ["accent3", "4F9136"],
    ["accent4", "CB5F2D"],
    ["accent5", "8B5A8C"],
    ["accent6", "D9A21B"],
    ["hlink", "3F51C5"],
    ["folHlink", "8B5A8C"],
  ];
  const font = (tag: string) =>
    `<a:${tag}><a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`;
  const same = (what: string) => what.repeat(3);
  const paint = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return (
    `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Archyne"><a:themeElements>` +
    `<a:clrScheme name="Archyne">${colours.map(([n, h]) => colour(n, h)).join("")}</a:clrScheme>` +
    `<a:fontScheme name="Archyne">${font("majorFont")}${font("minorFont")}</a:fontScheme>` +
    `<a:fmtScheme name="Archyne"><a:fillStyleLst>${same(paint)}</a:fillStyleLst>` +
    `<a:lnStyleLst>${same(`<a:ln w="9525">${paint}</a:ln>`)}</a:lnStyleLst>` +
    `<a:effectStyleLst>${same("<a:effectStyle><a:effectLst/></a:effectStyle>")}</a:effectStyleLst>` +
    `<a:bgFillStyleLst>${same(paint)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`
  );
}

/** The file, a slide to each diagram. */
export async function toPptx(pages: Page[], rasterise: Rasterise): Promise<Uint8Array> {
  const media: Media[] = [];
  const files: Record<string, string> = {};
  for (const [i, page] of pages.entries()) {
    const { xml, relations } = await slide(page, media, rasterise);
    files[`ppt/slides/slide${i + 1}.xml`] = xml;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = relations;
  }
  const type = (part: string, kind: string) =>
    `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.${kind}+xml"/>`;
  const plainType = (extension: string, kind: string) =>
    `<Default Extension="${extension}" ContentType="${kind}"/>`;
  files["[Content_Types].xml"] =
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    plainType("rels", "application/vnd.openxmlformats-package.relationships+xml") +
    plainType("xml", "application/xml") +
    plainType("png", "image/png") +
    plainType("jpeg", "image/jpeg") +
    plainType("gif", "image/gif") +
    plainType("svg", "image/svg+xml") +
    type("ppt/presentation.xml", "presentationml.presentation.main") +
    type("ppt/slideMasters/slideMaster1.xml", "presentationml.slideMaster") +
    type("ppt/slideLayouts/slideLayout1.xml", "presentationml.slideLayout") +
    type("ppt/theme/theme1.xml", "theme") +
    pages.map((_, i) => type(`ppt/slides/slide${i + 1}.xml`, "presentationml.slide")).join("") +
    `</Types>`;
  files["_rels/.rels"] = related([relation("rId1", "officeDocument", "ppt/presentation.xml")]);
  files["ppt/presentation.xml"] =
    `${HEAD}<p:presentation ${SPACES}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    `<p:sldIdLst>${pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join("")}</p:sldIdLst>` +
    `<p:sldSz cx="${emu(SLIDE.w)}" cy="${emu(SLIDE.h)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
  files["ppt/_rels/presentation.xml.rels"] = related([
    relation("rId1", "slideMaster", "slideMasters/slideMaster1.xml"),
    relation("rId2", "theme", "theme/theme1.xml"),
    ...pages.map((_, i) => relation(`rId${i + 3}`, "slide", `slides/slide${i + 1}.xml`)),
  ]);
  const empty = `<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${ROOT}</p:spTree></p:cSld>`;
  files["ppt/slideMasters/slideMaster1.xml"] =
    `${HEAD}<p:sldMaster ${SPACES}>${empty}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" ` +
    `accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
    `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
    `<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
  files["ppt/slideMasters/_rels/slideMaster1.xml.rels"] = related([
    relation("rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"),
    relation("rId2", "theme", "../theme/theme1.xml"),
  ]);
  files["ppt/slideLayouts/slideLayout1.xml"] =
    `${HEAD}<p:sldLayout ${SPACES} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${ROOT}</p:spTree></p:cSld>` +
    `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  files["ppt/slideLayouts/_rels/slideLayout1.xml.rels"] = related([
    relation("rId1", "slideMaster", "../slideMasters/slideMaster1.xml"),
  ]);
  files["ppt/theme/theme1.xml"] = theme();

  const zip: Zippable = {};
  for (const [name, text] of Object.entries(files)) zip[name] = strToU8(text);
  // Pictures are compressed already.
  for (const m of media) {
    zip[`ppt/media/${m.name}`] = [m.bytes, { level: m.name.endsWith(".svg") ? 6 : 0 }];
  }
  return zipSync(zip);
}
