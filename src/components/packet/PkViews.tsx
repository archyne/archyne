import type { NodeProps } from "@xyflow/react";
import type { PkBlockNode, PkChartNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { pkColours } from "../../render/packet";
import { HandFrame } from "../HandFrame";
import "./packetCanvas.css";

/**
 * A packet diagram on the canvas: each field a box as wide as its bits,
 * its first and last bit numbered over it, the title under the rows —
 * adapters over `render/packet.ts`, which the SVG export draws with too.
 */
export function PkChartView({ data, width, height }: NodeProps<PkChartNode>) {
  const theme = useCanvasTheme();
  if (!data.title) return null;
  return (
    <svg
      className="pkc-chart"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <text
        x={data.w / 2}
        y={data.titleY}
        fill={pkColours(theme).ink}
        fontSize={14}
        textAnchor="middle"
        dominantBaseline="middle"
      >
        {data.title}
      </text>
    </svg>
  );
}

export function PkBlockView({ id, data, selected }: NodeProps<PkBlockNode>) {
  const theme = useCanvasTheme();
  const c = pkColours(theme);
  const rename = useRename(id, data.label);
  const single = data.lead === data.trail;
  return (
    <div
      className={`pkc-block nopan${selected ? " selected" : ""}`}
      style={{ background: c.fill, borderColor: c.stroke, color: c.ink }}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      <HandFrame id={id} border={1} colour={c.stroke} />
      {data.showBits && (
        <span className={`pkc-bits${single ? " single" : ""}`}>
          <span>{data.lead}</span>
          {!single && <span>{data.trail}</span>}
        </span>
      )}
      <span className="pkc-label">{rename.editing ? rename.field : data.label}</span>
    </div>
  );
}
