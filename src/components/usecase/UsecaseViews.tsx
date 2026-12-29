import { useEffect } from "react";
import { useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import type { UcActorNode, UcCaseNode } from "../../model/types";
import { readableLabel, styleProps } from "../../model/nodeStyle";
import { useGraphStore } from "../../store";
import { SideHandles } from "../SideHandles";
import { useRename } from "../useRename";
import { UC, actorFigure } from "../../render/usecase";
import { ByHand } from "../ByHand";
import "./usecase.css";

/*
 * A use case diagram's actor and use case on the canvas: adapters over
 * `render/usecase.ts`, which the SVG export draws with too — the figure, the
 * box and the room round a name come from there. Colours from `style` and
 * `classDef` lines are the node's own, as a flowchart shape's are.
 */

/**
 * The box is the layout's, so it does not change size when this view
 * replaces the empty slot, and React Flow would never find the handles —
 * no relationship would be drawn. It is told (see the sankey's bars).
 */
function useHandlesFound(id: string) {
  const update = useUpdateNodeInternals();
  useEffect(() => update(id), [id, update]);
}

function useColours(data: { styles?: string[]; classes?: string[] }) {
  const classDefs = useGraphStore((s) => s.classDefs);
  const custom = readableLabel(
    styleProps([
      ...(data.classes ?? []).flatMap((c) => classDefs[c] ?? []),
      ...(data.styles ?? []),
    ]),
  );
  return {
    ...(custom.fill ? { "--custom-fill": custom.fill } : {}),
    ...(custom.stroke ? { "--custom-stroke": custom.stroke } : {}),
    ...(custom.color ? { "--custom-color": custom.color } : {}),
  } as React.CSSProperties;
}

export function UcActorView({ id, data, selected, width }: NodeProps<UcActorNode>) {
  const rename = useRename(id, data.label, { multiline: true });
  useHandlesFound(id);
  const w = width ?? UC.minActorW;
  const fig = actorFigure(w);
  return (
    <div
      className={`uc-actor${selected ? " selected" : ""}`}
      style={useColours(data)}
      onDoubleClick={rename.begin}
    >
      <svg width={w} height={UC.figureH + 2} aria-hidden="true" className="uc-figure">
        <ByHand id={id}>
          <circle
            cx={fig.head.cx}
            cy={fig.head.cy}
            r={fig.head.r}
            className={data.actorType === "awesome" ? "solid" : undefined}
          />
          <path d={fig.body} />
        </ByHand>
      </svg>
      <div className="uc-name">{rename.editing ? rename.field : data.label}</div>
      {data.stereotype && <div className="uc-stereotype">«{data.stereotype}»</div>}
      <SideHandles />
    </div>
  );
}

export function UcCaseView({ id, data, selected, width, height }: NodeProps<UcCaseNode>) {
  const rename = useRename(id, data.label, { multiline: true });
  useHandlesFound(id);
  const w = width ?? UC.minCaseW;
  const h = height ?? UC.caseH;
  return (
    <div
      className={`uc-case${selected ? " selected" : ""}`}
      style={useColours(data)}
      onDoubleClick={rename.begin}
    >
      <svg width={w} height={h} aria-hidden="true" className="uc-box">
        <ByHand id={id}>
          {data.shape === "rect" ? (
            <rect x={1} y={1} width={w - 2} height={h - 2} rx={4} />
          ) : (
            <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 1} ry={h / 2 - 1} />
          )}
        </ByHand>
      </svg>
      <div className="uc-label">
        {data.stereotype && <div className="uc-stereotype">«{data.stereotype}»</div>}
        {rename.editing ? rename.field : data.label}
      </div>
      <SideHandles />
    </div>
  );
}
