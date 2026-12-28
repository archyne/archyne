import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addAfter,
  addInside,
  canonicalIds,
  ikTree,
  moveNode,
  parseIshikawa,
  readIk,
  serializeIshikawa,
  withEffect,
  type IkNode,
} from "./ishikawa";
import type { AnyNode } from "../types";
import { IK } from "../../render/ishikawa";
import { readMermaid } from "../fromMermaid";

const DOC = `ishikawa-beta
  Late deliveries
    People
      Untrained drivers
        No onboarding
    %% the process side
    Process
      No route planning
    Equipment
      Old vans
`;

type Shape = [string, ...Shape[]];
/** The tree as Mermaid builds it. */
async function mermaids(code: string): Promise<Shape | null> {
  await expect(mermaid.parse(code)).resolves.toBeTruthy();
  const d = await readMermaid(mermaid, code);
  type N = { text: string; causes: N[] };
  const m = d.model as unknown as { effect?: { text: string }; causes: N[] };
  const strip = (n: N): Shape => [n.text, ...n.causes.map(strip)];
  return m.effect ? strip({ text: m.effect.text, causes: m.causes }) : null;
}
const ours = (code: string): Shape | null => {
  const strip = (n: IkNode): Shape => [n.text, ...n.children.map(strip)];
  const root = ikTree(readIk(code));
  return root ? strip(root) : null;
};
/** Mermaid takes it, and builds the tree read here. */
const agrees = async (code: string) => expect(ours(code)).toEqual(await mermaids(code));
const nodeAt = (nodes: AnyNode[], text: string) => nodes.find((n) => n.data.label === text)!;

describe("reading", () => {
  it("builds the tree Mermaid builds", async () => {
    await agrees(DOC);
    // The effect indented more than its causes, which Mermaid allows.
    await agrees("ishikawa-beta\n    Effect\n  Cat\n    cause\n");
    await agrees("ishikawa\nLate\n  A\n    a\n  B\n");
  });

  it("lays out the head on the right, the bones alternating, causes left of their bone", () => {
    const { nodes } = parseIshikawa(DOC);
    const head = nodeAt(nodes, "Late deliveries");
    const people = nodeAt(nodes, "People");
    const process = nodeAt(nodes, "Process");
    const equipment = nodeAt(nodes, "Equipment");
    expect(head.position.x).toBe(0);
    expect(people.position.y).toBeLessThan(0);
    expect(process.position.y).toBeGreaterThan(0);
    // The second pair is further left than the first.
    expect(equipment.position.x).toBeLessThan(people.position.x);
    const cause = nodeAt(nodes, "Untrained drivers");
    const deeper = nodeAt(nodes, "No onboarding");
    expect(cause.position.y).toBeLessThan(0);
    expect(deeper.position.y).toBeGreaterThan(cause.position.y);
    expect(deeper.position.x + Number(deeper.width)).toBeLessThan(
      cause.position.x + Number(cause.width),
    );
    expect(nodes[0].type).toBe("ikbones");
    const strokes = nodes[0].data.strokes as Array<{ role: string }>;
    expect(strokes.filter((s) => s.role === "bone")).toHaveLength(3);
    expect(strokes.filter((s) => s.role === "tick")).toHaveLength(4);
    expect(Number(head.height)).toBe(IK.headH);
  });

  it("draws a file with only its effect, or nothing at all", () => {
    expect(parseIshikawa("ishikawa-beta\n  Effect\n").nodes.map((n) => n.type)).toEqual([
      "ikbones",
      "iknode",
    ]);
    expect(parseIshikawa("ishikawa-beta\n").nodes).toEqual([]);
  });
});

describe("writing back", () => {
  it("writes the same text when nothing changed", () => {
    expect(serializeIshikawa(parseIshikawa(DOC).nodes)).toBe(DOC);
  });

  it("renames in the line, and deletes a node with all under it", async () => {
    const nodes = parseIshikawa(DOC).nodes.map((n) =>
      n.data.label === "Old vans"
        ? ({ ...n, data: { ...n.data, label: "Ageing vans" } } as AnyNode)
        : n,
    );
    const code = serializeIshikawa(nodes.filter((n) => n.data.label !== "People"));
    expect(code).toContain("      Ageing vans\n");
    expect(code).not.toMatch(/People|Untrained|onboarding/);
    expect(code).toContain("    %% the process side\n");
    await agrees(code);
  });

  it("gives the ids a write and read back will", () => {
    const { nodes } = parseIshikawa(DOC);
    const ids = canonicalIds(nodes.filter((n) => n.data.label !== "Untrained drivers"));
    expect(ids.get(nodeAt(nodes, "Process").id)).toBe("ik4");
  });
});

describe("edits of the lines", () => {
  it("adds a cause inside a node, after its last", async () => {
    const edit = addInside(DOC, 2, "Tired drivers")!;
    expect(edit.code).toContain("        No onboarding\n      Tired drivers\n");
    expect(edit.code.split("\n")[edit.line]).toBe("      Tired drivers");
    await agrees(edit.code);
    // Under a cause with none, two spaces deeper.
    const deeper = addInside(DOC, 9, "Too few")!;
    expect(deeper.code).toContain("      Old vans\n        Too few\n");
    await agrees(deeper.code);
  });

  it("adds a node after one, beside it; after the effect, a first category", async () => {
    const edit = addAfter(DOC, 7, "Paperwork")!;
    expect(edit.code).toContain("      No route planning\n      Paperwork\n");
    await agrees(edit.code);
    const category = addAfter(DOC, 1, "Materials")!;
    expect(category.code.endsWith("      Old vans\n    Materials\n")).toBe(true);
    await agrees(category.code);
  });

  it("moves a node past its sibling, with all under both", async () => {
    const edit = moveNode(DOC, 6, -1)!;
    expect(ours(edit.code)![1][0]).toBe("Process");
    expect(ours(edit.code)![2][0]).toBe("People");
    expect(edit.code.split("\n")[edit.line].trim()).toBe("Process");
    await agrees(edit.code);
    expect(moveNode(DOC, 2, -1)).toBeNull();
    expect(moveNode(DOC, 1, 1)).toBeNull();
  });

  it("gives a file its effect, or renames the one it has", async () => {
    const fresh = withEffect("ishikawa-beta\n", "Churn");
    expect(fresh.code).toBe("ishikawa-beta\n  Churn\n");
    await agrees(fresh.code);
    expect(withEffect(DOC, "Late parcels").code).toContain("  Late parcels\n    People\n");
  });
});
