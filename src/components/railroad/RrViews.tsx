import type { NodeProps } from "@xyflow/react";
import type { RrRuleNode, RrTitleNode } from "../../model/types";
import { useCanvasTheme } from "../useDrawing";
import { RR, RR_FONT, rrColours } from "../../render/railroad";
import { ByHand } from "../ByHand";
import "./railroad.css";

const FACE = { fontFamily: `var(--diagram-font, ${RR_FONT})` };

/**
 * A railroad diagram on the canvas: each rule a node — its name, start
 * and end markers and its track, the geometry `render/railroad.ts` gives,
 * which the SVG export draws with too.
 */
export function RrRuleView({ id, data, selected, width, height }: NodeProps<RrRuleNode>) {
  const theme = useCanvasTheme();
  const c = rrColours(theme);
  const d = data.drawing;
  return (
    <div className={`rrc-rule${selected ? " selected" : ""}`}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${d.w} ${d.h}`}
        aria-label={data.label}
        role="img"
      >
        <ByHand id={id}>
          {d.lines.map((l, i) => (
            <path key={i} d={l} fill="none" stroke={c.line} strokeWidth={2} />
          ))}
          {d.boxes.map((b, i) => (
            <g key={`b${i}`}>
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={b.kind === "terminal" ? 10 : 0}
                fill={c[b.kind]}
                stroke={b.kind === "special" ? c.specialStroke : c.line}
                strokeWidth={2}
              />
              <text
                x={b.x + b.w / 2}
                y={b.y + b.h / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fill={c.ink}
                fontSize={RR.font}
                style={FACE}
              >
                {b.text}
              </text>
            </g>
          ))}
          {d.markers.map((m, i) => (
            <circle key={`m${i}`} cx={m.x} cy={m.y} r={RR.marker} fill={c.line} />
          ))}
          <text
            x={d.name.x}
            y={d.name.y}
            dominantBaseline="central"
            fill={c.name}
            fontSize={RR.font}
            fontWeight={700}
            style={FACE}
          >
            {d.name.text}
          </text>
        </ByHand>
      </svg>
    </div>
  );
}

export function RrTitleView({ data }: NodeProps<RrTitleNode>) {
  return <div className="rrc-title">{data.label}</div>;
}
