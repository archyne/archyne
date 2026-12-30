/**
 * A git graph as the steps it is written in — commit, branch, checkout,
 * merge, cherry-pick — each a line that can be edited on its own, and the
 * history those steps make.
 *
 *     gitGraph LR:
 *       commit id: "Alpha"
 *       branch develop
 *       checkout develop
 *       commit tag: "v1" type: HIGHLIGHT
 *       checkout main
 *       merge develop
 *
 * Read from the text like the other charts' editors (see `model/pie.ts`): a
 * change rewrites its own line and nothing else.
 *
 * Mermaid builds the history while it parses, and refuses a file whose
 * steps git itself would refuse — a checkout of a branch not yet made, a
 * merge of a branch into itself or of one with nothing new, a cherry-pick of
 * a commit already on the branch. `simulate` walks the steps the same way,
 * so the editor can say which step is wrong, and why, before Mermaid fails
 * the whole drawing over it.
 */

export type GitOp = "commit" | "branch" | "checkout" | "merge" | "cherry-pick";
export const COMMIT_TYPES = ["NORMAL", "HIGHLIGHT", "REVERSE"] as const;

export interface GitStep {
  kind: "step";
  op: GitOp;
  /** The branch a `branch`, `checkout` or `merge` names. */
  branch: string;
  /** `checkout` or its alias `switch`, as written. */
  keyword: string;
  /** Attributes in the order written — id, tag, type, msg, order, parent. */
  attrs: Array<[string, string]>;
  indent: string;
  raw: string;
}

export interface GitOther {
  kind: "other";
  raw: string;
}

export type GitLine = GitStep | GitOther;

const OP = /^(\s*)(commit|branch|checkout|switch|merge|cherry-pick)\b\s*(.*)$/;
const ATTR = /(\w+)\s*:\s*("([^"]*)"|[^\s"]+)/g;

function readName(rest: string): { name: string; after: string } {
  const quoted = /^"([^"]*)"\s*(.*)$/.exec(rest);
  if (quoted) return { name: quoted[1], after: quoted[2] };
  const bare = /^(\S+)\s*(.*)$/.exec(rest);
  return bare ? { name: bare[1], after: bare[2] } : { name: "", after: "" };
}

function readAttrs(text: string): Array<[string, string]> {
  return [...text.matchAll(ATTR)].map((m) => [m[1], m[3] ?? m[2]]);
}

export function readGit(code: string): GitLine[] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): GitLine => {
      const m = OP.exec(raw);
      if (!m) return { kind: "other", raw };
      const keyword = m[2];
      const op = (keyword === "switch" ? "checkout" : keyword) as GitOp;
      const named = op === "branch" || op === "checkout" || op === "merge";
      const { name, after } = named ? readName(m[3]) : { name: "", after: m[3] };
      return {
        kind: "step",
        op,
        branch: name,
        keyword,
        attrs: readAttrs(after),
        indent: m[1],
        raw,
      };
    });
}

export function writeGit(lines: GitLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

export function attr(step: GitStep, key: string): string {
  return step.attrs.find(([k]) => k === key)?.[1] ?? "";
}

/** A branch name bare when Mermaid reads it bare, else quoted. */
function branchName(name: string): string {
  const n = name.replace(/\n/g, " ").replace(/"/g, "'").trim() || "branch";
  return /^[\w./-]+$/.test(n) ? n : `"${n}"`;
}

const QUOTED = new Set(["id", "tag", "msg", "parent"]);

export function stepLine(s: Omit<GitStep, "kind" | "raw">): string {
  const attrs = s.attrs
    .filter(([, v]) => v.trim() !== "")
    .map(([k, v]) =>
      QUOTED.has(k)
        ? `${k}: "${v.replace(/\n/g, " ").replace(/"/g, "'").trim()}"`
        : `${k}: ${v.trim()}`,
    );
  const keyword = s.op === "checkout" ? s.keyword || "checkout" : s.op;
  const named = s.op === "branch" || s.op === "checkout" || s.op === "merge";
  return [`${s.indent}${keyword}`, named ? branchName(s.branch) : "", ...attrs]
    .filter(Boolean)
    .join(" ");
}

export function steps(lines: GitLine[]): Array<{ index: number; step: GitStep }> {
  return lines.flatMap((l, index) => (l.kind === "step" ? [{ index, step: l }] : []));
}

export function withStep(
  lines: GitLine[],
  index: number,
  patch: Partial<Pick<GitStep, "op" | "branch">> & { attrs?: Record<string, string> },
): GitLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "step") return l;
    let attrs = l.attrs;
    for (const [k, v] of Object.entries(patch.attrs ?? {})) {
      attrs = attrs.some(([key]) => key === k)
        ? attrs.map(([key, old]) => [key, key === k ? v : old] as [string, string])
        : [...attrs, [k, v]];
    }
    // A step turned into another keeps only what the new one can carry.
    const op = patch.op ?? l.op;
    if (op !== l.op) {
      const keep: Record<GitOp, string[]> = {
        commit: ["id", "tag", "type", "msg"],
        branch: ["order"],
        checkout: [],
        merge: ["id", "tag", "type"],
        "cherry-pick": ["id", "tag", "parent"],
      };
      attrs = attrs.filter(([k]) => keep[op].includes(k));
    }
    const next = { ...l, op, branch: patch.branch ?? l.branch, attrs };
    return { ...next, raw: stepLine(next) };
  });
}

