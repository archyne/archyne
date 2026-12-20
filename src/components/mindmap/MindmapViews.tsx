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
import { fontFor } from "../../model/kinds/mindmap";
import { shapePath } from "./shapes";
import "./mindmap.css";

/** Eight branch colours, as Mermaid cycles its section colours. */
const BRANCHES = 8;

function branchClass(branch: number): string {
  return branch < 0 ? "mm-root" : `mm-b${branch % BRANCHES}`;
}

export function MindmapNodeView({ id, data, selected, width, height }: NodeProps<MindmapNode>) {
  const rename = useRename(id, data.label, {
    multiline: true,
    formatting: { markdown: Boolean(data.markdown) },
  });
  const w = width ?? 120;
  const h = height ?? 40;
  // This view arrives after the node did (it is loaded on demand), and the
  // node's size never changes when it does, so React Flow would not look for
  // the handles again — and links with no handles to attach to are not drawn.
  const updateInternals = useUpdateNodeInternals();
  useEffect(() => updateInternals(id), [id, updateInternals]);
  const font = fontFor(data.depth);
  return (
    <div
      // `nopan`: React Flow gives a draggable node this class, and these are
      // not draggable — without it the canvas's zoom takes the double-click
      // that should rename, zooms in, and stops it reaching this node.
      className={`mm-node nopan mm-${data.shape} ${branchClass(data.branch)}${selected ? " selected" : ""}${
        data.classes?.length ? ` ${data.classes.map((c) => `mm-class-${c}`).join(" ")}` : ""
      }`}
      style={{ width: w, height: h, fontSize: font.size, fontWeight: font.weight }}
      onDoubleClick={rename.begin}
    >
      <svg className="mm-outline" width={w} height={h} aria-hidden="true">
        <path d={shapePath(data.shape, w, h)} />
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

/**
 * The link from a node to its child: a curve leaving the parent on the side
 * the child is on, and arriving at the child's near side — so a branch on
 * the left grows leftwards. Thicker near the root, as Mermaid draws it, and
 * in the colour of the branch.
 */
export function MindmapEdge({ id, source, target }: EdgeProps<FlowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from || !to) return null;
  const fw = from.measured.width ?? 0;
  const fh = from.measured.height ?? 0;
  const tw = to.measured.width ?? 0;
  const th = to.measured.height ?? 0;
  const fx = from.internals.positionAbsolute.x;
  const fy = from.internals.positionAbsolute.y;
  const tx = to.internals.positionAbsolute.x;
  const ty = to.internals.positionAbsolute.y;
  const rightward = tx + tw / 2 >= fx + fw / 2;
  const sx = rightward ? fx + fw : fx;
  // A bare node is its underline, so links leave from and reach the line.
  const parentData = from.data as MindmapNode["data"];
  const sy = parentData.shape === "default" ? fy + fh - 1 : fy + fh / 2;
  const ex = rightward ? tx : tx + tw;
  const childData = to.data as MindmapNode["data"];
  const ey = childData.shape === "default" ? ty + th - 1 : ty + th / 2;
  const bend = Math.max(24, Math.abs(ex - sx) / 2);
  const path = `M ${sx},${sy} C ${sx + (rightward ? bend : -bend)},${sy} ${ex + (rightward ? -bend : bend)},${ey} ${ex},${ey}`;
  const depth = childData.depth;
  return (
    <BaseEdge
      id={id}
      path={path}
      className={`mm-edge ${branchClass(childData.branch)}`}
      // Nothing to click on a link: it is not selectable, and a hit area
      // would lie over the bare ideas it starts from.
      interactionWidth={0}
      style={{ strokeWidth: Math.max(1.5, 5 - depth) }}
    />
  );
}
