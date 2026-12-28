import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  add,
  addTransition,
  canonicalIds,
  dropped,
  move,
  parse,
  readCf,
  removeLine,
  serialize,
  transitionsOf,
} from "./cynefin";
import type { AnyNode, CfPictureData } from "../types";
import { cfLayout } from "../../render/cynefin";
import { readMermaid } from "../fromMermaid";

const DOC = `cynefin-beta
  title Work
  complex
    "New market"
    "Culture"
  %% the rest
  clear
    "Payroll"
  confusion
    "a"
    "b"
    "c"
    "d"
  complex --> clear : "Settled"
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const item = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;
const picture = (nodes: AnyNode[]) =>
  nodes.find((n) => n.type === "cfpicture")!.data as CfPictureData;

describe("reading", () => {
  it("puts each item under its domain's name, Confusion's past three as +N", async () => {
    const { nodes } = await read(DOC);
    const pic = picture(nodes);
    const L = cfLayout(pic.w, pic.h);
    const market = item(nodes, "New market");
    expect(market.id).toBe("cf3");
    expect(market.position.x + Number(market.width) / 2 - pic.pad).toBeCloseTo(L.complex.cx);
    expect(item(nodes, "Culture").position.y).toBeGreaterThan(market.position.y);
    expect(item(nodes, "Payroll").data.domain).toBe("clear");
    expect(
      nodes.filter((n) => n.type === "cfitem" && n.data.domain === "confusion"),
    ).toHaveLength(3);
    expect(pic.overflow.map((o) => o.text)).toEqual(["+1 more"]);
    expect(pic.arrows).toHaveLength(1);
    expect(pic.title).toBe("Work");
  });

  it("reads domains, items and transitions", () => {
    const lines = readCf(DOC).lines;
    expect(lines[3]).toMatchObject({ kind: "item", domain: "complex", label: "New market" });
    expect(transitionsOf(DOC)).toEqual([
      { kind: "transition", line: 13, from: "complex", to: "clear", label: "Settled" },
    ]);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames and deletes an item, and leaves the one not drawn", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "Culture"
        ? ({ ...n, data: { ...n.data, label: 'The "way" we work' } } as AnyNode)
        : n,
    );
    expect(serialize(renamed)).toContain(`    'The "way" we work'\n`);
    const left = nodes.filter((n) => n.data.label !== "New market");
    const out = serialize(left);
    expect(out).not.toContain("New market");
    expect(out).toContain('    "d"\n');
    expect(canonicalIds(left).get("cf7")).toBe("cf6");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("drags an item into another domain, a new block if it has none", async () => {
    const { nodes } = await read(DOC);
    const pic = picture(nodes);
    const L = cfLayout(pic.w, pic.h);
    const market = item(nodes, "New market");
    const w = Number(market.width);
    const into = (cx: number, cy: number) =>
      dropped(DOC, market, { x: cx + pic.pad - w / 2, y: cy + pic.pad - 13 }, nodes)!;
    const clear = into(L.clear.cx, L.clear.cy + 60);
    expect(clear.code).toContain('  clear\n    "Payroll"\n    "New market"\n');
    expect(clear.code).not.toMatch(/complex\n {4}"New market"/);
    const chaotic = into(L.chaotic.cx, L.chaotic.cy + 60);
    expect(chaotic.code).toMatch(/ {2}chaotic\n {4}"New market"\n {2}complex --> clear/);
    for (const e of [clear, chaotic]) await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });

  it("adds after the one picked, moves among the domain's, adds and removes transitions", async () => {
    const { nodes } = await read(DOC);
    expect(add(DOC, item(nodes, "New market"), "next")!.code).toContain(
      '"New market"\n    "New item"\n    "Culture"',
    );
    expect(move(DOC, item(nodes, "Culture"), -1)!.code).toContain(
      '    "Culture"\n    "New market"\n',
    );
    expect(move(DOC, item(nodes, "New market"), -1)).toBeNull();
    const more = addTransition(DOC, "clear", "chaotic", "Complacency");
    expect(more).toMatch(/ {2}clear --> chaotic : "Complacency"\n$/);
    expect(removeLine(DOC, 13)).not.toContain("-->");
    await expect(mermaid.parse(more)).resolves.toBeTruthy();
  });
});
