import { useState } from "react";
import { Label } from "./Label";
import { useRename } from "./useRename";
import { useGraphView } from "./useGraphView";
import { labelPlaceOf, labelStyleOf, readableLabel, styleProps } from "../model/nodeStyle";
import { NodeResizer, useInternalNode, type NodeProps } from "@xyflow/react";
import type { Shape, ShapeNode as ShapeNodeType } from "../model/types";
import { IMG_SIZE, defaultSize } from "../model/types";
import { GROUP_MIN, useGraphStore } from "../store";
import { laidOutFromOrder } from "../model/diagram";
import { NodeResize } from "./NodeResize";
import { IconView } from "./ArchView";
import { NodeLinkMark } from "./NodeLinkMark";
import { SideHandles } from "./SideHandles";
import { isOpen, isWordless, labelDrop } from "../render/namedShapes";
import { pointsAttr, shapeGeometry } from "../render/shapes";
import { COMPACT_SHAPE } from "../render/boxModel";
import { onCanvas, onFilled } from "../render/ground";
import { iconInk } from "../model/nodeStyle";
import { iconLayout } from "../measureNode";
import { isIconNode, plateShape } from "../render/iconNode";
import { HandFrame } from "./HandFrame";
import { isLight } from "../render/paint";
import { useCanvasTheme, useDrawing } from "./useDrawing";
import { handLoaded } from "../byHand";
import "./shapeIcon.css";

/**
 * The canvas's adapter over `render/shapes.ts`.
 *
 * The geometry itself lives there, so that the renderer which emits SVG as a
 * string draws the same hexagon this does. All that is left here is turning a
 * primitive into an element and hanging the right class on it.
 */
/**
 * A node's picture, or the space it would take when it cannot be had.
 *
 * A picture is a link, and a link can fail: an imported drawing's icons on
 * a site the page may not load from, or one that has gone. The browser's
 * broken-image glyph in its place read as the import being broken; the
 * space, kept the picture's size so nothing round it moves, reads as what it
 * is — a picture that is not here.
 */
function Picture({ src, width, height }: { src: string; width: number; height: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) {
    return (
      <span className="shape-image missing" style={{ width, height }} aria-hidden="true" />
    );
  }
  return (
    <img
      className="shape-image"
      src={src}
      alt=""
      width={width}
      height={height}
      draggable={false}
      onError={() => setFailed(src)}
    />
  );
}

const SHAPE_CLASS = {
  // `.shape-fill` is the body and takes a node's custom colours;
  // `.shape-line` is detail drawn over it and is never filled.
  fill: { className: "shape-fill", vectorEffect: "non-scaling-stroke" },
  solid: { className: "shape-fill shape-solid", vectorEffect: "non-scaling-stroke" },
  ghost: { className: "shape-ghost" },
  line: { className: "shape-line", fill: "none" },
} as const;

export function ShapeDrawing({
  shape,
  w,
  h,
  seed,
}: {
  shape: Shape;
  w: number;
  h: number;
  /** Drawn by hand, this one's own way of being off. */
  seed?: string;
}) {
  const drawing = useDrawing();
  const hand = handLoaded();
  if (seed !== undefined && drawing?.sketch && hand) {
    return (
      <g className="sketched">
        <ShapeDrawing shape={shape} w={w} h={h} />
        {shapeGeometry(shape, w, h).map((p, i) =>
          p.paint === "ghost" ? null : (
            <path key={i} className="shape-stroke" d={hand.sketchPath(hand.pathOf(p), seed)} />
          ),
        )}
      </g>
    );
  }
  return (
    <g>
      {shapeGeometry(shape, w, h).map((p, i) => {
        const common = SHAPE_CLASS[p.paint];
        switch (p.kind) {
          case "rect":
            return (
              <rect
                key={i}
                x={p.x}
                y={p.y}
                width={p.width}
                height={p.height}
                {...(p.rx !== undefined ? { rx: p.rx } : {})}
                {...common}
                {...(p.edgeless ? { className: "shape-fill edgeless" } : {})}
              />
            );
          case "ellipse":
            return <ellipse key={i} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} {...common} />;
          case "polygon":
            return <polygon key={i} points={pointsAttr(p.points)} {...common} />;
          case "path":
            return <path key={i} d={p.d} {...common} />;
          case "line":
            return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} {...common} />;
        }
      })}
    </g>
  );
}

