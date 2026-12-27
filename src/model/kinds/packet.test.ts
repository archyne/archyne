import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, move, parse, serialize, withFieldEdit } from "./packet";
import type { AnyNode, PkBlockData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `packet-beta
  title UDP
  0-15: "Source port"
  16-31: "Destination port"
  %% a long one
  32-79: "Payload"
  +8: "Tail"
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const blocks = (nodes: AnyNode[]) => nodes.filter((n) => n.type === "pkblock");
const data = (n: AnyNode) => n.data as PkBlockData;

describe("reading", () => {
  it("draws each field as wide as its bits, carried into the next row", async () => {
    const { nodes } = await read(DOC);
    const b = blocks(nodes);
    expect(b.map((n) => [n.id, n.data.label, data(n).lead, data(n).trail])).toEqual([
      ["pk2", "Source port", 0, 15],
      ["pk3", "Destination port", 16, 31],
      ["pk5", "Payload", 32, 63],
      ["pk5~1", "Payload", 64, 79],
      ["pk6", "Tail", 80, 87],
    ]);
    expect(Number(b[0].width)).toBe(16 * 32 - 5);
    expect(b[2].position.y).toBeGreaterThan(b[0].position.y);
    expect(b[3].deletable).toBe(false);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames a field and deletes one, the bits after it renumbered", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.id === "pk2" ? ({ ...n, data: { ...n.data, label: "Src" } } as AnyNode) : n,
    );
    expect(serialize(renamed)).toContain('  0-15: "Src"\n');
    const left = nodes.filter((n) => n.id !== "pk3");
    const out = serialize(left);
    expect(out).toContain('  16-63: "Payload"\n');
    expect(canonicalIds(left).get("pk5")).toBe("pk4");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("widens a field, the bits after it following", async () => {
    const edit = withFieldEdit(DOC, 2, { width: 8 });
    expect(edit.code).toContain('  0-7: "Source port"\n  8-23: "Destination port"\n');
    await expect(mermaid.parse(edit.code)).resolves.toBeTruthy();
  });

  it("adds a field after the one picked, or at the end", async () => {
    const { nodes } = await read(DOC);
    const after = add(
      DOC,
      nodes.find((n) => n.id === "pk2")!,
      "next",
    )!;
    expect(after.code).toContain(
      '  0-15: "Source port"\n  16-23: "New field"\n  24-39: "Destination port"\n',
    );
    expect(after.select).toBe("pk3");
    const last = add(DOC, null, "field")!;
    expect(last.code).toMatch(/\+8: "Tail"\n {2}\+8: "New field"\n$/);
    for (const e of [after, last]) await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });

  it("moves a field along the packet", async () => {
    const { nodes } = await read(DOC);
    const edit = move(
      DOC,
      nodes.find((n) => n.id === "pk3")!,
      -1,
    )!;
    expect(edit.code).toContain('  0-15: "Destination port"\n  16-31: "Source port"\n');
    expect(edit.select).toBe("pk2");
    expect(
      move(
        DOC,
        nodes.find((n) => n.id === "pk2")!,
        -1,
      ),
    ).toBeNull();
  });
});
