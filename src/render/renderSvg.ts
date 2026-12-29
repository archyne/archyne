/**
 * A diagram as a self-contained SVG string.
 *
 * This is the shape that makes Archyne importable. The editor can already be
 * embedded — an iframe and a `postMessage` protocol (`src/embed.ts`) — but an
 * application can only ever be *embedded*, and every Markdown preview that
 * draws diagrams bundles a library or shells out to a binary instead. Mermaid
 * is in all of them because it is those two things, not because of any plugin
 * protocol; none of those previews has a hook where another extension supplies
 * the renderer.
 *
 * So the output here is deliberately a *string* and not a DOM: geometry as real
 * `<rect>` and `<path>`, sizes worked out by `measureNode` rather than measured
 * afterwards by a browser, and the paint inlined as a `<style>` inside the
 * `<svg>` so the picture survives the page that made it. Cache it, put it in an
 * `<img>`, hand it to a PDF.
 *
 * ## What it does not do yet
 *
 * Every family Archyne edits: flowchart, state, ER, class, C4, architecture,
 * sequence and requirement. A kind it does not know is refused rather than half-drawn — see
 * `SUPPORTED`.
 *
 * Labels are real `<text>`, wrapped and positioned here from measured widths
 * and baselines. They were `<foreignObject>` first — Mermaid's own default —
 * until it became clear that the one route needing nobody's cooperation,
 * pre-rendering diagrams to `.svg` files beside a document, is exactly the route
 * where a foreignObject is not painted: `<img>`, GitHub, resvg, librsvg and
 * most PDF pipelines all drop it, leaving boxes with no words in them.
 */
import { labelRuns, textRuns, type Run } from "../model/markdownLabel";
import { branchColours, linkPath, linkWidth, mindmapFont, shapePath } from "./mindmap";
import { periodParts, sectionColours, TL, TL_FONTS } from "./timeline";
import { sankeyMarkup } from "./sankeySvg";
import { gitMarkup } from "./gitSvg";
import { ucActorMarkup, ucCaseBody } from "./ucSvg";
import { ikMarkup } from "./ikSvg";
import { emMarkup } from "./emSvg";
import { FAMILY_MARKUP } from "./familyMarkup";
import { canRender, SUPPORTED } from "./families";
import { esc, n } from "./svgText";
import {
  cardTextWidth,
  kanbanColours,
  KB,
  KB_FONTS,
  priorityColour,
  wrapWords,
} from "./kanban";
import {
  IMG_SIZE,
  labelSize,
  requirementRows,
  type NodeLink,
  type Shape,
  type ShapeNode,
} from "../model/types";
import { iconInk, readableLabel, styleProps } from "../model/nodeStyle";
import {
  C4_TAGS,
  isGroup,
  type AnyNode,
  type DiagramKind,
  type ClassDefs,
  type MindmapNode,
  type KanbanCardData,
  type KanbanColumnData,
  type TimelinePeriodData,
  type TimelineSectionData,
  type FlowEdge,
  type SeqItem,
  type ShapeNodeData,
} from "../model/types";
import { absoluteBoxes } from "../boxes";
import { fontStack } from "../model/fonts";
import type { Heading } from "../model/heading";
import { commentWidth, givenSize, iconLayout, measureNode } from "../measureNode";
import { isIconNode, plateShape } from "./iconNode";
import { allEndLabels, allLabels, LABEL_FONT, LABEL_PAD, plateOf } from "../labels";
import { allRoutes } from "../routes";
import { CORNER_RADIUS, drawnPoints, roundedPolyline, type Point } from "../routing";
import type { Drawing } from "../model/drawingTheme";
import { isLight, paletteOf, themeOf, type Paint } from "./paint";
import { pathOf, sketchLine, sketchMarkup, sketchPath } from "./sketch";
import {
  inFace,
  NODE_FONT,
  measureBlock,
  textMetrics,
  type FontSpec,
  type TextMetrics,
} from "../textMetrics";
import {
  ACTOR_GLYPH_BOX,
  ARCH_ICON,
  BORDER_WIDTH as BOX_MODEL_BORDER,
  BOXES,
  BOX_RADIUS,
  COMPACT_SHAPE,
  SLIM_LABEL_PAD_X,
  C4_COLOURS,
  C4_HEAD,
  ER_TYPE_MIN,
  FONTS,
  memberFont,
  HEADING_GAP,
  headingFont,
  TABLE_ROWS,
  GROUP_ICON,
  GROUP_TITLE,
  SEQ_NOTE,
  SERVICE_LABEL_MAX,
  TABLE_TITLE,
  TINTS,
  face,
  type PaletteName,
} from "./boxModel";
import { ACTOR_PATH } from "./actorPath";
import { onCanvas, onFilled, unpainted } from "./ground";
import { iconMarkup } from "./iconMarkup";
import { linked } from "./nodeLink";
import { inOrder } from "../model/order";
import { markerDefs, markerId } from "./markers";
import { isRich, lineSize, placeRuns, runMarkup, wrapRuns } from "./runText";
import { FLOW_DASH, FLOW_SECONDS, headScale, linkPaint, linkWeight } from "../model/linkStyle";
import { blockFrames, messageRows, sequenceGeometry } from "./sequence";
import { isOpen, isWordless, labelDrop } from "./namedShapes";
import { pointsAttr, shapeGeometry } from "./shapes";

export { canRender };

/** Thrown for a diagram family this cannot draw yet. */
export class UnsupportedFamilyError extends Error {
  constructor(readonly kind: DiagramKind) {
    super(`renderSvg draws ${[...SUPPORTED].join(", ")}; "${kind}" is not implemented yet`);
    this.name = "UnsupportedFamilyError";
  }
}

export interface RenderOptions {
  /** Which palette to paint with. Defaults to dark, as the app does. */
  theme?: PaletteName;
  /** Space around the diagram, in px. */
  padding?: number;
  /** Paint the ground, or leave it transparent for the page underneath. */
  background?: boolean;
  /**
   * `classDef` definitions, which a flowchart uses to colour a *set* of nodes.
   *
   * Without them every `class a,b hot` in a document is silently ignored and
   * the export comes back in the default palette — which is what it did.
   * `parseDiagram` returns them; `render()` passes them on.
   */
  classDefs?: ClassDefs;
  /**
   * The ordered statement stream a sequence diagram is made of.
   *
   * Its rows *are* its layout — a message, a note, a block, a divider, each at
   * its position in the stream — so without this a sequence diagram has
   * participants and nothing else. `parseDiagram` returns it as `items`.
   */
  seqItems?: SeqItem[];
  /**
   * The diagram's title, drawn over it. Not for a family that draws its own;
   * `headingFor` tells, with the look the file gives it, and `render()`
   * passes it on. A string is drawn as a title nobody has touched.
   */
  heading?: string | Heading;
  /**
   * What the diagram is written in, as CSS writes a `font-family`.
   * `diagramFont` reads the file's own, and `render()` passes it on.
   */
  fontFamily?: string;
  /**
   * How the file says it is drawn: its colours, over `theme`'s, and whether by
   * hand. `drawingOf` reads it, and `render()` passes it on.
   */
  drawing?: Drawing;
  /**
   * Icon markup by name, for the families that draw one.
   *
   * Resolving an icon is asynchronous — `getIconHtml` lazy-loads an Iconify
   * collection — and making the whole renderer async for that would put an
   * `await` in front of every caller for the sake of one family. So the caller
   * resolves them and this stays a pure function of its inputs.
   * `renderSvgWithIcons` in `./withIcons.ts` does the resolving for callers who
   * would rather not.
   *
   * **The markup is inserted verbatim.** Anything from outside this repository
   * must go through `sanitiseSvg` (`model/svg.ts`) first, which is what the
   * editor does with an imported icon pack.
   */
  icons?: Record<string, string>;
}

/**
 * The colours and type a node is drawn with, from both places they come from.
 *
 * A diagram states them twice over: `style a fill:#f9f` names one node, and
 * `classDef hot fill:#c04` with `class a,b hot` names a set. The canvas
 * resolves the two together, class first so an inline style wins — and this did
 * not, which meant every `classDef` colour was dropped from an export. The
 * order here is `ShapeNode`'s, deliberately.
 */
function statedStyle(node: AnyNode, classDefs: ClassDefs) {
  const data = node.data as { classes?: string[]; styles?: string[] };
  return styleProps([
    ...(data.classes ?? []).flatMap((c) => classDefs[c] ?? []),
    ...(data.styles ?? []),
  ]);
}

const drawnStyle = (node: AnyNode, classDefs: ClassDefs) =>
  readableLabel(statedStyle(node, classDefs));

/**
 * A node's own colours, as an **inline style** rather than as attributes.
 *
 * This matters and is easy to get wrong: the document carries a `<style>` block
 * with `.sf { fill: … }`, and in SVG a CSS rule beats a presentation attribute.
 * So `fill="#ff8800"` on the element was in the file, visible to anyone reading
 * it, and painted nothing — the class won. An inline `style` beats the class,
 * which is what the canvas does too (`boxStyleOf` returns React inline styles).
 */
function paintAttrs(s: ReturnType<typeof drawnStyle>, part: "fill" | "line" = "fill"): string {
  const decls = [
    // A detail line — a subroutine's bars, a cylinder's rim — takes the custom
    // *stroke* but never the fill, which would blot it out. That is what
    // `.shape-line { stroke: var(--custom-stroke, …) }` does on the canvas, and
    // keeping only the theme colour here left a purple rim on a green cylinder.
    ...(part === "fill" && s.fill ? [`fill:${s.fill}`] : []),
    ...(s.stroke ? [`stroke:${s.stroke}`] : []),
    // And its weight, as `--custom-stroke-width` gives it on the canvas: the
    // thick ring of an imported end event was a hairline in the export.
    ...(s.strokeWidth ? [`stroke-width:${s.strokeWidth}`] : []),
  ];
  return decls.length ? ` style="${esc(decls.join(";"))}"` : "";
}

/**
 * The label's own face and colour.
 *
 * `fill` on a `<tspan>` rather than a class, because a node's `color:` is the
 * one paint that cannot come from the stylesheet — it is written in the
 * diagram.
 */
function labelFace(s: ReturnType<typeof drawnStyle>, base: FontSpec) {
  const size = s.fontSize ? Number.parseFloat(s.fontSize) : base.size;
  const font: FontSpec = {
    family: base.family,
    size: Number.isFinite(size) ? size : base.size,
    ...(s.fontWeight ? { weight: s.fontWeight } : base.weight ? { weight: base.weight } : {}),
  };
  // Inline for the same reason the box's paint is: `.t { fill: … }` in the
  // document's own stylesheet would otherwise win over a `fill` attribute.
  const decls = [
    ...(s.color ? [`fill:${s.color}`] : []),
    ...(s.fontStyle ? [`font-style:${s.fontStyle}`] : []),
  ];
  const attrs = decls.length ? ` style="${esc(decls.join(";"))}"` : "";
  return { font, attrs };
}

