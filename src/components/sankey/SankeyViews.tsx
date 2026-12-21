import { useEffect } from "react";
import {
  Handle,
  Position,
  useInternalNode,
  useUpdateNodeInternals,
  type EdgeProps,
  type NodeProps,
} from "@xyflow/react";
import type { FlowEdge, SankeyNodeData, SankeyNodeNode } from "../../model/types";
import { useRename } from "../useRename";
import { useThemeStore } from "../../theme";
import { useT } from "../../i18n";
import {
  SK,
  SK_FONT,
  bandColours,
  bandPath,
  loopColour,
  nodeColour,
  valueText,
} from "../../render/sankey";
import "./sankeyCanvas.css";

/**
 * A sankey diagram on the canvas: adapters over `render/sankey.ts`, which
 * the SVG export draws with too — every size, colour and band comes from
 * there, and every place from the layout in `kinds/sankey.ts`.
 */
export function SankeyNodeView({ id, data, selected }: NodeProps<SankeyNodeNode>) {
  const t = useT();
  const theme = useThemeStore((s) => s.resolved);
  const rename = useRename(id, data.label);
  const through = Math.max(data.inflow, data.outflow);
  // A bar's box is set by the layout, so it does not change size when this
  // view arrives in place of the empty slot — and React Flow, which looks for
  // handles when a node is measured, would never see them: no flow could be
  // drawn. It is told.
  const updateInternals = useUpdateNodeInternals();
  useEffect(() => updateInternals(id), [id, data.h, updateInternals]);
  return (
    <div
      // Not draggable (its place is its flows'), so `nopan` keeps the
      // canvas's zoom from taking the double-click that renames.
      className={`skc-node nopan${selected ? " selected" : ""}${data.looped ? " looped" : ""}`}
      style={{ "--sk": nodeColour(data.colour, theme) } as React.CSSProperties}
      title={data.looped ? t("sk.looped") : undefined}
      onDoubleClick={rename.begin}
    >
      <div
        className={`skc-label${data.labelBefore ? " before" : ""}`}
        style={{
          fontSize: SK_FONT.size,
          [data.labelBefore ? "right" : "left"]: SK.nodeW + SK.labelGap,
        }}
      >
        {rename.editing ? (
          rename.field
        ) : (
          <>
            <span className="skc-name">{data.label}</span>{" "}
            <span className="skc-value">{valueText(through)}</span>
          </>
        )}
      </div>
      {/* Flows leave from the right and arrive on the left: one handle
          each, in loose mode either starts a connection. */}
      <Handle type="source" position={Position.Left} id="L" />
      <Handle type="source" position={Position.Right} id="R" />
    </div>
  );
}

/** A flow: a band from its source's right side to its target's left, as wide as its value. */
export function SankeyFlow({ id, source, target, data, selected }: EdgeProps<FlowEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const theme = useThemeStore((s) => s.resolved);
  const sk = data?.sk;
  if (!from || !to || !sk) return null;
  const a = from.internals.positionAbsolute;
  const b = to.internals.positionAbsolute;
  const d = bandPath(a.x + SK.nodeW, a.y + (sk.sy ?? 0), b.x, b.y + (sk.ty ?? 0), sk.w ?? 1);
  const colours = bandColours(
    (from.data as SankeyNodeData).colour,
    (to.data as SankeyNodeData).colour,
    theme,
  );
  const gradient = `skc-band-${id}`;
  // A band of nothing is still something to click.
  const thin = (sk.w ?? 0) < 4;
  return (
    <g className={`skc-flow${selected ? " selected" : ""}${sk.looped ? " looped" : ""}`}>
      <defs>
        <linearGradient
          id={gradient}
          gradientUnits="userSpaceOnUse"
          x1={a.x + SK.nodeW}
          x2={b.x}
          y1={0}
          y2={0}
        >
          <stop offset="0" stopColor={colours.from} />
          <stop offset="1" stopColor={colours.to} />
        </linearGradient>
      </defs>
      <path
        d={d}
        className="skc-band"
        style={{
          fill: sk.looped ? loopColour(theme) : `url(#${gradient})`,
          fillOpacity: sk.looped ? 0.8 : colours.opacity,
        }}
      />
      {thin && <path d={d} className="skc-hit" />}
    </g>
  );
}
