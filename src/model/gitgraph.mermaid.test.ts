import mermaid from "mermaid";
import { describe, expect, it } from "vitest";
import { readMermaid } from "./fromMermaid";
import { readGit, simulate } from "./gitgraph";
import { addBranchFrom, addCommitAfter, parseGitGraph } from "./kinds/gitgraph";
import type { GitBranchNode } from "./types";

/** What a history is: where it ends, its lanes, and each commit's branch and parents. */
interface History {
  current: string;
  lanes: string[];
  commits: Array<[branch: string, parents: number[]]>;
}

interface Model {
  currentBranch: string;
  branches: Array<{ name: string; order: number }>;
  commits: Array<{ id: string; branch: string; parents: string[] }>;
}

/** The history Mermaid reads in a file, or null for one it refuses. */
async function theirs(code: string): Promise<History | null> {
  try {
    await mermaid.parse(code);
  } catch {
    return null;
  }
  const model = (await readMermaid(mermaid, code)).model as unknown as Model;
  const at = new Map(model.commits.map((c, i) => [c.id, i]));
  return {
    current: model.currentBranch,
    lanes: [...model.branches].sort((a, b) => a.order - b.order).map((b) => b.name),
    commits: model.commits.map((c) => [c.branch, c.parents.map((p) => at.get(p)!)]),
  };
}

/** The one Archyne does. */
function ours(code: string): History | null {
  const walk = simulate(readGit(code));
  if ([...walk.at.values()].some((a) => a.problem)) return null;
  const at = new Map(walk.commits.map((c, i) => [c.key, i]));
  return {
    current: walk.current,
    lanes: parseGitGraph(code)
      .nodes.filter((n): n is GitBranchNode => n.type === "gtbranch")
      .sort((a, b) => a.data.lane - b.data.lane)
      .map((n) => n.data.label),
    commits: walk.commits.map((c) => [c.branch, c.parents.map((p) => at.get(p)!)]),
  };
}

describe("a git graph's history", () => {
  it("goes on along a branch just made, with no checkout", async () => {
    const code = "gitGraph\n  commit\n  branch dev\n  commit\n  checkout main\n  commit\n";
    expect(ours(code)).toEqual({
      current: "main",
      lanes: ["main", "dev"],
      commits: [
        ["main", []],
        ["dev", [0]],
        ["main", [0]],
      ],
    });
    expect(ours(code)).toEqual(await theirs(code));
  });

  it("has its lanes in the order made, past the tenth too, and with an order of 0", async () => {
    const many = Array.from({ length: 12 }, (_, k) => `  branch b${k + 1}\n  commit\n`).join(
      "",
    );
    for (const code of [
      `gitGraph\n  commit\n${many}`,
      "gitGraph\n  commit\n  branch fix\n  commit\n  branch dev order: 0\n  commit\n",
    ]) {
      expect(ours(code)?.lanes).toEqual((await theirs(code))?.lanes);
    }
    expect(ours(`gitGraph\n  commit\n${many}`)?.lanes[10]).toBe("b10");
  });

  it("is Mermaid's, whatever the steps of a file it reads", async () => {
    // The same graphs every time.
    let seed = 7;
    const upTo = (n: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) % n;
    };
    let read = 0;
    for (let i = 0; i < 400; i++) {
      let code = "gitGraph\n";
      for (let k = 0, left = 4 + upTo(16); left > 0; left--) {
        const branch = ["main", "dev", "fix", "docs"][upTo(4)];
        const step = [
          () => `commit id: "c${k++}"`,
          () => `branch ${branch}${upTo(4) ? "" : ` order: ${upTo(4)}`}`,
          () => `${upTo(2) ? "checkout" : "switch"} ${branch}`,
          () => `merge ${branch} id: "c${k++}"`,
          () => `cherry-pick id: "c${upTo(k + 1)}"`,
        ][upTo(5)]();
        // Mostly steps that can be taken, or few graphs would get far.
        const next = `${code}  ${step}\n`;
        if (ours(next) || upTo(80) === 0) code = next;
      }
      const want = await theirs(code);
      // One it refuses is told by its own message.
      if (!want) continue;
      expect(ours(code), code).toEqual(want);
      read++;
    }
    expect(read).toBeGreaterThan(200);
  });
});

describe("edits on the canvas of a file with no checkout", () => {
  const code = "gitGraph\n  commit\n  branch dev\n  commit\n";

  it("add a commit on the branch the file ends on", () => {
    expect(ours(addCommitAfter(code, null).code)?.commits.at(-1)).toEqual(["dev", [1]]);
  });

  it("branch off a commit and go back to its branch, those after it where they were", () => {
    const next = addBranchFrom(
      "gitGraph\n  commit\n  branch dev\n  commit\n  commit\n",
      3,
      "fix",
    );
    expect(ours(next.code)?.commits.map(([branch]) => branch)).toEqual([
      "main",
      "dev",
      "fix",
      "dev",
    ]);
  });
});