/** What drawing one node needs to know beyond the node. */
interface Ink {
  drawing?: Drawing;
  dark: boolean;
  classDefs: ClassDefs;
  icons: Record<string, string>;
  /** The nodes standing on something filled, not on the ground: `onFilled`. */
  filled: Set<string>;
}

/** Where a diagram's `text-align` puts a label's lines. */
function alignOf(s: { textAlign?: string }): TextBlock["align"] {
  return s.textAlign === "left" ? "start" : s.textAlign === "right" ? "end" : "middle";
}

const SHAPE_CLASS = { fill: "sf", line: "sl", solid: "sf so", ghost: "sg" };

/** One shape's primitives, as elements. */
function shapeMarkup(
  node: AnyNode,
  w: number,
  h: number,
  classDefs: ClassDefs,
  seed?: string,
): string {
  if (node.type !== "shape") return "";
  return outlineMarkup(node.data.shape, w, h, drawnStyle(node, classDefs), seed);
}

function outlineMarkup(
  shape: Shape,
  w: number,
  h: number,
  custom: ReturnType<typeof drawnStyle>,
  /** By hand: whose lines these are, which is what they waver by. */
  seed?: string,
): string {
  const linePaint = paintAttrs(custom, "line");
  if (seed !== undefined) {
    const flat = outlineMarkup(shape, w, h, { ...custom, stroke: "none" });
    const strokes = shapeGeometry(shape, w, h)
      .filter((p) => p.paint !== "ghost")
      .map((p) => `<path class="sl sk" d="${sketchPath(pathOf(p), seed)}"${linePaint}/>`);
    return flat + strokes.join("");
  }
  const bodyPaint = paintAttrs(custom, "fill");

  return shapeGeometry(shape, w, h)
    .map((p) => {
      // The body takes the node's own colours if it has any; detail drawn over
      // it keeps the theme's, so a custom fill cannot swallow a subroutine's
      // bars or a cylinder's rim.
      // A box seen only in the diagram's own colours is left out without any.
      if (p.paint === "ghost" && !bodyPaint) return "";
      const cls = SHAPE_CLASS[p.paint];
      const own = p.paint === "line" ? linePaint : bodyPaint;
      switch (p.kind) {
        case "rect":
          return `<rect class="${cls}" x="${n(p.x)}" y="${n(p.y)}" width="${n(p.width)}" height="${n(p.height)}"${p.rx !== undefined ? ` rx="${n(p.rx)}"` : ""}${p.edgeless ? own.replace(/"$|^$/, own ? `;stroke:none"` : ` style="stroke:none"`) : own}/>`;
        case "ellipse":
          return `<ellipse class="${cls}" cx="${n(p.cx)}" cy="${n(p.cy)}" rx="${n(p.rx)}" ry="${n(p.ry)}"${own}/>`;
        case "polygon":
          return `<polygon class="${cls}" points="${pointsAttr(p.points)}"${own}/>`;
        case "path":
          return `<path class="${cls}" d="${p.d}"${own}/>`;
        case "line":
          return `<line class="${cls}" x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}"${own}/>`;
      }
    })
    .join("");
}

/**
 * A run of text drawn as real SVG, laid out here rather than by a browser.
 *
 * This replaced `<foreignObject>`, and the reason is the whole point of the
 * renderer. An SVG loaded through `<img>`, rendered by resvg or librsvg, put
 * into a PDF, or shown by GitHub is drawn in a mode where a foreignObject's
 * HTML is simply **not painted**: the boxes appear and the words do not. So the
 * route that needs no cooperation from anybody — pre-render the diagrams to
 * `.svg` files beside the document — produced pictures with no text in them.
 * Mermaid's default output has the same hole; it is not a reason to keep it.
 *
 * The cost is that line breaking and vertical placement are arithmetic here
 * instead of a browser's job. `wrapText` does the first from measured widths,
 * and `ascent` does the second: SVG positions text by its **baseline**, and
 * `dominant-baseline` — the attribute that would spare us the sums — is exactly
 * the kind of thing the non-browser renderers this exists for implement
 * unevenly. So every baseline is computed and written out.
 */
interface TextBlock {
  text: string;
  font: FontSpec;
  /** Where the text sits inside `width`. */
  align: "start" | "middle" | "end";
  /** Extra attributes, for the odd line that is bold or dimmed. */
  attrs?: string;
  /**
   * A leading run of `text` drawn dimmed — a requirement row's `Id:` — so
   * the value after it reads first. Same font, so the line measures the same.
   */
  dimPrefix?: string;
  /** `text` is a Mermaid markdown string: draw its bold and italic. */
  markdown?: boolean;
  /**
   * `text` is a label, which Mermaid reads as HTML — what the canvas draws with
   * `<Label>`: its tags, icons and formulas mean something. In a class's
   * member or a note they are only characters.
   */
  label?: boolean;
  /** Not a label, but a sequence diagram's text, where a formula is one. */
  math?: boolean;
}

/** A block's lines as its author wrote them, before any is wrapped. */
const linesOf = (block: TextBlock): Run[][] =>
  block.label ? labelRuns(block.text, block.markdown) : textRuns(block.text, block.math);

/**
 * How far past its room a line may run before it is broken.
 *
 * On the canvas a box is as wide as its words, and that width comes back
 * rounded to a pixel, with its 1.5px borders drawn as one on an ordinary
 * screen. Taken at its word, the room left was a hair less than the words it
 * was made for, and the last of them dropped to a second line over the edge.
 */
const WRAP_SLACK = 1.5;

/**
 * Lay `blocks` out one under another inside a box, and draw them.
 *
 * `top` is where the first line box begins; `place` says whether the stack
 * hangs from there or is centred on the whole height.
 */
function textStack(
  blocks: TextBlock[],
  opts: {
    x: number;
    width: number;
    top: number;
    height?: number;
    place?: "hang" | "centre" | "stand";
    metrics?: TextMetrics;
    icons?: Record<string, string>;
  },
): string {
  const metrics = opts.metrics ?? textMetrics();
  type Line = {
    text: string;
    font: FontSpec;
    attrs: string;
    h: number;
    ascent: number;
    dim?: string;
    runs?: Run[];
  };
  const lines: Line[] = [];

  for (const block of blocks) {
    let first = true;
    for (const lineRuns of linesOf(block)) {
      const wrapped = wrapRuns(lineRuns, block.font, opts.width + WRAP_SLACK, metrics);
      for (const { text: line, runs } of wrapped) {
        const size = lineSize(runs, block.font, metrics);
        const dim =
          first && block.dimPrefix && line.startsWith(block.dimPrefix)
            ? block.dimPrefix
            : undefined;
        first = false;
        lines.push({
          text: line,
          font: block.font,
          attrs: block.attrs ?? "",
          h: size.height,
          ascent: size.ascent,
          ...(dim ? { dim } : {}),
          ...(block.label || block.math ? { runs } : {}),
        });
      }
    }
  }
  if (lines.length === 0) return "";

  const total = lines.reduce((sum, l) => sum + l.h, 0);
  let y =
    opts.place === "centre" && opts.height !== undefined
      ? opts.top + (opts.height - total) / 2
      : opts.place === "stand" && opts.height !== undefined
        ? opts.top + opts.height - total
        : opts.top;

  const anchor = blocks[0].align;
  const x =
    anchor === "middle"
      ? opts.x + opts.width / 2
      : anchor === "end"
        ? opts.x + opts.width
        : opts.x;

  let behind = "";
  let drawn = "";
  const spans = lines
    .map((l) => {
      const baseline = y + l.ascent;
      y += l.h;
      const weight = l.font.weight ? ` font-weight="${l.font.weight}"` : "";
      const placed =
        l.runs && isRich(l.runs)
          ? placeRuns(l.runs, {
              x,
              baseline,
              align: anchor,
              font: l.font,
              icons: opts.icons ?? {},
              metrics,
            })
          : null;
      behind += placed?.behind ?? "";
      if (placed?.drawn) drawn += `<g class="t"><g${l.attrs}>${placed.drawn}</g></g>`;
      // The dimmed run is a tspan inside the line's own, so it inherits the
      // line's font and fill and only takes the opacity the «stereotype»
      // above it is drawn with.
      const body = placed
        ? placed.words
        : l.runs
          ? l.runs.map(runMarkup).join("")
          : l.dim
            ? `<tspan opacity="0.7">${esc(l.dim)}</tspan>${esc(l.text.slice(l.dim.length))}`
            : esc(l.text);
      return (
        `<tspan x="${n(x)}" y="${n(baseline)}" font-size="${n(l.font.size)}"` +
        ` font-family="${esc(l.font.family)}"${weight}${l.attrs}>${body}</tspan>`
      );
    })
    .join("");

  return `${behind}<text class="t" text-anchor="${anchor}">${spans}</text>${drawn}`;
}

/**
 * A flowchart shape's label, centred in the box the shape occupies.
 *
 * The node does not grow around it — `measureNode` explains why — so a label
 * too long for its box wraps and then simply runs past it, exactly as the
 * canvas clips it. Wrapping at the box's inner width is what keeps the common
 * case looking right.
 */
function shapeLabel(node: AnyNode, w: number, h: number, ink: Ink): string {
  const data = node.data as ShapeNodeData;
  const custom = drawnStyle(node, ink.classDefs);
  // Neither fill nor stroke: no box to draw, nor to fit the words into.
  const boxless = unpainted(custom.fill) && unpainted(custom.stroke);
  const shape = node.type === "shape" ? node.data.shape : "square";
  const open = isOpen(shape) && (!custom.fill || unpainted(custom.fill));
  const shown = onCanvas(custom, ink.dark, (boxless || open) && !ink.filled.has(node.id));
  const { font, attrs } = labelFace(shown, face(labelSize(data.styles)));
  if (data.img) {
    return pictureLabel(data, w, h, font, attrs, boxless, node.style?.width == null, ink.icons);
  }
  if (isWordless(shape)) return "";
  // Words with no box round them, and a box too small for the usual padding,
  // keep 2px a side, as `.text-only` and `.compact` give them on the canvas.
  // With the full padding an imported caption — "Azure Firewall" in a box
  // drawn just wide enough for it — broke onto a third line and climbed up
  // over the icon above it.
  const slim =
    boxless ||
    (node.style?.width != null && (w < COMPACT_SHAPE.width || h < COMPACT_SHAPE.height));
  const padX = slim ? SLIM_LABEL_PAD_X : BOXES.shape.padX;
  return textStack(
    [
      {
        text: data.label,
        font,
        align: alignOf(custom),
        attrs,
        markdown: data.markdown,
        label: true,
      },
    ],
    {
      icons: ink.icons,
      x: padX / 2,
      width: w - padX,
      top: (slim ? 0 : BOXES.shape.padY / 2) + labelDrop(shape, w, h),
      height: slim ? h : h - BOXES.shape.padY,
      place:
        custom.verticalAlign === "top"
          ? "hang"
          : custom.verticalAlign === "bottom"
            ? "stand"
            : "centre",
    },
  );
}

