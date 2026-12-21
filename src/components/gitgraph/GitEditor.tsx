import { useId, useMemo } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { useThemeStore } from "../../theme";
import { branchColours } from "../../render/mindmap";
import {
  addStep,
  attr,
  COMMIT_TYPES,
  freshBranch,
  moveStep,
  orientation,
  readGit,
  removeLine,
  simulate,
  steps,
  withOrientation,
  withStep,
  writeGit,
  type GitLine,
  type GitOp,
  type GitProblem,
  type GitStep,
} from "../../model/gitgraph";
import "./gitgraph.css";

const OPS: GitOp[] = ["commit", "branch", "checkout", "merge", "cherry-pick"];

/**
 * A git graph, edited as the steps it is written in. Each step shows the
 * branch it happens on, as Mermaid will draw it, and a step Mermaid would
 * refuse — and with it the whole drawing — says so, and why, where it is.
 * The graph stays Mermaid's drawing on the canvas.
 *
 * Every edit rewrites only the line it touches (see `model/gitgraph.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function GitEditor() {
  const t = useT();
  const theme = useThemeStore((s) => s.resolved);
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const lines = useMemo(() => readGit(code), [code]);
  const walk = useMemo(() => simulate(lines), [lines]);
  const idsList = useId();

  const commit = (next: GitLine[]) => void applyCode(writeGit(next), { record: true });
  const found = steps(lines);
  const colour = (branch: string) =>
    branchColours(Math.max(0, walk.branches.indexOf(branch)), theme).line;
  const refused = [...walk.at.values()].filter((s) => s.problem && !s.warning).length;
  const end = found.length ? (walk.at.get(found.at(-1)!.index)?.branch ?? "main") : "main";
  const last = found.at(-1)?.index ?? lines.length - 1;
  const say = (p: GitProblem) => t(p.key, "branch" in p ? { branch: p.branch } : { id: p.id });

  return (
    <section className="inspector git-editor">
      <div className="panel-title">{t("git.heading")}</div>
      <label>
        {t("git.orientation")}
        <select
          value={orientation(lines)}
          onChange={(e) => commit(withOrientation(lines, e.target.value as "LR" | "TB" | "BT"))}
        >
          <option value="LR">{t("git.LR")}</option>
          <option value="TB">{t("git.TB")}</option>
          <option value="BT">{t("git.BT")}</option>
        </select>
      </label>

      {refused > 0 && (
        <div className="git-warning" role="status">
          {t("git.refused", { count: refused })}
        </div>
      )}

      <datalist id={idsList}>
        {walk.ids.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>

      <ol className="git-steps">
        {found.map(({ index, step }, k) => {
          const state = walk.at.get(index);
          const here = state?.branch ?? "main";
          const problem = state?.problem;
          const errorId = `git-step-${index}-problem`;
          const invalid = problem && !state?.warning ? true : undefined;
          const described = problem ? errorId : undefined;
          return (
            <li
              key={k}
              className={`git-step${problem ? (state?.warning ? " warn" : " bad") : ""}`}
            >
              <div className="git-step-head">
                <span
                  className="git-lane"
                  style={{ "--git": colour(here) } as React.CSSProperties}
                >
                  {t("git.on", { branch: here })}
                </span>
                <select
                  className="git-op"
                  aria-label={t("git.stepN", { n: k + 1 })}
                  value={step.op}
                  onChange={(e) => {
                    const op = e.target.value as GitOp;
                    const branch =
                      op === "branch"
                        ? freshBranch(lines, t("git.newBranch"))
                        : op === "checkout" || op === "merge"
                          ? (walk.branches.find((b) => b !== here) ?? "main")
                          : "";
                    commit(withStep(lines, index, { op, branch }));
                  }}
                >
                  {OPS.map((op) => (
                    <option key={op} value={op}>
                      {t(`git.op.${op}`)}
                    </option>
                  ))}
                </select>
                <div className="git-actions">
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("git.moveUp", { n: k + 1 })}
                    title={t("mm.moveUp")}
                    disabled={k === 0}
                    onClick={() => commit(moveStep(lines, index, -1))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("git.moveDown", { n: k + 1 })}
                    title={t("mm.moveDown")}
                    disabled={k === found.length - 1}
                    onClick={() => commit(moveStep(lines, index, 1))}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("git.delete", { n: k + 1 })}
                    title={t("git.delete", { n: k + 1 })}
                    onClick={() => commit(removeLine(lines, index))}
                  >
                    ×
                  </button>
                </div>
              </div>
              <StepFields
                step={step}
                n={k + 1}
                here={here}
                branches={walk.branches}
                idsList={idsList}
                invalid={invalid}
                described={described}
                onChange={(patch) => commit(withStep(lines, index, patch))}
              />
              {problem && (
                <p id={errorId} className="git-problem">
                  {say(problem)}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => commit(addStep(lines, last, "commit"))}
        >
          {t("git.addCommit")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => {
            // A branch to work on is a branch switched to: both steps at once.
            const name = freshBranch(lines, t("git.newBranch"));
            const withBranch = addStep(lines, last, "branch", name);
            commit(addStep(withBranch, last + 1, "checkout", name));
          }}
        >
          {t("git.addBranch")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={walk.branches.length < 2}
          onClick={() =>
            commit(
              addStep(
                lines,
                last,
                "checkout",
                walk.branches.find((b) => b !== end)!,
              ),
            )
          }
        >
          {t("git.addCheckout")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={walk.branches.length < 2}
          onClick={() => {
            // The branch most recently made that is not this one: usually the one just worked on.
            const from = [...walk.branches].reverse().find((b) => b !== end)!;
            commit(addStep(lines, last, "merge", from));
          }}
        >
          {t("git.addMerge")}
        </button>
      </div>
    </section>
  );
}

function StepFields({
  step,
  n,
  here,
  branches,
  idsList,
  invalid,
  described,
  onChange,
}: {
  step: GitStep;
  n: number;
  here: string;
  branches: string[];
  idsList: string;
  invalid: true | undefined;
  described: string | undefined;
  onChange: (patch: { branch?: string; attrs?: Record<string, string> }) => void;
}) {
  const t = useT();
  const text = (key: "id" | "tag", list?: string) => (
    <label className="git-field">
      {t(`git.${key}`)}
      <input
        key={`${key}-${attr(step, key)}`}
        list={list}
        aria-label={t(key === "id" ? "git.idOf" : "git.tagOf", { n })}
        aria-invalid={key === "id" && step.op === "cherry-pick" ? invalid : undefined}
        aria-describedby={key === "id" ? described : undefined}
        defaultValue={attr(step, key)}
        onBlur={(e) => {
          if (e.target.value.trim() !== attr(step, key)) {
            onChange({ attrs: { [key]: e.target.value.trim() } });
          }
        }}
      />
    </label>
  );
  const type = () => (
    <label className="git-field">
      {t("git.type")}
      <select
        aria-label={t("git.typeOf", { n })}
        value={attr(step, "type") || "NORMAL"}
        onChange={(e) =>
          onChange({ attrs: { type: e.target.value === "NORMAL" ? "" : e.target.value } })
        }
      >
        {COMMIT_TYPES.map((c) => (
          <option key={c} value={c}>
            {t(`git.type.${c}`)}
          </option>
        ))}
      </select>
    </label>
  );
  const pick = (exclude?: string) => {
    const choices = branches.filter((b) => b !== exclude);
    if (!choices.includes(step.branch)) choices.push(step.branch);
    return (
      <label className="git-field">
        {t("git.branch")}
        <select
          aria-label={t("git.branchOf", { n })}
          aria-invalid={invalid}
          aria-describedby={described}
          value={step.branch}
          onChange={(e) => onChange({ branch: e.target.value })}
        >
          {choices.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </label>
    );
  };
  switch (step.op) {
    case "commit":
      return (
        <div className="git-fields">
          {text("id")}
          {text("tag")}
          {type()}
        </div>
      );
    case "branch":
      return (
        <div className="git-fields">
          <label className="git-field wide">
            {t("git.newName")}
            <input
              key={`b-${step.branch}`}
              aria-label={t("git.newNameOf", { n })}
              aria-invalid={invalid}
              aria-describedby={described}
              defaultValue={step.branch}
              onBlur={(e) => {
                if (e.target.value.trim() && e.target.value.trim() !== step.branch) {
                  onChange({ branch: e.target.value.trim() });
                }
              }}
            />
          </label>
        </div>
      );
    case "checkout":
      return <div className="git-fields">{pick()}</div>;
    case "merge":
      return (
        <div className="git-fields">
          {pick(here)}
          {text("tag")}
          {type()}
        </div>
      );
    case "cherry-pick":
      return (
        <div className="git-fields">
          {text("id", idsList)}
          {text("tag")}
        </div>
      );
  }
}
