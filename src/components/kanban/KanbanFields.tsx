import { useMemo } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import {
  KANBAN_PRIORITIES,
  type KanbanCardNode,
  type KanbanColumnNode,
  type KanbanPriority,
} from "../../model/types";

/**
 * The inspector for a board: a card's text, column, assignee, ticket and
 * priority, with the moves the canvas keys make; a column's name.
 */
export function KanbanFields({ node }: { node: KanbanCardNode | KanbanColumnNode }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const addKanbanCard = useGraphStore((s) => s.addKanbanCard);
  const moveKanbanCard = useGraphStore((s) => s.moveKanbanCard);
  const stepKanbanCard = useGraphStore((s) => s.stepKanbanCard);
  // The node list, then filtered: a filtering selector would hand back a new
  // array on every read, which the store takes for a change, forever.
  const nodes = useGraphStore((s) => s.nodes);
  const columns = useMemo(
    () => nodes.filter((n): n is KanbanColumnNode => n.type === "kbcolumn"),
    [nodes],
  );

  if (node.type === "kbcolumn") {
    return (
      <>
        <label>
          {t("kb.column")}
          <input
            id="inspector-label"
            key={`c-${node.id}-${node.data.label}`}
            defaultValue={node.data.label}
            onBlur={(e) => {
              const label = e.target.value.trim();
              if (label && label !== node.data.label) updateNodeData(node.id, { label });
            }}
          />
        </label>
        <div className="mm-actions">
          <button
            type="button"
            className="mini"
            onClick={() => addKanbanCard({ column: node.id })}
          >
            {t("kb.addCard")}
          </button>
        </div>
      </>
    );
  }

  const d = node.data;
  // The keys follow the page: in a right-to-left one the next column is left.
  const rtl = document.dir === "rtl";
  // A text field written back when it is left, and only when it changed.
  const text = (field: "assigned" | "ticket", value: string | undefined) => (
    <input
      key={`${field}-${node.id}-${value ?? ""}`}
      defaultValue={value ?? ""}
      onBlur={(e) => {
        const next = e.target.value.trim();
        if (next !== (value ?? "")) updateNodeData(node.id, { [field]: next || undefined });
      }}
    />
  );
  return (
    <>
      <label>
        {t("kb.card")}
        <textarea
          id="inspector-label"
          key={`l-${node.id}-${d.label}`}
          className="label-field"
          rows={2}
          defaultValue={d.label}
          onBlur={(e) => {
            // One line in the file: Mermaid reads a card as one.
            const label = e.target.value.replace(/\s*\n\s*/g, " ").trim();
            if (label && label !== d.label) updateNodeData(node.id, { label });
          }}
        />
      </label>
      <label>
        {t("kb.column")}
        <select
          value={d.column}
          onChange={(e) => {
            // To the end of its new column.
            const to = e.target.value;
            moveKanbanCard(
              node.id,
              to,
              nodes.filter((n) => n.type === "kbcard" && n.data.column === to).length,
            );
          }}
        >
          {columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.data.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("kb.assigned")}
        {text("assigned", d.assigned)}
      </label>
      <label>
        {t("kb.ticket")}
        {text("ticket", d.ticket)}
      </label>
      <label>
        {t("kb.priority")}
        <select
          value={d.priority ?? ""}
          onChange={(e) =>
            updateNodeData(node.id, {
              priority: (e.target.value || undefined) as KanbanPriority | undefined,
            })
          }
        >
          <option value="">{t("kb.noPriority")}</option>
          {KANBAN_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {t(`kb.p.${p}`)}
            </option>
          ))}
        </select>
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => addKanbanCard({ afterId: node.id })}
        >
          {t("kb.addCard")} <kbd>Enter</kbd>
        </button>
        {(
          [
            ["kb.prevColumn", -1, 0, rtl ? "Alt+→" : "Alt+←"],
            ["kb.nextColumn", 1, 0, rtl ? "Alt+←" : "Alt+→"],
            ["kb.up", 0, -1, "Alt+↑"],
            ["kb.down", 0, 1, "Alt+↓"],
          ] as const
        ).map(([key, dx, dy, keys]) => (
          <button
            key={key}
            type="button"
            className="mini"
            onClick={() => stepKanbanCard(node.id, dx, dy)}
          >
            {t(key)} <kbd>{keys}</kbd>
          </button>
        ))}
      </div>
    </>
  );
}
