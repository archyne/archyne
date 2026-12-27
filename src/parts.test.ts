import { beforeEach, describe, expect, it } from "vitest";
import { NEW_DIAGRAM, useGraphStore } from "./store";
import { parseDiagram } from "./model/diagram";
import { canPlace, standing } from "./model/parts";
import type { DiagramKind } from "./model/types";

const S = () => useGraphStore.getState();
const load = (code: string) => S().applyCode(code);
const select = (ids: string[]) =>
  useGraphStore.setState({
    nodes: S().nodes.map((n) => ({ ...n, selected: ids.includes(n.id) })),
  });
const byLabel = (label: string) => S().nodes.find((n) => n.data.label === label)!;
const body = (code = S().code) => code.replace(/\n*%% (graph|archyne):.*$/gm, "").trimEnd();
/** A diagram whose positions follow from its order lays itself out again. */
const settled = () => new Promise((r) => setTimeout(r, 60));

beforeEach(() => {
  useGraphStore.setState({ unsupported: null, parseError: null, warning: null });
});

const GROUPED = `flowchart LR
  subgraph g[Zone]
    a[One]:::hot --> b[Two]
    subgraph h[Inner]
      c[Three]
    end
  end
  b --> d[Four]
  classDef hot fill:#f00
  click a "https://a.example"
`;

describe("cutting", () => {
  it("takes a group with what it holds, and pasting brings it all back", async () => {
    await load(GROUPED);
    const before = S();
    const at = new Map(before.nodes.map((n) => [n.id, n]));
    const stood = Object.fromEntries(before.nodes.map((n) => [n.id, standing(n, at)]));
    select(["g"]);
    expect(S().cutSelection()).toBe(true);
    expect(S().nodes.map((n) => n.id)).toEqual(["d"]);

    expect(S().pasteClipboard()).toBe("pasted");
    const now = new Map(S().nodes.map((n) => [n.id, n]));
    expect([...now.keys()].sort()).toEqual(["a", "b", "c", "d", "g", "h"]);
    expect(now.get("a")!.parentId).toBe("g");
    expect(now.get("h")!.parentId).toBe("g");
    expect(now.get("c")!.parentId).toBe("h");
    expect(now.get("a")!.data.link).toEqual({ href: "https://a.example" });
    for (const [id, n] of now) expect(standing(n, now), id).toEqual(stood[id]);
    // Only what reached out of it is gone: that line had one end left.
    expect(S().edges.map((e) => [e.source, e.target])).toEqual([["a", "b"]]);
    const read = await parseDiagram(S().code);
    expect(read.nodes).toHaveLength(6);
  });

  it("is one step to undo", async () => {
    await load(GROUPED);
    const { code } = S();
    select(["a", "b"]);
    S().cutSelection();
    await S().undo();
    expect(S().code).toBe(code);
  });

  it("does nothing with nothing picked, and leaves a line that is all that is", async () => {
    await load(GROUPED);
    const { code } = S();
    select([]);
    useGraphStore.setState({ edges: S().edges.map((e) => ({ ...e, selected: true })) });
    expect(S().cutSelection()).toBe(false);
    expect(S().code).toBe(code);
  });

  it("refuses where it could not be pasted back", async () => {
    await load(NEW_DIAGRAM.pie);
    const { code } = S();
    S().selectAll();
    expect(S().cutSelection()).toBe(false);
    expect(S().code).toBe(code);
  });

  it.each((Object.keys(NEW_DIAGRAM) as DiagramKind[]).filter(canPlace))(
    "gives back every node and link of a %s",
    async (kind) => {
      await load(NEW_DIAGRAM[kind]);
      const [nodes, edges] = [S().nodes.length, S().edges.length];
      S().selectAll();
      // A mindmap's root stays, and so does a timeline's title.
      expect(S().copySelection()).toBe(true);
      await load(
        S()
          .code.split("\n")[0]
          .replace(/^mindmap$/, "mindmap\n  root") + "\n",
      );
      const left = S().nodes.length;
      expect(S().pasteClipboard()).toBe("pasted");
      await settled();
      const read = await parseDiagram(S().code);
      const title = kind === "timeline" ? 1 : 0;
      expect(read.nodes).toHaveLength(nodes + left - title);
      expect(read.edges).toHaveLength(edges + (kind === "mindmap" ? 1 : 0));
    },
  );
});

