import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { readGantt, withId, writeGantt } from "../../model/gantt";
import { move, withDates } from "../../model/kinds/gantt";
import type { GnTaskNode } from "../../model/types";
import { NameField } from "../NameField";

/**
 * A task in the inspector: its name, status and tags, its id, start and end
 * as written, and moving it among its section's tasks or deleting it. Every
 * change is its line rewritten (`model/gantt.ts`), one step of undo.
 */
export function GnTaskFields({ node }: { node: GnTaskNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("gantt.readOnly")}</p>;
  const tags = d.tags;
  const status = tags.includes("done") ? "done" : tags.includes("active") ? "active" : "";
  const set = (patch: Parameters<typeof withDates>[2]) =>
    docApply(withDates(code, d.line, patch));
  const withTags = (keep: (tag: string) => boolean, add: string[]) =>
    set({ tags: [...tags.filter(keep), ...add] as never });
  const ids = readGantt(code).flatMap((l) => (l.kind === "task" && l.id ? [l.id] : []));
  const field = (key: "name" | "start" | "end", label: string, hint?: string) => {
    const value = key === "name" ? d.label : d[key];
    return (
      <label title={hint}>
        {label}
        <input
          key={`${key}-${value}`}
          defaultValue={value}
          placeholder={hint}
          list={key === "start" ? "gnc-after" : undefined}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v !== value) set({ [key]: v });
          }}
        />
      </label>
    );
  };
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  return (
    <>
      <datalist id="gnc-after">
        {ids.map((id) => (
          <option key={id} value={`after ${id}`} />
        ))}
      </datalist>
      {field("name", t("gantt.task"))}
      <label>
        {t("gantt.status")}
        <select
          value={status}
          onChange={(e) =>
            withTags(
              (tag) => tag !== "done" && tag !== "active",
              e.target.value ? [e.target.value] : [],
            )
          }
        >
          <option value="">{t("gantt.planned")}</option>
          <option value="active">{t("gantt.active")}</option>
          <option value="done">{t("gantt.done")}</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={tags.includes("crit")}
          onChange={(e) => withTags((tag) => tag !== "crit", e.target.checked ? ["crit"] : [])}
        />
        {t("gantt.crit")}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={tags.includes("milestone")}
          onChange={(e) =>
            withTags((tag) => tag !== "milestone", e.target.checked ? ["milestone"] : [])
          }
        />
        {t("gantt.milestone")}
      </label>
      <NameField
        of={node.id}
        label={t("gantt.id")}
        value={d.tid}
        optional
        give={(id) => {
          const lines = withId(readGantt(code), d.line, id, d.startsOn);
          if (typeof lines === "string") return lines;
          docApply({ code: writeGantt(lines), select: node.id });
          return null;
        }}
      />
      {field("start", t("gantt.start"), t("gantt.startHint"))}
      {field("end", t("gantt.end"), t("gantt.endHint"))}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && docApply(back)}
        >
          {t("mm.moveUp")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!on}
          onClick={() => on && docApply(on)}
        >
          {t("mm.moveDown")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("gantt.delete")}
        </button>
      </div>
    </>
  );
}
