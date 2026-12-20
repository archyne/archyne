import { beforeEach, describe, expect, it } from "vitest";
import { parseDiagram, serializeDiagram } from "../diagram";
import { layoutMindmap } from "./mindmap";
import { useGraphStore } from "../../store";
import type { MindmapNode } from "../types";

const MAP = `mindmap
  root((Product **launch**))
    Marketing
      [Social media]
      press("\`Press _kit_\`")
    Engineering
      ::icon(fa fa-cog)
      :::urgent big
      Backend
      Frontend
    ))Risks((
    )Ideas(
    {{Budget}}
`;

const minds = (nodes: unknown[]) => nodes as MindmapNode[];

describe("reading a mindmap", () => {
  it("is a tree of positional ids, one edge per parent", async () => {
    const p = await parseDiagram(MAP);
    expect(p.kind).toBe("mindmap");
    expect(p.nodes.map((n) => n.id)).toEqual([
      "mm",
      "mm.0",
      "mm.0.0",
      "mm.0.1",
      "mm.1",
      "mm.1.0",
      "mm.1.1",
      "mm.2",
      "mm.3",
      "mm.4",
    ]);
    expect(p.edges.map((e) => `${e.source}>${e.target}`)).toContain("mm.1>mm.1.1");
    expect(p.edges.every((e) => e.type === "mindmap" && !e.markerEnd)).toBe(true);
  });

  it("keeps shapes, icons, classes, markdown strings and depth", async () => {
    const n = minds((await parseDiagram(MAP)).nodes);
    expect(n.map((x) => x.data.shape)).toEqual([
      "circle",
      "default",
      "rect",
      "rounded",
      "default",
      "default",
      "default",
      "bang",
      "cloud",
      "hexagon",
    ]);
    expect(n[4].data.icon).toBe("fa fa-cog");
    expect(n[4].data.classes).toEqual(["urgent", "big"]);
    expect(n[3].data.markdown).toBe(true);
    expect(n[3].data.label).toBe("Press _kit_");
    expect(n[2].data.depth).toBe(2);
    expect(n[2].data.branch).toBe(0);
    expect(n[7].data.branch).toBe(2);
  });
});

describe("writing it back", () => {
  it("reads back as the same tree", async () => {
    const first = await parseDiagram(MAP);
    const code = serializeDiagram({
      kind: "mindmap",
      direction: "TB",
      nodes: first.nodes,
      edges: first.edges,
    });
    const again = await parseDiagram(code);
    const shape = (p: typeof first) =>
      minds(p.nodes).map((n) => [
        n.id,
        n.data.label,
        n.data.shape,
        n.data.icon,
        n.data.classes?.join(" "),
        Boolean(n.data.markdown),
      ]);
    expect(shape(again)).toEqual(shape(first));
    expect(again.edges.map((e) => e.id)).toEqual(first.edges.map((e) => e.id));
  });

  it("boxes a bare label whose brackets would read as a shape", async () => {
    const p = await parseDiagram('mindmap\n  root\n    a["Plan (draft)"]\n');
    const n = minds(p.nodes);
    n[1].data.shape = "default";
    const code = serializeDiagram({
      kind: "mindmap",
      direction: "TB",
      nodes: n,
      edges: p.edges,
    });
    const back = minds((await parseDiagram(code)).nodes);
    expect(back[1].data.label).toBe("Plan (draft)");
  });

  it("writes no positions comment: a mindmap is laid out from its tree", async () => {
    const p = await parseDiagram(MAP);
    const code = serializeDiagram({
      kind: "mindmap",
      direction: "TB",
      nodes: p.nodes,
      edges: p.edges,
      positions: { mm: { x: 1, y: 2 } },
    });
    expect(code).not.toContain("graph:positions");
  });
});

