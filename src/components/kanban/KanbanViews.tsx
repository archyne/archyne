import type { NodeProps } from "@xyflow/react";
import type { KanbanCardNode, KanbanColumnNode } from "../../model/types";
import { useRename } from "../useRename";
import { useThemeStore } from "../../theme";
import { useT } from "../../i18n";
import {
  KB,
  KB_FONTS,
  cardTextWidth,
  kanbanColours,
  priorityColour,
  wrapWords,
} from "../../render/kanban";
import "./kanban.css";

/**
 * A kanban board on the canvas: adapters over `render/kanban.ts`, which the
 * SVG export draws with too — every size, line break and colour comes from
 * there.
 */
export function KanbanColumnView({ id, data, selected }: NodeProps<KanbanColumnNode>) {
  const theme = useThemeStore((s) => s.resolved);
  const rename = useRename(id, data.label);
  const kb = kanbanColours(theme);
  return (
    <div
      // Not draggable (its place is its order), so `nopan` keeps the canvas's
      // zoom from taking the double-click that renames — see the mindmap's.
      className={`kb-column nopan${selected ? " selected" : ""}`}
      style={{ "--kb-column": kb.column, "--kb-border": kb.border } as React.CSSProperties}
    >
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
  const theme = useThemeStore((s) => s.resolved);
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
          "--kb-border": kb.border,
          borderLeftWidth: KB.stripe,
          padding: `${KB.cardPadY}px ${KB.cardPadX}px`,
        } as React.CSSProperties
      }
      title={data.priority ? `${t("kb.priority")}: ${t(`kb.p.${data.priority}`)}` : undefined}
      onDoubleClick={rename.begin}
    >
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
