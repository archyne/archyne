import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseDiagram, serializeDiagram } from "../model/diagram";
import { autoLayout } from "./autoLayout";
import { LANE } from "./laneLayout";
import type { AnyNode } from "../model/types";

const DOC = `swimlane-beta
  subgraph customer[Customer]
    order([Place order])
    pay[Pay]
  end
  subgraph shop[Shop]
    check{In stock?}
    pack[Pack the parcel]
    note[Write a note]
  end
  loose[Not in a lane]
  order --> check
  check -->|yes| pay
  check --> note
  pay --> pack
  pack --> loose
`;

async function laid(code: string) {
  const parsed = await parseDiagram(code);
  const { positions } = await autoLayout(
    parsed.nodes,
    parsed.edges,
    parsed.direction,
    "layered",
    parsed.kind,
  );
  return { parsed, positions };
}

describe("reading and writing a swimlane diagram", () => {
  it("reads it as a flowchart whose lanes are its subgraphs", async () => {
    const parsed = await parseDiagram(DOC);
    expect(parsed.kind).toBe("swimlane");
    const lane = (id: string) => parsed.nodes.find((n) => n.id === id)?.parentId;
    expect([lane("order"), lane("check"), lane("loose")]).toEqual([
      "customer",
      "shop",
      undefined,
    ]);
  });

  it("writes it back under its own header, which Mermaid takes", async () => {
    for (const [code, header] of [
      [DOC, "swimlane-beta\n"],
      [DOC.replace("swimlane-beta", "swimlane-beta LR"), "swimlane-beta LR\n"],
    ]) {
      const parsed = await parseDiagram(code);
      const out = serializeDiagram({
        kind: parsed.kind,
        direction: parsed.direction,
        nodes: parsed.nodes,
        edges: parsed.edges,
        classDefs: parsed.classDefs,
      } as Parameters<typeof serializeDiagram>[0]);
      expect(out.startsWith(header)).toBe(true);
      await expect(mermaid.parse(out)).resolves.toBeTruthy();
      expect((await parseDiagram(out)).nodes.map((n) => n.id).sort()).toEqual(
        parsed.nodes.map((n) => n.id).sort(),
      );
    }
  });
});

describe("the lanes", () => {
  it("lays the lanes side by side, each as long as the whole flow", async () => {
    const { positions } = await laid(DOC);
    const c = positions["customer"];
    const s = positions["shop"];
    expect(c.y).toBe(0);
    expect(s.y).toBe(0);
    expect(s.x).toBe(c.x + c.w!);
    expect(c.h).toBe(s.h);
  });

  it("puts each step inside its lane, below the lane's title, in flow order", async () => {
    const { positions } = await laid(DOC);
    for (const id of ["order", "pay"]) {
      expect(positions[id].x).toBeGreaterThanOrEqual(LANE.pad);
      expect(positions[id].y).toBeGreaterThanOrEqual(LANE.header + LANE.pad);
      expect(positions[id].x).toBeLessThan(positions["customer"].w!);
    }
    expect(positions["order"].y).toBeLessThan(positions["check"].y);
    expect(positions["check"].y).toBeLessThan(positions["pack"].y);
  });

  it("sets side by side two steps of one lane that would overlap, the lane widening", async () => {
    const { positions } = await laid(DOC);
    // `pay` and `note` both follow `check`; they are in different lanes. Give
    // the shop two steps at that rank, and its lane has two columns.
    const { positions: two } = await laid(
      DOC.replace(
        "    note[Write a note]",
        "    note[Write a note]\n    note2[Another]",
      ).replace("  check --> note\n", "  check --> note\n  check --> note2\n"),
    );
    expect(two["note"].y).toBe(two["note2"].y);
    expect(two["note"].x).not.toBe(two["note2"].x);
    expect(two["shop"].w!).toBeGreaterThan(positions["shop"].w!);
  });

  it("puts a step in no lane in a band of its own after the lanes, level with the rest", async () => {
    const { positions } = await laid(DOC);
    expect(positions["loose"].x).toBeGreaterThanOrEqual(
      positions["shop"].x + positions["shop"].w!,
    );
    expect(positions["loose"].y).toBeGreaterThan(positions["pack"].y);
  });

  it("lays left to right as rows, the title above the steps", async () => {
    const { positions } = await laid(DOC.replace("swimlane-beta", "swimlane-beta LR"));
    const c = positions["customer"];
    const s = positions["shop"];
    expect(c.x).toBe(0);
    expect(s.y).toBe(c.y + c.h!);
    expect(positions["order"].y).toBeGreaterThanOrEqual(LANE.header + LANE.pad);
    expect(positions["order"].x).toBeLessThan(positions["check"].x);
  });

  it("lays a lane holding a subgraph of its own out as a flowchart", async () => {
    const nested = DOC.replace(
      "    pay[Pay]\n",
      "    subgraph inner[Inner]\n      pay[Pay]\n    end\n",
    );
    const { parsed, positions } = await laid(nested);
    const groups = parsed.nodes.filter((n: AnyNode) => n.type === "group").map((n) => n.id);
    expect(groups).toContain("inner");
    for (const id of groups) expect(positions[id]).toBeDefined();
  });
});

describe("drawn by the renderer", () => {
  it("draws the lanes as frames, the steps inside them, every link", async () => {
    const { render } = await import("../render/fromCode");
    const { svg } = await render(DOC);
    for (const id of ["customer", "shop", "order", "check", "loose"]) {
      expect(svg).toContain(`data-id="${id}"`);
    }
    expect(svg.match(/<path class="e"/g)).toHaveLength(5);
    expect(svg).toMatch(/>Customer</);
  });
});
