import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { commitParts, crossing, GT, linkPath, shownTag } from "./gitgraph";

const DOC = `gitGraph
  commit id: "init"
  branch feature
  checkout feature
  commit id: "login <b>" tag: "v0.1"
  checkout main
  commit type: REVERSE
  merge feature
  branch docs
  checkout docs
  cherry-pick id: "init"
`;

describe("a git graph, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("gitgraph")).toBe(true);
  });

  it("draws every commit, link and branch label, each marked with its id", async () => {
    const { svg } = await render(DOC);
    for (const id of ["g1", "g4", "g6", "g7", "g10"])
      expect(svg).toContain(`<g data-id="${id}"`);
    for (const id of ["b:main", "b:feature", "b:docs"])
      expect(svg).toContain(`<rect data-id="${id}"`);
    expect(svg.match(/<path data-id="l:/g)).toHaveLength(6);
    expect(svg).not.toContain("foreignObject");
  });

  it("writes ids, tags and branch names as real text, escaped", async () => {
    const { svg } = await render(DOC);
    for (const word of ["init", "v0.1", "main", "feature", "docs", "cherry-pick:init"]) {
      expect(svg).toMatch(new RegExp(`<text[^>]*>${word}</text>`));
    }
    expect(svg).toContain("login &lt;b&gt;");
    expect(svg).not.toContain("<b>");
  });

  it("runs down the page when the header says so", async () => {
    const across = await render(DOC);
    const down = await render(DOC.replace("gitGraph", "gitGraph TB:"));
    const size = (svg: string) =>
      [/width="(\d+)"/, /height="(\d+)"/].map((r) => Number(r.exec(svg)![1]));
    const [w1, h1] = size(across.svg);
    const [w2, h2] = size(down.svg);
    expect(w1 > h1).toBe(true);
    expect(h2 > w2).toBe(true);
  });
});

describe("a commit's mark and its links", () => {
  it("marks each kind as Mermaid does", () => {
    expect(commitParts("commit", "", "#f00", "dark").map((p) => p.tag)).toEqual(["circle"]);
    expect(commitParts("merge", "", "#f00", "dark").map((p) => p.tag)).toEqual([
      "circle",
      "circle",
    ]);
    expect(commitParts("commit", "HIGHLIGHT", "#f00", "dark")[0].tag).toBe("rect");
    expect(commitParts("commit", "REVERSE", "#f00", "dark").map((p) => p.tag)).toEqual([
      "circle",
      "path",
    ]);
  });

  it("crosses between lanes at the commit it is told", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 128, y: 72 };
    expect(linkPath(a, { x: 64, y: 0 }, "target", false)).toBe("M0,0 L64,0");
    expect(linkPath(a, b, "source", false)).toBe(
      `M0,0 L0,${72 - GT.turn} Q0,72 ${GT.turn},72 L128,72`,
    );
    expect(linkPath(a, b, "target", false)).toBe(
      `M0,0 L${128 - GT.turn},0 Q128,0 128,${GT.turn} L128,72`,
    );
  });

  it("shows what Mermaid tags a cherry-pick with, unless it has a tag", () => {
    expect(shownTag({ tag: "", kind: "pick", picked: "abc" })).toBe("cherry-pick:abc");
    expect(shownTag({ tag: "mine", kind: "pick", picked: "abc" })).toBe("mine");
    expect(shownTag({ tag: "", kind: "commit" })).toBe("");
  });
});

describe("where a link crosses between lanes", () => {
  const none = () => false;
  it("not through an id: a branch down crosses where it lands, a merge up where it leaves", () => {
    expect(crossing({ seq: 1, across: 0 }, { seq: 3, across: 1 }, none)).toBe("target");
    expect(crossing({ seq: 3, across: 1 }, { seq: 5, across: 0 }, none)).toBe("source");
  });

  it("never along a lane with a commit in between, ids or not", () => {
    // A merge up into main, past a commit made on main meanwhile.
    const mainBusy = (lane: number, after: number, before: number) =>
      lane === 0 && after < 4 && before > 4;
    expect(crossing({ seq: 3, across: 1 }, { seq: 5, across: 0 }, mainBusy)).toBe("target");
  });
});
