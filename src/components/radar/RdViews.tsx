import type { NodeProps } from "@xyflow/react";
import type { RdCurveNode, RdPictureNode, RdPointNode } from "../../model/types";
import { useCanvasTheme } from "../useDrawing";
import {
  RD,
  RD_C,
  RD_DOT,
  RD_LEGEND,
  RD_SIZE,
  rdAxis,
  rdColour,
  rdRings,
} from "../../render/radar";
import { ByHand } from "../ByHand";
import "./radarCanvas.css";

/**
 * A radar chart on the canvas, as Mermaid draws it: the rings, axes, title
 * and legend are one picture behind; each curve is a node, picked by its
 * area, and each of its values a point dragged along its axis.
 */
export function RdPictureView({ id, data }: NodeProps<RdPictureNode>) {
  const n = data.axes.length;
  const theme = useCanvasTheme();
  return (
    <svg
      className="rdc-picture"
      width={RD_SIZE}
      height={RD_SIZE}
      viewBox={`0 0 ${RD_SIZE} ${RD_SIZE}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {rdRings(n, data.ticks, data.polygon).map((r, k) =>
          data.polygon ? (
            <polygon key={k} points={r} className="rdc-ring" />
          ) : (
            <circle key={k} cx={RD_C} cy={RD_C} r={Number(r)} className="rdc-ring" />
          ),
        )}
        {data.axes.map((label, i) => {
          const a = rdAxis(i, n);
          return (
            <g key={i}>
              <line x1={RD_C} y1={RD_C} x2={a.x2} y2={a.y2} className="rdc-axis" />
              <text
                x={a.lx}
                y={a.ly}
                textAnchor={a.anchor}
                dominantBaseline={a.baseline}
                className="rdc-text"
                fontSize={12}
              >
                {label}
              </text>
            </g>
          );
        })}
        {data.title && (
          <text
            x={RD_C}
            y={0}
            textAnchor="middle"
            dominantBaseline="hanging"
            className="rdc-text"
            fontSize={16}
          >
            {data.title}
          </text>
        )}
        {data.legend.map((label, k) => (
          <g key={k} transform={`translate(${RD_LEGEND.x}, ${RD_LEGEND.y + k * RD.legendRow})`}>
            <rect
              width={RD.legendBox}
              height={RD.legendBox}
              fill={rdColour(k, theme, data.own?.[k])}
              fillOpacity={0.5}
              stroke={rdColour(k, theme, data.own?.[k])}
            />
            <text x={16} y={0} dominantBaseline="hanging" className="rdc-text" fontSize={12}>
              {label}
            </text>
          </g>
        ))}
      </ByHand>
    </svg>
  );
}

export function RdCurveView({ id, data, selected }: NodeProps<RdCurveNode>) {
  const theme = useCanvasTheme();
  if (!data.path) return null;
  return (
    <svg
      className={`rdc-curve${selected ? " selected" : ""}`}
      width={RD_SIZE}
      height={RD_SIZE}
      viewBox={`0 0 ${RD_SIZE} ${RD_SIZE}`}
    >
      <ByHand id={id}>
        <path
          d={data.path}
          className="rdc-shape"
          fill={rdColour(data.curve, theme, data.own)}
          stroke={rdColour(data.curve, theme, data.own)}
        />
      </ByHand>
    </svg>
  );
}

export function RdPointView({ data, selected }: NodeProps<RdPointNode>) {
  const theme = useCanvasTheme();
  return (
    <svg
      className={`rdc-point${selected ? " selected" : ""}`}
      width={RD_DOT * 2}
      height={RD_DOT * 2}
      viewBox={`0 0 ${RD_DOT * 2} ${RD_DOT * 2}`}
    >
      <circle
        cx={RD_DOT}
        cy={RD_DOT}
        r={RD_DOT - 2.5}
        fill={rdColour(data.curve, theme, data.own)}
      />
    </svg>
  );
}