/** A node's own colours, as the variables the stylesheet paints a shape with. */
const customPaint = (s: { fill?: string; stroke?: string; strokeWidth?: string }) =>
  ({
    ...(s.fill ? { "--custom-fill": s.fill } : {}),
    ...(s.stroke ? { "--custom-stroke": s.stroke } : {}),
    ...(s.strokeWidth ? { "--custom-stroke-width": s.strokeWidth } : {}),
  }) as React.CSSProperties;

export function ShapeNodeView({ id, data, selected }: NodeProps<ShapeNodeType>) {
  const classDefs = useGraphStore((s) => s.classDefs);
  // A block diagram's block is as big as its grid cells: nothing to drag.
  const fixedSize = useGraphStore((s) => laidOutFromOrder(s.kind));
  // The shape is drawn from real numbers rather than stretched, so a resized
  // diamond keeps its points sharp instead of scaling its strokes with it.
  //
  // Read from the node's own style, not from the `width` prop: that one is
  // the *measured* size, which is measured from the box this style produces.
  // Feeding it back in would make the element its own input, and one stray
  // pixel of rounding would then compound on every render.
  const style = useInternalNode(id)?.style;
  // A picture does not enlarge the box: it is fitted into whatever size the
  // node has, default or chosen. See `.shape-image` in the stylesheet.
  const fallback = defaultSize(data.shape, data.direction);
  const w = Number(style?.width ?? fallback.width);
  const h = Number(style?.height ?? fallback.height);
  const stated = styleProps([
    ...(data.classes ?? []).flatMap((c) => classDefs[c] ?? []),
    ...(data.styles ?? []),
  ]);
  const icon = isIconNode(data)
    ? iconLayout(data, style?.width == null ? undefined : { width: w, height: h })
    : null;
  // A name beside its plate takes no colour from the plate's fill.
  const custom = icon ? stated : readableLabel(stated);
  // A picture with its frame switched off has no box to be fitted into, so
  // the node is the size of what it shows rather than a 160×54 rectangle
  // standing 50px clear of a 60px logo — which is also where the selection
  // outline and the arriving edges would otherwise stop. A size actually
  // chosen for the node still wins; dragging a handle chooses one.
  const bare =
    icon !== null || (Boolean(data.img) && custom.fill === "none" && custom.stroke === "none");
  // Words with no box: no fill and no stroke. draw.io lets these run past
  // the box they were given, and imported ones are sized that tightly — so
  // with the usual padding, and clipped to the box, a caption read "Gateway
  // (to On-". They keep the words whole instead.
  const unboxed = (v?: string) => v === "none" || v === "transparent";
  const pictured = Boolean(data.img) || icon !== null;
  const textOnly = !pictured && unboxed(custom.fill) && unboxed(custom.stroke);
  const fitted = bare && style?.width == null;
  // A brace or a block of text: nothing behind the words either.
  const open = !pictured && isOpen(data.shape) && (!custom.fill || unboxed(custom.fill));
  const drop = pictured ? 0 : labelDrop(data.shape, w, h);
  // What the label is drawn with — and the rename field too, since it stands
  // in for the label and a field two sizes off the text it replaces is a
  // node that changes shape the moment you double-click it.
  const dark = !isLight(useCanvasTheme());
  // Among the nodes of the drawing this one is in — the open document's, or
  // a preview's. Asked of the open document always, a node in the import
  // preview was never found standing on anything, so every caption there was
  // turned pale for the dark canvas and vanished on the pale box under it.
  const onPanel = onFilled(useGraphView().nodes).has(id);
  const labelStyle = labelStyleOf(
    onCanvas(custom, dark, (textOnly || bare || open) && !onPanel),
  );
  const iconColour =
    icon &&
    onCanvas({ color: iconInk(stated, icon.form !== null) }, dark, !icon.form && !onPanel)
      .color;

  // Renaming, shared with every other family. A flowchart label may hold a
  // second line, and mermaid spells one `<br>`.
  // The field is painted with the node's own fill, so a label coloured to
  // read on that fill still reads while it is typed. On the canvas's
  // background instead, the dark text an imported pale box carries was black
  // on black.
  const fieldFill =
    !icon && custom.fill && custom.fill !== "none" && custom.fill !== "transparent"
      ? ({ "--rename-bg": custom.fill } as React.CSSProperties)
      : {};
  const rename = useRename(id, data.label, {
    multiline: true,
    style: { ...labelStyle, ...fieldFill },
    // Not a picture's caption: that is written in `@{ label: … }`, where
    // Mermaid takes no markdown string.
    ...(data.img || data.icon ? {} : { formatting: { markdown: Boolean(data.markdown) } }),
  });

  // A node made smaller than the label's padding allows — draw.io's 40×20
  // tags, `AV11` and `TO01`, are everywhere in imported diagrams — had a few
  // pixels left for its text, broke the one word into a letter a line, and
  // showed the first letter. `.compact` gives the words the room instead.
  const compact = style?.width != null && (w < COMPACT_SHAPE.width || h < COMPACT_SHAPE.height);

  return (
    <div
      className={
        `shape-node${selected ? " selected" : ""}${bare ? " bare" : ""}${open ? " open" : ""}` +
        (style?.width == null ? "" : " sized") +
        (compact ? " compact" : "") +
        (textOnly ? " text-only" : "")
      }
      style={
        fitted ? undefined : { width: w, height: h, ...(pictured ? {} : labelPlaceOf(custom)) }
      }
      onDoubleClick={rename.begin}
    >
      <NodeResize id={id} visible={selected && !fixedSize} picture={bare} />
      {/* Nothing to draw when the frame is off — and drawing it anyway would
          put a shape back on selection, since `.shape-node.selected` colours
          the outline the fill and stroke had blanked. */}
      {!bare && (
        <svg width={w} height={h} className="shape-svg" style={customPaint(custom)}>
          <ShapeDrawing shape={data.shape} w={w} h={h} seed={id} />
        </svg>
      )}
      {/* A node with a picture keeps it while its name is being typed: the
          field stands in for the words, not for the whole node. Renaming one
          used to blank the picture and, with no frame to hold the shape open,
          leave a lone text box where the icon had been.

          The field is inside the label in every case. Outside it, it lost
          the label's type size and came up in the browser's own sixteen
          pixels — the words grew the moment they were double-clicked, and
          there was no telling what they would look like once done. */}

      <div
        className={`shape-label${pictured ? ` with-image pos-${data.imgPos ?? "b"}` : ""}`}
        style={drop ? { ...labelStyle, top: drop } : labelStyle}
      >
        {/* Mermaid's image shape, drawn the way mermaid draws it: the
              picture from its URL, the label above or below. Loaded from the
              network on purpose — that URL is the whole point of the shape,
              since it is what makes the icon appear in other tools too. */}
        {data.img && (
          <Picture
            src={data.img}
            width={data.imgWidth ?? IMG_SIZE}
            height={data.imgHeight ?? IMG_SIZE}
          />
        )}
        {icon && (
          <div
            className="shape-icon"
            style={{
              width: icon.plate,
              height: icon.plate,
              ...(iconColour ? { color: iconColour } : {}),
            }}
          >
            {icon.form && (
              <svg
                width={icon.plate}
                height={icon.plate}
                className="shape-svg"
                style={customPaint(custom)}
              >
                <ShapeDrawing shape={plateShape(icon.form)} w={icon.plate} h={icon.plate} />
              </svg>
            )}
            <IconView name={data.icon!} size={icon.icon} />
          </div>
        )}
        {rename.editing ? (
          rename.field
        ) : icon && !data.label.trim() ? null : pictured || !isWordless(data.shape) ? (
          <span>
            <Label text={data.label} markdown={data.markdown} />
          </span>
        ) : null}
      </div>
      <NodeLinkMark link={data.link} />
      <SideHandles />
    </div>
  );
}

