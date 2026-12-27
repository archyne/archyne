import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, move, parse, serialize, withValue } from "./pie";
import type { AnyNode, PiPictureData, PiSliceData } from "../types";
import { pieSlices } from "../../render/pie";
import { readMermaid } from "../fromMermaid";

const DOC = `pie showData
  title Where the time goes
  %% the work
  "Meetings" : 12
  "Building" : 22
  "Reviews" : 6
  "Tiny" : 0.1
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const slice = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;
const data = (n: AnyNode) => n.data as PiSliceData;

describe("reading", () => {
  it("draws each slice its wedge and share, a legend row each", async () => {
    const { nodes } = await read(DOC);
    expect(slice(nodes, "Meetings").id).toBe("pi3");
    expect(data(slice(nodes, "Building")).share).toBe("55%");
    expect(data(slice(nodes, "Meetings")).path).toMatch(/^M225,40 A185,185 0 0 1 /);
    // Under 1%: out of the pie, in the legend.
    expect(data(slice(nodes, "Tiny")).path).toBe("");
    const pic = nodes.find((n) => n.type === "pipicture")!.data as PiPictureData;
    expect(pic.title).toBe("Where the time goes");
    expect(pic.legend.map((l) => l.text)).toEqual([
      "Meetings [12]",
      "Building [22]",
      "Reviews [6]",
      "Tiny [0.1]",
    ]);
  });

  it("makes a whole pie of a single slice, and a donut's ring", () => {
    expect(pieSlices([5])[0]!.path).toContain("A185,185 0 1 1 225,410");
    expect(pieSlices([1, 1], 0.5)[0]!.path).toContain("A92.5,92.5 0 0 0");
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames and deletes a slice in its line", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "Reviews"
        ? ({ ...n, data: { ...n.data, label: 'Code "review"' } } as AnyNode)
        : n,
    );
    expect(serialize(renamed)).toContain(`  'Code "review"' : 6\n`);
    const left = nodes.filter((n) => n.data.label !== "Meetings");
    expect(serialize(left)).not.toContain("Meetings");
    expect(canonicalIds(left).get("pi4")).toBe("pi3");
  });
});

describe("edits", () => {
  it("adds after, moves, changes a value", async () => {
    const { nodes } = await read(DOC);
    const after = add(DOC, slice(nodes, "Meetings"), "next")!;
    expect(after.code).toContain('"Meetings" : 12\n  "New slice" : 10\n  "Building"');
    expect(after.select).toBe("pi4");
    const moved = move(DOC, slice(nodes, "Building"), -1)!;
    expect(moved.code).toContain('"Building" : 22\n  "Meetings" : 12');
    expect(withValue(DOC, 5, "8")!.code).toContain('"Reviews" : 8\n');
    expect(withValue(DOC, 5, "-1")).toBeNull();
    for (const e of [after, moved]) await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });
});