describe("the layout", () => {
  it("centres the root, splits branches to both sides, and overlaps nothing", async () => {
    const p = await parseDiagram(MAP);
    const at = layoutMindmap(minds(p.nodes), p.edges);
    const root = at.mm;
    expect(Math.abs(root.x + root.w / 2)).toBeLessThan(1);
    const sides = new Set(
      ["mm.0", "mm.1", "mm.2", "mm.3", "mm.4"].map((id) => (at[id].x > 0 ? "r" : "l")),
    );
    expect(sides).toEqual(new Set(["r", "l"]));
    const boxes = Object.values(at);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlap =
          a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
  });

  it("puts a child further from the root than its parent", async () => {
    const p = await parseDiagram(MAP);
    const at = layoutMindmap(minds(p.nodes), p.edges);
    const cx = (id: string) => at[id].x + at[id].w / 2;
    expect(Math.abs(cx("mm.1.0"))).toBeGreaterThan(Math.abs(cx("mm.1")));
  });
});

describe("editing on the canvas", () => {
  const settle = () => new Promise((r) => setTimeout(r, 400));
  beforeEach(async () => {
    await useGraphStore.getState().applyCode(MAP, { record: false });
  });

  it("adds a child under the selected node, and selects it", async () => {
    const s = useGraphStore.getState();
    s.onNodesChange([{ type: "select", id: "mm.1", selected: true }]);
    s.addMindmapNode();
    await settle();
    const code = useGraphStore.getState().code;
    expect(code).toMatch(/ {4}Engineering\n(.*\n)* {6}New idea\n/);
    const selected = useGraphStore
      .getState()
      .nodes.filter((n) => n.selected)
      .map((n) => n.id);
    expect(selected).toEqual(["mm.1.2"]);
  });

  it("adds a sibling straight after a node", async () => {
    useGraphStore.getState().addMindmapNode({ afterId: "mm.0" });
    await settle();
    expect(useGraphStore.getState().code).toMatch(
      / {4}Marketing\n(.*\n)*? {4}New idea\n {4}Engineering/,
    );
  });

  it("deletes a whole branch, and never the root", async () => {
    const s = useGraphStore.getState();
    s.onNodesChange([{ type: "remove", id: "mm.1" }]);
    await settle();
    const code = useGraphStore.getState().code;
    expect(code).not.toContain("Engineering");
    expect(code).not.toContain("Backend");
    useGraphStore.getState().onNodesChange([{ type: "remove", id: "mm" }]);
    await settle();
    expect(useGraphStore.getState().code).toContain("Product");
  });

  it("connecting a node to another makes it that one's child", async () => {
    useGraphStore
      .getState()
      .onConnect({ source: "mm.2", target: "mm.1.0", sourceHandle: null, targetHandle: null });
    await settle();
    // Written with its id now (`risks))"Risks"((`), Backend indented under it.
    expect(useGraphStore.getState().code).toMatch(/ {4}\S*Risks\S*\n {6}Backend/);
  });

  it("refuses to hang a node under its own branch", async () => {
    const before = useGraphStore.getState().code;
    useGraphStore
      .getState()
      .onConnect({ source: "mm.1.0", target: "mm.1", sourceHandle: null, targetHandle: null });
    await settle();
    expect(useGraphStore.getState().code).toBe(before);
  });

  it("moves a node up among its siblings", async () => {
    useGraphStore.getState().moveMindmapNode("mm.1", -1);
    await settle();
    expect(useGraphStore.getState().code).toMatch(/Engineering[\s\S]*Marketing/);
  });
});

describe("the file's own style", () => {
  it("is kept: an unchanged mindmap writes back line for line", async () => {
    const plain = "mindmap\n  root((Launch))\n    Marketing\n      [Social]\n    Engineering\n";
    const p = await parseDiagram(plain);
    const code = serializeDiagram({
      kind: "mindmap",
      direction: "TB",
      nodes: p.nodes,
      edges: p.edges,
    });
    expect(code).toBe(plain);
  });
});
