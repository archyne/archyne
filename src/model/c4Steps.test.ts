import { beforeEach, describe, expect, it } from "vitest";
import { useGraphStore } from "../store";
import { parseDiagram } from "./diagram";

const STEPS = `C4Dynamic
  System(a, "A")
  System(b, "B")
  Rel(a, b, "asks", "HTTP")
  Rel(b, a, "answers")
  Rel(a, b, "")
`;
const labels = () => useGraphStore.getState().edges.map((e) => e.label);

describe("the steps of a C4 dynamic diagram", () => {
  beforeEach(async () => {
    await useGraphStore.getState().applyCode(STEPS);
  });

  it("have the number their place gives them, as Mermaid draws it", async () => {
    const { edges } = await parseDiagram(STEPS);
    expect(edges.map((e) => e.label)).toEqual(["1: asks [HTTP]", "2: answers", "3:"]);
  });

  it("are not numbered in the other C4 diagrams", async () => {
    const { edges } = await parseDiagram(STEPS.replace("C4Dynamic", "C4Context"));
    expect(edges.map((e) => e.label)).toEqual(["asks [HTTP]", "answers", undefined]);
  });

  it("are counted again when one goes", () => {
    const { edges, onEdgesChange } = useGraphStore.getState();
    onEdgesChange([{ id: edges[0].id, type: "remove" }]);
    expect(labels()).toEqual(["1: answers", "2:"]);
  });

  it("are not written into the file with their numbers", () => {
    const { edges, updateEdgeData } = useGraphStore.getState();
    updateEdgeData(edges[1].id, { label: "replies" });
    expect(labels()[1]).toBe("2: replies");
    expect(useGraphStore.getState().code).toContain('Rel(b, a, "replies")');
  });
});
