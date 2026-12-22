import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseDiagram, serializeDiagram } from "./diagram";
import type { ShapeNode } from "./types";

const DOC = `agentflow LR
  ask[/Customer asks/] --> plan(Plan the reply)
  plan --> enough{Enough?}
  enough -->|no| search[[Search the docs]]
  search --> plan
  enough -->|yes| write{{Write the reply}}
  write --> doc@{ shape: lin-doc, label: "The reply" }
  flow review [Review]
    doc --> check(Check the tone)
  end
`;

async function roundTrip(code: string) {
  const parsed = await parseDiagram(code);
  return {
    parsed,
    out: serializeDiagram({
      kind: parsed.kind,
      direction: parsed.direction,
      nodes: parsed.nodes,
      edges: parsed.edges,
      classDefs: parsed.classDefs,
    }),
  };
}

describe("agent flows", () => {
  it("are read as the flowchart they are, under their own header", async () => {
    const { parsed } = await roundTrip(DOC);
    expect(parsed.kind).toBe("agentflow");
    expect(parsed.direction).toBe("LR");
    const shapes = Object.fromEntries(
      parsed.nodes
        .filter((n): n is ShapeNode => n.type === "shape")
        .map((n) => [n.id, n.data.shape]),
    );
    expect(shapes).toMatchObject({
      ask: "lean_right",
      plan: "round",
      enough: "diamond",
      search: "subroutine",
      write: "hexagon",
    });
    expect(parsed.nodes.find((n) => n.id === "review")?.type).toBe("group");
  });

  it("are written back as agentflow, their groups `flow`, a shape the canvas lacks kept", async () => {
    const { out } = await roundTrip(DOC);
    expect(out).toMatch(/^agentflow LR\n/);
    expect(out).toMatch(/\n\s*flow review\b/);
    expect(out).not.toContain("subgraph");
    expect(out).toContain('doc@{ shape: lin-doc, label: "The reply" }');
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
    const again = await roundTrip(out.replace(/\n%% archyne:.*$/s, "\n"));
    expect(again.parsed.nodes.filter((n) => n.type === "shape")).toHaveLength(7);
  });
});