/** A step after line `after` (at the end when it is past the last). */
export function addStep(
  lines: GitLine[],
  after: number,
  op: GitOp,
  branch = "",
  attrs: Array<[string, string]> = [],
): GitLine[] {
  const found = steps(lines);
  const indent = found[0]?.step.indent ?? "  ";
  const fields = { op, branch, keyword: op === "checkout" ? "checkout" : op, attrs, indent };
  const step: GitStep = { kind: "step", ...fields, raw: stepLine(fields) };
  const at = Math.min(after + 1, lines.length);
  return [...lines.slice(0, at), step, ...lines.slice(at)];
}

export function removeLine(lines: GitLine[], index: number): GitLine[] {
  return lines.filter((_, i) => i !== index);
}

/** Swap a step with the previous (-1) or next (+1) step. */
export function moveStep(lines: GitLine[], index: number, delta: -1 | 1): GitLine[] {
  const at = steps(lines).map((s) => s.index);
  const other = at[at.indexOf(index) + delta];
  if (other === undefined || !at.includes(index)) return lines;
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

/* ---------- orientation ---------- */

const HEADER = /^(\s*)gitGraph\b\s*(?:(LR|TB|BT)\s*:)?\s*$/;

export function orientation(lines: GitLine[]): "LR" | "TB" | "BT" {
  for (const l of lines) {
    const m = HEADER.exec(l.raw);
    if (m) return (m[2] as "LR" | "TB" | "BT") ?? "LR";
  }
  return "LR";
}

export function withOrientation(lines: GitLine[], dir: "LR" | "TB" | "BT"): GitLine[] {
  return lines.map((l) => {
    const m = HEADER.exec(l.raw);
    return m ? { kind: "other", raw: `${m[1]}gitGraph${dir === "LR" ? "" : ` ${dir}:`}` } : l;
  });
}

/* ---------- the history ---------- */

export type GitProblem =
  | { key: "git.noBranch"; branch: string }
  | { key: "git.branchExists"; branch: string }
  | { key: "git.mergeSelf"; branch: string }
  | { key: "git.mergeNothing"; branch: string }
  | { key: "git.mergeEmpty"; branch: string }
  | { key: "git.pickUnknown"; id: string }
  | { key: "git.pickHere"; id: string }
  | { key: "git.duplicateId"; id: string };

/** A commit the steps made: a commit, a merge, or a cherry-pick. */
export interface GitCommit {
  /** The line of the step that made it. */
  line: number;
  /** Its id as written, or `#n` for one Mermaid names itself. */
  key: string;
  /** Its id as written, or "" for none. */
  id: string;
  branch: string;
  kind: "commit" | "merge" | "pick";
  /** The commits it follows: none for the first, two for a merge. */
  parents: string[];
  /** A cherry-pick: the commit it copies. */
  picked?: string;
}

export interface GitWalk {
  /** For each step, by line index: the branch it happens on, and what is wrong with it. */
  at: Map<number, { branch: string; problem?: GitProblem; warning?: boolean }>;
  /** Every branch, in the order made, `main` first. */
  branches: string[];
  /** Every commit id written, for cherry-picks to choose from. */
  ids: string[];
  /** Every commit made, in order — what a drawing of the history draws. */
  commits: GitCommit[];
  /** A branch's `order:`, where it was given one. */
  order: Map<string, number>;
  /** The branch the last step leaves off on. */
  current: string;
}

/**
 * The steps walked as Mermaid walks them: which branch each happens on, and
 * the first thing about it Mermaid would refuse. A step that fails changes
 * nothing, so one mistake is not blamed for the steps after it.
 */
export function simulate(lines: GitLine[]): GitWalk {
  const heads = new Map<string, string | null>([["main", null]]);
  const commitBranch = new Map<string, string>();
  const ids: string[] = [];
  const commits: GitCommit[] = [];
  const order = new Map<string, number>();
  const at: GitWalk["at"] = new Map();
  let current = "main";
  let n = 0;
  const fresh = () => `#${n++}`;
  for (const { index, step } of steps(lines)) {
    const here = current;
    const fail = (problem: GitProblem) => at.set(index, { branch: here, problem });
    switch (step.op) {
      case "commit": {
        const id = attr(step, "id");
        const duplicate = id !== "" && commitBranch.has(id);
        const key = id && !duplicate ? id : fresh();
        const head = heads.get(current);
        commits.push({
          line: index,
          key,
          id: duplicate ? "" : id,
          branch: current,
          kind: "commit",
          parents: head ? [head] : [],
        });
        commitBranch.set(key, current);
        heads.set(current, key);
        if (id && !duplicate) ids.push(id);
        at.set(
          index,
          duplicate
            ? { branch: here, problem: { key: "git.duplicateId", id }, warning: true }
            : { branch: here },
        );
        break;
      }
      case "branch": {
        if (heads.has(step.branch)) {
          fail({ key: "git.branchExists", branch: step.branch });
          break;
        }
        heads.set(step.branch, heads.get(current) ?? null);
        const rank = Number(attr(step, "order"));
        if (attr(step, "order") !== "" && Number.isFinite(rank)) order.set(step.branch, rank);
        at.set(index, { branch: here });
        // Made and switched to, as Mermaid does: a `checkout` after it is
        // often written, and says nothing new.
        current = step.branch;
        break;
      }
      case "checkout": {
        if (!heads.has(step.branch)) {
          fail({ key: "git.noBranch", branch: step.branch });
          break;
        }
        current = step.branch;
        at.set(index, { branch: current });
        break;
      }
      case "merge": {
        const other = step.branch;
        if (other === current) fail({ key: "git.mergeSelf", branch: other });
        else if (!heads.has(other)) fail({ key: "git.noBranch", branch: other });
        else if (!heads.get(other) || !heads.get(current))
          fail({ key: "git.mergeEmpty", branch: other });
        else if (heads.get(other) === heads.get(current))
          fail({ key: "git.mergeNothing", branch: other });
        else {
          const id = attr(step, "id") || fresh();
          commits.push({
            line: index,
            key: id,
            id: attr(step, "id"),
            branch: current,
            kind: "merge",
            parents: [heads.get(current)!, heads.get(other)!],
          });
          commitBranch.set(id, current);
          heads.set(current, id);
          at.set(index, { branch: here });
        }
        break;
      }
      case "cherry-pick": {
        const id = attr(step, "id");
        if (!commitBranch.has(id)) fail({ key: "git.pickUnknown", id });
        else if (commitBranch.get(id) === current) fail({ key: "git.pickHere", id });
        else {
          const key = fresh();
          const head = heads.get(current);
          commits.push({
            line: index,
            key,
            id: "",
            branch: current,
            kind: "pick",
            parents: head ? [head, id] : [],
            picked: id,
          });
          commitBranch.set(key, current);
          heads.set(current, key);
          at.set(index, { branch: here });
        }
        break;
      }
    }
  }
  return { at, branches: [...heads.keys()], ids, commits, order, current };
}

/** A branch name not yet used: `feature`, `feature-2`, … */
export function freshBranch(lines: GitLine[], base: string): string {
  const used = new Set(simulate(lines).branches);
  let name = base;
  for (let k = 2; used.has(name); k++) name = `${base}-${k}`;
  return name;
}
