import { useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { nameTaken } from "../../model/names";
import { NameField } from "../NameField";
import { COMMIT_TYPES } from "../../model/gitgraph";
import {
  branchesAt,
  cherryPickAfter,
  commitOn,
  mergeAfter,
  mergeAtEnd,
  moveCommit,
  withCommit,
} from "../../model/kinds/gitgraph";
import type { GitBranchNode, GitCommitNode } from "../../model/types";
import "./gitCanvas.css";

/** Every branch's name, in lane order, for the choosers. */
function useBranches(): string[] {
  const nodes = useGraphStore((s) => s.nodes);
  return nodes
    .filter((n): n is GitBranchNode => n.type === "gtbranch")
    .sort((a, b) => a.data.lane - b.data.lane)
    .map((n) => n.data.label);
}

/** A chooser of another branch and the button that acts with it. */
function BranchAction({
  label,
  action,
  choices,
  onRun,
}: {
  label: string;
  action: string;
  choices: string[];
  onRun: (branch: string) => void;
}) {
  const [chosen, setChosen] = useState("");
  const value = choices.includes(chosen) ? chosen : (choices[0] ?? "");
  return (
    <div className="gtc-pair">
      <label>
        {label}
        <select
          value={value}
          disabled={!choices.length}
          onChange={(e) => setChosen(e.target.value)}
        >
          {choices.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      </label>
      <div className="mm-actions">
        <button type="button" className="mini" disabled={!value} onClick={() => onRun(value)}>
          {action}
        </button>
      </div>
    </div>
  );
}

/**
 * A commit, in the inspector: its id (the cherry-picks that name it
 * follow), tag and type; and what can happen next from it — a commit after
 * it, a branch off it, another branch merged in, a copy onto another
 * branch — or to it: moved a step either way, deleted.
 */
export function GitCommitFields({ node }: { node: GitCommitNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const gitApply = useGraphStore((s) => s.gitApply);
  const gitAddCommit = useGraphStore((s) => s.gitAddCommit);
  const gitAddBranch = useGraphStore((s) => s.gitAddBranch);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  // Only what exists at this point in the history: a later branch cannot be
  // merged or copied onto here, and Mermaid would refuse the whole file.
  const others = branchesAt(code, d.line).filter((b) => b !== d.branch);
  const back = moveCommit(code, d.line, -1);
  const on = moveCommit(code, d.line, 1);
  return (
    <>
      <p className="gtc-on">
        {t("git.on", { branch: d.branch })}
        {d.picked ? ` · ${t("gtc.copies", { id: d.picked })}` : ""}
      </p>
      <NameField
        of={node.id}
        label={t("git.id")}
        value={d.label}
        placeholder={t("gtc.noId")}
        optional
        fixed={d.kind === "pick"}
        give={(name) => {
          if (nameTaken(useGraphStore.getState().nodes, node.id, name)) return "taken";
          updateNodeData(node.id, { label: name });
          return null;
        }}
      />
      <div className="gtc-pair">
        <label>
          {t("git.tag")}
          <input
            key={`tag-${d.tag}`}
            defaultValue={d.tag}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== d.tag) gitApply(withCommit(code, d.line, { tag: v }));
            }}
          />
        </label>
        {d.kind !== "pick" && (
          <label>
            {t("git.type")}
            <select
              value={d.commitType || "NORMAL"}
              onChange={(e) =>
                gitApply(
                  withCommit(code, d.line, {
                    type: e.target.value === "NORMAL" && !d.commitType ? "" : e.target.value,
                  }),
                )
              }
            >
              {COMMIT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`git.type.${type}`)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={gitAddCommit}>
          {t("gtc.commitAfter")}
        </button>
        <button type="button" className="mini" onClick={gitAddBranch}>
          {t("gtc.branchHere")}
        </button>
      </div>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && gitApply(back)}
        >
          {t("gtc.earlier")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!on}
          onClick={() => on && gitApply(on)}
        >
          {t("gtc.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("gtc.deleteCommit")}
        </button>
      </div>
      <div className="gtc-group-title">{t("gtc.withOthers")}</div>
      <BranchAction
        label={t("gtc.mergeIn")}
        action={t("git.addMerge")}
        choices={others}
        onRun={(b) => gitApply(mergeAfter(code, d.line, b))}
      />
      <BranchAction
        label={t("gtc.pickOnto")}
        action={t("git.op.cherry-pick")}
        choices={others}
        onRun={(b) => gitApply(cherryPickAfter(code, d.line, b, "picked"))}
      />
    </>
  );
}

/**
 * A branch, in the inspector: its name, renamed in every step that names
 * it; a commit on it; and merging it into another.
 */
export function GitBranchFields({ node }: { node: GitBranchNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const gitApply = useGraphStore((s) => s.gitApply);
  const branches = useBranches();
  const name = node.data.label;
  return (
    <>
      <NameField
        of={node.id}
        label={t("gtc.name")}
        value={name}
        clean={(typed) => typed.trim().replace(/\s+/g, "-")}
        fixed={node.data.first}
        give={(name) => {
          if (nameTaken(useGraphStore.getState().nodes, node.id, name)) return "taken";
          updateNodeData(node.id, { label: name });
          return null;
        }}
      />
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => gitApply(commitOn(code, name))}>
          {t("gtc.commitOnBranch")}
        </button>
      </div>
      <BranchAction
        label={t("gtc.mergeInto")}
        action={t("git.addMerge")}
        choices={branches.filter((b) => b !== name)}
        onRun={(into) => gitApply(mergeAtEnd(code, into, name))}
      />
    </>
  );
}