describe("pasting", () => {
  it("puts a node of a group where it stood on the canvas, a step aside", async () => {
    await load(GROUPED);
    const all = new Map(S().nodes.map((n) => [n.id, n]));
    const { x, y } = standing(all.get("c")!, all);
    select(["c"]);
    S().copySelection();
    S().pasteClipboard();
    S().pasteClipboard();
    const at = (id: string) => S().nodes.find((n) => n.id === id)!.position;
    expect(at("c_2")).toEqual({ x: x + 36, y: y + 36 });
    // The next copy does not hide the one before.
    expect(at("c_3")).toEqual({ x: x + 72, y: y + 72 });
  });

  it("carries the classes to a diagram that has not got them", async () => {
    await load(GROUPED);
    select(["a"]);
    S().copySelection();
    await load("flowchart LR\n  z\n");
    S().pasteClipboard();
    expect(S().code).toContain("classDef hot fill:#f00");
    expect(S().code).toContain('click a href "https://a.example"');
  });

  it("refuses the nodes of another kind of diagram", async () => {
    await load(GROUPED);
    S().selectAll();
    S().copySelection();
    await load("classDiagram\n  class A\n");
    const { code } = S();
    expect(S().pasteClipboard()).toBe("otherKind");
    expect(S().code).toBe(code);
    await load(NEW_DIAGRAM.swimlane);
    expect(S().pasteClipboard()).toBe("pasted");
  });

  it("hangs a branch from the idea picked, with its ideas", async () => {
    await load("mindmap\n  root\n    A\n      B\n    C\n");
    select([byLabel("A").id]);
    expect(S().cutSelection()).toBe(true);
    await settled();
    expect(body()).toBe("mindmap\n  root\n    C");
    select([byLabel("C").id]);
    S().pasteClipboard();
    await settled();
    expect(body()).toBe("mindmap\n  root\n    C\n      A\n        B");
  });

  it("puts a copied branch beside itself", async () => {
    await load("mindmap\n  root\n    A\n      B\n");
    select([byLabel("B").id]);
    S().copySelection();
    S().pasteClipboard();
    await settled();
    expect(body()).toBe("mindmap\n  root\n    A\n      B\n      B");
  });

  it("keeps a kanban column's cards in it", async () => {
    await load("kanban\n  Todo\n    [One]\n    [Two]\n  Done\n    [Three]\n");
    select([byLabel("Todo").id]);
    S().cutSelection();
    await settled();
    expect(body()).toBe("kanban\n  Done\n    [Three]");
    S().pasteClipboard();
    await settled();
    expect(body()).toBe("kanban\n  Done\n    [Three]\n  Todo\n    [One]\n    [Two]");
  });

  it("leaves no row that would bring a deleted participant back", async () => {
    await load(
      "sequenceDiagram\n  participant A\n  participant B\n  A->>B: one\n  Note over A,B: both\n  Note right of B: his\n",
    );
    select(["B"]);
    S().deleteSelection();
    await settled();
    expect(body()).toMatch(/Note over A: both/);
    expect(body()).not.toContain("his");
    expect((await parseDiagram(S().code)).nodes).toHaveLength(1);
  });

  it("brings a sequence's messages and the notes about them", async () => {
    await load(
      "sequenceDiagram\n  participant A\n  participant B\n  participant C\n  A->>B: one\n  Note over A,B: both\n  B->>C: two\n",
    );
    select(["A", "B"]);
    S().cutSelection();
    await settled();
    expect(body()).not.toMatch(/one|both|two/);
    S().pasteClipboard();
    await settled();
    expect(body()).toMatch(/A->>B: one\n\s+Note over A,B: both/);
    expect(body()).not.toContain("two");
  });
});