/** A node drawn as an icon: what it stands on, the icon, and the name outside. */
function iconNodeMarkup(node: ShapeNode, w: number, ink: Ink): string {
  const { data } = node;
  const at = iconLayout(data, givenSize(node.style));
  const custom = statedStyle(node, ink.classDefs);
  const dark = ink.dark;
  const open = !ink.filled.has(node.id);
  const plate = at.form
    ? `<g transform="translate(${n((w - at.plate) / 2)},${n(at.plateTop)})">` +
      `${outlineMarkup(plateShape(at.form), at.plate, at.plate, custom)}</g>`
    : "";
  const markup = ink.icons[data.icon!];
  const { color } = onCanvas(
    { color: iconInk(custom, at.form !== null) },
    dark,
    open && !at.form,
  );
  const icon = markup
    ? iconMarkup(markup, (w - at.icon) / 2, at.plateTop + (at.plate - at.icon) / 2, at.icon)
    : "";
  const { font, attrs } = labelFace(onCanvas(custom, dark, open), face(labelSize(data.styles)));
  // Broken only where the label breaks it, as on the canvas: a line measured
  // here a hair wider than its box is not a reason to wrap it.
  const room = node.style?.width == null ? w * 2 : w;
  return (
    plate +
    (color ? `<g color="${esc(color)}">${icon}</g>` : icon) +
    textStack([{ text: data.label, font, align: "middle", attrs, label: true }], {
      icons: ink.icons,
      x: (w - room) / 2,
      width: room,
      top: at.wordsTop,
      place: "hang",
    })
  );
}

/**
 * Mermaid's image shape: the picture, and the name above or below it.
 *
 * Laid out as `.shape-label.with-image` lays it out on the canvas — a column
 * centred in the box, 6px 8px of padding, 4px between picture and name, the
 * picture at its own size unless the box is too small for it, and then fitted
 * inside keeping its proportions. Without this every picture was missing from
 * the SVG export and from a copy pasted into a slide: an imported cloud
 * diagram came out as its captions with nothing above them.
 */
function pictureLabel(
  data: ShapeNodeData,
  w: number,
  h: number,
  font: FontSpec,
  attrs: string,
  bare: boolean,
  unsized: boolean,
  icons: Record<string, string>,
): string {
  const PAD_X = 8;
  const PAD_Y = 6;
  const GAP = 4;
  const metrics = textMetrics();
  const inner = { width: w - PAD_X * 2, height: h - PAD_Y * 2 };
  // A bare picture nobody sized is as wide as its widest line, so on the
  // canvas its words break only where the label breaks them. Wrapped at the
  // box instead, a line measured here a fraction wider than the browser made
  // it broke in two — "Azure / Container / Registry" — and ran out of the box.
  const lines = labelRuns(data.label);
  const widest = Math.max(0, ...lines.map((line) => lineSize(line, font, metrics).width));
  const wrapAt = bare && unsized ? Math.max(inner.width, widest) : inner.width;
  let words = 0;
  for (const line of lines.flatMap((l) => wrapRuns(l, font, wrapAt + WRAP_SLACK, metrics))) {
    words += lineSize(line.runs, font, metrics).height;
  }
  const gap = words > 0 ? GAP : 0;
  const pw = Math.max(0, Math.min(data.imgWidth ?? IMG_SIZE, inner.width));
  // In a frame the column is the frame's height and the picture gives way to
  // the words; with none (`.bare`) it keeps its height and the column runs
  // past the box, centred on it, as it does on the canvas.
  const ph = bare
    ? (data.imgHeight ?? IMG_SIZE)
    : Math.max(0, Math.min(data.imgHeight ?? IMG_SIZE, inner.height - words - gap));
  const top = PAD_Y + (inner.height - (ph + gap + words)) / 2;
  const above = data.imgPos === "t";
  const imageTop = above ? top + words + gap : top;
  const wordsTop = above ? top : top + ph + gap;
  const href = esc(data.img ?? "");
  const image =
    pw > 0 && ph > 0
      ? `<image href="${href}" xlink:href="${href}" x="${n((w - pw) / 2)}" y="${n(imageTop)}" ` +
        `width="${n(pw)}" height="${n(ph)}" preserveAspectRatio="xMidYMid meet"/>`
      : "";
  return (
    image +
    textStack([{ text: data.label, font, align: "middle", attrs, label: true }], {
      icons,
      x: (w - wrapAt) / 2,
      width: wrapAt,
      top: wordsTop,
      place: "hang",
    })
  );
}

/** A state: a rounded box with its name, or one of the markers that carry none. */
function stateMarkup(node: AnyNode, w: number, h: number, text: string, ink: Ink): string {
  if (node.type !== "state") return "";
  const custom = drawnStyle(node, ink.classDefs);
  const t = node.data.stateType;
  if (t === "choice") {
    // `.choice-state` is a square turned 45°, which is a diamond drawn plainly.
    return `<polygon class="sf" points="${pointsAttr([
      [w / 2, 1],
      [w - 1, h / 2],
      [w / 2, h - 1],
      [1, h / 2],
    ])}"/>`;
  }
  if (t === "fork" || t === "join") {
    return `<rect class="bar" x="0" y="0" width="${n(w)}" height="${n(h)}" rx="3"/>`;
  }
  if (t !== "normal") {
    // Start is a filled disc; end is a ring with one inside it.
    const r = w / 2 - 1;
    if (t === "start")
      return `<circle class="bar" cx="${n(w / 2)}" cy="${n(h / 2)}" r="${n(r)}"/>`;
    return (
      `<circle class="ring" cx="${n(w / 2)}" cy="${n(h / 2)}" r="${n(r - 1)}"/>` +
      `<circle class="bar" cx="${n(w / 2)}" cy="${n(h / 2)}" r="7"/>`
    );
  }
  const pad = BOXES.state;
  const face_ = labelFace(custom, FONTS.state);
  return (
    `<rect class="sf" x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="${BOX_RADIUS.large}"${paintAttrs(custom)}/>` +
    textStack([{ text, font: face_.font, align: "middle", attrs: face_.attrs, label: true }], {
      icons: ink.icons,
      x: pad.padX / 2,
      width: w - pad.padX,
      top: 0,
      height: h,
      place: "centre",
    })
  );
}

/** An ER attribute: a line of text that has columns when there is room. */
interface AttributeRow extends TextBlock {
  type: string;
  name: string;
  keys: string;
  comment: string;
  /** The room the comments have, which is the same in every row. */
  commentWidth: number;
  /** The diagram names the text's colour, so the keys give up the accent. */
  coloured: boolean;
}

type TableRow = TextBlock | AttributeRow;

/**
 * An attribute's columns, as `.table-row` sets them: the type dimmed in
 * a column of its own, the name beside it, the keys small at the far end, and
 * past them what the attribute is for.
 * Null in a box too narrow for them, where the row is drawn as one line that
 * wraps.
 */
function columnsMarkup(
  row: AttributeRow,
  x: number,
  top: number,
  width: number,
  metrics: TextMetrics,
): { markup: string; height: number } | null {
  const type = Math.max(ER_TYPE_MIN, metrics.measure(row.type, row.font).width);
  const name = metrics.measure(row.name, row.font).width;
  const keys = metrics.measure(row.keys, FONTS.keys).width;
  const { gap, rowPadY } = TABLE_ROWS;
  const comment = row.commentWidth;
  const before = width - (comment ? comment + gap : 0);
  if (type + gap + name + gap + keys > before + WRAP_SLACK) return null;
  const at = (text: string, left: number, align: "start" | "end", extra: Partial<TextBlock>) =>
    text
      ? textStack([{ text, font: row.font, align, attrs: row.attrs, ...extra }], {
          x: left,
          width: align === "end" ? before : metrics.measure(text, row.font).width,
          top: top + rowPadY / 2,
          metrics,
        })
      : "";
  const said: TextBlock = {
    text: row.comment,
    font: FONTS.comment,
    align: "start",
    attrs: ` font-style="italic"${row.coloured ? `${row.attrs ?? ""} opacity="0.7"` : ' class="dim"'}`,
  };
  const lines = row.comment ? blockHeight(said, comment, metrics) : 0;
  return {
    markup:
      at(row.type, x, "start", { attrs: `${row.attrs ?? ""} opacity="0.7"` }) +
      at(row.name, x + type + gap, "start", {}) +
      at(row.keys, x, "end", {
        font: FONTS.keys,
        attrs: row.coloured ? row.attrs : ' class="keys"',
      }) +
      (row.comment
        ? textStack([said], {
            x: x + before + gap,
            width: comment,
            top: top + rowPadY / 2,
            metrics,
          })
        : ""),
    height: Math.max(metrics.measure(row.text, row.font).height, lines),
  };
}

/** The height `textStack` gives a block in `width`. */
function blockHeight(block: TextBlock, width: number, metrics: TextMetrics): number {
  return linesOf(block)
    .flatMap((line) => wrapRuns(line, block.font, width + WRAP_SLACK, metrics))
    .reduce((sum, { runs }) => sum + lineSize(runs, block.font, metrics).height, 0);
}

/**
 * The title band and rows shared by an ER entity and a class.
 *
 * The vertical arithmetic is `measureNode`'s, run forwards: it worked out the
 * height from a title band, a rule, and rows of a known step, so the text goes
 * back at those same offsets. Both read the offsets from `render/boxModel.ts`,
 * which is generated from the stylesheet — so the drawing and the measurement
 * cannot disagree about where row three begins.
 */
