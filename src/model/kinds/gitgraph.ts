/**
 * Git graphs: Mermaid's `gitGraph`, as commits on lanes.
 *
 * Loaded on its own chunk the first time one is opened, like the mindmap,
 * and laid out from its steps every time — a lane per branch in Mermaid's
 * order, commits along the history in the order made — so nothing is stored
 * and the canvas ids are places: `g7` is the commit the step on line 7 made,
 * `b:develop` the develop branch's label.
 *
 * A commit is one step among steps that are not nodes: `branch` and
 * `checkout` say where the next commit goes. So the canvas does not write a
 * git graph from its nodes; every node carries the file it came from
 * (`GitDoc`), and what the canvas changes — an id, a branch's name, a commit
 * deleted — is written into those lines by `model/gitgraph.ts`, the rest
 * kept as written. Adding commits, branches and merges is the same: an edit
 * of the steps, then read back.
 */
import {
  attr,
  orientation,
  readGit,
  removeLine,
  simulate,
  steps,
  moveStep,
  withOrientation,
  withStep,
  writeGit,
  type GitLine,
} from "../gitgraph";
import type {
  AnyNode,
  Direction,
  FlowEdge,
  GitBranchNode,
  GitCommitNode,
  GitDoc,
} from "../types";
import { GT, GT_FONTS, crossing, type GitOrient } from "../../render/gitgraph";
import { textMetrics } from "../../textMetrics";

export const commitId = (line: number) => `g${line}`;
export const branchId = (name: string) => `b:${name}`;

/** A branch label's width: its name, and room round it. */
export function branchLabelWidth(name: string): number {
  return Math.ceil(textMetrics().measure(name || " ", GT_FONTS.branch).width) + 20;
}

/** The lanes, in Mermaid's order: an `order:` where given, else as made, `main` first. */
function lanes(branches: string[], order: Map<string, number>): string[] {
  return branches
    .map((name, i) => ({
      name,
      // Mermaid's own reckoning, decimal string and all: 0.1, 0.2, … 0.10.
      rank: order.get(name) ?? (i === 0 ? 0 : parseFloat(`0.${i}`)),
      i,
    }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((b) => b.name);
}

/** Commits and branch labels, read from the source and laid out. */
export function parseGitGraph(code: string): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const lines = readGit(code);
  const walk = simulate(lines);
  const orient = orientation(lines);
  const lane = new Map(lanes(walk.branches, walk.order).map((name, i) => [name, i]));
  const doc: GitDoc = { code, commitLines: walk.commits.map((c) => c.line) };
  const last = Math.max(0, walk.commits.length - 1);
  const vertical = orient !== "LR";
  /** Where commit `seq` on lane `k` sits: its centre. */
  const point = (seq: number, k: number) => {
    const along = (orient === "BT" ? last - seq : seq) * GT.step;
    const across = k * GT.lane;
    return vertical ? { x: across, y: along } : { x: along, y: across };
  };

  const commits: GitCommitNode[] = walk.commits.map((c, seq) => {
    const step = lines[c.line] as Extract<GitLine, { kind: "step" }>;
    const at = point(seq, lane.get(c.branch) ?? 0);
    return {
      id: commitId(c.line),
      type: "gtcommit",
      position: { x: at.x - GT.r, y: at.y - GT.r },
      draggable: false,
      data: {
        label: c.id,
        line: c.line,
        branch: c.branch,
        lane: lane.get(c.branch) ?? 0,
        kind: c.kind,
        commitType: attr(step, "type"),
        tag: attr(step, "tag"),
        ...(c.picked ? { picked: c.picked } : {}),
        doc,
      },
    };
  });

  const length = last * GT.step + GT.labelGap + GT.tail;
  const branches: GitBranchNode[] = [...lane.entries()].map(([name, k]) => {
    const w = branchLabelWidth(name);
    const start = point(0, k);
    const position = vertical
      ? {
          x: start.x - w / 2,
          y: orient === "TB" ? start.y - GT.labelGap - GT.labelH : start.y + GT.labelGap,
        }
      : { x: start.x - GT.labelGap - w, y: start.y - GT.labelH / 2 };
    return {
      id: branchId(name),
      type: "gtbranch",
      position,
      draggable: false,
      deletable: false,
      data: { label: name, lane: k, length, doc },
    };
  });

  const byKey = new Map(walk.commits.map((c) => [c.key, c]));
  const seqOf = new Map(walk.commits.map((c, i) => [c.key, i]));
  // Which places in the history each lane has a commit at.
  const onLane = new Map<number, number[]>();
  walk.commits.forEach((c, i) => {
    const k = lane.get(c.branch) ?? 0;
    onLane.set(k, [...(onLane.get(k) ?? []), i]);
  });
  const busy = (k: number, after: number, before: number) =>
    (onLane.get(k) ?? []).some((i) => i > after && i < before);
  const edges: FlowEdge[] = [];
  const firstOn = new Set<string>();
  for (const c of walk.commits) {
    const isFirst = !firstOn.has(c.branch);
    firstOn.add(c.branch);
    c.parents.forEach((key, k) => {
      const p = byKey.get(key);
      if (!p) return;
      const same = p.branch === c.branch;
      const mode = same ? "line" : k === 0 && isFirst ? "branch" : "merge";
      const from = { seq: seqOf.get(p.key)!, across: lane.get(p.branch) ?? 0 };
      const to = { seq: seqOf.get(c.key)!, across: lane.get(c.branch) ?? 0 };
      edges.push({
        id: `l:${p.line}-${c.line}`,
        source: commitId(p.line),
        target: commitId(c.line),
        data: {
          label: "",
          gt: {
            mode,
            lane: lane.get(mode === "merge" ? p.branch : c.branch) ?? 0,
            ...(same ? {} : { cross: crossing(from, to, busy) }),
          },
        },
      });
    });
  }
  return { nodes: [...branches, ...commits], edges };
}

/** Where each node goes, and how big it is, for `placeNodes`. */
export function layoutGitGraph(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const n of nodes) {
    if (n.type === "gtcommit") {
      out[n.id] = { ...n.position, w: GT.r * 2, h: GT.r * 2 };
    } else if (n.type === "gtbranch") {
      out[n.id] = { ...n.position, w: branchLabelWidth(n.data.label), h: GT.labelH };
    }
  }
  return out;
}

