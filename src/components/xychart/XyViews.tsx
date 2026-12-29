import type { NodeProps } from "@xyflow/react";
import type { XyBarNode, XyLineNode, XyPictureNode, XyPointNode } from "../../model/types";
import { useCanvasTheme } from "../useDrawing";
import { themeOf } from "../../render/paint";
import { XY_DOT, XY_FONT, xyColour } from "../../render/xychart";
import { ByHand } from "../ByHand";
import "./xyCanvas.css";

/**
 * An XY chart on the canvas, as Mermaid's chart builder lays it out: the
 * titles, axes and legend are one picture behind; each bar is a node, and
 * each line a path with a node on every point — picked, given another
 * value by dragging along the value axis or typing it, deleted.
 */
export function XyPictureView({ id, data, width, height }: NodeProps<XyPictureNode>) {
  const { texts, paths, rects } = data.back;
  const theme = useCanvasTheme();
  return (
    <svg
      className="xyc-picture"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {paths.map((p, k) => (
          <path
            key={`p${k}`}
            d={p.d}
            strokeWidth={p.width}
            className={p.plot === null ? "xyc-axis" : undefined}
            stroke={p.plot === null ? undefined : xyColour(p.plot, theme, data.own?.[p.plot])}
            fill="none"
          />
        ))}
        {rects.map((r, k) => (
          <rect
            key={`r${k}`}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={xyColour(r.plot, theme, data.own?.[r.plot])}
          />
        ))}
        {texts.map((t, k) => (
          <text
            key={`t${k}`}
            transform={`translate(${t.x}, ${t.y}) rotate(${t.rotate})`}
            fontSize={t.size}
            textAnchor={t.anchor}
            dominantBaseline={t.hang ? "text-before-edge" : "middle"}
            className={t.plot === null || themeOf(theme) ? "xyc-text" : undefined}
            fill={t.plot === null ? undefined : xyColour(t.plot, theme, data.own?.[t.plot])}
          >
            {t.text}
          </text>
        ))}
      </ByHand>
    </svg>
  );
}

export function XyLineView({ id, data, width, height }: NodeProps<XyLineNode>) {
  const theme = useCanvasTheme();
  return (
    <svg
      className="xyc-line"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        <path
          d={data.path}
          stroke={xyColour(data.plot, theme, data.own)}
          strokeWidth={2}
          fill="none"
        />
      </ByHand>
    </svg>
  );
}

export function XyBarView({ id, data, selected, width, height }: NodeProps<XyBarNode>) {
  const theme = useCanvasTheme();
  return (
    <svg
      className={`xyc-bar${selected ? " selected" : ""}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fontFamily={XY_FONT}
    >
      <ByHand id={id}>
        <rect className="xyc-hit" width={width} height={height} />
        <rect
          className="hb"
          x={data.rx}
          y={data.ry}
          width={data.rw}
          height={data.rh}
          fill={xyColour(data.plot, theme, data.own)}
        />
      </ByHand>
    </svg>
  );
}

export function XyPointView({ data, selected }: NodeProps<XyPointNode>) {
  const theme = useCanvasTheme();
  return (
    <svg
      className={`xyc-point${selected ? " selected" : ""}`}
      width={XY_DOT * 2}
      height={XY_DOT * 2}
      viewBox={`0 0 ${XY_DOT * 2} ${XY_DOT * 2}`}
    >
      <circle
        cx={XY_DOT}
        cy={XY_DOT}
        r={XY_DOT - 2.5}
        fill={xyColour(data.plot, theme, data.own)}
      />
    </svg>
  );
}
