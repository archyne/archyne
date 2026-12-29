import type { NodeProps } from "@xyflow/react";
import type { PiPictureNode, PiSliceNode } from "../../model/types";
import { useCanvasTheme } from "../useDrawing";
import { PI, piColour, piRim } from "../../render/pie";
import { onSlice } from "../../render/paint";
import { ByHand } from "../ByHand";
import "./pieCanvas.css";

/**
 * A pie chart on the canvas: the ring, title and legend are one picture
 * behind; each slice is a node — its wedge, the only part of its box that
 * takes a click — picked, renamed, given another value, deleted.
 */
export function PiPictureView({ id, data, width, height }: NodeProps<PiPictureNode>) {
  const c = PI.size / 2;
  const theme = useCanvasTheme();
  return (
    <svg
      className="pic-picture"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        <circle cx={c} cy={c} r={c - PI.margin + 1} className="pic-ring" />
        {data.title && (
          <text x={c} y={25} textAnchor="middle" className="pic-title" fontSize={25}>
            {data.title}
          </text>
        )}
        {data.legend.map((l, k) => (
          <g key={k}>
            <rect
              x={l.x}
              y={l.y}
              width={PI.legendBox}
              height={PI.legendBox}
              fill={piColour(k, theme, l.own)}
            />
            <text
              x={l.x + PI.legendBox + PI.legendGap}
              y={l.y + PI.legendBox - PI.legendGap}
              className="pic-legend"
              fontSize={17}
            >
              {l.text}
            </text>
          </g>
        ))}
      </ByHand>
    </svg>
  );
}

export function PiSliceView({ id, data, selected, width, height }: NodeProps<PiSliceNode>) {
  const theme = useCanvasTheme();
  if (!data.path) return null;
  return (
    <svg
      className={`pic-slice${selected ? " selected" : ""}`}
      width={width}
      height={height}
      viewBox={`0 0 ${PI.size} ${PI.size}`}
    >
      <ByHand id={id}>
        <path
          d={data.path}
          fill={piColour(data.colour, theme, data.own)}
          style={{ "--rim": piRim(data.colour, theme, data.own) } as React.CSSProperties}
          className="pic-wedge"
        />
        <text
          x={data.tx}
          y={data.ty}
          textAnchor="middle"
          dominantBaseline="central"
          className="pic-share"
          fontSize={17}
          style={data.own ? { fill: onSlice(theme, data.own) } : undefined}
        >
          {data.share}
        </text>
      </ByHand>
    </svg>
  );
}