function tableMarkup(
  w: number,
  h: number,
  title: TextBlock[],
  groups: TableRow[][],
  paint: string,
  icons: Record<string, string>,
): string {
  const metrics = textMetrics();
  const r = BOX_RADIUS.box;
  const parts = [
    `<rect class="sf" x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="${r}"${paint}/>`,
  ];

  // The title band, centred across the node, with its own padding above it.
  let y = TABLE_TITLE.padY / 2;
  const titleWidth = w - TABLE_TITLE.padX - BOXES.table.border;
  parts.push(
    textStack(title, { x: (w - titleWidth) / 2, width: titleWidth, top: y, metrics, icons }),
  );
  y += title.reduce((sum, block) => sum + blockHeight(block, titleWidth, metrics), 0);
  y += TABLE_TITLE.padY / 2;

  // Its wash, laid behind the words: over the box, whatever that is filled
  // with, as `.table-title` lies over `.table-node`.
  parts.splice(
    1,
    0,
    `<path class="tt" d="M0.75,${n(y)} V${n(r + 0.75)} a${r},${r} 0 0 1 ${r},${-r} H${n(w - r - 0.75)} a${r},${r} 0 0 1 ${r},${r} V${n(y)} Z"/>`,
  );

  // The rule under it, then each group of rows.
  parts.push(`<line class="rule" x1="0" y1="${n(y)}" x2="${n(w)}" y2="${n(y)}"/>`);
  y += TABLE_TITLE.rule;

  const rowX = TABLE_ROWS.rowPadX / 2;
  const rowWidth = w - TABLE_ROWS.rowPadX - BOXES.table.border;
  for (const [i, group] of groups.entries()) {
    if (i > 0) {
      parts.push(
        `<line class="rule-soft" x1="1.5" y1="${n(y)}" x2="${n(w - 1.5)}" y2="${n(y)}"/>`,
      );
      y += TABLE_TITLE.rule;
    }
    y += TABLE_ROWS.padY / 2;
    for (const row of group) {
      const columns = "type" in row ? columnsMarkup(row, rowX, y, rowWidth, metrics) : null;
      if (columns) {
        parts.push(columns.markup);
        y += columns.height + TABLE_ROWS.rowPadY;
        continue;
      }
      const rowBlock: TextBlock = row;
      // Stepped by the lines `textStack` will actually draw, as the title is
      // above: a row too wide for a box narrowed by hand wraps, and stepping
      // by one line laid the next row over its second.
      const height = blockHeight(rowBlock, rowWidth, metrics);
      parts.push(
        textStack([rowBlock], {
          x: rowX,
          width: rowWidth,
          top: y + TABLE_ROWS.rowPadY / 2,
          metrics,
        }),
      );
      y += height + TABLE_ROWS.rowPadY;
    }
    y += TABLE_ROWS.padY / 2;
  }

  return parts.join("");
}

/**
 * An architecture service: an icon with its name under it.
 *
 * The icon is not required. A service whose icon the caller did not resolve —
 * or did not have — still draws as a box with a name in it, because a diagram
 * missing one logo is a diagram, and a diagram missing every node is not.
 */
function serviceMarkup(
  node: AnyNode,
  w: number,
  h: number,
  icons: Record<string, string>,
): string {
  if (node.type !== "service") return "";
  const box = BOXES.service;
  const bare = node.data.style?.look === "icon";
  const frame = bare
    ? ""
    : `<rect class="sf" x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="${BOX_RADIUS.large}"/>`;

  const markup = node.data.icon ? icons[node.data.icon] : undefined;
  const iconSize = Math.min(ARCH_ICON, w - box.padX, h - box.padY);
  const icon = markup ? iconMarkup(markup, (w - iconSize) / 2, box.padY / 2, iconSize) : "";

  const label = textStack([{ text: node.data.label, font: FONTS.service, align: "middle" }], {
    x: box.padX / 2,
    width: Math.min(SERVICE_LABEL_MAX, w - box.padX),
    top: box.padY / 2 + (markup ? iconSize + box.gap : 0),
  });
  return frame + icon + label;
}

/** A C4 element: the tag, the name, and a description under them. */
function c4Markup(node: AnyNode, w: number, h: number): string {
  if (node.type !== "c4") return "";
  const tag = C4_TAGS[node.data.c4Shape] ?? node.data.c4Shape;
  const person = node.data.c4Shape.includes("person");
  // A person outside the system keeps the person's blue: `.person` comes
  // after `.external` in the stylesheet, and only the border stays grey.
  const external = node.data.c4Shape.startsWith("external_");
  const cls = `c4${external ? " c4-ext" : ""}${person ? " c4-person" : ""}`;
  const radius = person ? BOX_RADIUS.large : BOX_RADIUS.box;
  const box = BOXES.c4;
  const blocks: TextBlock[] = [
    { text: `«${tag}»`, font: FONTS.c4Tag, align: "middle", attrs: ' opacity="0.75"' },
    { text: node.data.label, font: FONTS.c4Label, align: "middle" },
  ];
  if (node.data.descr) {
    blocks.push({
      text: node.data.descr,
      font: FONTS.c4Descr,
      align: "middle",
      attrs: ' opacity="0.85"',
    });
  }
  // `.c4-head` is only drawn for a person, and the text starts under it.
  const head = person
    ? `<circle class="c4-head" cx="${n(w / 2)}" cy="${n(box.padY / 2 + 13)}" r="13"/>`
    : "";
  return (
    `<rect class="${cls}" x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="${radius}"/>` +
    head +
    `<g class="c4-ink">` +
    textStack(blocks, {
      // Centred on the node itself. Wrapping uses the content width, which the
      // border shrinks, but the *centre* of a border-box is still its middle —
      // taking the border off one side only pulled every centred label 1.5px
      // to the left.
      x: (w - (w - box.padX - box.border)) / 2,
      width: w - box.padX - box.border,
      top: box.padY / 2 + (person ? C4_HEAD : 0),
    }) +
    `</g>`
  );
}

/**
 * Whatever this node is, drawn in its own frame.
 *
 * One place that knows the families, so adding the next one is a case here
 * rather than a condition threaded through the caller.
 */
function nodeInner(node: AnyNode, w: number, h: number, ink: Ink): string {
  const inner = written(statedStyle(node, ink.classDefs).fontFamily, () =>
    innards(node, w, h, ink),
  );
  return ink.drawing?.sketch ? byHand(node, w, h, inner, ink) : inner;
}

/** A box with its border gone over by hand; a shape and a group do their own. */
function byHand(node: AnyNode, w: number, h: number, inner: string, ink: Ink): string {
  let d = `M1 1H${n(w - 1)}V${n(h - 1)}H1Z`;
  let cls = "sl sk";
  switch (node.type) {
    case "entity":
    case "class":
    case "requirement":
    case "participant":
      break;
    case "service":
      if (node.data.style?.look === "icon") return inner;
      break;
    case "c4":
      cls = `sk c4l${node.data.c4Shape.startsWith("external_") ? " c4l-ext" : ""}`;
      break;
    case "state":
      if (node.data.stateType === "choice")
        d = `M${n(w / 2)} 1L${n(w - 1)} ${n(h / 2)}L${n(w / 2)} ${n(h - 1)}L1 ${n(h / 2)}Z`;
      else if (node.data.stateType !== "normal") return inner;
      break;
    case "uccase":
    case "ucactor":
      return sketchMarkup(inner, "");
    default:
      return inner;
  }
  const stroke = drawnStyle(node, ink.classDefs).stroke;
  return `<g class="bh">${inner}</g><path class="${cls}" d="${sketchPath(d, node.id)}"${stroke ? ` style="stroke:${esc(stroke)}"` : ""}/>`;
}

function innards(node: AnyNode, w: number, h: number, ink: Ink): string {
  const { icons, classDefs } = ink;
  if (isGroup(node)) return groupMarkup(node, w, h, ink);
  // Every box-shaped family takes the colours the diagram gives it, from a
  // `style` statement or from a `classDef` the node is a member of.
  const custom = drawnStyle(node, classDefs);
  const paint = paintAttrs(custom);
  switch (node.type) {
    case "shape":
      if (isIconNode(node.data)) return iconNodeMarkup(node, w, ink);
      return (
        shapeMarkup(node, w, h, classDefs, ink.drawing?.sketch ? node.id : undefined) +
        shapeLabel(node, w, h, ink)
      );
    case "uccase":
      return ucCaseBody(node.data.shape, w, h, paint) + shapeLabel(node, w, h, ink);
    case "ucactor":
      return ucActorMarkup(
        node.data.label,
        node.data.actorType,
        w,
        custom.stroke,
        custom.color,
      );
    case "state":
      return stateMarkup(node, w, h, node.data.label, ink);
    case "entity": {
      const title = labelFace(custom, FONTS.tableTitle);
      const row = labelFace(custom, FONTS.table);
      return tableMarkup(
        w,
        h,
        [
          {
            text: node.data.label,
            font: title.font,
            align: "middle",
            attrs: title.attrs,
            label: true,
          },
        ],
        [
          node.data.attributes.map((a) => ({
            // The row as one line, for a box too narrow for its columns.
            text: [a.type, a.name, a.keys.join(","), a.comment].filter(Boolean).join("  "),
            type: a.type,
            name: a.name,
            keys: a.keys.join(","),
            comment: a.comment,
            commentWidth: commentWidth(node.data.attributes),
            coloured: Boolean(custom.color),
            font: row.font,
            align: "start" as const,
            attrs: row.attrs,
          })),
        ],
        paint,
        icons,
      );
    }
    case "class": {
      // Said as an entity: a generic's name is not a tag, whatever it is.
      const name = node.data.generic
        ? `${node.data.label}&lt;${node.data.generic}&gt;`
        : node.data.label;
      const heading = labelFace(custom, FONTS.tableTitle);
      const title: TextBlock[] = [
        ...node.data.annotations.map((a) => ({
          text: `«${a}»`,
          font: FONTS.annotation,
          align: "middle" as const,
          attrs: ' opacity="0.7"',
        })),
        {
          text: name,
          font: heading.font,
          align: "middle" as const,
          attrs: heading.attrs,
          label: true,
        },
      ];
      const groups = [node.data.members, node.data.methods]
        .filter((g) => g.length > 0)
        .map((g) =>
          g.map((m) => ({
            text: m,
            font: memberFont(),
            align: "start" as const,
            attrs: custom.color ? ` style="${esc(`fill:${custom.color}`)}"` : "",
          })),
        );
      return tableMarkup(w, h, title, groups, paint, icons);
    }
    case "requirement": {
      // Drawn as a class is: the kind in guillemets over the name, then one
      // row per field — `RequirementNodeView`'s layout, which `measureNode`
      // measured with the same helpers.
      const heading = labelFace(custom, FONTS.tableTitle);
      const row = labelFace(custom, FONTS.table);
      const title: TextBlock[] = [
        {
          text: `«${node.data.reqType}»`,
          font: FONTS.annotation,
          align: "middle" as const,
          attrs: ' opacity="0.7"',
        },
        {
          text: node.data.label,
          font: heading.font,
          align: "middle",
          attrs: heading.attrs,
          label: true,
        },
      ];
      const rows = requirementRows(node.data).map(([k, v]) => ({
        text: `${k}: ${v}`,
        dimPrefix: `${k}:`,
        font: row.font,
        align: "start" as const,
        attrs: row.attrs,
      }));
      return tableMarkup(w, h, title, rows.length ? [rows] : [], paint, icons);
    }
    case "participant": {
      // The head only. Its lifeline belongs to the diagram rather than to the
      // node — its length is how many rows there are — so `sequenceMarkup`
      // draws it, which is also why `measureNode` answers for the head alone.
      const head = labelFace(custom, FONTS.state);
      // The figure and the name are centred together, as one run.
      const indent = node.data.ptype === "actor" ? ACTOR_GLYPH_BOX.width + TABLE_ROWS.gap : 0;
      const words = measureBlock(node.data.label, head.font, w - indent).width;
      const glyph = indent ? ACTOR_GLYPH_MARKUP(Math.max(0, (w - indent - words) / 2), h) : "";
      return (
        `<rect class="sf" x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="${BOX_RADIUS.large}"${paint}/>` +
        glyph +
        textStack(
          [{ text: node.data.label, font: head.font, align: "middle", attrs: head.attrs }],
          {
            x: indent,
            width: w - indent,
            top: 0,
            height: h,
            place: "centre",
          },
        )
      );
    }
    case "service":
      return serviceMarkup(node, w, h, icons);
    case "junction":
      // A dot. `.junction-node` is a filled disc with no content at all.
      return `<circle class="bar" cx="${n(w / 2)}" cy="${n(h / 2)}" r="${n(w / 2 - 1)}"/>`;
    case "c4":
      return c4Markup(node, w, h);
    default:
      // A family with no drawing yet. Reached only if `SUPPORTED` lets its
      // diagram through, so it is a bug in that list rather than in the data.
      return "";
  }
}

