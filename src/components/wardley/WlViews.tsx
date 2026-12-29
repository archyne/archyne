import { useEffect } from "react";
import {
  BaseEdge,
  Handle,
  Position,
  useInternalNode,
  useUpdateNodeInternals,
  type EdgeProps,
  type NodeProps,
} from "@xyflow/react";
import type { FlowEdge, WlMapNode, WlNodeNode, WlNoteNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { WL, acceleratorPath, between, wlColours } from "../../render/wardley";
import { ByHand } from "../ByHand";
import { useHandLine } from "../useHand";
import "./wardley.css";

/**
 * A Wardley map on the canvas: adapters over `render/wardley.ts`, which the
 * SVG export draws with too. The axes, stages, pipelines and evolve arrows
 * are one picture behind; components, anchors and notes are the nodes —
 * dragged to where they are on the map, renamed, deleted — and links the
 * connections between them.
 */
export function WlMapView({ id, data, width, height }: NodeProps<WlMapNode>) {
  const theme = useCanvasTheme();
  const c = wlColours(theme);
  const m = data.map;
  const p = WL.pad;
  return (
    <svg
      className="wlc-map"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <ByHand id={id}>
        <defs>
          <marker
            id="wlc-evolve"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={c.evolve} />
          </marker>
          <marker
            id="wlc-flow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={c.line} />
          </marker>
          <marker
            id="wlc-flow-start"
            viewBox="0 0 10 10"
            refX="1"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M10,0 L0,5 L10,10 z" fill={c.line} />
          </marker>
        </defs>
        <line x1={p} x2={m.w - p} y1={m.h - p} y2={m.h - p} stroke={c.line} />
        <line x1={p} x2={p} y1={p} y2={m.h - p} stroke={c.line} />
        {m.bounds.map((x, i) => (
          <line
            key={i}
            x1={x}
            x2={x}
            y1={p}
            y2={m.h - p}
            stroke={c.line}
            strokeDasharray="5 5"
            opacity={0.6}
          />
        ))}
        {m.stages.map((s, i) => (
          <text
            key={`s${i}`}
            x={s.x}
            y={m.h - p / 1.5}
            fill={c.ink}
            fontSize={WL.axisFont - 2}
            textAnchor="middle"
          >
            {s.label}
          </text>
        ))}
        <text
          x={p + (m.w - 2 * p) / 2}
          y={m.h - p / 4}
          fill={c.ink}
          fontSize={WL.axisFont}
          fontWeight={700}
          textAnchor="middle"
        >
          {data.xLabel}
        </text>
        <text
          x={p / 3}
          y={m.h / 2}
          fill={c.ink}
          fontSize={WL.axisFont}
          fontWeight={700}
          textAnchor="middle"
          transform={`rotate(-90 ${p / 3} ${m.h / 2})`}
        >
          {data.yLabel}
        </text>
        {m.title && (
          <text
            x={m.w / 2}
            y={p / 2}
            fill={c.ink}
            fontSize={WL.axisFont * 1.05}
            fontWeight={700}
            textAnchor="middle"
          >
            {m.title}
          </text>
        )}
        {m.pipelines.map((b, i) => (
          <rect
            key={`p${i}`}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={4}
            fill="none"
            stroke={c.line}
            strokeWidth={1.5}
          />
        ))}
        {m.steps.map((l, i) => (
          <line key={`q${i}`} {...l} stroke={c.line} strokeDasharray="4 4" />
        ))}
        {m.trends.map((l, i) => (
          <line
            key={`t${i}`}
            {...l}
            stroke={c.evolve}
            strokeDasharray="4 4"
            markerEnd="url(#wlc-evolve)"
          />
        ))}
        {m.accelerators.map((a, i) => (
          <g key={`a${i}`}>
            <path d={acceleratorPath(a.x, a.y, a.de)} fill="none" stroke={c.line} />
            <text
              x={a.x + 30}
              y={a.y + 30}
              fill={c.ink}
              fontSize={WL.labelFont}
              textAnchor="middle"
            >
              {a.label}
            </text>
          </g>
        ))}
        {m.annotations.map((a, i) => (
          <g key={`n${i}`}>
            <circle cx={a.x} cy={a.y} r={10} fill={c.fill} stroke={c.line} strokeWidth={1.5} />
            <text
              x={a.x}
              y={a.y + 3.5}
              fill={c.ink}
              fontSize={10}
              fontWeight={700}
              textAnchor="middle"
            >
              {a.n}
            </text>
          </g>
        ))}
      </ByHand>
    </svg>
  );
}

export function WlNodeView({ id, data, selected, width, height }: NodeProps<WlNodeNode>) {
  const rename = useRename(id, data.label);
  // The box is the layout's; React Flow is told where the handle is (see the sankey's bars).
  const update = useUpdateNodeInternals();
  useEffect(() => update(id), [id, update]);
  const w = Number(width ?? 16);
  const h = Number(height ?? 16);
  const anchor = data.role === "anchor";
  return (
    <div
      className={`wlc-node wlc-${data.role}${data.strategy ? ` wlc-${data.strategy}` : ""}${selected ? " selected" : ""}`}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      {!anchor && <span className="wlc-mark" />}
      {data.inertia && (
        <span className="wlc-inertia" style={{ left: w / 2 + 15 + (data.strategy ? 16 : 0) }} />
      )}
      <span
        className="wlc-label"
        style={
          anchor
            ? { fontSize: WL.labelFont }
            : {
                fontSize: WL.labelFont,
                left: w / 2 + data.dx,
                top: h / 2 + data.dy - WL.labelFont,
              }
        }
      >
        {rename.editing ? rename.field : data.label}
      </span>
      <Handle type="source" id="c" position={Position.Right} className="wlc-handle" />
    </div>
  );
}

export function WlNoteView({ id, data, selected }: NodeProps<WlNoteNode>) {
  const rename = useRename(id, data.label);
  return (
    <div
      className={`wlc-note${selected ? " selected" : ""}`}
      onDoubleClick={data.editable ? rename.begin : undefined}
    >
      {rename.editing ? rename.field : data.label}
    </div>
  );
}

/** A link: a straight line between two components, each end at the edge of its mark. */
export function WlLink({ id, source, target, data, selected }: EdgeProps<FlowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const line = useHandLine();
  if (!from || !to || !data?.wl) return null;
  const centre = (n: typeof from) => ({
    x: n.internals.positionAbsolute.x + Number(n.width ?? 16) / 2,
    y: n.internals.positionAbsolute.y + Number(n.height ?? 16) / 2,
  });
  const radius = (n: typeof from) =>
    (n.data as { role?: string }).role === "pipeline" ? (WL.r * 1.6) / Math.SQRT2 : WL.r;
  const l = between(centre(from), centre(to), radius(from), radius(to));
  const wl = data.wl;
  const end = wl.flow === "forward" || wl.flow === "bidirectional";
  const start = wl.flow === "backward" || wl.flow === "bidirectional";
  const mid = { x: (l.x1 + l.x2) / 2, y: (l.y1 + l.y2) / 2 };
  return (
    <>
      <BaseEdge
        id={id}
        path={line(`M${l.x1},${l.y1} L${l.x2},${l.y2}`, id)}
        className={`wlc-link${selected ? " selected" : ""}`}
        style={wl.dashed ? { strokeDasharray: "6 6" } : undefined}
        markerEnd={end ? "url(#wlc-flow)" : undefined}
        markerStart={start ? "url(#wlc-flow-start)" : undefined}
      />
      {wl.label && (
        <text
          x={mid.x}
          y={mid.y - 6}
          className="wlc-link-label"
          textAnchor="middle"
          fontSize={WL.labelFont}
        >
          {wl.label}
        </text>
      )}
    </>
  );
}
