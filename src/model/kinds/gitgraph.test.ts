import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addBranchFrom,
  addCommitAfter,
  canonicalIds,
  cherryPickAfter,
  commitOn,
  layoutGitGraph,
  mergeAfter,
  mergeAtEnd,
  moveCommit,
  parseGitGraph,
  serializeGitGraph,
  withCommit,
} from "./gitgraph";
import type { AnyNode, FlowEdge, GitBranchNode, GitCommitNode } from "../types";
import { GT } from "../../render/gitgraph";

const GRAPH = `gitGraph
  commit id: "init"
  %% the feature
  branch feature
  checkout feature
  commit id: "login" tag: "v0.1"
  commit
  checkout main
  commit id: "hotfix" type: HIGHLIGHT
  merge feature tag: "v1"
  branch release order: 3
  branch docs
  checkout docs
  cherry-pick id: "hotfix"
`;

type Read = { nodes: AnyNode[]; edges: FlowEdge[] };
const read = (code: string) => parseGitGraph(code) as Read;
const commits = (r: Read) =>
  r.nodes
    .filter((n): n is GitCommitNode => n.type === "gtcommit")
    .sort((a, b) => a.data.line - b.data.line);
const branches = (r: Read) =>
  r.nodes
    .filter((n): n is GitBranchNode => n.type === "gtbranch")
    .sort((a, b) => a.data.lane - b.data.lane)
    .map((n) => n.data.label);

type MermaidCommit = {
  id: string;
  seq: number;
  branch: string;
  parents: string[];
  type: number;
};

/** What Mermaid makes of `code`: its commits in order, and its lanes. */
async function mermaids(code: string) {
  await expect(mermaid.parse(code)).resolves.toBeTruthy();
  const d = await mermaid.mermaidAPI.getDiagramFromText(code);
  const db = d.db as unknown as {
    getCommitsArray(): MermaidCommit[];
    getBranchesAsObjArray(): Array<{ name: string }>;
  };
  return {
    commits: db.getCommitsArray(),
    lanes: db.getBranchesAsObjArray().map((b) => b.name),
  };
}

/** Mermaid takes `code`, and this reads the history and the lanes it does. */
async function agrees(code: string) {
  const m = await mermaids(code);
  const ours = read(code);
  expect(branches(ours)).toEqual(m.lanes);
  const mine = commits(ours);
  expect(mine.map((c) => c.data.branch)).toEqual(m.commits.map((c) => c.branch));
  // Parents, by position in the history: Mermaid names unnamed commits at random.
  const seqOf = new Map(m.commits.map((c, i) => [c.id, i]));
  const theirs = m.commits.map((c) => c.parents.map((p) => seqOf.get(p)).sort());
  const index = new Map(mine.map((c, i) => [c.id, i]));
  const parents = mine.map((c) =>
    ours.edges
      .filter((e) => e.target === c.id)
      .map((e) => index.get(e.source))
      .sort(),
  );
  expect(parents).toEqual(theirs);
}

describe("reading", () => {
  it("reads the history and the lanes Mermaid does", async () => {
    await agrees(GRAPH);
  });

  it("puts each commit on its lane, in the order made", () => {
    const c = commits(read(GRAPH));
    expect(c.map((n) => n.position.x)).toEqual(c.map((_, i) => i * GT.step - GT.r));
    // docs (made fourth, 0.3) comes before release (order: 3).
    expect(c.map((n) => n.data.lane)).toEqual([0, 1, 1, 0, 0, 2]);
    expect(c.map((n) => n.data.kind)).toEqual([
      "commit",
      "commit",
      "commit",
      "commit",
      "merge",
      "pick",
    ]);
    expect(c[5].data.picked).toBe("hotfix");
  });

  it("turns a branch off near where it starts, a merge in near where it lands", () => {
    const modes = read(GRAPH).edges.map((e) => e.data!.gt!.mode);
    expect(modes).toEqual(["branch", "line", "line", "line", "merge", "branch", "merge"]);
  });

  it("runs top to bottom or bottom to top when the header says", () => {
    const down = commits(read(GRAPH.replace("gitGraph", "gitGraph TB:")));
    expect(down.map((n) => n.position.y)).toEqual(down.map((_, i) => i * GT.step - GT.r));
    const up = commits(read(GRAPH.replace("gitGraph", "gitGraph BT:")));
    expect(up[0].position.y).toBeGreaterThan(up[5].position.y);
  });

  it("sizes commits and labels for the canvas", () => {
    const r = read(GRAPH);
    const boxes = layoutGitGraph(r.nodes);
    expect(boxes["g1"]).toMatchObject({ w: GT.r * 2, h: GT.r * 2 });
    expect(boxes["b:main"].h).toBe(GT.labelH);
    expect(boxes["b:main"].x + boxes["b:main"].w).toBeLessThan(0);
  });
});

