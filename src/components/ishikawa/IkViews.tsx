import type { NodeProps } from "@xyflow/react";
import type { IkBonesNode, IkNodeNode } from "../../model/types";
import { useRename } from "../useRename";
import { IK_FONTS } from "../../render/ishikawa";
import { ByHand } from "../ByHand";
import { HandFrame } from "../HandFrame";
import "./ishikawa.css";

/**
 * A fishbone on the canvas: adapters over `render/ishikawa.ts`, which the
 * SVG export draws with too. The spine and bones are one picture behind the
 * rest, placed by the layout; the effect, categories and causes are the
 * nodes — picked, renamed, deleted — on top of it.
 */
export function IkBonesView({
  id,
  data,
  positionAbsoluteX,
  positionAbsoluteY,
  width,
  height,
}: NodeProps<IkBonesNode>) {
  return (
    <svg
      className="ik-bones"
      width={width}
      height={height}
      viewBox={`${positionAbsoluteX} ${positionAbsoluteY} ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {data.strokes.map((s, i) => (
          <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} className={`ik-${s.role}`} />
        ))}
        {data.strokes
          .filter((s) => s.role === "spine")
          .map((s, i) => (
            <path key={`h${i}`} d={`M${s.x2},${s.y2} l-12,-6 v12 Z`} className="ik-arrow" />
          ))}
      </ByHand>
    </svg>
  );
}

export function IkNodeView({ id, data, selected }: NodeProps<IkNodeNode>) {
  const rename = useRename(id, data.label);
  const font =
    data.role === "head"
      ? IK_FONTS.head
      : data.role === "category"
        ? IK_FONTS.category
        : IK_FONTS.cause;
  return (
    <div
      className={`ik-node ik-${data.role} nopan${selected ? " selected" : ""}`}
      style={{ fontSize: font.size, fontWeight: font.weight }}
      onDoubleClick={rename.begin}
    >
      {data.role !== "cause" && <HandFrame id={id} border={1.5} />}
      {rename.editing ? rename.field : data.label}
    </div>
  );
}
