import { useEffect } from "react";
import {
  BaseEdge,
  useInternalNode,
  useUpdateNodeInternals,
  type EdgeProps,
  type NodeProps,
} from "@xyflow/react";
import type { FlowEdge, MindmapNode } from "../../model/types";
import { Label } from "../Label";
import { SideHandles } from "../SideHandles";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import {
  branchColours,
  linkPath,
  linkWidth,
  mindmapFont,
  shapePath,
} from "../../render/mindmap";
import { ByHand } from "../ByHand";
import { useHandLine } from "../useHand";
import "./mindmap.css";

/**
 * A mindmap idea on the canvas: an adapter over `render/mindmap.ts`, which
 * the SVG export draws with too — the outline, the type size and the branch
 * colour all come from there, handed to the stylesheet as custom properties.
 */
export function MindmapNodeView({ id, data, selected, width, height }: NodeProps<MindmapNode>) {
  const rename = useRename(id, data.label, {
    multiline: true,
    formatting: { markdown: Boolean(data.markdown) },
  });
  const theme = useCanvasTheme();
  const w = width ?? 120;
  const h = height ?? 40;
  // This view arrives after the node did (it is loaded on demand), and the
  // node's size never changes when it does, so React Flow would not look for
  // the handles again — and links with no handles to attach to are not drawn.
  const updateInternals = useUpdateNodeInternals();
  useEffect(() => updateInternals(id), [id, updateInternals]);
  const font = mindmapFont(data.depth);
  const colour = branchColours(data.branch, theme, data.own);
  return (
    <div
      // `nopan`: React Flow gives a draggable node this class, and these are
      // not draggable — without it the canvas's zoom takes the double-click
      // that should rename, zooms in, and stops it reaching this node.
      className={`mm-node nopan mm-${data.shape}${data.depth === 0 ? " mm-root" : ""}${
        selected ? " selected" : ""
      }${data.classes?.length ? ` ${data.classes.map((c) => `mm-class-${c}`).join(" ")}` : ""}`}
      style={
        {
          width: w,
          height: h,
          fontSize: font.size,
          fontWeight: font.weight,
          "--mm": colour.line,
          "--mm-fill": data.depth === 0 ? colour.rootFill : colour.fill,
        } as React.CSSProperties
      }
      onDoubleClick={rename.begin}
    >
      <svg className="mm-outline" width={w} height={h} aria-hidden="true">
        <ByHand id={id}>
          <path d={shapePath(data.shape, w, h)} />
        </ByHand>
      </svg>
      <span className="mm-label">
        {data.icon && (
          <span className="mm-icon" title={data.icon} aria-hidden="true">
            ◆
          </span>
        )}
        {/* Its own box, so the gap between icon and words is not also put
            between a bold word and the next. */}
        <span className="mm-text">
          {rename.editing ? rename.field : <Label text={data.label} markdown={data.markdown} />}
        </span>
      </span>
      <SideHandles />
    </div>
  );
}

/** The link from a node to its child, as `render/mindmap.ts` draws it. */
export function MindmapEdge({ id, source, target }: EdgeProps<FlowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const line = useHandLine();
  const theme = useCanvasTheme();
  if (!from || !to) return null;
  const parent = from.data as MindmapNode["data"];
  const child = to.data as MindmapNode["data"];
  const box = (n: typeof from) => ({
    x: n.internals.positionAbsolute.x,
    y: n.internals.positionAbsolute.y,
    w: n.measured.width ?? 0,
    h: n.measured.height ?? 0,
  });
  return (
    <BaseEdge
      id={id}
      path={line(linkPath(box(from), box(to), parent.shape, child.shape), id)}
      className="mm-edge"
      // Nothing to click on a link: it is not selectable, and a hit area
      // would lie over the bare ideas it starts from.
      interactionWidth={0}
      style={{
        stroke: branchColours(child.branch, theme, child.own).line,
        strokeWidth: linkWidth(child.depth),
      }}
    />
  );
}