describe("writing back", () => {
  it("writes the same text when nothing changed", () => {
    expect(serializeGitGraph(read(GRAPH).nodes)).toBe(GRAPH);
  });

  it("renames a commit, and the cherry-pick that names it", async () => {
    const nodes = read(GRAPH).nodes.map((n) =>
      n.id === "g8" ? ({ ...n, data: { ...n.data, label: "fix-42" } } as AnyNode) : n,
    );
    const code = serializeGitGraph(nodes);
    expect(code).toContain(`commit id: "fix-42" type: HIGHLIGHT\n`);
    expect(code).toContain(`cherry-pick id: "fix-42"\n`);
    await agrees(code);
  });

  it("renames a branch in every step that names it", async () => {
    const nodes = read(GRAPH).nodes.map((n) =>
      n.id === "b:feature" ? ({ ...n, data: { ...n.data, label: "auth" } } as AnyNode) : n,
    );
    const code = serializeGitGraph(nodes);
    expect(code).toContain("branch auth\n  checkout auth\n");
    expect(code).toContain(`merge auth tag: "v1"\n`);
    await agrees(code);
  });

  it("deletes a commit, and the cherry-picks of it", async () => {
    const nodes = read(GRAPH).nodes.filter((n) => n.id !== "g8");
    const code = serializeGitGraph(nodes);
    expect(code).not.toMatch(/hotfix/);
    expect(code).toContain("  checkout docs\n");
    await agrees(code);
  });

  it("turns it round", async () => {
    const code = serializeGitGraph(read(GRAPH).nodes, "TB");
    expect(code.startsWith("gitGraph TB:\n")).toBe(true);
    await agrees(code);
  });

  it("gives the ids a write and read back will", () => {
    const r = read(GRAPH);
    const ids = canonicalIds(r.nodes.filter((n) => n.id !== "g5"));
    expect(ids.get("g6")).toBe("g5");
    expect(ids.get("g1")).toBe("g1");
    expect(ids.get("b:docs")).toBe("b:docs");
  });
});

describe("edits of the steps", () => {
  it("commits after a commit, on its branch", async () => {
    const edit = addCommitAfter(GRAPH, 5);
    expect(edit.code.split("\n")[edit.line]).toBe("  commit");
    const c = commits(read(edit.code)).find((n) => n.data.line === edit.line)!;
    expect(c.data.branch).toBe("feature");
    await agrees(edit.code);
  });

  it("commits at the end with nothing picked", async () => {
    const edit = addCommitAfter(GRAPH, null);
    expect(edit.code.endsWith('cherry-pick id: "hotfix"\n  commit\n')).toBe(true);
    await agrees(edit.code);
  });

  it("branches off a commit, and goes back to the branch it left", async () => {
    const edit = addBranchFrom(GRAPH, 1, "spike");
    const c = commits(read(edit.code));
    expect(c.find((n) => n.data.line === edit.line)!.data.branch).toBe("spike");
    // What came after is where it was: "login" still on feature.
    expect(c.find((n) => n.data.label === "login")!.data.branch).toBe("feature");
    expect(c.find((n) => n.data.label === "hotfix")!.data.branch).toBe("main");
    await agrees(edit.code);
  });

  it("branches off the end", async () => {
    await agrees(addBranchFrom(GRAPH, null, "spike").code);
    await agrees(
      addBranchFrom("gitGraph\n", null, "spike").code.replace(
        "gitGraph\n",
        "gitGraph\n  commit\n",
      ),
    );
  });

  it("merges another branch in after a commit", async () => {
    const edit = mergeAfter(GRAPH, 8, "feature");
    expect(commits(read(edit.code)).find((n) => n.data.line === edit.line)!.data.kind).toBe(
      "merge",
    );
    await agrees(edit.code);
  });

  it("cherry-picks a commit onto another branch, naming it first if it has none", async () => {
    const edit = cherryPickAfter(GRAPH, 6, "main", "picked");
    expect(edit.code).toContain(
      `  commit id: "picked"\n  checkout main\n  cherry-pick id: "picked"\n  checkout feature\n`,
    );
    expect(commits(read(edit.code)).find((n) => n.data.line === edit.line)!.data.kind).toBe(
      "pick",
    );
    await agrees(edit.code);
  });

  it("moves a commit past a checkout, onto the other branch", async () => {
    const edit = moveCommit(GRAPH, 6, 1)!;
    const moved = commits(read(edit.code)).find((n) => n.data.line === edit.line)!;
    expect(moved.data.branch).toBe("main");
    expect(moveCommit(GRAPH, 1, -1)).toBeNull();
    await agrees(edit.code);
  });

  it("commits on a branch, and merges one into another, at the end", async () => {
    const on = commitOn(GRAPH, "release");
    expect(commits(read(on.code)).find((n) => n.data.line === on.line)!.data.branch).toBe(
      "release",
    );
    await agrees(on.code);
    const merged = mergeAtEnd(on.code, "main", "release");
    await agrees(merged.code);
  });

  it("sets a commit's tag and type on its line alone", async () => {
    const edit = withCommit(GRAPH, 6, { tag: "wip", type: "REVERSE" });
    expect(edit.code).toBe(
      GRAPH.replace(
        "  commit\n  checkout main",
        `  commit tag: "wip" type: REVERSE\n  checkout main`,
      ),
    );
    await agrees(edit.code);
  });
});
