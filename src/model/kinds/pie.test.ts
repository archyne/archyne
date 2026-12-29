import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, move, parse, serialize, withValue } from "./pie";
import type { AnyNode, PiPictureData, PiSliceData } from "../types";
import { pieSlices } from "../../render/pie";
import { readMermaid } from "../fromMermaid";
import { readPie, sortSlices, writePie } from "../pie";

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

describe("a slice's own colour", () => {
  const own = (nodes: AnyNode[]) =>
    Object.fromEntries(
      nodes.flatMap((n) => (n.type === "pislice" ? [[n.data.label, n.data.own]] : [])),
    );
  const coloured = (nodes: AnyNode[], label: string, colour?: string) =>
    nodes.map((n) =>
      n.data.label === label ? ({ ...n, data: { ...n.data, own: colour } } as AnyNode) : n,
    );
  const RED = "#ff0000";

  it("is written as Mermaid has it, and taken out again", async () => {
    const { nodes } = await read(DOC);
    const code = serialize(coloured(nodes, "Building", RED));
    expect(code).toBe(`---\nconfig:\n  themeVariables:\n    pie2: "${RED}"\n---\n${DOC}`);
    const again = await read(code);
    expect(own(again.nodes)).toEqual({ Building: RED });
    // Its legend's too.
    const pic = again.nodes.find((n) => n.type === "pipicture")!.data as PiPictureData;
    expect(pic.legend.map((l) => l.own)).toEqual([undefined, RED, undefined, undefined]);
    // The lines over it moved it: the canvas is told where to.
    expect(canonicalIds(coloured(nodes, "Building", RED)).get("pi4")).toBe("pi9");
    expect(serialize(coloured(again.nodes, "Building"))).toBe(DOC);
  });

  it("goes with its slice, moved, added over, sorted or left by another", async () => {
    const { nodes } = await read(DOC);
    const code = serialize(coloured(coloured(nodes, "Building", RED), "Tiny", "#00ff00"));
    const now = (await read(code)).nodes;
    const both = { Building: RED, Tiny: "#00ff00" };
    const after = async (next: string) => own((await read(next)).nodes);

    const up = move(code, slice(now, "Building"), -1)!;
    expect(await after(up.code)).toEqual(both);
    expect(slice((await read(up.code)).nodes, "Building").id).toBe(up.select);

    const more = add(code, slice(now, "Meetings"), "next")!;
    expect(await after(more.code)).toEqual(both);
    expect(slice((await read(more.code)).nodes, "New slice").id).toBe(more.select);

    expect(await after(writePie(sortSlices(readPie(code))))).toEqual(both);
    expect(await after(serialize(now.filter((n) => n.data.label !== "Meetings")))).toEqual(
      both,
    );
    // The last one leaves none for the next to be added.
    const less = serialize(now.filter((n) => n.data.label !== "Tiny"));
    expect(await after(less)).toEqual({ Building: RED });
    expect(less).not.toContain("#00ff00");
  });

  it("is a colour, or it is not taken", async () => {
    const { nodes } = await read(
      `---\nconfig:\n  themeVariables:\n    pie1: "red;x:url(//a)"\n    pie2: "#f00"\n---\n${DOC}`,
    );
    expect(own(nodes)).toEqual({ Building: RED });
  });
});
