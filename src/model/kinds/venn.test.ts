import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, connect, parse, readVenn, serialize, withArea } from "./venn";
import type { AnyNode, VnAreaData, VnPictureData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `venn-beta
  title Skills
  set Design ["UX design"]: 20
    text t1 ["Figma"]
  set Code: 30
  set Ops
  %% overlaps
  union Design,Code ["Front-end"]: 8
  union Code,Ops: 6
  style Design fill:#ff0000
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const area = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;

describe("reading", () => {
  it("draws each set a circle as big as its size, each overlap where they cross", async () => {
    const { nodes } = await read(DOC);
    const design = area(nodes, "UX design");
    const code = area(nodes, "Code");
    expect(design.type).toBe("vnset");
    expect(design.id).toBe("vn2");
    expect(Number(code.width)).toBeGreaterThan(Number(design.width));
    expect((design.data as VnAreaData).colour).toBe("#ff0000");
    const front = area(nodes, "Front-end");
    expect(front.type).toBe("vnunion");
    const cx = (n: AnyNode) => n.position.x + Number(n.width) / 2;
    // Between the two circles' middles.
    expect(cx(front)).toBeGreaterThan(Math.min(cx(design), cx(code)));
    expect(cx(front)).toBeLessThan(Math.max(cx(design), cx(code)));
    const picture = nodes.find((n) => n.type === "vnpicture")!.data as VnPictureData;
    expect(picture.title).toBe("Skills");
    expect(picture.texts.map((t) => t.text)).toEqual(["Figma"]);
  });

  it("reads sets and unions with their text lines", () => {
    const [design] = readVenn(DOC).stmts;
    expect(design).toMatchObject({
      kind: "set",
      sets: ["Design"],
      label: "UX design",
      size: "20",
      end: 3,
    });
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("relabels; deletes a set with its text, unions and styles", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "Code"
        ? ({ ...n, data: { ...n.data, label: "Engineering" } } as AnyNode)
        : n,
    );
    expect(serialize(renamed)).toContain('  set Code ["Engineering"]: 30\n');
    const left = nodes.filter((n) => n.data.label !== "UX design");
    const out = serialize(left);
    expect(out).not.toMatch(/Design|Figma|Front-end/);
    expect(out).toContain("  union Code,Ops: 6\n");
    expect(canonicalIds(left).get("vn8")).toBe("vn5");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("adds a set, joins two, changes a size", async () => {
    const { nodes } = await read(DOC);
    const set = add(DOC, null, "set")!;
    expect(set.code).toContain("  set Ops\n  set Set1\n");
    const join = connect(DOC, area(nodes, "UX design"), area(nodes, "Ops"));
    expect(join && "code" in join && join.code).toContain(
      "  union Code,Ops: 6\n  union Design,Ops\n",
    );
    expect(connect(DOC, area(nodes, "Code"), area(nodes, "Ops"))).toEqual({
      refused: "venn.unionExists",
    });
    expect(withArea(DOC, 5, { size: "12" })!.code).toContain("  set Ops: 12\n");
    for (const e of [set, join && "code" in join ? join : set]) {
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
    }
  });
});
