import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  canonicalIds,
  freshName,
  layoutSankey,
  parseSankey,
  serializeSankey,
  wouldLoop,
} from "./sankey";
import type { AnyNode, FlowEdge, SankeyNodeNode } from "../types";
import { SK } from "../../render/sankey";

const ENERGY = `---
config:
  sankey:
    showValues: false
---
sankey-beta

%% source,target,value
Solar,Grid,40
Wind,Grid,25
"Gas, imported",Grid,35
Grid,Homes,45
Grid,Industry,40.5
Grid,Losses,15
%% the end
`;

const read = (code: string) =>
  parseSankey(code) as { nodes: SankeyNodeNode[]; edges: FlowEdge[] };
const byName = (nodes: AnyNode[], name: string) => nodes.find((n) => n.data.label === name)!;

describe("reading", () => {
  it("reads the nodes and flows Mermaid reads", async () => {
    const { nodes, edges } = read(ENERGY);
    await expect(mermaid.parse(ENERGY)).resolves.toBeTruthy();
    const d = await mermaid.mermaidAPI.getDiagramFromText(ENERGY);
    const graph = (
      d.db as unknown as {
        getGraph(): {
          nodes: Array<{ id: string }>;
          links: Array<{ source: string; target: string; value: number }>;
        };
      }
    ).getGraph();
    expect(nodes.map((n) => n.data.label).sort()).toEqual(graph.nodes.map((n) => n.id).sort());
    const label = (id: string) => String(nodes.find((n) => n.id === id)!.data.label);
    expect(
      edges.map((e) => [label(e.source), label(e.target), Number(e.data!.sk!.value)]),
    ).toEqual(graph.links.map((l) => [l.source, l.target, l.value]));
  });

  it("knows what passes through each node", () => {
    const { nodes } = read(ENERGY);
    const grid = byName(nodes, "Grid") as SankeyNodeNode;
    expect([grid.data.inflow, grid.data.outflow]).toEqual([100, 100.5]);
  });

  it("writes back the same text, front matter and comments too", () => {
    const { nodes, edges } = read(ENERGY);
    expect(serializeSankey(nodes, edges)).toBe(ENERGY);
  });
});

describe("writing changes", () => {
  it("renames a node in every flow that names it, those lines alone", () => {
    const { nodes, edges } = read(ENERGY);
    const renamed = nodes.map((n) =>
      n.data.label === "Grid" ? { ...n, data: { ...n.data, label: "National grid" } } : n,
    );
    const code = serializeSankey(renamed, edges);
    expect(code).toBe(ENERGY.replace(/Grid/g, "National grid"));
  });

  it("writes a changed value, and keeps a quoted name quoted", () => {
    const { nodes, edges } = read(ENERGY);
    const changed = edges.map((e, i) =>
      i === 2 ? { ...e, data: { ...e.data!, sk: { ...e.data!.sk!, value: "30" } } } : e,
    );
    expect(serializeSankey(nodes, changed)).toBe(
      ENERGY.replace('"Gas, imported",Grid,35', '"Gas, imported",Grid,30'),
    );
  });

  it("drops a deleted flow with the comments before it, and writes a new one last", () => {
    const { nodes, edges } = read(ENERGY);
    const homes = byName(nodes, "Homes").id;
    const solar = byName(nodes, "Solar").id;
    const next = [
      ...edges.slice(1),
      { id: "new", source: solar, target: homes, data: { label: "", sk: { value: "5" } } },
    ];
    const code = serializeSankey(nodes, next);
    expect(code).not.toContain("Solar,Grid,40");
    expect(code).toContain("Grid,Losses,15\nSolar,Homes,5\n%% the end\n");
  });

  it("skips a flow whose node is gone", () => {
    const { nodes, edges } = read(ENERGY);
    const code = serializeSankey(
      nodes.filter((n) => n.data.label !== "Losses"),
      edges,
    );
    expect(code).not.toContain("Losses");
  });

  it("gives the ids a write and read back will", () => {
    const { nodes, edges } = read(ENERGY);
    const ids = canonicalIds(nodes.slice().reverse(), edges.slice(1));
    expect(ids.get(byName(nodes, "Solar").id)).toBeUndefined();
    expect(ids.get(byName(nodes, "Wind").id)).toBe("s0");
    expect(ids.get(edges[1].id)).toBe("f0");
  });
});

describe("layout", () => {
  it("puts sources first, ends last, and the grid between", () => {
    const { nodes } = read(ENERGY);
    const col = (name: string) => byName(nodes, name).position.x / (SK.nodeW + SK.columnGap);
    expect(["Solar", "Wind", "Gas, imported"].map(col)).toEqual([0, 0, 0]);
    expect(col("Grid")).toBe(1);
    expect(["Homes", "Industry", "Losses"].map(col)).toEqual([2, 2, 2]);
    expect(byName(nodes, "Homes").data.labelBefore).toBe(true);
    expect(byName(nodes, "Solar").data.labelBefore).toBe(false);
  });

  it("sizes bars by what passes through, fitting the fullest column, none overlapping", () => {
    const { nodes } = read(ENERGY);
    const boxes = Object.values(layoutSankey(nodes));
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b || a.x !== b.x) continue;
        expect(a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
    }
    // The fullest column is the ends': three bars, two gaps, 100.5 between them.
    const grid = byName(nodes, "Grid") as SankeyNodeNode;
    expect(grid.data.h).toBeCloseTo(SK.height - 2 * SK.pad, 5);
  });

  it("stacks each node's bands down its side, as wide as their values", () => {
    const { nodes, edges } = read(ENERGY);
    const grid = byName(nodes, "Grid") as SankeyNodeNode;
    const out = edges.filter((e) => e.source === grid.id).map((e) => e.data!.sk!);
    const into = edges.filter((e) => e.target === grid.id).map((e) => e.data!.sk!);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    expect(sum(out.map((s) => s.w!))).toBeCloseTo(grid.data.h, 5);
    expect(out.map((s) => s.sy).sort((a, b) => a! - b!)[0]).toBe(0);
    expect(Math.max(...into.map((s) => s.ty! + s.w!))).toBeCloseTo(
      sum(into.map((s) => s.w!)),
      5,
    );
  });

  it("lays out a file with a loop, and marks it", () => {
    const { nodes, edges } = read(`sankey-beta\nA,B,5\nB,C,5\nC,A,2\nC,D,3\n`);
    expect(nodes.every((n) => Number.isFinite(n.position.y))).toBe(true);
    expect(edges.filter((e) => e.data!.sk!.looped).length).toBe(3);
    expect(byName(nodes, "D").data.looped).toBeUndefined();
    expect(byName(nodes, "A").data.looped).toBe(true);
  });

  it("gives a node of nothing a bar that can still be picked", () => {
    const { nodes } = read(`sankey-beta\nA,B,0\n`);
    expect(nodes.every((n) => n.data.h >= SK.minH)).toBe(true);
  });
});

describe("helpers", () => {
  it("finds a loop before it is made", () => {
    const { nodes, edges } = read(ENERGY);
    const id = (name: string) => byName(nodes, name).id;
    expect(wouldLoop(edges, id("Homes"), id("Solar"))).toBe(true);
    expect(wouldLoop(edges, id("Grid"), id("Grid"))).toBe(true);
    expect(wouldLoop(edges, id("Solar"), id("Homes"))).toBe(false);
  });

  it("names a new node with a name not taken", () => {
    const { nodes } = read(`sankey-beta\nNew node,B,1\n`);
    expect(freshName(nodes, "New node")).toBe("New node 2");
  });
});
