import type { NodeProps } from "@xyflow/react";
import type { TvNodeNode, TvTreeNode } from "../../model/types";
import { useRename } from "../useRename";
import { TV } from "../../render/treeview";
import { ByHand } from "../ByHand";
import "./treeview.css";

/**
 * A tree view on the canvas: the lines, descriptions and highlights are one
 * picture behind; the names are the nodes — picked, renamed, deleted with
 * what is under them. Geometry from `render/treeview.ts`, which the SVG
 * export draws with too.
 */
export function TvTreeView({ id, data, width, height }: NodeProps<TvTreeNode>) {
  const p = data.picture;
  return (
    <svg
      className="tvc-tree"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {p.bands.map((b, i) => (
          <rect
            key={`b${i}`}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={3}
            className="tvc-band"
          />
        ))}
        {p.lines.map((l, i) => (
          <line key={i} {...l} className="tvc-line" strokeWidth={TV.line} />
        ))}
        {p.descs.map((d, i) => (
          <text
            key={`d${i}`}
            x={d.x}
            y={d.y}
            dominantBaseline="middle"
            className="tvc-desc"
            fontSize={TV.font}
          >
            {d.text}
          </text>
        ))}
      </ByHand>
    </svg>
  );
}

export function TvNodeView({ id, data, selected }: NodeProps<TvNodeNode>) {
  const rename = useRename(id, data.label);
  return (
    <div
      className={`tvc-node nopan${data.dir ? " dir" : ""}${selected ? " selected" : ""}`}
      style={{ fontSize: TV.font, paddingLeft: TV.padX }}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      {data.icon && <span className={`tvc-icon${data.dir ? " dir" : ""}`} aria-hidden="true" />}
      {rename.editing ? rename.field : data.label}
    </div>
  );
}
