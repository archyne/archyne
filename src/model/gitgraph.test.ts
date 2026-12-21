import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addStep,
  freshBranch,
  moveStep,
  orientation,
  readGit,
  simulate,
  steps,
  withOrientation,
  withStep,
  writeGit,
  type GitLine,
} from "./gitgraph";

const GRAPH = `gitGraph
  commit id: "Alpha"
  branch develop
  %% work
  switch develop
  commit tag: "v1" type: HIGHLIGHT
  checkout main
  commit
  merge develop
  branch "feature x"
  checkout "feature x"
  cherry-pick id: "Alpha"
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();
const problems = (lines: GitLine[]) =>
  [...simulate(lines).at.values()].flatMap((s) => (s.problem ? [s.problem.key] : []));

describe("reading and writing", () => {
  it("reads every step with its branch and attributes", () => {
    expect(steps(readGit(GRAPH)).map(({ step }) => [step.op, step.branch, step.attrs])).toEqual(
      [
        ["commit", "", [["id", "Alpha"]]],
        ["branch", "develop", []],
        ["checkout", "develop", []],
        [
          "commit",
          "",
          [
            ["tag", "v1"],
            ["type", "HIGHLIGHT"],
          ],
        ],
        ["checkout", "main", []],
        ["commit", "", []],
        ["merge", "develop", []],
        ["branch", "feature x", []],
        ["checkout", "feature x", []],
        ["cherry-pick", "", [["id", "Alpha"]]],
      ],
    );
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeGit(readGit(GRAPH))).toBe(GRAPH);
  });

  it("rewrites only the step that changed, `switch` staying `switch`", async () => {
    const lines = readGit(GRAPH);
    const at = steps(lines);
    let next = withStep(lines, at[3].index, { attrs: { tag: "v1.1", type: "REVERSE" } });
    next = withStep(next, at[2].index, { branch: "develop" });
    expect(writeGit(next)).toBe(
      GRAPH.replace('tag: "v1" type: HIGHLIGHT', 'tag: "v1.1" type: REVERSE'),
    );
    await parses(writeGit(next));
  });

  it("turns a step into another, keeping only what it can carry", () => {
    const lines = readGit(GRAPH);
    const at = steps(lines)[3].index;
    expect(writeGit(withStep(lines, at, { op: "merge", branch: "main" }))).toContain(
      '  merge main tag: "v1" type: HIGHLIGHT\n',
    );
  });

  it("reads and sets the orientation", async () => {
    expect(orientation(readGit(GRAPH))).toBe("LR");
    const tb = writeGit(withOrientation(readGit(GRAPH), "TB"));
    expect(tb.startsWith("gitGraph TB:\n")).toBe(true);
    expect(orientation(readGit(tb))).toBe("TB");
    await parses(tb);
    expect(writeGit(withOrientation(readGit(tb), "LR")).startsWith("gitGraph\n")).toBe(true);
  });
});

describe("the history", () => {
  it("knows the branch each step happens on, and finds nothing wrong in a good graph", () => {
    const walk = simulate(readGit(GRAPH));
    expect(steps(readGit(GRAPH)).map(({ index }) => walk.at.get(index)!.branch)).toEqual([
      "main",
      "main",
      "develop",
      "develop",
      "main",
      "main",
      "main",
      "main",
      "feature x",
      "feature x",
    ]);
    expect(problems(readGit(GRAPH))).toEqual([]);
    expect(walk.branches).toEqual(["main", "develop", "feature x"]);
    expect(walk.ids).toEqual(["Alpha"]);
  });

  // Each of these is a file Mermaid refuses; the walk names the step.
  const cases: Array<[string, string]> = [
    ["gitGraph\n  commit\n  checkout nope\n", "git.noBranch"],
    ["gitGraph\n  commit\n  branch main\n", "git.branchExists"],
    ["gitGraph\n  commit\n  merge main\n", "git.mergeSelf"],
    ["gitGraph\n  commit\n  merge nope\n", "git.noBranch"],
    [
      "gitGraph\n  branch dev\n  checkout dev\n  commit\n  checkout main\n  merge dev\n",
      "git.mergeEmpty",
    ],
    ["gitGraph\n  commit\n  branch dev\n  checkout main\n  merge dev\n", "git.mergeNothing"],
    ['gitGraph\n  commit id: "a"\n  cherry-pick id: "a"\n', "git.pickHere"],
    [
      'gitGraph\n  commit\n  branch dev\n  checkout dev\n  cherry-pick id: "zz"\n',
      "git.pickUnknown",
    ],
  ];
  for (const [code, key] of cases) {
    it(`${key}: Mermaid refuses it, and the walk says so`, async () => {
      await expect(mermaid.parse(code)).rejects.toThrow();
      expect(problems(readGit(code))).toEqual([key]);
    });
  }

  it("warns of a repeated commit id, which Mermaid takes", async () => {
    const code = 'gitGraph\n  commit id: "a"\n  commit id: "a"\n';
    await parses(code);
    const s = [...simulate(readGit(code)).at.values()][1];
    expect(s).toMatchObject({ problem: { key: "git.duplicateId" }, warning: true });
  });
});

describe("the list", () => {
  it("adds, moves and removes steps", async () => {
    let lines = readGit(GRAPH);
    const last = steps(lines).at(-1)!.index;
    lines = addStep(lines, last, "commit", "", [["tag", "hotfix"]]);
    expect(
      writeGit(lines).endsWith('  cherry-pick id: "Alpha"\n  commit tag: "hotfix"\n'),
    ).toBe(true);
    lines = moveStep(lines, steps(lines).at(-1)!.index, -1);
    expect(
      writeGit(lines).endsWith('  commit tag: "hotfix"\n  cherry-pick id: "Alpha"\n'),
    ).toBe(true);
    await parses(writeGit(lines));
  });

  it("names a new branch so it does not clash", () => {
    expect(freshBranch(readGit(GRAPH), "develop")).toBe("develop-2");
    expect(freshBranch(readGit(GRAPH), "feature")).toBe("feature");
  });
});