/**
 * The stick figure marking a sequence actor.
 *
 * The path is `ActorGlyph`'s, shared rather than redrawn — the palette entry,
 * the canvas and this all trace the same figure, which is the point of it being
 * a constant.
 */
function ACTOR_GLYPH_MARKUP(x: number, h: number): string {
  const y = (h - ACTOR_GLYPH_BOX.height) / 2;
  return (
    `<svg x="${n(x)}" y="${n(y)}" width="${ACTOR_GLYPH_BOX.width}" height="${ACTOR_GLYPH_BOX.height}" viewBox="15 1 18 22">` +
    `<path class="glyph" d="${ACTOR_PATH}" fill="none" stroke-width="1.6" stroke-linecap="round"/></svg>`
  );
}

/**
 * A group's frame and its title, which sits above the children. Given
 * colours, the frame is solid unless given a dash as well — as on the canvas
 * (`.group-node.painted`) and as mermaid draws a styled subgraph.
 */
function groupMarkup(node: AnyNode, w: number, h: number, ink: Ink): string {
  const custom = drawnStyle(node, ink.classDefs);
  const title = isGroup(node) ? node.data.label : "";
  const decls = [
    ...(custom.fill ? [`fill:${custom.fill}`, "fill-opacity:1"] : []),
    ...(custom.stroke ? [`stroke:${custom.stroke}`] : []),
    ...(custom.fill || custom.stroke
      ? [`stroke-dasharray:${custom.strokeDasharray ?? "none"}`]
      : []),
  ];
  const paint = decls.length ? ` style="${esc(decls.join(";"))}"` : "";
  const look = isGroup(node) ? node.data.style?.look : undefined;
  const cls = `gf${look === "solid" || look === "plain" ? ` gf-${look}` : ""}`;
  const round = ink.drawing?.theme ? 0 : BOX_RADIUS.large;
  const by = ink.drawing?.sketch
    ? `<path class="gs" d="${sketchPath(`M1 1H${n(w - 1)}V${n(h - 1)}H1Z`, node.id)}"${custom.stroke ? ` style="stroke:${esc(custom.stroke)}"` : ""}/>`
    : "";
  const frame = `<rect class="${cls}${by ? " gb" : ""}" x="0.75" y="0.75" width="${n(w - 1.5)}" height="${n(h - 1.5)}" rx="${round}"${paint}/>${by}`;
  const markup = isGroup(node) && node.data.icon ? ink.icons[node.data.icon] : undefined;
  const icon = markup
    ? iconMarkup(markup, GROUP_TITLE.padX / 2, GROUP_TITLE.padY / 2, GROUP_ICON.size)
    : "";
  if (!title) return frame + icon;
  const onPage = (!custom.fill || unpainted(custom.fill)) && !ink.filled.has(node.id);
  const shown = onCanvas(custom, ink.dark, onPage);
  const { font, attrs } = labelFace(shown, FONTS.groupTitle);
  const indent = markup ? GROUP_ICON.size + GROUP_ICON.gap : 0;
  return (
    frame +
    icon +
    textStack(
      [
        {
          text: title,
          font,
          // From the left unless the diagram says otherwise, as draw.io does.
          align: custom.textAlign ? alignOf(custom) : "start",
          attrs: shown.color ? attrs : `${attrs} class="dim"`,
          markdown: isGroup(node) && Boolean(node.data.markdown),
          label: true,
        },
      ],
      {
        icons: ink.icons,
        x: GROUP_TITLE.padX / 2 + indent,
        width: w - GROUP_TITLE.padX - indent,
        top: GROUP_TITLE.padY / 2,
        // Beside an icon the words are centred on it, as the row they make is.
        ...(markup ? { height: GROUP_ICON.size, place: "centre" as const } : {}),
      },
    )
  );
}

/**
 * An edge's label, on a plate so the line does not read through it.
 *
 * The plate is the one `labels.ts` reserved when it decided where the label
 * could go, down to the padding: a label placed clear of a box and then drawn
 * wider than the space claimed for it is back to overlapping the box.
 */
function edgeLabelMarkup(
  lines: Run[][],
  at: { x: number; y: number },
  icons: Record<string, string>,
  colour?: string,
  /** The connection it is the name of, for whoever reads the drawing back. */
  of?: string,
): string {
  if (!lines.some((runs) => runs.some((r) => r.text))) return "";
  const { w, h } = plateOf(lines);
  const whose = of === undefined ? "" : ` data-for="${esc(of)}"`;
  const place = `<g${whose} transform="translate(${n(at.x - w / 2)},${n(at.y - h / 2)})">`;
  const plate = `<rect class="el-bg" x="0" y="0" width="${n(w)}" height="${n(h)}" rx="4"/>`;
  const paint = colour ? ` style="fill:${esc(colour)}"` : "";
  if (lines.some(isRich)) {
    let y = LABEL_PAD.y;
    const placed = lines.map((runs) => {
      const size = lineSize(runs, LABEL_FONT);
      const baseline = y + size.ascent;
      y += size.height;
      return placeRuns(runs, { x: w / 2, baseline, align: "middle", font: LABEL_FONT, icons });
    });
    const all = (part: "behind" | "words" | "drawn") => placed.map((p) => p[part]).join("");
    return (
      place +
      plate +
      all("behind") +
      `<text class="el"${paint}>${all("words")}</text>` +
      `<g class="el"${paint}>${all("drawn")}</g></g>`
    );
  }
  // One line per `<br>`, stacked about the middle of the plate.
  const step = (h - LABEL_PAD.y * 2) / lines.length;
  const body =
    lines.length === 1
      ? lines[0].map(runMarkup).join("")
      : lines
          .map(
            (runs, i) =>
              `<tspan x="${n(w / 2)}"${i ? ` dy="${n(step)}"` : ""}>${runs.map(runMarkup).join("")}</tspan>`,
          )
          .join("");
  const y = h / 2 - ((lines.length - 1) * step) / 2;
  return (
    place +
    plate +
    `<text class="el" x="${n(w / 2)}" y="${n(y)}" text-anchor="middle" dominant-baseline="central"${paint}>${body}</text>` +
    `</g>`
  );
}

/** What a connection is drawn with unless it says it is thick. */
const EDGE_WEIGHT = 1.5;

/**
 * The markers and dash an edge already carries.
 *
 * `presentEdge` works these out at parse time and puts them on the edge: a
 * class diagram's extension triangle, an ER relationship's crow's foot, a
 * sequence message's open head, and a dashed line for anything the syntax drew
 * dashed. The emitter used to ignore all of it and end every edge in the plain
 * arrowhead — the eleven markers shipped in `<defs>` and nothing referenced
 * them, so an ER diagram came out with no cardinalities at all.
 *
 * React Flow's own marker is an object rather than a name; ours are names, and
 * only a name can point at a definition in this document. The object is the
 * plain closed arrowhead wherever the model uses it — a flowchart's, a state's,
 * a C4 relationship's — so it is drawn as `arch-arrow`, at whichever end has it.
 */
function edgeAttrs(edge: FlowEdge, classDefs: ClassDefs = {}, heads?: Set<string>): string {
  // Read from what the link says rather than from the edge, which was painted
  // for the canvas's theme and not for this picture's.
  const paint = linkPaint(edge.data, classDefs);
  const own = { colour: paint.stroke, scale: headScale(paint.width ?? linkWeight(edge.data)) };
  // Flowchart edges carry their arrowhead as an object, not a marker id;
  // map it to the plain arrow so `<-->` keeps both heads.
  const named = (m: unknown) => {
    if (typeof m === "string" && m) {
      // One with a colour or a size of its own is needed among the `<defs>`.
      if (m.includes("__")) heads?.add(m);
      return m;
    } else if (typeof m === "object" && m) {
      const id = markerId("arch-arrow", own);
      if (id.includes("__")) heads?.add(id);
      return id;
    } else {
      return null;
    }
  };
  const end = named(edge.markerEnd);
  const start = named(edge.markerStart);

  // A class diagram's inheritance edge carries a triangle at its *start* and
  // nothing at its end, and adding the plain arrowhead anyway would draw an
  // arrow the canvas does not. So once an edge names a marker at either end,
  // what it names is all it gets. An edge naming none ends in the plain
  // arrowhead only if it says nothing about its ends — one a consumer built
  // by hand. A flowchart's open link (`---`), an architecture edge drawn
  // without `<` or `>` and a class diagram's plain association (`A -- B`) do
  // say: no head, and the canvas draws none either.
  const headless =
    edge.data?.arrow === "arrow_open" ||
    edge.data?.arch !== undefined ||
    edge.data?.cls !== undefined;
  const fallback = !end && !start && !headless ? "arch-arrow" : null;
  const drawn = edge.style as
    { strokeDasharray?: string; strokeWidth?: number | string } | undefined;
  const dash = paint.flow ? FLOW_DASH : (paint.dash ?? drawn?.strokeDasharray);
  // Inline, since `.e` states the ordinary colour and weight, and a class
  // wins over an attribute.
  const weight = paint.width ?? Number(drawn?.strokeWidth);
  const css = [
    ...(paint.stroke ? [`stroke:${paint.stroke}`] : []),
    ...(weight > 0 && weight !== EDGE_WEIGHT ? [`stroke-width:${n(weight)}`] : []),
    ...(paint.opacity ? [`opacity:${paint.opacity}`] : []),
  ].join(";");

  return (
    (end || fallback ? ` marker-end="url(#${end ?? fallback})"` : "") +
    (start ? ` marker-start="url(#${start})"` : "") +
    (dash ? ` stroke-dasharray="${esc(String(dash))}"` : "") +
    (css ? ` style="${esc(css)}"` : "")
  );
}