const orientOf = (d: Direction | undefined): GitOrient =>
  d === "TB" || d === "TD" ? "TB" : d === "BT" ? "BT" : "LR";

/**
 * The file, with what the canvas changed written into it: commits renamed
 * (and the cherry-picks that name them), branches renamed in every step
 * that names them, commits deleted with the cherry-picks of them, and the
 * direction. Everything else as it was read.
 */
export function serializeGitGraph(nodes: AnyNode[], direction?: Direction): string {
  const doc = nodes.map((n) => n.data.doc as GitDoc | undefined).find(Boolean);
  if (!doc) return "gitGraph\n";
  let lines = readGit(doc.code);
  const commits = nodes.filter((n): n is GitCommitNode => n.type === "gtcommit");
  const original = (line: number) => {
    const l = lines[line];
    return l?.kind === "step" ? attr(l, "id") : "";
  };

  // Renamed commits, and what names them.
  // A cherry-pick's `id:` is what it copies, not a name of its own.
  const isPick = (line: number) => {
    const l = lines[line];
    return l?.kind === "step" && l.op === "cherry-pick";
  };
  for (const c of commits) {
    if (isPick(c.data.line)) continue;
    const was = original(c.data.line);
    const now = c.data.label.replace(/\n/g, " ").trim();
    if (now === was) continue;
    lines = withStep(lines, c.data.line, { attrs: { id: now } });
    if (!was) continue;
    for (const { index, step } of steps(lines)) {
      if (step.op === "cherry-pick" && attr(step, "id") === was) {
        lines = withStep(lines, index, { attrs: { id: now } });
      }
      if (step.op === "cherry-pick" && attr(step, "parent") === was) {
        lines = withStep(lines, index, { attrs: { parent: now } });
      }
    }
  }

  // Renamed branches, in every step that names them.
  for (const b of nodes.filter((n): n is GitBranchNode => n.type === "gtbranch")) {
    const was = b.id.slice(2);
    const now = b.data.label.replace(/\n/g, " ").trim();
    if (!now || now === was) continue;
    for (const { index, step } of steps(lines)) {
      if (step.op !== "commit" && step.op !== "cherry-pick" && step.branch === was) {
        lines = withStep(lines, index, { branch: now });
      }
    }
  }

  // Deleted commits, and the cherry-picks of them, which would now fail.
  const kept = new Set(commits.map((c) => c.data.line));
  const gone = doc.commitLines.filter((line) => !kept.has(line));
  const goneIds = new Set(
    gone
      .filter((line) => !isPick(line))
      .map(original)
      .filter(Boolean),
  );
  const drop = new Set(gone);
  for (const { index, step } of steps(lines)) {
    if (step.op === "cherry-pick" && goneIds.has(attr(step, "id"))) drop.add(index);
  }
  for (const line of [...drop].sort((a, b) => b - a)) lines = removeLine(lines, line);

  if (direction && orientOf(direction) !== orientation(lines)) {
    lines = withOrientation(lines, orientOf(direction));
  }
  return writeGit(lines);
}

/** The id each node will have once written and read back. */
export function canonicalIds(nodes: AnyNode[], direction?: Direction): Map<string, string> {
  const back = parseGitGraph(serializeGitGraph(nodes, direction)).nodes;
  const ids = new Map<string, string>();
  const before = nodes
    .filter((n): n is GitCommitNode => n.type === "gtcommit")
    .sort((a, b) => a.data.line - b.data.line);
  const after = back
    .filter((n): n is GitCommitNode => n.type === "gtcommit")
    .sort((a, b) => a.data.line - b.data.line);
  before.forEach((n, k) => after[k] && ids.set(n.id, after[k].id));
  for (const n of nodes) {
    if (n.type === "gtbranch") ids.set(n.id, branchId(n.data.label.trim()));
  }
  return ids;
}

/* ---------- edits of the steps ---------- */

