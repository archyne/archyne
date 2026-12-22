import type { NodeProps } from "@xyflow/react";
import type { XyBarNode, XyLineNode, XyPictureNode, XyPointNode } from "../../model/types";
import { XY_DOT, XY_FONT, xyColour } from "../../render/xychart";
import "./xyCanvas.css";

/**
 * An XY chart on the canvas, as Mermaid's chart builder lays it out: the
 * titles, axes and legend are one picture behind; each bar is a node, and
 * each line a path with a node on every point — picked, given another
 * value by dragging along the value axis or typing it, deleted.
 */
export function XyPictureView({ data, width, height }: NodeProps<XyPictureNode>) {
  const { texts, paths, rects } = data.back;
  return (
    <svg
      className="xyc-picture"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {paths.map((p, k) => (
        <path
          key={`p${k}`}
          d={p.d}
          strokeWidth={p.width}
          className={p.plot === null ? "xyc-axis" : undefined}
          stroke={p.plot === null ? undefined : xyColour(p.plot)}
          fill="none"
        />
      ))}
      {rects.map((r, k) => (
        <rect key={`r${k}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={xyColour(r.plot)} />
      ))}
      {texts.map((t, k) => (
        <text
          key={`t${k}`}
          transform={`translate(${t.x}, ${t.y}) rotate(${t.rotate})`}
          fontSize={t.size}
          textAnchor={t.anchor}
          dominantBaseline={t.hang ? "text-before-edge" : "middle"}
          className={t.plot === null ? "xyc-text" : undefined}
          fill={t.plot === null ? undefined : xyColour(t.plot)}
        >
          {t.text}
        </text>
      ))}
    </svg>
  );
}

export function XyLineView({ data, width, height }: NodeProps<XyLineNode>) {
  return (
    <svg
      className="xyc-line"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <path d={data.path} stroke={xyColour(data.plot)} strokeWidth={2} fill="none" />
    </svg>
  );
}

export function XyBarView({ data, selected, width, height }: NodeProps<XyBarNode>) {
  return (
    <svg
      className={`xyc-bar${selected ? " selected" : ""}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fontFamily={XY_FONT}
    >
      <rect className="xyc-hit" width={width} height={height} />
      <rect
        x={data.rx}
        y={data.ry}
        width={data.rw}
        height={data.rh}
        fill={xyColour(data.plot)}
      />
    </svg>
  );
}

export function XyPointView({ data, selected }: NodeProps<XyPointNode>) {
  return (
    <svg
      className={`xyc-point${selected ? " selected" : ""}`}
      width={XY_DOT * 2}
      height={XY_DOT * 2}
      viewBox={`0 0 ${XY_DOT * 2} ${XY_DOT * 2}`}
    >
      <circle cx={XY_DOT} cy={XY_DOT} r={XY_DOT - 2.5} fill={xyColour(data.plot)} />
    </svg>
  );
}
