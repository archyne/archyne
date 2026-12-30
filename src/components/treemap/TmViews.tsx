import type { NodeProps } from "@xyflow/react";
import type { TmBoxNode, TmTitleNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { TM, tmColour, tmValue, tmWash } from "../../render/treemap";
import { onSlice } from "../../render/paint";
import { HandFrame } from "../HandFrame";
import "./treemapCanvas.css";

/**
 * A treemap on the canvas: each section a box with its name and total in
 * a header over what it holds, each leaf a box as big as its value — the
 * places the treemap layout gave them, the colours `render/treemap.ts`
 * gives, which the SVG export draws with too.
 */
export function TmBoxView({ id, type, data, selected }: NodeProps<TmBoxNode>) {
  const rename = useRename(id, data.label);
  const theme = useCanvasTheme();
  const c = tmColour(data.colour, theme, data.own);
  const wash = (part: number) => ({
    ["--tm-wash" as string]: `${tmWash(part, data.own) * 100}%`,
    ...(data.own ? { color: onSlice(theme, data.own) } : {}),
  });
  const name = rename.editing ? rename.field : data.label;
  if (type === "tmsection") {
    return (
      <div
        className={`tmc-section nopan${selected ? " selected" : ""}`}
        style={{ ["--tm" as string]: c }}
        onDoubleClick={rename.begin}
      >
        <HandFrame id={id} border={2} colour={c} />
        <div className="tmc-header" style={{ height: TM.header, ...wash(0.6) }}>
          <span className="tmc-name">{name}</span>
          {data.showValues && <span className="tmc-total">{tmValue(data.total)}</span>}
        </div>
      </div>
    );
  }
  return (
    <div
      className={`tmc-leaf nopan${selected ? " selected" : ""}`}
      style={{ ["--tm" as string]: c, ...wash(0.3) }}
      onDoubleClick={rename.begin}
    >
      <HandFrame id={id} border={3} colour={c} />
      {(data.size > 0 || rename.editing) && (
        <>
          <span className="tmc-name" style={{ fontSize: data.size || 12 }}>
            {name}
          </span>
          {data.showValues && data.value !== null && (
            <span
              className="tmc-value"
              style={{ fontSize: Math.max(6, Math.round(data.size * 0.6)) }}
            >
              {tmValue(data.value)}
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function TmTitleView({ data, width, height }: NodeProps<TmTitleNode>) {
  return (
    <div className="tmc-title" style={{ width, height }}>
      {data.label}
    </div>
  );
}
