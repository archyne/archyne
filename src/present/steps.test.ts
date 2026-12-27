import { describe, expect, it } from "vitest";
import { parseDiagram } from "../model/diagram";
import { stagesOf } from "./steps";

const stages = async (code: string) => {
  const g = await parseDiagram(code);
  const { count, nodes, edges } = stagesOf(g.nodes, g.edges);
  const byEnds = g.edges.map((e) => [`${e.source}${e.target}`, edges.get(e.id)]);
  return { count, nodes: Object.fromEntries(nodes), edges: Object.fromEntries(byEnds) };
};

describe("what is on screen at each step", () => {
  it("has everything at once with no steps", async () => {
    expect(await stages("flowchart LR\nA --> B")).toEqual({
      count: 0,
      nodes: { A: 0, B: 0 },
      edges: { AB: 0 },
    });
  });

  it("brings a link with what it leads to", async () => {
    const code = "flowchart LR\nA e1@--> B e2@--> C\nD\ne1@{ step: 1 }\ne2@{ step: 2 }";
    expect(await stages(code)).toEqual({
      count: 2,
      nodes: { A: 0, B: 1, C: 2, D: 0 },
      edges: { AB: 1, BC: 2 },
    });
  });

  it("counts the steps there are, not the numbers they have", async () => {
    const code = "flowchart LR\nA e1@--> B e2@--> C\ne1@{ step: 5 }\ne2@{ step: 20 }";
    expect(await stages(code)).toMatchObject({ count: 2, edges: { AB: 1, BC: 2 } });
  });

  it("has both ends of a link that has no step", async () => {
    const code = "flowchart LR\nA e1@--> B\nB --> C\ne1@{ step: 1 }";
    expect(await stages(code)).toMatchObject({ nodes: { A: 0, B: 0, C: 0 }, edges: { AB: 1 } });
  });

  it("brings a frame with the first thing in it", async () => {
    const code =
      "flowchart LR\nsubgraph out\nsubgraph in\nB\nC\nend\nend\nA e1@--> B e2@--> C\ne1@{ step: 1 }\ne2@{ step: 2 }";
    expect((await stages(code)).nodes).toEqual({ A: 0, B: 1, C: 2, in: 1, out: 1 });
  });
});
