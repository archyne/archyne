import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  add,
  canonicalIds,
  inside,
  move,
  parse,
  readTv,
  serialize,
  withNode,
} from "./treeview";
import type { AnyNode, TvNodeData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `treeView-beta
  title Project
  src/
    main.ts ## entry
    lib/ :::highlight
      util.ts icon(file)
  %% the rest
  "read me.md"
  package.json
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const node = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;

describe("reading", () => {
  it("draws a row per node under the root, indented by depth, as Mermaid builds the tree", async () => {
    const { nodes } = await read(DOC);
    const rows = nodes.filter((n) => n.type === "tvnode");
    expect(rows.map((n) => n.data.label)).toEqual([
      "/",
      "src",
      "main.ts",
      "lib",
      "util.ts",
      "read me.md",
      "package.json",
    ]);
    const src = node(nodes, "src");
    const main = node(nodes, "main.ts");
    expect(main.position.x).toBeGreaterThan(src.position.x);
    expect(main.position.y).toBeGreaterThan(src.position.y);
    expect(src.id).toBe("tv2");
    expect(src.data).toMatchObject({ dir: true, editable: true });
    expect(main.data).toMatchObject({ dir: false, desc: "entry" });
    expect((node(nodes, "util.ts").data as TvNodeData).icon).toBe(true);
    expect(node(nodes, "/").selectable).toBe(false);
  });

  it("reads a line's name, folder mark and what follows", () => {
    const [lib] = readTv("treeView-beta\n  lib/ :::highlight icon(x) ## the lib\n").nodes;
    expect(lib).toMatchObject({
      name: "lib",
      dir: true,
      cls: "highlight",
      icon: "x",
      desc: "the lib",
    });
  });

  it("draws but does not edit a tree drawn with box characters", async () => {
    const boxed = "treeView-beta\nsrc/\n├── main.ts\n└── lib/\n";
    const { nodes } = await read(boxed);
    expect(nodes.filter((n) => n.type === "tvnode")).toHaveLength(4);
    expect(node(nodes, "main.ts").data.editable).toBe(false);
    expect(serialize(nodes)).toBe(boxed);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames in place, keeping what follows; deletes a folder with what is in it", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "lib" ? ({ ...n, data: { ...n.data, label: "shared" } } as AnyNode) : n,
    );
    expect(serialize(renamed)).toContain("    shared/ :::highlight\n");
    const left = nodes.filter((n) => n.data.label !== "src");
    const out = serialize(left);
    expect(out).not.toMatch(/src|main|lib|util/);
    expect(canonicalIds(left).get("tv7")).toBe("tv3");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("adds inside, after, at the end; moves; makes a folder and a description", async () => {
    const { nodes } = await read(DOC);
    const into = inside(DOC, node(nodes, "main.ts"))!;
    expect(into.code).toContain("    main.ts/ ## entry\n      new-file\n");
    const after = add(DOC, node(nodes, "lib"), "next")!;
    expect(after.code).toContain("      util.ts icon(file)\n    new-file\n");
    const end = add(DOC, null, "folder")!;
    expect(end.code).toMatch(/package\.json\n {2}new-folder\/\n$/);
    const moved = move(DOC, node(nodes, "lib"), -1)!;
    expect(moved.code).toContain(
      "  src/\n    lib/ :::highlight\n      util.ts icon(file)\n    main.ts",
    );
    expect(withNode(DOC, 8, { dir: true })!.code).toContain("  package.json/\n");
    expect(withNode(DOC, 3, { desc: "" })!.code).toContain("    main.ts\n");
    for (const e of [into, after, end, moved]) {
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
    }
  });
});