export function GroupNodeView({
  id,
  data,
  selected,
}: NodeProps<import("../model/types").GroupNode>) {
  const resizeEnd = useGraphStore((s) => s.onNodeDragStop);
  const setNodeSize = useGraphStore((s) => s.setNodeSize);
  // A block diagram's group is as big as its grid: nothing to drag.
  const fixedSize = useGraphStore((s) => laidOutFromOrder(s.kind));
  // A container's name is a flowchart subgraph title, which mermaid lets
  // hold a `<br>` like any other flowchart label.
  const rename = useRename(id, data.label, {
    multiline: true,
    formatting: { markdown: Boolean(data.markdown) },
  });
  // The colours the diagram gives it — a `style` on the subgraph, a draw.io
  // panel's own. Without them, every imported panel was the same faint
  // tint, and a card stacked on another showed the one behind through it.
  const classDefs = useGraphStore((s) => s.classDefs);
  const custom = readableLabel(
    styleProps([
      ...(data.classes ?? []).flatMap((c) => classDefs[c] ?? []),
      ...(data.styles ?? []),
    ]),
  );
  const dark = !isLight(useCanvasTheme());
  const onPanel = onFilled(useGraphView().nodes).has(id);
  const shown = onCanvas(
    custom,
    dark,
    (!custom.fill || /^(none|transparent)$/.test(custom.fill)) && !onPanel,
  );
  const paint = {
    ...(custom.fill ? { "--group-fill": custom.fill } : {}),
    ...(custom.stroke
      ? { "--group-stroke": custom.stroke === "none" ? "transparent" : custom.stroke }
      : {}),
    ...(shown.color ? { "--group-text": shown.color } : {}),
  } as React.CSSProperties;
  const painted = Boolean(custom.fill || custom.stroke) && !custom.strokeDasharray;
  // Its title set as the diagram sets it: the type, and where along the
  // strip it stands — centred, as draw.io centres a container's name unless
  // told otherwise.
  const titleStyle: React.CSSProperties = {
    ...labelStyleOf(shown),
    ...(custom.textAlign === "center"
      ? { justifyContent: "center" }
      : custom.textAlign === "right"
        ? { justifyContent: "flex-end" }
        : {}),
  };
  return (
    <div
      className={
        `group-node${selected ? " selected" : ""}` +
        (painted ? " painted" : "") +
        (data.style?.look && data.style.look !== "boxed" ? ` ${data.style.look}` : "")
      }
      style={paint}
    >
      <HandFrame id={id} />
      <NodeResizer
        isVisible={selected && !fixedSize && !data.style?.locked}
        minWidth={GROUP_MIN.width}
        minHeight={GROUP_MIN.height}
        onResize={(_, p) => setNodeSize(id, p.width, p.height, p.x, p.y)}
        onResizeEnd={() => resizeEnd()}
      />
      {/* A container names itself in a header strip, and carries the icon
          mermaid already lets it declare — `group vnet(logos:azure)[VNet]`.
          It is how draw.io labels an Azure or AWS container, and without it
          the only difference between two nested boxes was their wording. */}
      {/* Double-clicking the strip renames the container; double-clicking
          its middle is a click on the canvas inside it, which is where a new
          node goes. */}
      <div className="group-title" style={titleStyle} onDoubleClick={rename.begin}>
        {data.icon && <IconView name={data.icon} size={15} />}
        {rename.editing ? (
          rename.field
        ) : (
          <span>
            <Label text={data.label} markdown={data.markdown} />
          </span>
        )}
      </div>
      <SideHandles />
    </div>
  );
}