/** A see-through fill, as the stylesheet rule that paints it. */
function wash(t: { fill: string; opacity: number }): string {
  return `fill:${t.fill};fill-opacity:${t.opacity}`;
}

/** What a block or a divider is called, on a plate of its own size. */
function seqTag(text: string, x: number, y: number, room: number, cls: string): string {
  if (!text) return "";
  const size = measureBlock(text, FONTS.c4Tag, room - 16);
  return (
    `<rect class="${cls}" x="${n(x)}" y="${n(y)}" width="${n(size.width + 16)}" height="${n(size.height + 4)}" rx="${BOX_RADIUS.box}"/>` +
    textStack([{ text, font: FONTS.c4Tag, align: "start" }], {
      x: x + 8,
      width: room - 16,
      top: y + 2,
    })
  );
}

/**
 * A sequence diagram, drawn row by row rather than routed.
 *
 * Everything about its geometry is in `render/sequence.ts`, which reads the
 * same constants `SequenceView` and `SequenceOverlay` do. What is here is the
 * markup: lifelines, message lines with the head their operator asks for, and
 * the notes, blocks, dividers and activation tags the overlay draws.
 */
function sequenceMarkup(
  nodes: AnyNode[],
  edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  items: SeqItem[],
  ink: Ink,
): { markup: string; bounds: { minX: number; maxX: number; maxY: number } } {
  const rowCount = items.length || edges.length;
  const geo = sequenceGeometry(nodes, boxes, rowCount);
  const rows = messageRows(items, edges);
  const parts: string[] = [];

  /*
   * The extent of what is actually drawn, accumulated as it is drawn.
   *
   * Deriving it from the lifelines was not enough: a `Note right of` hangs 190px
   * past the rightmost one, and the note came back cropped by the document's
   * own edge. Anything placed beside the diagram — a note, a block frame, a
   * divider's tag — has to widen it.
   */
  let minX = geo.bounds.minX;
  let maxX = geo.bounds.maxX;
  const span_ = (left: number, right: number) => {
    minX = Math.min(minX, left);
    maxX = Math.max(maxX, right);
  };

  // Lifelines first, so every message and note sits over them.
  for (const line of geo.lifelines) {
    parts.push(
      `<line class="lifeline" x1="${n(line.x)}" y1="${n(line.top)}" x2="${n(line.x)}" y2="${n(line.bottom)}"/>`,
    );
  }

  // The blocks are frames behind their contents.
  const span = { left: geo.bounds.minX - 60, width: geo.bounds.maxX - geo.bounds.minX + 120 };
  for (const frame of blockFrames(items)) {
    const top = geo.rowY(frame.start) - 6;
    const height = geo.rowY(frame.end) - geo.rowY(frame.start) + 12;
    span_(span.left, span.left + span.width);
    const box = `<rect class="seq-block" x="${n(span.left)}" y="${n(top)}" width="${n(span.width)}" height="${n(height)}" rx="${BOX_RADIUS.box}"/>`;
    parts.push(ink.drawing?.sketch ? sketchMarkup(box, "") : box);
    const tag = frame.label ? `${frame.op} [${frame.label}]` : frame.op;
    parts.push(seqTag(tag, span.left, top, span.width, "seq-tag"));
  }

  items.forEach((item, i) => {
    const y = geo.rowY(i);
    if (item.kind === "note") {
      const ax = geo.centres.get(item.a) ?? geo.bounds.minX;
      const bx = item.b ? (geo.centres.get(item.b) ?? ax) : ax;
      const width = item.placement === "over" ? Math.max(150, Math.abs(bx - ax) + 20) : 170;
      const left =
        item.placement === "left"
          ? ax - width - 20
          : item.placement === "right"
            ? ax + 20
            : (ax + bx) / 2 - width / 2;
      const note: TextBlock = {
        text: item.text,
        font: FONTS.note,
        align: "middle",
        attrs: ' class="seq-ink"',
        math: true,
      };
      const height = Math.ceil(blockHeight(note, width - 16, textMetrics()) + 12);
      span_(left, left + width);
      parts.push(
        `<rect class="seq-note" x="${n(left)}" y="${n(y - 14)}" width="${n(width)}" height="${n(height)}" rx="${BOX_RADIUS.box}"/>`,
      );
      parts.push(
        textStack([note], {
          x: left + 8,
          width: width - 16,
          top: y - 14,
          height,
          place: "centre",
        }),
      );
    } else if (item.kind === "divider") {
      span_(geo.bounds.minX - 50, geo.bounds.maxX + 50);
      parts.push(
        `<line class="seq-divider" x1="${n(geo.bounds.minX - 50)}" y1="${n(y)}" x2="${n(geo.bounds.maxX + 50)}" y2="${n(y)}"/>`,
      );
      const words = `${item.op} ${item.label}`.trim();
      parts.push(
        seqTag(
          words,
          geo.bounds.minX - 42,
          y - 9,
          geo.bounds.maxX - geo.bounds.minX + 84,
          "seq-gap",
        ),
      );
    } else if (item.kind === "active") {
      const x = geo.centres.get(item.actor);
      if (x !== undefined) {
        parts.push(
          textStack(
            [
              {
                text: `${item.on ? "activate" : "deactivate"} ${item.actor}`,
                font: FONTS.c4Tag,
                align: "start",
                attrs: ' opacity="0.75"',
              },
            ],
            { x: x + 8, width: 200, top: y - 8 },
          ),
        );
      }
    }
  });

  // The messages themselves.
  for (const edge of edges) {
    const from = geo.centres.get(edge.source);
    const to = geo.centres.get(edge.target);
    const row = rows.get(edge.id);
    if (from === undefined || to === undefined || row === undefined) continue;
    const y = geo.rowY(row);
    // A message to the same participant is a small loop out and back, which is
    // what a self-call looks like everywhere it is drawn.
    const d =
      from === to
        ? `M ${n(from)},${n(y - 8)} h 46 v 20 h -46`
        : `M ${n(from)},${n(y)} L ${n(to)},${n(y)}`;
    parts.push(`<path class="e" data-id="${esc(edge.id)}" d="${d}"${edgeAttrs(edge)}/>`);
    const label = textRuns(edge.data?.label ?? "", true);
    const labelWidth = plateOf(label).w;
    if (from === to && edge.data?.label) span_(from, from + 54 + labelWidth);
    parts.push(
      edgeLabelMarkup(
        label,
        {
          // Beside the loop, clear of it: the plate is centred on its point.
          x: from === to ? from + 54 + labelWidth / 2 : (from + to) / 2,
          y: from === to ? y + 2 : y - 12,
        },
        ink.icons,
      ),
    );
  }

  // Participants last: their heads sit over the top of every lifeline.
  for (const node of nodes) {
    if (node.type !== "participant") continue;
    const b = boxes.get(node.id);
    if (!b) continue;
    parts.push(
      `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)},${n(b.y)})">${nodeInner(node, b.w, b.h, ink)}</g>`,
    );
  }

  return { markup: parts.join(""), bounds: { ...geo.bounds, minX, maxX } };
}

/**
 * A mindmap: its links, then its ideas over them. Not routed — a link is the
 * curve `render/mindmap.ts` defines, as on the canvas — and every colour is
 * written inline, since this document carries no stylesheet of the app's and
 * a presentation attribute would lose to the one it does carry.
 */
