import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, inside, move, parse, serialize, withValue } from "./treemap";
import type { AnyNode, TmBoxData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `treemap-beta
title Budget
"Home"
    "Rent": 1200
    "Bills"
        "Power": 80
        "Internet": 40
%% food
"Food"
    "Groceries": 400
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const box = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;
const inside_ = (a: AnyNode, b: AnyNode) =>
  a.position.x >= b.position.x &&
  a.position.y >= b.position.y &&
  a.position.x + Number(a.width) <= b.position.x + Number(b.width) &&
  a.position.y + Number(a.height) <= b.position.y + Number(b.height);

describe("reading", () => {
  it("lays sections round what they hold, leaves as big as their values", async () => {
    const { nodes } = await read(DOC);
    const home = box(nodes, "Home");
    const bills = box(nodes, "Bills");
    const power = box(nodes, "Power");
    const rent = box(nodes, "Rent");
    expect(home.type).toBe("tmsection");
    expect(power.type).toBe("tmleaf");
    expect(inside_(bills, home)).toBe(true);
    expect(inside_(power, bills)).toBe(true);
    const area = (n: AnyNode) => Number(n.width) * Number(n.height);
    expect(area(rent)).toBeGreaterThan(area(power) * 5);
    expect((home.data as TmBoxData).total).toBe(1320);
    expect(home.id).toBe("tm2");
    // Below the title.
    expect(home.position.y).toBeGreaterThanOrEqual(30);
    // A leaf takes its section's colour.
    expect((power.data as TmBoxData).colour).toBe((bills.data as TmBoxData).colour);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames, and deletes a section with what it holds", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "Rent"
        ? ({ ...n, data: { ...n.data, label: "Mortgage" } } as AnyNode)
        : n,
    );
    expect(serialize(renamed)).toContain('    "Mortgage": 1200\n');
    const left = nodes.filter((n) => n.data.label !== "Bills");
    const out = serialize(left);
    expect(out).not.toMatch(/Bills|Power|Internet/);
    expect(canonicalIds(left).get("tm9")).toBe("tm6");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("adds after, inside, a section; moves; changes a value", async () => {
    const { nodes } = await read(DOC);
    const after = add(DOC, box(nodes, "Rent"), "next")!;
    expect(after.code).toContain('"Rent": 1200\n    "New item": 1200\n    "Bills"');
    const within = inside(DOC, box(nodes, "Rent"))!;
    expect(within.code).toContain('    "Rent"\n        "New item": 1200\n');
    const section = add(DOC, null, "section")!;
    expect(section.code).toMatch(/"New section"\n {4}"New item": 10\n$/);
    const moved = move(DOC, box(nodes, "Food"), -1)!;
    expect(moved.code).toMatch(/^treemap-beta\ntitle Budget\n"Food"\n {4}"Groceries": 400\n/);
    expect(withValue(DOC, 3, 900).code).toContain('    "Rent": 900\n');
    for (const e of [after, within, section, moved]) {
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
    }
  });
});
