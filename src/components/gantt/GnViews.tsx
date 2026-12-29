import type { NodeProps } from "@xyflow/react";
import type { GnChartNode, GnTaskNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { GN, bandColour, taskColours } from "../../render/gantt";
import { ByHand } from "../ByHand";
import { HandFrame } from "../HandFrame";
import "./ganttCanvas.css";

/**
 * A gantt chart on the canvas: adapters over `render/gantt.ts`, which the
 * SVG export draws with too. The bands, sections, grid and axis are one
 * picture behind; the tasks are the nodes — picked, renamed, dragged along
 * the axis, deleted — on top of it.
 */
export function GnChartView({ id, data, width, height }: NodeProps<GnChartNode>) {
  const theme = useCanvasTheme();
  const c = data.chart;
  return (
    <svg
      className="gnc-chart"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        {c.bands.map((b, i) => (
          <rect
            key={i}
            x={0}
            y={b.y}
            width={c.w}
            height={b.h}
            fill={bandColour(b.style, theme)}
          />
        ))}
        {c.excluded.map((e, i) => (
          <rect
            key={`x${i}`}
            x={e.x}
            y={GN.top - GN.gap}
            width={e.w}
            height={c.axisY - GN.top}
            className="gnc-excluded"
          />
        ))}
        {c.ticks.map((t, i) => (
          <g key={`t${i}`}>
            <line x1={t.x} x2={t.x} y1={GN.top - GN.gap} y2={c.axisY} className="gnc-grid" />
            <text x={t.x} y={c.axisY + 16} className="gnc-tick" style={{ fontSize: 10 }}>
              {t.label}
            </text>
          </g>
        ))}
        {c.sections.map((s, i) => (
          <text
            key={`s${i}`}
            x={10}
            y={s.y + 4}
            className="gnc-section"
            style={{ fontSize: 11 }}
          >
            {s.label}
          </text>
        ))}
        {c.title && (
          <text x={c.w / 2} y={GN.titleY} className="gnc-title" style={{ fontSize: 18 }}>
            {c.title}
          </text>
        )}
      </ByHand>
    </svg>
  );
}

export function GnTaskView({ id, data, selected, width, height }: NodeProps<GnTaskNode>) {
  const rename = useRename(id, data.label);
  const c = taskColours(data, useCanvasTheme());
  const shape = data.vert ? " vert" : data.milestone ? " milestone" : "";
  return (
    <div
      className={`gnc-task${shape}${selected ? " selected" : ""}`}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      <div className="gnc-bar" style={{ background: c.fill, borderColor: c.stroke }}>
        <HandFrame
          id={id}
          w={(width ?? 0) - (data.milestone || data.vert ? 6 : 0)}
          h={(height ?? 0) - (data.milestone ? 6 : 0)}
          border={1}
          colour={c.stroke}
        />
      </div>
      <span
        className={`gnc-label at-${data.labelAt}`}
        style={{ fontSize: GN.font, color: data.labelAt === "in" ? c.ink : undefined }}
      >
        {rename.editing ? rename.field : data.label}
      </span>
    </div>
  );
}
