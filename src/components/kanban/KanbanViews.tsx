import type { NodeProps } from "@xyflow/react";
import type { KanbanCardNode, KanbanColumnNode } from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { useT } from "../../i18n";
import {
  KB,
  KB_FONTS,
  cardTextWidth,
  kanbanColours,
  priorityColour,
  wrapWords,
} from "../../render/kanban";
import { HandFrame } from "../HandFrame";
import "./kanban.css";

const roundedFrame = (w: number, h: number) =>
  `M11 1H${w - 11}A10 10 0 0 1 ${w - 1} 11V${h - 11}A10 10 0 0 1 ${w - 11} ${h - 1}` +
  `H11A10 10 0 0 1 1 ${h - 11}V11A10 10 0 0 1 11 1Z`;

/**
 * A kanban board on the canvas: adapters over `render/kanban.ts`, which the
 * SVG export draws with too — every size, line break and colour comes from
 * there.
 */
export function KanbanColumnView({ id, data, selected }: NodeProps<KanbanColumnNode>) {
  const theme = useCanvasTheme();
  const rename = useRename(id, data.label);
  const kb = kanbanColours(theme, data.index);
  return (
    <div
      // Not draggable (its place is its order), so `nopan` keeps the canvas's
      // zoom from taking the double-click that renames — see the mindmap's.
      className={`kb-column nopan${selected ? " selected" : ""}`}
      style={{ "--kb-column": kb.column, "--kb-border": kb.border } as React.CSSProperties}
    >
      <HandFrame id={id} colour={kb.border} line={roundedFrame} />
      <div
        className="kb-column-head"
        style={{
          height: KB.headerH,
          fontSize: KB_FONTS.column.size,
          fontWeight: KB_FONTS.column.weight,
        }}
        onDoubleClick={rename.begin}
      >
        <span className="kb-column-label">{rename.editing ? rename.field : data.label}</span>
        {!rename.editing && <span className="kb-count">{data.count ?? 0}</span>}
      </div>
    </div>
  );
}

export function KanbanCardView({ id, data, selected }: NodeProps<KanbanCardNode>) {
  const t = useT();
  const theme = useCanvasTheme();
  const rename = useRename(id, data.label);
  const lines = wrapWords(data.label, cardTextWidth());
  const meta = data.ticket || data.assigned;
  const kb = kanbanColours(theme);
  return (
    <div
      className={`kb-card${selected ? " selected" : ""}`}
      style={
        {
          "--kb": priorityColour(data.priority, theme),
          "--kb-card": kb.card,
          "--kb-border": kb.cardBorder,
          borderLeftWidth: KB.stripe,
          padding: `${KB.cardPadY}px ${KB.cardPadX}px`,
        } as React.CSSProperties
      }
      title={data.priority ? `${t("kb.priority")}: ${t(`kb.p.${data.priority}`)}` : undefined}
      onDoubleClick={rename.begin}
    >
      <HandFrame id={id} colour={kb.cardBorder} />
      {rename.editing ? (
        rename.field
      ) : (
        <div
          className="kb-card-label"
          style={{ fontSize: KB_FONTS.card.size, lineHeight: `${KB.lineH}px` }}
        >
          {lines.map((line, i) => (
            <div key={i}>{line || " "}</div>
          ))}
        </div>
      )}
      {meta && (
        <div
          className="kb-card-meta"
          style={{ height: KB.metaH, fontSize: KB_FONTS.meta.size }}
        >
          <span>{data.ticket ?? ""}</span>
          <span>{data.assigned ?? ""}</span>
        </div>
      )}
    </div>
  );
}
