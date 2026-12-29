import type { NodeProps } from "@xyflow/react";
import type { CfItemNode, CfPictureNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { CF, CF_META, cfColours, cfLayout, type CfDomain } from "../../render/cynefin";
import { ByHand } from "../ByHand";
import { HandFrame } from "../HandFrame";
import "./cynefin.css";

const QUARTERS: CfDomain[] = ["complex", "complicated", "chaotic", "clear"];
const name = (d: string) => d[0].toUpperCase() + d.slice(1);

/**
 * A Cynefin framework on the canvas: the domains, boundaries, names and
 * transitions are one picture behind; the items are the nodes — badges
 * renamed, dragged into another domain, deleted.
 */
export function CfPictureView({ id, data, width, height }: NodeProps<CfPictureNode>) {
  const theme = useCanvasTheme();
  const c = cfColours(theme);
  const layout = cfLayout(data.w, data.h);
  return (
    <svg
      className="cfc-picture"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        <defs>
          <marker
            id="cfc-arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={c.line} />
          </marker>
        </defs>
        <g transform={`translate(${data.pad} ${data.pad})`}>
          {QUARTERS.map((d) => {
            const l = layout[d];
            return (
              <rect
                key={d}
                x={l.x}
                y={l.y}
                width={l.w}
                height={l.h}
                fill={c[d]}
                fillOpacity={0.4}
              />
            );
          })}
          <path
            d={data.paths.fold}
            fill="none"
            stroke={c.line}
            strokeWidth={2}
            strokeDasharray="6 3"
          />
          <path
            d={data.paths.boundary}
            fill="none"
            stroke={c.line}
            strokeWidth={2}
            strokeDasharray="6 3"
          />
          <path d={data.paths.cliff} fill="none" stroke={c.line} strokeWidth={4} />
          <path
            d={data.paths.confusion}
            fill={c.confusion}
            fillOpacity={0.5}
            stroke={c.line}
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
          {QUARTERS.map((d) => {
            const l = layout[d];
            return (
              <g key={`l${d}`} fill={c.ink} textAnchor="middle">
                <text
                  x={l.cx}
                  y={data.described ? l.cy - 30 : l.cy}
                  fontSize={CF.domainFont}
                  fontWeight={700}
                  dominantBaseline="middle"
                >
                  {name(d)}
                </text>
                {data.described && (
                  <>
                    <text
                      x={l.cx}
                      y={l.cy - 10}
                      fontSize={CF.itemFont - 1}
                      fontStyle="italic"
                      dominantBaseline="middle"
                    >
                      {CF_META[d].model}
                    </text>
                    <text
                      x={l.cx}
                      y={l.cy + 5}
                      fontSize={CF.itemFont - 1}
                      fontStyle="italic"
                      dominantBaseline="middle"
                    >
                      {CF_META[d].practice}
                    </text>
                  </>
                )}
              </g>
            );
          })}
          <g fill={c.ink} textAnchor="middle">
            <text
              x={data.w / 2}
              y={data.described ? data.h / 2 - 10 : data.h / 2}
              fontSize={CF.domainFont}
              fontWeight={700}
              dominantBaseline="middle"
            >
              Confusion
            </text>
            {data.described && (
              <text
                x={data.w / 2}
                y={data.h / 2 + 8}
                fontSize={CF.itemFont - 1}
                fontStyle="italic"
                dominantBaseline="middle"
              >
                {CF_META.confusion.practice}
              </text>
            )}
          </g>
          {data.overflow.map((o, i) => (
            <g key={`o${i}`}>
              <rect
                x={o.x}
                y={o.y}
                width={o.w}
                height={CF.itemH}
                rx={4}
                fill={c[o.domain]}
                fillOpacity={0.6}
                stroke={c.line}
                strokeDasharray="3 2"
              />
              <text
                x={o.x + o.w / 2}
                y={o.y + CF.itemH / 2}
                fill={c.ink}
                fontSize={CF.itemFont}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {o.text}
              </text>
            </g>
          ))}
          {data.arrows.map((a, i) => (
            <g key={`a${i}`}>
              <path
                d={a.d}
                fill="none"
                stroke={c.line}
                strokeWidth={1.5}
                markerEnd="url(#cfc-arrow)"
              />
              {a.label && (
                <text
                  x={a.lx}
                  y={a.ly}
                  fill={c.ink}
                  fontSize={CF.itemFont - 1}
                  textAnchor="middle"
                >
                  {a.label}
                </text>
              )}
            </g>
          ))}
          {data.title && (
            <text
              x={data.w / 2}
              y={-data.pad / 2}
              fill={c.ink}
              fontSize={CF.domainFont + 2}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {data.title}
            </text>
          )}
        </g>
      </ByHand>
    </svg>
  );
}

export function CfItemView({ id, data, selected }: NodeProps<CfItemNode>) {
  const theme = useCanvasTheme();
  const c = cfColours(theme);
  const rename = useRename(id, data.label);
  return (
    <div
      className={`cfc-item${selected ? " selected" : ""}`}
      style={{
        background: c[data.domain],
        borderColor: c.line,
        color: c.ink,
        fontSize: CF.itemFont,
      }}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      <HandFrame id={id} colour={c.line} />
      {rename.editing ? rename.field : data.label}
    </div>
  );
}
