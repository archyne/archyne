import { useEffect } from "react";
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import type { VnAreaNode, VnPictureNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { themeOf } from "../../render/paint";
import { VN, vnColour } from "../../render/venn";
import { HandFrame } from "../HandFrame";
import "./venn.css";

/**
 * A Venn diagram on the canvas: each set a circle in its colour, its name
 * where venn.js puts it; each written overlap its label where the circles
 * cross; the title, styled overlaps and text nodes one picture behind.
 */
export function VnPictureView({ data, width, height }: NodeProps<VnPictureNode>) {
  return (
    <svg
      className="vnc-picture"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {data.fills.map((f, i) => (
        <path key={i} d={f.path} transform={`translate(0 ${f.dy})`} fill={f.fill} />
      ))}
      {data.title && (
        <text
          x={data.w / 2}
          y={16}
          textAnchor="middle"
          dominantBaseline="middle"
          className="vnc-title"
          fontSize={16}
        >
          {data.title}
        </text>
      )}
      {data.texts.map((t, i) => (
        <text
          key={`t${i}`}
          x={t.x}
          y={t.y}
          textAnchor="middle"
          dominantBaseline="middle"
          className="vnc-text"
          fontSize={VN.text * 0.7}
        >
          {t.text}
        </text>
      ))}
    </svg>
  );
}

export function VnAreaView({ id, type, data, selected }: NodeProps<VnAreaNode>) {
  const rename = useRename(id, data.label);
  const set = type === "vnset";
  const theme = useCanvasTheme();
  const colour = data.colour || vnColour(data.hue, theme);
  // A set's box is the layout's: React Flow is told where its handle is
  // (see the sankey's bars), so a drag from it to another set can start.
  const update = useUpdateNodeInternals();
  useEffect(() => update(id), [id, update]);
  return (
    <div
      className={`vnc-${set ? "set" : "union"} nopan${selected ? " selected" : ""}`}
      style={
        set
          ? {
              ["--vn" as string]: colour,
              ["--vn-stroke" as string]: data.stroke || colour,
              ["--vn-opacity" as string]: String(data.opacity * 100) + "%",
            }
          : undefined
      }
      onDoubleClick={data.line >= 0 ? rename.begin : undefined}
    >
      {set && (
        <HandFrame
          id={id}
          border={2.5}
          colour={data.stroke || colour}
          line={(w) => {
            const r = w / 2 - 1;
            return `M1 ${w / 2}A${r} ${r} 0 0 1 ${w - 1} ${w / 2}A${r} ${r} 0 0 1 1 ${w / 2}Z`;
          }}
        />
      )}
      <span
        className="vnc-label"
        style={{
          left: data.tx,
          top: data.ty,
          fontSize: VN.label,
          ...(data.ink
            ? { color: data.ink }
            : set && !themeOf(theme)
              ? { color: `color-mix(in srgb, ${colour} 70%, var(--text))` }
              : {}),
        }}
      >
        {rename.editing ? rename.field : data.label || "∩"}
      </span>
      {set && <Handle type="source" id="c" position={Position.Right} className="vnc-handle" />}
    </div>
  );
}
