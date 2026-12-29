import { useEffect } from "react";
import {
  BaseEdge,
  Handle,
  Position,
  useInternalNode,
  useUpdateNodeInternals,
  type EdgeProps,
  type NodeProps,
} from "@xyflow/react";
import type { EmFrameNode, EmLanesNode, FlowEdge } from "../../model/types";
import { useRename } from "../useRename";
import {
  EM,
  EM_COLOURS,
  EM_FONTS,
  arrowHead,
  relationLine,
  splitName,
} from "../../render/eventmodeling";
import { ByHand } from "../ByHand";
import { useHandLine } from "../useHand";
import { HandFrame } from "../HandFrame";
import "./eventmodeling.css";

/**
 * An event model on the canvas: adapters over `render/eventmodeling.ts`,
 * which the SVG export draws with too. The lanes are one picture behind the
 * frames, placed by the layout; the frames are the nodes — picked, renamed,
 * connected, deleted — on top of it.
 */
export function EmLanesView({ id, data, width, height }: NodeProps<EmLanesNode>) {
  return (
    <svg
      className="em-lanes"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {data.lanes.map((l, i) => (
          <g key={i}>
            <rect
              x={0}
              y={l.y}
              width={data.width}
              height={l.height}
              rx={3}
              className="em-lane"
            />
            <text
              x={EM.labelX}
              y={l.y + EM.labelY}
              className="em-lane-label"
              style={{ fontSize: EM_FONTS.lane.size, fontWeight: EM_FONTS.lane.weight }}
            >
              {l.label}
            </text>
          </g>
        ))}
      </ByHand>
    </svg>
  );
}

export function EmFrameView({ id, data, selected }: NodeProps<EmFrameNode>) {
  const rename = useRename(id, data.label);
  // The box is the layout's, so it does not change size when this view
  // replaces the empty slot, and React Flow would never find the handles:
  // it is told (see the sankey's bars).
  const update = useUpdateNodeInternals();
  useEffect(() => update(id), [id, update]);
  const c = EM_COLOURS[data.entity];
  return (
    <div
      className={`em-frame nopan${selected ? " selected" : ""}${data.reset ? " reset" : ""}`}
      style={{ background: c.fill, borderColor: c.stroke, padding: EM.boxPad }}
      onDoubleClick={rename.begin}
    >
      <HandFrame id={id} border={1} colour={c.stroke} />
      <div
        className="em-name"
        style={{ fontSize: EM_FONTS.name.size, fontWeight: EM_FONTS.name.weight }}
      >
        {rename.editing ? rename.field : splitName(data.label).name}
      </div>
      {data.data && (
        <pre className="em-data" style={{ fontSize: EM_FONTS.data.size }}>
          {data.data}
        </pre>
      )}
      <Handle type="target" id="t" position={Position.Left} className="em-handle" />
      <Handle type="source" id="s" position={Position.Right} className="em-handle" />
    </div>
  );
}

/** A relation: a straight line between two frames, as Mermaid draws it. */
export function EmRelation({ id, source, target, selected }: EdgeProps<FlowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const line = useHandLine();
  if (!from || !to) return null;
  const box = (n: typeof from) => ({
    x: n.internals.positionAbsolute.x,
    y: n.internals.positionAbsolute.y,
    w: Number(n.width ?? n.measured.width ?? 0),
    h: Number(n.height ?? n.measured.height ?? 0),
  });
  const l = relationLine(box(from), box(to));
  return (
    <>
      <BaseEdge
        id={id}
        path={line(`M${l.x1},${l.y1} L${l.x2},${l.y2}`, id)}
        className={`em-rel${selected ? " selected" : ""}`}
      />
      <path d={arrowHead(l)} className={`em-head${selected ? " selected" : ""}`} />
    </>
  );
}
