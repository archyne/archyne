import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { add, jyId, move, withScore } from "../../model/kinds/journey";
import { readJourney, withTask, writeJourney } from "../../model/journey";
import type { JyFaceNode, JySectionNode, JyTaskNode } from "../../model/types";

const SCORES = ["1", "2", "3", "4", "5"] as const;

/** A task — picked by its box or its face — in the inspector: its name, how it went, its actors. */
export function JyTaskFields({ node }: { node: JyTaskNode | JyFaceNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("jyc.readOnly")}</p>;
  const lines = readJourney(code);
  const task = lines[d.line];
  if (task?.kind !== "task") return null;
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  const patch = (p: { name?: string; actors?: string[] }) =>
    docApply({ code: writeJourney(withTask(lines, d.line, p)), select: node.id });
  return (
    <>
      <label>
        {t("jr.task")}
        <input
          key={`n-${task.name}`}
          defaultValue={task.name}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== task.name) patch({ name: v });
          }}
        />
      </label>
      <label>
        {t("jr.scoreOf", { name: task.name })}
        <select
          value={SCORES.includes(task.score as (typeof SCORES)[number]) ? task.score : ""}
          onChange={(e) => {
            const edit = withScore(code, d.line, e.target.value);
            if (edit) docApply({ ...edit, select: node.id });
          }}
        >
          {!SCORES.includes(task.score as (typeof SCORES)[number]) && (
            <option value="">{t("jr.oddScore", { score: task.score })}</option>
          )}
          {SCORES.map((s) => (
            <option key={s} value={s}>
              {t(`jr.score${s}`)}
            </option>
          ))}
        </select>
      </label>
      <p className="fam-hint">{t("jyc.drag")}</p>
      <label>
        {t("jr.actors")}
        <input
          key={`a-${task.actors.join(",")}`}
          defaultValue={task.actors.join(", ")}
          onBlur={(e) => {
            const actors = e.target.value
              .split(",")
              .map((a) => a.trim())
              .filter(Boolean);
            if (actors.join(",") !== task.actors.join(",")) patch({ actors });
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && docApply(back)}
        >
          {t("tm.earlier")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!on}
          onClick={() => on && docApply(on)}
        >
          {t("tm.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: jyId(d.line) }])}
        >
          {t("xy.removeRow", { name: task.name })}
        </button>
      </div>
    </>
  );
}

/** A section in the inspector: its name, a task added to it, deleted with its tasks. */
export function JySectionFields({ node }: { node: JySectionNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("jyc.readOnly")}</p>;
  const task = add(code, node, "next");
  return (
    <>
      <label>
        {t("tl.section")}
        <input
          key={`s-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!task}
          onClick={() => task && docApply(task)}
        >
          {t("jr.addTask")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("jr.deleteSection", { name: d.label })}
        </button>
      </div>
    </>
  );
}