function mindmapMarkup(
  nodes: AnyNode[],
  edges: FlowEdge[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
  icons: Record<string, string>,
): string {
  const ideas = new Map(
    nodes.filter((n): n is MindmapNode => n.type === "mindmap").map((n) => [n.id, n]),
  );
  const links = edges
    .map((edge) => {
      const parent = ideas.get(edge.source);
      const child = ideas.get(edge.target);
      const a = boxes.get(edge.source);
      const b = boxes.get(edge.target);
      if (!parent || !child || !a || !b) return "";
      const d = linkPath(a, b, parent.data.shape, child.data.shape);
      const line = branchColours(child.data.branch, theme).line;
      return (
        `<path class="e" data-id="${esc(edge.id)}" d="${d}" ` +
        `style="stroke:${line};stroke-width:${linkWidth(child.data.depth)}"/>`
      );
    })
    .join("");

  const metrics = textMetrics();
  const drawn = [...ideas.values()]
    .map((node) => {
      const b = boxes.get(node.id);
      if (!b) return "";
      const { shape, depth, branch, label, markdown, icon } = node.data;
      const colour = branchColours(branch, theme);
      const fill = shape === "default" ? "none" : depth === 0 ? colour.rootFill : colour.fill;
      const width = shape === "default" ? 2.5 : 2;
      const outline =
        `<path class="mmo" d="${shapePath(shape, b.w, b.h)}" ` +
        `style="fill:${fill};stroke:${colour.line};stroke-width:${width}"/>`;
      const font = mindmapFont(depth);
      const text = textStack([{ text: label, font, align: "middle", markdown, label: true }], {
        icons,
        x: 6,
        width: b.w - 12,
        top: 0,
        height: b.h,
        place: "centre",
      });
      // The canvas marks an idea that carries an icon with a small diamond in
      // its branch's colour, left of the words; so does the picture.
      let mark = "";
      if (icon) {
        const words = Math.max(
          0,
          ...labelRuns(label, markdown).map((l) => lineSize(l, font, metrics).width),
        );
        const cx = b.w / 2 - words / 2 - 9;
        const cy = b.h / 2;
        mark = `<path d="M ${n(cx)},${n(cy - 4)} L ${n(cx + 4)},${n(cy)} L ${n(cx)},${n(cy + 4)} L ${n(cx - 4)},${n(cy)} Z" style="fill:${colour.line}"/>`;
      }
      return `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)},${n(b.y)})">${outline}${mark}${text}</g>`;
    })
    .join("");
  return links + drawn;
}

/**
 * A timeline: each period's name, its stretch of the axis, its dot and its
 * events; each section's band; the title. Geometry from `render/timeline.ts`,
 * which the canvas draws with too; colours inline, as for the mindmap.
 */
function timelineMarkup(
  nodes: AnyNode[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const c = paletteOf(theme);
  const box = (r: { x: number; y: number; w: number; h: number }, style: string) =>
    `<rect class="mmo" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" rx="6" style="${style}"/>`;
  const words = (
    text: string,
    r: { x: number; y: number; w: number; h: number },
    font: { family: string; size: number; weight: number },
    align: "middle" | "start" = "middle",
  ) =>
    textStack([{ text, font, align }], {
      x: r.x + TL.padX,
      width: r.w - TL.padX * 2,
      top: r.y,
      height: r.h,
      place: "centre",
    });

  // Lines first, so a neighbour's stretch of axis never crosses a name.
  const lines: string[] = [];
  const drawn: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)},${n(b.y)})">`;
    if (node.type === "tlperiod") {
      const d = node.data as TimelinePeriodData;
      const colour = sectionColours(d.sectionIndex, theme);
      const parts = periodParts(b.w, d.events.length, d.direction, d.headerW ?? TL.minWidth);
      const [x1, y1, x2, y2] = parts.axis;
      lines.push(
        `<g transform="translate(${n(b.x)},${n(b.y)})">` +
          `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" style="stroke:${c.edge};stroke-width:2"/>` +
          (parts.connector
            ? `<line x1="${n(parts.connector[0])}" y1="${n(parts.connector[1])}" x2="${n(parts.connector[2])}" y2="${n(parts.connector[3])}" style="stroke:${colour.line};stroke-width:1.5;stroke-dasharray:3 3"/>`
            : "") +
          `<circle cx="${n(parts.dot[0])}" cy="${n(parts.dot[1])}" r="5" style="fill:${colour.line};stroke:${c.bg};stroke-width:2"/>` +
          `</g>`,
      );
      const events = parts.events
        .map(
          (r, i) =>
            box(r, `fill:${c.nodeFill};stroke:${colour.line};stroke-width:1`) +
            words(d.events[i] ?? "", r, TL_FONTS.event),
        )
        .join("");
      drawn.push(
        at +
          box(parts.header, `fill:${colour.fill};stroke:${colour.line};stroke-width:2`) +
          words(d.label, parts.header, TL_FONTS.period) +
          events +
          `</g>`,
      );
    } else if (node.type === "tlsection") {
      const d = node.data as TimelineSectionData;
      const colour = sectionColours(d.sectionIndex, theme);
      const r = { x: 0, y: 0, w: b.w, h: b.h };
      drawn.push(
        at +
          box(r, `fill:${colour.rootFill};stroke:none`) +
          `<line x1="3" y1="${n(b.h - 1.5)}" x2="${n(b.w - 3)}" y2="${n(b.h - 1.5)}" style="stroke:${colour.line};stroke-width:3"/>` +
          words(d.label, r, TL_FONTS.section, "start") +
          `</g>`,
      );
    } else if (node.type === "tltitle") {
      drawn.push(
        at +
          words(String(node.data.label), { x: 0, y: 0, w: b.w, h: b.h }, TL_FONTS.title) +
          `</g>`,
      );
    }
  }
  return lines.join("") + drawn.join("");
}

/**
 * A kanban board: each column's panel and header with its count, each card
 * with its priority edge, its words broken where the canvas breaks them, and
 * its ticket and assignee. Geometry from `render/kanban.ts`, which the canvas
 * draws with too; colours inline, as for the mindmap.
 */
function kanbanMarkup(
  nodes: AnyNode[],
  boxes: Map<string, { x: number; y: number; w: number; h: number }>,
  theme: Paint,
): string {
  const c = paletteOf(theme);
  const metrics = textMetrics();
  /** One line of text, its middle at `mid`. */
  const line = (
    text: string,
    x: number,
    mid: number,
    font: { family: string; size: number; weight: number },
    extra = "",
  ) => {
    const m = metrics.measure(text || " ", font);
    const baseline = mid - m.height / 2 + m.ascent;
    return (
      `<text class="t" x="${n(x)}" y="${n(baseline)}" font-size="${n(font.size)}"` +
      ` font-family="${esc(font.family)}" font-weight="${font.weight}"${extra}>${esc(text)}</text>`
    );
  };
  const columns: string[] = [];
  const cards: string[] = [];
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    const at = `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)},${n(b.y)})">`;
    if (node.type === "kbcolumn") {
      const d = node.data as KanbanColumnData;
      const kb = kanbanColours(theme, d.index);
      const count = String(d.count ?? 0);
      const countW = Math.max(22, metrics.measure(count, KB_FONTS.meta).width + 14);
      columns.push(
        at +
          `<rect class="kb" x="0.5" y="0.5" width="${n(b.w - 1)}" height="${n(b.h - 1)}" rx="10" style="fill:${kb.column};stroke:${kb.border};stroke-width:1"/>` +
          `<line x1="0.5" y1="${n(KB.headerH)}" x2="${n(b.w - 0.5)}" y2="${n(KB.headerH)}" style="stroke:${kb.border};stroke-width:1"/>` +
          line(d.label, 12, KB.headerH / 2, KB_FONTS.column) +
          `<rect x="${n(b.w - 12 - countW)}" y="${n(KB.headerH / 2 - 9)}" width="${n(countW)}" height="18" rx="9" style="fill:${c.bg}"/>` +
          line(
            count,
            b.w - 12 - countW / 2,
            KB.headerH / 2,
            KB_FONTS.meta,
            ` text-anchor="middle" opacity="0.7"`,
          ) +
          `</g>`,
      );
    } else if (node.type === "kbcard") {
      const d = node.data as KanbanCardData;
      const kb = kanbanColours(theme);
      const edge = priorityColour(d.priority, theme);
      const x = KB.stripe + KB.cardPadX;
      const words = wrapWords(d.label, cardTextWidth())
        .map((text, i) =>
          line(text, x, KB.cardPadY + i * KB.lineH + KB.lineH / 2, KB_FONTS.card),
        )
        .join("");
      const metaMid = b.h - KB.cardPadY - KB.metaH / 2 + 3;
      const meta =
        d.ticket || d.assigned
          ? (d.ticket ? line(d.ticket, x, metaMid, KB_FONTS.meta, ` opacity="0.7"`) : "") +
            (d.assigned
              ? line(
                  d.assigned,
                  b.w - KB.cardPadX,
                  metaMid,
                  KB_FONTS.meta,
                  ` text-anchor="end" opacity="0.7"`,
                )
              : "")
          : "";
      cards.push(
        at +
          `<rect class="kb" x="0.5" y="0.5" width="${n(b.w - 1)}" height="${n(b.h - 1)}" rx="6" style="fill:${kb.card};stroke:${kb.cardBorder};stroke-width:1"/>` +
          // The priority edge, inside the card's rounded corner.
          `<path d="M${KB.stripe + 2},0.5 H6 A5.5,5.5 0 0 0 0.5,6 V${n(b.h - 6)} A5.5,5.5 0 0 0 6,${n(b.h - 0.5)} H${KB.stripe + 2} V0.5 Z" style="fill:${edge}"/>` +
          words +
          meta +
          `</g>`,
      );
    }
  }
  return columns.join("") + cards.join("");
}

/**
 * Draw `nodes` and `edges` as one SVG document.
 *
 * Positions are taken from the nodes as they stand — from the layout comment a
 * document carries, or from `autoLayout` — and sizes from `absoluteBoxes`,
 * which is the same resolution the canvas uses and ends at `measureNode`.
 */
/** The editor's own face, in either of the ways the drawings below write it. */
const OWN_FACE = /font-family="(?:&quot;Segoe UI&quot;|Segoe UI), system-ui, sans-serif"/g;

/** `draw`, in another face: its words measured in that one, and named so. */
const written = (family: string | undefined, draw: () => string): string =>
  family
    ? inFace(family, draw).replace(OWN_FACE, () => `font-family="${esc(family)}"`)
    : draw();

export function renderSvg(
  given: AnyNode[],
  links: FlowEdge[],
  kind: DiagramKind,
  options: RenderOptions = {},
): string {
  const family = fontStack(options.fontFamily);
  return inFace(undefined, () =>
    written(family, () => drawing(given, links, kind, options, family ?? NODE_FONT.family)),
  );
}

