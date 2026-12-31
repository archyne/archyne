import {
  BaseEdge,
  Handle,
  Position,
  useInternalNode,
  type EdgeProps,
  type NodeProps,
} from "@xyflow/react";
import type { FlowEdge, GitBranchNode, GitCommitNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { inkOn } from "../../render/paint";
import { useGraphStore } from "../../store";
import {
  GT,
  GT_FONTS,
  commitParts,
  laneColour,
  linkPath,
  shownTag,
  type Part,
} from "../../render/gitgraph";
import { useHandLine } from "../useHand";
import "./gitCanvas.css";
import { useRemeasure } from "../useRemeasure";

/**
 * A git graph on the canvas: adapters over `render/gitgraph.ts`, which the
 * SVG export draws with too — every mark, colour and turn comes from there,
 * and every place from the layout in `kinds/gitgraph.ts`.
 */

/** One part of a commit's mark, as JSX. */
function PartView({ part }: { part: Part }) {
  if (part.tag === "circle") {
    return (
      <circle
        cx={part.cx}
        cy={part.cy}
        r={part.r}
        fill={part.fill}
        stroke={part.stroke}
        strokeWidth={part.stroke ? 2 : undefined}
      />
    );
  }
  if (part.tag === "rect") {
    return <rect x={part.x} y={part.y} width={part.w} height={part.h} fill={part.fill} />;
  }
  return <path d={part.d} stroke={part.stroke} strokeWidth={1.5} fill="none" />;
}

/**
 * The node's handles: one, in the middle, where every link meets it. Not a
 * place to start a connection — a link here is history, made by a step.
 * The box is the layout's, so it does not change size when this view
 * replaces the empty slot, and React Flow would never find the handle: it is
 * told (see the sankey's bars).
 */
function useCentreHandle(id: string) {
  useRemeasure(id);
  return (
    <Handle
      type="source"
      id="c"
      position={Position.Right}
      isConnectable={false}
      className="gtc-handle"
    />
  );
}

export function GitCommitView({ id, data, selected }: NodeProps<GitCommitNode>) {
  const theme = useCanvasTheme();
  const vertical = useGraphStore((s) => s.direction !== "LR" && s.direction !== "RL");
  const rename = useRename(id, data.label, { byName: true });
  const colour = laneColour(data.lane, theme);
  const handle = useCentreHandle(id);
  const r = GT.r;
  return (
    <div
      className={`gtc-commit nopan${selected ? " selected" : ""}`}
      // A copy goes by the commit it is of.
      onDoubleClick={data.kind === "pick" ? undefined : rename.begin}
    >
      <svg
        width={r * 2}
        height={r * 2}
        viewBox={`${-r} ${-r} ${r * 2} ${r * 2}`}
        aria-hidden="true"
      >
        {commitParts(data.kind, data.commitType, colour, theme).map((part, i) => (
          <PartView key={i} part={part} />
        ))}
      </svg>
      {shownTag(data) && (
        <span
          className="gtc-tag"
          style={{ fontSize: GT_FONTS.tag.size, ["--gt" as string]: colour }}
        >
          {shownTag(data)}
        </span>
      )}
      <span
        className={`gtc-id${vertical ? " beside" : ""}`}
        style={{ fontSize: GT_FONTS.id.size }}
      >
        {rename.editing ? rename.field : data.label}
      </span>
      {handle}
    </div>
  );
}

export function GitBranchView({ id, data, selected }: NodeProps<GitBranchNode>) {
  const theme = useCanvasTheme();
  const direction = useGraphStore((s) => s.direction);
  const rename = useRename(id, data.label, { byName: true });
  const colour = laneColour(data.lane, theme);
  const lane =
    direction === "TB" || direction === "TD"
      ? { top: "100%", left: "50%", width: 2, height: data.length, marginLeft: -1 }
      : direction === "BT"
        ? { bottom: "100%", left: "50%", width: 2, height: data.length, marginLeft: -1 }
        : { left: "100%", top: "50%", height: 2, width: data.length, marginTop: -1 };
  return (
    <div
      className={`gtc-branch nopan${selected ? " selected" : ""}`}
      style={
        {
          ["--gt" as string]: colour,
          color: inkOn(colour),
          fontSize: GT_FONTS.branch.size,
        } as React.CSSProperties
      }
      onDoubleClick={data.first ? undefined : rename.begin}
    >
      <span className="gtc-lane" style={lane} aria-hidden="true" />
      {rename.editing ? rename.field : data.label}
    </div>
  );
}

/** A link between two commits: along a lane, or turning between two. */
export function GitLink({ id, source, target, data }: EdgeProps<FlowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const theme = useCanvasTheme();
  const line = useHandLine();
  const vertical = useGraphStore((s) => s.direction !== "LR" && s.direction !== "RL");
  const gt = data?.gt;
  if (!from || !to || !gt) return null;
  const centre = (n: typeof from) => ({
    x: n.internals.positionAbsolute.x + GT.r,
    y: n.internals.positionAbsolute.y + GT.r,
  });
  return (
    <BaseEdge
      id={id}
      path={line(linkPath(centre(from), centre(to), gt.cross ?? "target", vertical), id)}
      interactionWidth={0}
      style={{
        stroke: laneColour(gt.lane, theme),
        strokeWidth: 2,
        ...(gt.mode === "pick" ? { strokeDasharray: "4 4" } : {}),
      }}
    />
  );
}
