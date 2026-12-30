import { useId, useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { useI18n, useT } from "../../i18n";
import {
  actors,
  addSection,
  addTask,
  journeyOf,
  moveTask,
  readJourney,
  removeLine,
  removeSection,
  renameActor,
  renameSection,
  tasksBySection,
  title,
  withTask,
  withTitle,
  writeJourney,
  type JourneyLine,
  type JourneyTask,
} from "../../model/journey";
import { FILLS } from "../../model/partColours";
import type { JySectionNode, JyTaskNode } from "../../model/types";
import { jySectionFill } from "../../render/journey";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./journey.css";

/** Mermaid's five moods, worst to best: how far the mouth curves, down to up. */
const MOODS = [-1, -0.5, 0, 0.5, 1] as const;

/**
 * A face as Mermaid draws one in a journey — a circle, two eyes, a mouth —
 * drawn here rather than taken from an emoji font, which renders the five
 * at a different size on every system and cannot be told apart in grey.
 */
function Face({ score }: { score: number }) {
  const mood = MOODS[Math.min(4, Math.max(0, Math.round(score) - 1))];
  // The mouth: a quadratic curve whose middle sinks for a frown, lifts for a smile.
  const mouth = `M7,${14 - mood} Q11,${14 + mood * 4} 15,${14 - mood}`;
  return (
    <svg className="jr-face-icon" viewBox="0 0 22 22" width={22} height={22} aria-hidden="true">
      <circle cx={11} cy={11} r={9.5} />
      <circle className="jr-eye" cx={8} cy={9} r={1.2} />
      <circle className="jr-eye" cx={14} cy={9} r={1.2} />
      <path d={mouth} />
    </svg>
  );
}

/**
 * A user journey, edited as its sections and tasks: each task's score is
 * picked from Mermaid's five faces, and its actors are chips that offer the
 * names already in the journey. Below, every actor with the way the
 * journey went for them — a line through their scores, and the average —
 * renamed there in every task at once. The diagram stays Mermaid's drawing.
 *
 * Every edit rewrites only the line it touches (see `model/journey.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function JourneyEditor() {
  const t = useT();
  const locale = useI18n((s) => s.locale);
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const nodes = useGraphStore((s) => s.nodes);
  const lines = useMemo(() => readJourney(code), [code]);
  const listId = useId();

  const commit = (next: JourneyLine[]) => void applyCode(writeJourney(next), { record: true });
  const cast = actors(lines);
  const groups = tasksBySection(lines);

  return (
    <section className="inspector journey-editor">
      <div className="panel-title">{t("jr.heading")}</div>
      <label>
        {t("insp.title")}
        <input
          key={`title-${title(lines)}`}
          defaultValue={title(lines)}
          onBlur={(e) => {
            if (e.target.value.trim() !== title(lines))
              commit(withTitle(lines, e.target.value));
          }}
        />
      </label>

      <datalist id={listId}>
        {cast.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>

      {groups.map((group, g) => {
        const heading = group.section >= 0 ? lines[group.section] : null;
        // What has its colour: its band, or a task with no section over it. By
        // place, for a first colour moves the lines of the file.
        const place = heading?.kind === "section" ? heading.place : undefined;
        const box = nodes.find((n): n is JySectionNode | JyTaskNode =>
          heading
            ? n.type === "jysection" && n.data.editable && n.data.fill === place
            : n.type === "jytask" && n.data.editable && n.data.order === 0,
        );
        const colour = box && box.data.fill < FILLS && (
          <RowColour
            name={heading?.kind === "section" ? heading.name : t("gantt.noSection")}
            own={box.data.own}
            drawn={jySectionFill(box.data.fill, paint)}
            onPick={(own, gesture) => updateNodeData(box.id, { own }, gesture)}
          />
        );
        const last = group.tasks.at(-1) ?? group.section;
        return (
          <div key={g} className="jr-section">
            {heading?.kind === "section" ? (
              <div className="jr-section-head">
                {colour}
                <input
                  className="jr-section-name"
                  aria-label={t("tl.section")}
                  key={`s-${heading.raw}`}
                  defaultValue={heading.name}
                  onBlur={(e) => {
                    if (e.target.value.trim() !== heading.name) {
                      commit(renameSection(lines, group.section, e.target.value));
                    }
                  }}
                />
                <button
                  type="button"
                  className="mini"
                  aria-label={t("jr.deleteSection", { name: heading.name })}
                  title={t("jr.deleteSection", { name: heading.name })}
                  onClick={() => commit(removeSection(lines, group.section))}
                >
                  ×
                </button>
              </div>
            ) : (
              <div className="jr-section-head">
                {colour}
                <div className="jr-section-name dim">{t("gantt.noSection")}</div>
              </div>
            )}
            <ul className="jr-tasks">
              {group.tasks.map((i, k) => (
                <TaskCard
                  // By place, not by text: adding an actor must not take the
                  // focus out of the field it was typed in.
                  key={k}
                  index={i}
                  task={lines[i] as JourneyTask}
                  listId={listId}
                  first={k === 0}
                  last={k === group.tasks.length - 1}
                  onChange={(patch) => commit(withTask(lines, i, patch))}
                  onMove={(delta) => commit(moveTask(lines, i, delta))}
                  onDelete={() => commit(removeLine(lines, i))}
                />
              ))}
            </ul>
            <button
              type="button"
              className="mini"
              onClick={() => commit(addTask(lines, last, t("jr.newTask")))}
            >
              {t("jr.addTask")}
            </button>
          </div>
        );
      })}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => commit(addSection(lines, t("jr.newSection"), t("jr.newTask")))}
        >
          {t("gantt.addSection")}
        </button>
      </div>

      {cast.length > 0 && (
        <>
          <div className="jr-group-title">{t("jr.actors")}</div>
          <p className="jr-hint">{t("jr.actorsHint")}</p>
          <ul className="jr-actors">
            {cast.map((actor) => {
              const trip = journeyOf(lines, actor);
              const avg = trip.average;
              return (
                <li key={actor} className="jr-actor">
                  <input
                    key={`a-${actor}`}
                    aria-label={t("jr.actorName", { name: actor })}
                    defaultValue={actor}
                    onBlur={(e) => {
                      if (e.target.value.trim() && e.target.value.trim() !== actor) {
                        commit(renameActor(lines, actor, e.target.value));
                      }
                    }}
                  />
                  <Trip
                    scores={trip.tasks.map((x) => x.score)}
                    label={t("jr.trip", {
                      name: actor,
                      scores: trip.tasks.map((x) => `${x.name} ${x.score}`).join(", "),
                    })}
                  />
                  <span className="jr-average">
                    {avg === null ? (
                      "–"
                    ) : (
                      <>
                        <Face score={avg} /> {avg.toLocaleString(locale)}
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function TaskCard({
  index,
  task,
  listId,
  first,
  last,
  onChange,
  onMove,
  onDelete,
}: {
  index: number;
  task: JourneyTask;
  listId: string;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<Pick<JourneyTask, "name" | "score" | "actors">>) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [adding, setAdding] = useState("");
  const name = task.name;
  const add = () => {
    const actor = adding.trim();
    setAdding("");
    if (actor && !task.actors.includes(actor)) onChange({ actors: [...task.actors, actor] });
  };
  return (
    <li className="jr-task">
      <div className="jr-task-head">
        <input
          key={task.name}
          className="jr-task-name"
          aria-label={t("jr.task")}
          defaultValue={task.name}
          onBlur={(e) => {
            if (e.target.value.trim() && e.target.value.trim() !== task.name) {
              onChange({ name: e.target.value.trim() });
            }
          }}
        />
        <button
          type="button"
          className="mini"
          aria-label={t("xy.moveUp", { name })}
          title={t("mm.moveUp")}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="mini"
          aria-label={t("xy.moveDown", { name })}
          title={t("mm.moveDown")}
          disabled={last}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
        <button
          type="button"
          className="mini"
          aria-label={t("xy.removeRow", { name })}
          title={t("xy.removeRow", { name })}
          onClick={onDelete}
        >
          ×
        </button>
      </div>
      <fieldset className="jr-faces">
        <legend className="visually-hidden">{t("jr.scoreOf", { name })}</legend>
        {MOODS.map((_, k) => (
          <label key={k} className="jr-face" title={t(`jr.score${k + 1}` as "jr.score1")}>
            <input
              type="radio"
              name={`jr-score-${index}`}
              value={k + 1}
              checked={task.score === String(k + 1)}
              onChange={() => onChange({ score: String(k + 1) })}
            />
            <Face score={k + 1} />
            <span className="visually-hidden">{t(`jr.score${k + 1}` as "jr.score1")}</span>
          </label>
        ))}
        {!/^[1-5]$/.test(task.score) && (
          <span className="jr-odd-score">{t("jr.oddScore", { score: task.score })}</span>
        )}
      </fieldset>
      <div className="jr-cast">
        <ul className="jr-chips">
          {task.actors.map((a) => (
            <li key={a} className="jr-chip">
              {a}
              <button
                type="button"
                aria-label={t("jr.removeActor", { actor: a, task: name })}
                onClick={() => onChange({ actors: task.actors.filter((x) => x !== a) })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <input
          className="jr-add-actor"
          list={listId}
          aria-label={t("jr.addActor", { task: name })}
          placeholder={t("jr.addActorShort")}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
        />
      </div>
    </li>
  );
}

/** One actor's scores, task by task, as a line from 1 (bottom) to 5 (top). */
function Trip({ scores, label }: { scores: number[]; label: string }) {
  const w = 88;
  const h = 24;
  const x = (i: number) =>
    scores.length < 2 ? w / 2 : 3 + (i * (w - 6)) / (scores.length - 1);
  const y = (s: number) => h - 3 - ((Math.min(5, Math.max(1, s)) - 1) / 4) * (h - 6);
  return (
    <svg className="jr-trip" width={w} height={h} role="img" aria-label={label}>
      <line className="jr-trip-mid" x1={0} x2={w} y1={y(3)} y2={y(3)} />
      <polyline points={scores.map((s, i) => `${x(i)},${y(s)}`).join(" ")} />
      {scores.map((s, i) => (
        <circle key={i} cx={x(i)} cy={y(s)} r={2.5} />
      ))}
    </svg>
  );
}
