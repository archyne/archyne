import type { NodeProps } from "@xyflow/react";
import type { QdChartNode, QdPointNode } from "../../model/types";
import type { QdText } from "../../render/quadrant";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { qdColours } from "../../render/quadrant";
import { ByHand } from "../ByHand";
import "./quadrantCanvas.css";

/** A label where Mermaid put it: centred on its place, turned if it is the y axis's. */
function Label({ t, fill, weight }: { t: QdText; fill: string; weight?: number }) {
  return (
    <text
      x={t.x}
      y={t.y}
      fill={fill}
      fontSize={t.size}
      fontWeight={weight}
      textAnchor="middle"
      dominantBaseline="hanging"
      transform={t.rotation ? `rotate(${t.rotation} ${t.x} ${t.y})` : undefined}
    >
      {t.text}
    </text>
  );
}

/**
 * A quadrant chart on the canvas: the quadrants, the border, the axes' and
 * quadrants' labels and the title are one picture behind; the points are
 * the nodes — dragged to where they belong, renamed, deleted.
 */
export function QdChartView({ id, data, width, height }: NodeProps<QdChartNode>) {
  const theme = useCanvasTheme();
  const c = qdColours(theme);
  const ch = data.chart;
  return (
    <svg
      className="qdc-chart"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {ch.quadrants.map((q, i) => (
          <rect key={i} x={q.x} y={q.y} width={q.w} height={q.h} fill={c.fills[i]} />
        ))}
        {ch.borders.map((b, i) => (
          <line
            key={`b${i}`}
            x1={b.x1}
            y1={b.y1}
            x2={b.x2}
            y2={b.y2}
            stroke={c.border}
            strokeWidth={b.width}
          />
        ))}
        {ch.quadrants.map((q, i) => (
          <Label key={`q${i}`} t={q.text} fill={c.ink} />
        ))}
        {ch.axes.map((a, i) => (
          <Label key={`a${i}`} t={a} fill={c.ink} />
        ))}
        {ch.title && <Label t={ch.title} fill={c.ink} weight={600} />}
      </ByHand>
    </svg>
  );
}

export function QdPointView({ id, data, selected }: NodeProps<QdPointNode>) {
  const theme = useCanvasTheme();
  const rename = useRename(id, data.label);
  return (
    <div
      className={`qdc-point${selected ? " selected" : ""}`}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      <span className="qdc-dot" style={{ background: data.fill || qdColours(theme).point }} />
      <span className="qdc-label">{rename.editing ? rename.field : data.label}</span>
    </div>
  );
}