/** What an edit made: the file, and the line of the commit to pick after. */
export interface GitEdit {
  code: string;
  line: number;
}

/** The branch a step happens on, from the walk; `main` before anything. */
function branchAt(lines: GitLine[], line: number | null): string {
  if (line === null) {
    const all = steps(lines);
    let current = "main";
    const walk = simulate(lines);
    for (const { index, step } of all) {
      if (step.op === "checkout" && !walk.at.get(index)?.problem) current = step.branch;
    }
    return current;
  }
  return simulate(lines).at.get(line)?.branch ?? "main";
}

/** The last step's line, or the header's when there are none. */
function lastStep(lines: GitLine[]): number {
  const all = steps(lines);
  if (all.length) return all[all.length - 1].index;
  const header = lines.findIndex((l) => /^\s*gitGraph\b/.test(l.raw));
  return header >= 0 ? header : lines.length - 1;
}

/** A branch name as a step writes it: bare when Mermaid reads it bare. */
const named = (name: string) =>
  /^[\w./-]+$/.test(name) ? name : `"${name.replace(/"/g, "'")}"`;

/** Steps inserted after `after`, written in the file's indent. */
function insert(lines: GitLine[], after: number, raws: string[]): GitLine[] {
  const indent = steps(lines)[0]?.step.indent ?? "  ";
  const added = readGit(raws.map((r) => indent + r).join("\n"));
  return [...lines.slice(0, after + 1), ...added, ...lines.slice(after + 1)];
}

/** A commit after the one on `line`, on its branch — or at the end. */
export function addCommitAfter(code: string, line: number | null): GitEdit {
  const lines = readGit(code);
  const after = line ?? lastStep(lines);
  return { code: writeGit(insert(lines, after, ["commit"])), line: after + 1 };
}

/**
 * A branch off the commit on `line` (or the end), with a commit on it; then
 * back on the branch it left, so the steps after go where they went.
 */
export function addBranchFrom(code: string, line: number | null, name: string): GitEdit {
  const lines = readGit(code);
  const after = line ?? lastStep(lines);
  const was = branchAt(lines, line);
  const back = line === null ? [] : [`checkout ${named(was)}`];
  const next = insert(lines, after, [
    `branch ${named(name)}`,
    `checkout ${named(name)}`,
    "commit",
    ...back,
  ]);
  return { code: writeGit(next), line: after + 3 };
}

/** `other` merged into the branch of the commit on `line`, just after it. */
export function mergeAfter(code: string, line: number, other: string): GitEdit {
  const lines = readGit(code);
  return { code: writeGit(insert(lines, line, [`merge ${named(other)}`])), line: line + 1 };
}

/**
 * The commit on `line` cherry-picked onto `onto`, just after it — given an
 * id first if it has none, since a cherry-pick names what it copies.
 */
export function cherryPickAfter(
  code: string,
  line: number,
  onto: string,
  fresh: string,
): GitEdit {
  let lines = readGit(code);
  const step = lines[line];
  if (step?.kind !== "step") return { code, line };
  let id = attr(step, "id");
  if (!id) {
    const taken = new Set(simulate(lines).ids);
    id = fresh;
    for (let k = 2; taken.has(id); k++) id = `${fresh}-${k}`;
    lines = withStep(lines, line, { attrs: { id } });
  }
  const was = branchAt(lines, line);
  lines = insert(lines, line, [
    `checkout ${named(onto)}`,
    `cherry-pick id: "${id}"`,
    `checkout ${named(was)}`,
  ]);
  return { code: writeGit(lines), line: line + 2 };
}

/**
 * The commit on `line` moved past the step before or after it. Past a
 * `checkout`, that puts it on the other branch — which is how a commit is
 * moved from one lane to another.
 */
export function moveCommit(code: string, line: number, delta: -1 | 1): GitEdit | null {
  const lines = readGit(code);
  const at = steps(lines).map((s) => s.index);
  const other = at[at.indexOf(line) + delta];
  if (other === undefined || !at.includes(line)) return null;
  return { code: writeGit(moveStep(lines, line, delta)), line: other };
}

/** A commit at the end of the history, on `branch`. */
export function commitOn(code: string, branch: string): GitEdit {
  const lines = readGit(code);
  const after = lastStep(lines);
  const next = insert(lines, after, [`checkout ${named(branch)}`, "commit"]);
  return { code: writeGit(next), line: after + 2 };
}

/** A step's attributes set: a commit's tag or type. */
export function withCommit(code: string, line: number, attrs: Record<string, string>): GitEdit {
  return { code: writeGit(withStep(readGit(code), line, { attrs })), line };
}

/** `branch` merged into `into`, at the end of the history. */
export function mergeAtEnd(code: string, into: string, branch: string): GitEdit {
  const lines = readGit(code);
  const after = lastStep(lines);
  const next = insert(lines, after, [`checkout ${named(into)}`, `merge ${named(branch)}`]);
  return { code: writeGit(next), line: after + 2 };
}

/** The branches there are when the step on `line` is taken: what it can merge or copy onto. */
export function branchesAt(code: string, line: number): string[] {
  const lines = readGit(code);
  return simulate(lines.slice(0, line + 1)).branches;
}