function drawing(
  given: AnyNode[],
  links: FlowEdge[],
  kind: DiagramKind,
  options: RenderOptions,
  family: string,
): string {
  if (!SUPPORTED.has(kind)) throw new UnsupportedFamilyError(kind);
  const nodes = inOrder(given);
  // `a ~~~ b` holds two nodes together and is not seen, as in Mermaid.
  const edges = links.filter((e) => e.data?.stroke !== "invisible");

  const drawing = options.drawing;
  const theme: Paint = drawing?.theme ?? options.theme ?? "dark";
  const own = themeOf(theme)?.colours;
  const weight = themeOf(theme)?.weight;
  const pad = options.padding ?? 24;
  const c = paletteOf(theme);
  const boxes = absoluteBoxes(nodes);
  if (kind === "sequence") {
    // On the canvas a participant is measured with its lifeline hanging from
    // it. Only the head is drawn as the box; the lifeline is the diagram's.
    for (const node of nodes) {
      const box = node.type === "participant" ? boxes.get(node.id) : undefined;
      if (box) box.h = measureNode(node, undefined, box.w).height;
    }
  }
  const ink: Ink = {
    dark: !isLight(theme),
    drawing,
    classDefs: options.classDefs ?? {},
    icons: options.icons ?? {},
    filled: onFilled(nodes),
  };
  // A sequence diagram is not routed: its geometry is rows, not paths. Asking
  // `allRoutes` for one would answer with the orthogonal router's idea of a
  // connection between two boxes on a single top row, which is not a message.
  const sequence =
    kind === "sequence"
      ? sequenceMarkup(nodes, edges, boxes, options.seqItems ?? [], ink)
      : null;
  const byItself =
    kind === "mindmap"
      ? mindmapMarkup(nodes, edges, boxes, theme, ink.icons)
      : kind === "timeline"
        ? timelineMarkup(nodes, boxes, theme)
        : kind === "kanban"
          ? kanbanMarkup(nodes, boxes, theme)
          : kind === "ishikawa"
            ? ikMarkup(nodes, boxes, theme)
            : kind === "eventmodeling"
              ? emMarkup(nodes, edges, boxes, theme)
              : (FAMILY_MARKUP[kind]?.(nodes, edges, boxes, theme) ?? null);
  const inHand = (s: string) => (drawing?.sketch ? sketchMarkup(s, c.text) : s);
  const mindmap = byItself && inHand(byItself);
  const sankey = kind === "sankey" ? sankeyMarkup(nodes, edges, boxes, theme) : null;
  // A git graph's direction is its nodes': the layout put them that way.
  const gitDir = nodes.find((nd) => nd.type === "gtcommit")?.data.direction;
  const git =
    kind === "gitgraph"
      ? gitMarkup(
          nodes,
          edges,
          boxes,
          theme,
          gitDir === "TB" || gitDir === "TD" || gitDir === "BT",
          gitDir === "BT",
        )
      : null;
  const routes =
    sequence || mindmap !== null || sankey || git
      ? new Map<string, Point[]>()
      : allRoutes(nodes, edges, kind);

  // The extent of everything drawn, nodes and routes both: an edge that loops
  // out around a node reaches past every box.
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  const grow = (x: number, y: number) => {
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  };
  for (const node of nodes) {
    const b = boxes.get(node.id);
    if (!b) continue;
    grow(b.x, b.y);
    grow(b.x + b.w, b.y + b.h);
  }
  for (const points of routes.values()) for (const p of points) grow(p.x, p.y);

  // Where the labels ended up is not each edge's own business — one that would
  // land on a box or on its neighbour is slid clear, which can only be decided
  // for all of them together. The canvas asks the same question of the same
  // module, so a diagram exports with its labels where they were on screen.
  const names = new Map(
    sequence || mindmap !== null || sankey || git
      ? []
      : [...allLabels(nodes, edges, kind)].map(
          ([id, { text, markdown, at }]) =>
            [id, { at, lines: labelRuns(text, markdown) }] as const,
        ),
  );
  // A long one beside the outermost line reaches past it.
  for (const { at, lines } of names.values()) {
    const { w, h } = plateOf(lines);
    grow(at.x - w / 2, at.y - h / 2);
    grow(at.x + w / 2, at.y + h / 2);
  }
  const ends =
    routes.size > 0
      ? [...allEndLabels(nodes, edges, kind)].flatMap(([of, labels]) =>
          labels.map((label) => ({ ...label, of })),
        )
      : [];
  for (const { box } of ends) {
    grow(box.x, box.y);
    grow(box.x + box.w, box.y + box.h);
  }
  for (const [x, y] of git?.extent ?? []) grow(x, y);
  if (sankey && Number.isFinite(sankey.minX)) {
    grow(sankey.minX, y1);
    grow(sankey.maxX, y1);
  }
  if (sequence) {
    grow(sequence.bounds.minX - 10, 0);
    grow(sequence.bounds.maxX + 10, sequence.bounds.maxY);
  }
  if (!Number.isFinite(x1)) {
    x1 = 0;
    y1 = 0;
    x2 = 0;
    y2 = 0;
  }

  // Over everything else, and in the middle of it.
  let heading = "";
  const title =
    typeof options.heading === "string" ? { text: options.heading } : options.heading;
  if (title?.text) {
    const { text, color, at }: Heading = title;
    const font = headingFont(title);
    const { width: w, height: h } = textMetrics().measure(text, font);
    const x = (x1 + x2 - w) / 2 + (at?.x ?? 0);
    const top = y1 - HEADING_GAP - h + (at?.y ?? 0);
    const attrs =
      (font.style ? ` font-style="${font.style}"` : "") +
      (color ? ` style="fill:${esc(color)}"` : "");
    heading = textStack([{ text, font, align: "middle", label: false, attrs }], {
      x,
      width: w,
      top,
    });
    grow(x, top);
    grow(x + w, top + h);
  }

  const width = Math.ceil(x2 - x1 + pad * 2);
  const height = Math.ceil(y2 - y1 + pad * 2);
  const dx = pad - x1;
  const dy = pad - y1;

  // Groups first, behind the connections as well as what they contain: a
  // container with a fill of its own hid every line that ran inside it.
  const drawNodes = (some: AnyNode[]) =>
    some
      .map((node) => {
        const b = boxes.get(node.id);
        if (!b) return "";
        const drawn = `<g data-id="${esc(node.id)}" transform="translate(${n(b.x)},${n(b.y)})">${nodeInner(node, b.w, b.h, ink)}</g>`;
        return linked(drawn, node.data.link as NodeLink | undefined);
      })
      .join("");
  const groupLayer = drawNodes(nodes.filter((node) => isGroup(node)));
  const nodeLayer = drawNodes(nodes.filter((node) => !isGroup(node)));

  const heads = new Set<string>();
  const edgeMarkup = edges
    .map((edge) => {
      const points = routes.get(edge.id);
      if (!points || points.length < 2) return "";
      const { flow } = linkPaint(edge.data, ink.classDefs);
      return `<path class="e${flow ? ` flow-${flow}` : ""}" data-id="${esc(edge.id)}" d="${drawing?.sketch ? sketchLine(drawnPoints(points, CORNER_RADIUS, 22), edge.id) : roundedPolyline(points)}"${edgeAttrs(edge, ink.classDefs, heads)}/>`;
    })
    .join("");

  const labelMarkup = edges
    .map((edge) => {
      const name = names.get(edge.id);
      const { color } = onCanvas(
        { color: linkPaint(edge.data, ink.classDefs).color },
        ink.dark,
        true,
      );
      return name ? edgeLabelMarkup(name.lines, name.at, ink.icons, color, edge.id) : "";
    })
    .join("");

  const endMarkup = ends
    .map(
      ({ text, at, of }) =>
        `<text class="el" data-for="${esc(of)}" x="${n(at.x)}" y="${n(at.y)}" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`,
    )
    .join("");

  const style = [
    `.sf{fill:${c.nodeFill};stroke:${c.nodeStroke};stroke-width:${BOX_MODEL_BORDER};vector-effect:non-scaling-stroke}`,
    `.so{fill:${c.nodeStroke}}`,
    `.sg{fill:none;stroke:none;stroke-width:${BOX_MODEL_BORDER}}`,
    `.sl{fill:none;stroke:${c.nodeStroke};stroke-width:${BOX_MODEL_BORDER}}`,
    `.gf{${wash(TINTS.group)};stroke:${c.nodeStroke};stroke-width:1.5;stroke-dasharray:6 4}`,
    `.gf-solid{${wash(TINTS.groupSolid)};stroke-dasharray:none}`,
    `.gf-plain{fill:none;stroke:${c.border};stroke-width:1;stroke-dasharray:none}`,
    ...(own
      ? [
          `.gf{fill:${own.groupFill};fill-opacity:1;stroke:${own.groupStroke};stroke-width:1;stroke-dasharray:none}`,
          `.sf,.sl{stroke-width:${weight}}`,
        ]
      : []),
    ...(drawing?.sketch
      ? [
          `.gb,.bh>.sf,.bh>.c4{stroke:none!important}`,
          `.c4l{fill:none;stroke:${C4_COLOURS.stroke}}`,
          `.c4l-ext{stroke:${C4_COLOURS.externalStroke}}`,
          `.sk{stroke-width:1.3;stroke-linecap:round}`,
          `.gs{fill:none;stroke:${own?.groupStroke ?? c.nodeStroke};stroke-width:1.1}`,
        ]
      : []),
    `.tt{${wash(own ? { fill: own.nodeStroke, opacity: 0.16 } : TINTS.tableTitle)}}`,
    `.e{fill:none;stroke:${c.edge};stroke-width:${weight ?? EDGE_WEIGHT}}`,
    ...(edges.some((e) => linkPaint(e.data, ink.classDefs).flow)
      ? [
          `@keyframes link-flow{from{stroke-dashoffset:900}}`,
          ...(["slow", "fast"] as const).map(
            (flow) =>
              `.flow-${flow}{stroke-linecap:round;animation:link-flow ${FLOW_SECONDS[flow]}s linear infinite}`,
          ),
          `@media (prefers-reduced-motion:reduce){.e{animation:none}}`,
        ]
      : []),
    `.el{fill:${c.edgeLabel};font-family:${family};font-size:11px}`,
    `.el-bg{fill:${c.edgeLabelBg}}`,
    // Sequence: the lifelines, the frames a block draws, and a note's plate.
    `.lifeline{stroke:${c.border};stroke-width:1.5;stroke-dasharray:4 4}`,
    `.seq-block{fill:none;stroke:${c.textDim};stroke-width:1.5}`,
    `.seq-tag{fill:${c.panel2};stroke:${c.textDim};stroke-width:1}`,
    `.seq-gap{fill:${c.panel2}}`,
    `.seq-note{fill:${SEQ_NOTE.fill};stroke:${SEQ_NOTE.stroke};stroke-width:1}`,
    `.seq-divider{stroke:${c.textDim};stroke-width:1.5;stroke-dasharray:4 4}`,
    `.glyph{stroke:${c.nodeStroke}}`,
    // State markers: a fork bar, a start disc and an end ring are all painted
    // in the text colour rather than the node's.
    `.bar{fill:${c.text}}`,
    `.ring{fill:none;stroke:${c.text};stroke-width:2}`,
    `.c4{fill:${C4_COLOURS.fill};stroke:${C4_COLOURS.stroke};stroke-width:1.5}`,
    `.c4-ext{fill:${C4_COLOURS.externalFill};stroke:${C4_COLOURS.externalStroke}}`,
    `.c4-person{fill:${C4_COLOURS.personFill}}`,
    `.c4-head{fill:${C4_COLOURS.text};opacity:0.85}`,
    // Every label. A C4 element paints its own, being a dark box in both
    // themes; everything else takes the theme's text colour.
    `.t{fill:${c.text}}`,
    // By what is round it, not beside it: few programs but browsers know `~`,
    // and in the others the words were dark on dark.
    `.c4-ink .t{fill:${C4_COLOURS.text}}`,
    `.dim{fill:${c.textDim}}`,
    `.keys{fill:${c.accent}}`,
    `.seq-ink{fill:${SEQ_NOTE.text}}`,
    `.rule{stroke:${c.nodeStroke};stroke-width:1}`,
    `.rule-soft{stroke:${c.border};stroke-width:1}`,
  ].join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
    `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
    // Inherited by whatever names neither: an icon drawn in `currentColor`
    // was black on the dark ground, a chart's title in the reader's serif.
    `color="${c.text}" font-family="${esc(NODE_FONT.family)}">` +
    `<style>${style}</style>` +
    // Every marker, not only the arrowhead: a class diagram's edges end in
    // diamonds and an ER diagram's in crow's feet, and the same table draws
    // them for the canvas.
    `<defs>${markerDefs(c.edge, c.markerHollow, heads)}</defs>` +
    (options.background === false ? "" : `<rect width="100%" height="100%" fill="${c.bg}"/>`) +
    // Labels last: a connection may run behind a box, but what it is called
    // has to stay readable, which is also the order the canvas paints in.
    `<g transform="translate(${n(dx)},${n(dy)})">${sequence ? sequence.markup : sankey ? sankey.markup : git ? inHand(git.markup) : (mindmap ?? groupLayer + edgeMarkup + nodeLayer + labelMarkup + endMarkup)}${heading}</g>` +
    `</svg>`
  );
}
