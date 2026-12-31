import { useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { NameField } from "../NameField";
import type { NameProblem } from "../../model/names";
import {
  addSection,
  addTask,
  moveTask,
  readGantt,
  removeLine,
  renameSection,
  setting,
  tasksBySection,
  withId,
  withSetting,
  withTask,
  writeGantt,
  type GanttLine,
  type GanttTag,
  type GanttTask,
} from "../../model/gantt";
import "./gantt.css";

/**
 * A gantt chart's tasks, edited as a list. The chart itself stays Mermaid's
 * drawing on the canvas — it has a good one — and this is where it changes:
 * sections, and in each its tasks, one click away from their fields.
 *
 * Every edit rewrites only the line it touches (see `model/gantt.ts`), and
 * goes through `applyCode` like any other: one step of undo, and a parse
 * error shown where every other parse error is.
 */
export function GanttEditor() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const nodes = useGraphStore((s) => s.nodes);
  const lines = useMemo(() => readGantt(code), [code]);
  const [open, setOpen] = useState<number | null>(null);

  const commit = (next: GanttLine[]) => void applyCode(writeGantt(next), { record: true });
  const ids = lines
    .filter((l): l is GanttTask => l.kind === "task" && Boolean(l.id))
    .map((l) => l.id);

  const settingField = (key: string, label: string) => (
    <label>
      {label}
      <input
        key={`${key}-${setting(lines, key)}`}
        defaultValue={setting(lines, key)}
        onBlur={(e) => {
          if (e.target.value.trim() !== setting(lines, key)) {
            commit(withSetting(lines, key, e.target.value));
          }
        }}
      />
    </label>
  );

  return (
    <section className="inspector gantt-editor">
      <div className="panel-title">{t("gantt.heading")}</div>
      {settingField("title", t("insp.title"))}
      {settingField("dateFormat", t("gantt.dateFormat"))}

      <datalist id="gantt-after">
        {ids.map((id) => (
          <option key={id} value={`after ${id}`} />
        ))}
      </datalist>

      {tasksBySection(lines).map((group) => {
        const heading = group.section >= 0 ? lines[group.section] : null;
        const last = group.tasks.at(-1) ?? group.section;
        return (
          <div key={`g${group.section}`} className="gantt-section">
            {heading?.kind === "section" ? (
              <input
                className="gantt-section-name"
                aria-label={t("tl.section")}
                key={`s-${heading.raw}`}
                defaultValue={heading.name}
                onBlur={(e) => {
                  if (e.target.value.trim() !== heading.name) {
                    commit(renameSection(lines, group.section, e.target.value));
                  }
                }}
              />
            ) : (
              <div className="gantt-section-name dim">{t("gantt.noSection")}</div>
            )}
            <ul className="gantt-tasks">
              {group.tasks.map((i) => (
                <TaskRow
                  key={`${i}-${lines[i].raw}`}
                  task={lines[i] as GanttTask}
                  expanded={open === i}
                  onToggle={() => setOpen(open === i ? null : i)}
                  onChange={(patch) => commit(withTask(lines, i, patch))}
                  onId={(id) => {
                    const drawn = nodes.find((n) => n.type === "gntask" && n.data.line === i);
                    const next = withId(lines, i, id, String(drawn?.data.startsOn ?? ""));
                    if (typeof next === "string") return next;
                    commit(next);
                    return null;
                  }}
                  onMove={(delta) => {
                    // It takes the place of the task it swapped with, and
                    // stays open there.
                    const other = group.tasks[group.tasks.indexOf(i) + delta];
                    if (other === undefined) return;
                    if (open === i) setOpen(other);
                    commit(moveTask(lines, i, delta));
                  }}
                  onDelete={() => {
                    setOpen(null);
                    commit(removeLine(lines, i));
                  }}
                />
              ))}
            </ul>
            <button
              type="button"
              className="mini"
              onClick={() => {
                setOpen(last + 1);
                commit(addTask(lines, last));
              }}
            >
              {t("gantt.addTask")}
            </button>
          </div>
        );
      })}

      <button
        type="button"
        className="mini"
        onClick={() => {
          setOpen(lines.length + 1);
          commit(addSection(lines));
        }}
      >
        {t("gantt.addSection")}
      </button>
    </section>
  );
}

function TaskRow({
  task,
  expanded,
  onToggle,
  onChange,
  onId,
  onMove,
  onDelete,
}: {
  task: GanttTask;
  expanded: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<GanttTask>) => void;
  onId: (id: string) => NameProblem | null;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const status = task.tags.includes("done")
    ? "done"
    : task.tags.includes("active")
      ? "active"
      : "";
  const withTags = (keep: (tag: GanttTag) => boolean, add: GanttTag[]) => [
    ...task.tags.filter(keep),
    ...add,
  ];
  const field = (
    key: "name" | "start" | "end",
    label: string,
    hint?: string,
    list?: string,
  ) => (
    <label title={hint}>
      {label}
      <input
        defaultValue={task[key]}
        list={list}
        placeholder={hint}
        onBlur={(e) => {
          if (e.target.value.trim() !== task[key]) onChange({ [key]: e.target.value.trim() });
        }}
      />
    </label>
  );

  return (
    <li className={`gantt-task${expanded ? " open" : ""}`}>
      <button
        type="button"
        className="gantt-summary"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className="gantt-name">
          {task.tags.includes("milestone") ? "◆ " : ""}
          {task.name}
        </span>
        <span className="gantt-when">{[task.start, task.end].filter(Boolean).join(" → ")}</span>
      </button>
      {expanded && (
        <div className="gantt-fields">
          {field("name", t("gantt.task"))}
          <label>
            {t("gantt.status")}
            <select
              value={status}
              onChange={(e) =>
                onChange({
                  tags: withTags(
                    (tag) => tag !== "done" && tag !== "active",
                    e.target.value ? [e.target.value as GanttTag] : [],
                  ),
                })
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
              checked={task.tags.includes("crit")}
              onChange={(e) =>
                onChange({
                  tags: withTags((tag) => tag !== "crit", e.target.checked ? ["crit"] : []),
                })
              }
            />
            {t("gantt.crit")}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={task.tags.includes("milestone")}
              onChange={(e) =>
                onChange({
                  tags: withTags(
                    (tag) => tag !== "milestone",
                    e.target.checked ? ["milestone"] : [],
                  ),
                })
              }
            />
            {t("gantt.milestone")}
          </label>
          <NameField of="" label={t("gantt.id")} value={task.id} optional give={onId} />
          {field("start", t("gantt.start"), t("gantt.startHint"), "gantt-after")}
          {field("end", t("gantt.end"), t("gantt.endHint"))}
          <div className="mm-actions">
            <button type="button" className="mini" onClick={() => onMove(-1)}>
              {t("mm.moveUp")}
            </button>
            <button type="button" className="mini" onClick={() => onMove(1)}>
              {t("mm.moveDown")}
            </button>
            <button type="button" className="mini" onClick={onDelete}>
              {t("gantt.delete")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
