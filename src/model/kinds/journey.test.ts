import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, dropped, move, parse, serialize, withScore } from "./journey";
import type { AnyNode, JyPictureData, JyTaskData } from "../types";
import { JY, jyFaceY } from "../../render/journey";
import { readMermaid } from "../fromMermaid";

const DOC = `journey
  title My working day
  %% a Tuesday
  section Go to work
    Make tea: 5: Me
    Go upstairs: 3: Me
  section Work
    Do work: 1: Me, Cat
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const at = (nodes: AnyNode[], id: string) => nodes.find((n) => n.id === id)!;

describe("reading", () => {
  it("lays the tasks out left to right under their sections, each with its face", async () => {
    const { nodes } = await read(DOC);
    const pic = nodes[0].data as JyPictureData;
    expect(pic.actors).toEqual(["Cat", "Me"]);
    const [tea, stairs, work] = ["jy4", "jy5", "jy7"].map((id) => at(nodes, id));
    expect(stairs.position.x - tea.position.x).toBe(JY.step);
    expect(work.position.y).toBe(JY.taskY);
    expect(at(nodes, "jy3").width).toBe(2 * JY.width + 50);
    expect(at(nodes, "jy6").position.x).toBe(work.position.x);
    // A 5 high, a 1 low.
    expect(at(nodes, "jyf4").position.y + JY.faceR).toBe(jyFaceY(5));
    expect(at(nodes, "jyf7").position.y).toBeGreaterThan(at(nodes, "jyf4").position.y);
    expect((work.data as JyTaskData).people).toEqual([
      { name: "Me", colour: 1 },
      { name: "Cat", colour: 0 },
    ]);
    // Sections' fills follow on, and their tasks share them.
    expect((work.data as JyTaskData).fill).toBe(1);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames a task and a section; deletes a task, or a section with its tasks", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.id === "jy4" || n.id === "jy6"
        ? ({
            ...n,
            data: { ...n.data, label: n.id === "jy4" ? "Brew: tea" : "Office" },
          } as AnyNode)
        : n,
    );
    const out = serialize(renamed);
    expect(out).toContain("    Brew∶ tea: 5: Me\n");
    expect(out).toContain("  section Office\n");
    const noStairs = nodes.filter((n) => n.id !== "jy5");
    expect(serialize(noStairs)).not.toContain("Go upstairs");
    expect(canonicalIds(noStairs).get("jyf7")).toBe("jyf6");
    const noWork = nodes.filter((n) => n.id !== "jy6");
    expect(serialize(noWork)).toBe(
      DOC.replace("  section Work\n    Do work: 1: Me, Cat\n", ""),
    );
  });
});

describe("edits", () => {
  it("adds a task after, a section; moves a task in its section; scores it", async () => {
    const { nodes } = await read(DOC);
    const after = add(DOC, at(nodes, "jy4"), "next")!;
    expect(after.code).toContain("Make tea: 5: Me\n    New task: 3: Me\n    Go upstairs");
    expect(after.select).toBe("jy5");
    const first = add(DOC, at(nodes, "jy6"), "next")!;
    expect(first.code).toContain("section Work\n    New task: 3\n    Do work");
    const section = add(DOC, null, "section")!;
    expect(section.code).toMatch(/ {2}section New section\n {4}New task: 3: Me, Cat\n$/);
    expect(section.select).toBe("jy9");
    const moved = move(DOC, at(nodes, "jy5"), -1)!;
    expect(moved.code).toContain("Go upstairs: 3: Me\n    Make tea");
    expect(move(DOC, at(nodes, "jy7"), 1)).toBeNull();
    expect(withScore(DOC, 7, "4")!.code).toContain("Do work: 4: Me, Cat");
    for (const e of [after, first, section, moved])
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });

  it("scores a face by where it is dropped, moves a task to where it is dropped", async () => {
    const { nodes } = await read(DOC);
    const face = at(nodes, "jyf7");
    const up = dropped(DOC, face, { x: face.position.x, y: jyFaceY(4) - JY.faceR + 8 }, nodes)!;
    expect(up.code).toContain("Do work: 4: Me, Cat");
    expect(up.select).toBe("jyf7");
    expect(dropped(DOC, face, face.position, nodes)).toBeNull();
    // Make tea, dropped on the third place: into Work, after Do work.
    const tea = at(nodes, "jy4");
    const to = dropped(DOC, tea, { x: tea.position.x + 2 * JY.step - 30, y: 0 }, nodes)!;
    expect(to.code).toContain("section Work\n    Do work: 1: Me, Cat\n    Make tea: 5: Me\n");
    expect(to.select).toBe("jy7");
    await expect(mermaid.parse(to.code)).resolves.toBeTruthy();
  });
});
