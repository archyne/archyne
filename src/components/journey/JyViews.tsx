import type { NodeProps } from "@xyflow/react";
import type { JyFaceNode, JyPictureNode, JySectionNode, JyTaskNode } from "../../model/types";
import { useCanvasTheme } from "../useDrawing";
import { onSlice } from "../../render/paint";
import { JY, jyActorColour, jyMouth, jySectionFill } from "../../render/journey";
import { ByHand } from "../ByHand";
import "./journeyCanvas.css";

/**
 * A user journey on the canvas, as Mermaid lays it out: the title, actors'
 * legend, dashed task lines and the arrow of time are one picture behind;
 * each section, task and face is a node.
 */
export function JyPictureView({ id, data, width, height }: NodeProps<JyPictureNode>) {
  return (
    <svg
      className="jyc-picture"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {data.title && (
          <text x={data.left} y={25} className="jyc-title" fontSize={20} fontWeight="bold">
            {data.title}
          </text>
        )}
        {data.actors.map((a, k) => (
          <g key={a}>
            <circle
              cx={20}
              cy={JY.legendY + k * JY.legendRow}
              r={7}
              fill={jyActorColour(k)}
              stroke="#000"
            />
            <text
              x={40}
              y={JY.legendY + k * JY.legendRow + 5}
              className="jyc-text"
              fontSize={14}
            >
              {a}
            </text>
          </g>
        ))}
        {data.drops.map((x, k) => (
          <line
            key={k}
            x1={x}
            y1={JY.taskY}
            x2={x}
            y2={JY.bottom}
            className="jyc-drop"
            strokeDasharray="4 2"
          />
        ))}
        <path
          d={`M${data.left},${JY.arrowY} H${data.arrowEnd} M${data.arrowEnd - 10},${JY.arrowY - 7} L${data.arrowEnd + 2},${JY.arrowY} L${data.arrowEnd - 10},${JY.arrowY + 7}`}
          className="jyc-arrow"
        />
      </ByHand>
    </svg>
  );
}

function Lines({ lines, w, h, own }: { lines: string[]; w: number; h: number; own?: string }) {
  const theme = useCanvasTheme();
  return (
    <text
      x={w / 2}
      y={h / 2}
      textAnchor="middle"
      className="jyc-label"
      fontSize={JY.fontSize}
      style={own ? { fill: onSlice(theme, own) } : undefined}
    >
      {lines.map((l, i) => (
        <tspan
          key={i}
          x={w / 2}
          dy={i === 0 ? `${0.35 - (lines.length - 1) * 0.6}em` : "1.2em"}
        >
          {l}
        </tspan>
      ))}
    </text>
  );
}

export function JySectionView({ id, data, selected, width, height }: NodeProps<JySectionNode>) {
  const w = width ?? JY.width;
  const h = height ?? JY.height;
  const theme = useCanvasTheme();
  return (
    <svg className={`jyc-box${selected ? " selected" : ""}`} width={w} height={h}>
      <ByHand id={id}>
        <rect
          className="hb"
          width={w}
          height={h}
          rx={3}
          fill={jySectionFill(data.fill, theme, data.own)}
        />
        <Lines lines={data.lines} w={w} h={h} own={data.own} />
      </ByHand>
    </svg>
  );
}

export function JyTaskView({ id, data, selected }: NodeProps<JyTaskNode>) {
  const theme = useCanvasTheme();
  return (
    <svg
      className={`jyc-box${selected ? " selected" : ""}`}
      width={JY.width}
      height={JY.height}
    >
      <ByHand id={id}>
        <rect
          className="hb"
          width={JY.width}
          height={JY.height}
          rx={3}
          fill={jySectionFill(data.fill, theme, data.own)}
        />
        {data.people.map((p, k) => (
          <circle
            key={p.name}
            cx={14 + k * 10}
            cy={0}
            r={7}
            fill={jyActorColour(p.colour)}
            stroke="#000"
          >
            <title>{p.name}</title>
          </circle>
        ))}
      </ByHand>
      <Lines lines={data.lines} w={JY.width} h={JY.height} own={data.own} />
    </svg>
  );
}

export function JyFaceView({ id, data, selected }: NodeProps<JyFaceNode>) {
  const r = JY.faceR;
  return (
    <svg
      className={`jyc-face${selected ? " selected" : ""}`}
      width={r * 2}
      height={r * 2}
      viewBox={`${-r} ${-r} ${r * 2} ${r * 2}`}
    >
      <ByHand id={id}>
        <circle r={r - 1} className="jyc-head" />
        <circle cx={-r / 3} cy={-r / 3} r={1.5} className="jyc-eye" />
        <circle cx={r / 3} cy={-r / 3} r={1.5} className="jyc-eye" />
        <path d={jyMouth(data.score)} className="jyc-mouth" />
      </ByHand>
    </svg>
  );
}
