import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addEdge,
  addGroup,
  addItem,
  blockIds,
  columnCount,
  edges,
  moveToken,
  readBlock,
  removeGroup,
  removeToken,
  renameBlock,
  tree,
  withColumns,
  withEdge,
  withGroup,
  withToken,
  writeBlock,
  type BlockLine,
} from "./block";

const BLOCK = `block-beta
  columns 3
  a["Frontend"] b["API"]:2
  block:data["Data"]:3
    columns 2
    db[("Postgres")] cache["Redis"]
  end
  space c(["Workers"]) go<["Go"]>(right)
  %% links
  a --> b
  b -- "jobs" --> c
  style c fill:#f9f
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();
const kids = (lines: BlockLine[]) =>
  tree(lines).children.map((c) =>
    c.kind === "group"
      ? `group:${c.group.id}`
      : c.token.kind === "block"
        ? `${c.token.id}:${c.token.width}`
        : `${c.token.kind}:${c.token.width}`,
  );

describe("reading and writing", () => {
  it("reads the grid: blocks with shape, label and width, groups, spaces, arrows", () => {
    const lines = readBlock(BLOCK);
    expect(kids(lines)).toEqual(["a:1", "b:2", "group:data", "space:1", "c:1", "raw:1"]);
    const data = tree(lines).children[2];
    expect(data.kind === "group" && data.group).toMatchObject({
      label: "Data",
      width: 3,
      columns: "2",
    });
    const db = data.kind === "group" ? data.group.children[0] : null;
    expect(db?.kind === "token" && db.token).toEqual({
      kind: "block",
      id: "db",
      shape: "cylinder",
      label: "Postgres",
      width: 1,
    });
    expect(columnCount(tree(lines))).toBe(3);
    expect(edges(lines).map((e) => [e.edge.from, e.edge.to, e.edge.label])).toEqual([
      ["a", "b", ""],
      ["b", "c", "jobs"],
    ]);
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeBlock(readBlock(BLOCK))).toBe(BLOCK);
  });

  it("reads every shape Mermaid has", () => {
    const shapes =
      'block-beta\n  a("r") b(["s"]) c[["u"]] d[("c")] e(("o")) f>"y"] g{"d"} h{{"h"}} i[/"p"/] j[\\"q"\\] k[/"t"\\] l[\\"v"/] m((("w")))\n';
    const lines = readBlock(shapes);
    expect(
      tree(lines).children.map((c) =>
        c.kind === "token" && c.token.kind === "block" ? c.token.shape : null,
      ),
    ).toEqual([
      "round",
      "stadium",
      "subroutine",
      "cylinder",
      "circle",
      "asym",
      "diamond",
      "hexagon",
      "parallelogram",
      "parallelogramAlt",
      "trapezoid",
      "trapezoidAlt",
      "double",
    ]);
    expect(writeBlock(lines)).toBe(shapes);
  });
});

describe("editing blocks", () => {
  it("changes a block's label, shape and width by its line alone", async () => {
    const lines = readBlock(BLOCK);
    const out = writeBlock(
      withToken(
        lines,
        { line: 2, token: 1 },
        { label: 'API (v2) "beta"', shape: "hexagon", width: 1 },
      ),
    );
    expect(out).toBe(BLOCK.replace('b["API"]:2', 'b{{"API (v2) ”beta”"}}'));
    await parses(out);
  });

  it("adds to the end of a grid, on its last line of items, or a line of its own", async () => {
    let lines = addItem(readBlock(BLOCK), 3, {
      kind: "block",
      id: "s3",
      shape: "rect",
      label: "S3",
      width: 1,
    });
    expect(writeBlock(lines)).toContain(
      '    db[("Postgres")] cache["Redis"] s3["S3"]\n  end\n',
    );
    lines = addItem(lines, -1, { kind: "space", width: 2 });
    expect(writeBlock(lines)).toContain('go<["Go"]>(right) space:2\n');
    await parses(writeBlock(lines));
    const empty = addItem(readBlock("block-beta\n  columns 2\n"), -1, {
      kind: "block",
      id: "x",
      shape: "rect",
      label: "X",
      width: 1,
    });
    expect(writeBlock(empty)).toBe('block-beta\n  columns 2\n  x["X"]\n');
  });

  it("adds a group holding one block", async () => {
    const lines = addGroup(readBlock(BLOCK), -1, "edge", "Edge", {
      kind: "block",
      id: "cdn",
      shape: "rect",
      label: "CDN",
      width: 1,
    });
    expect(writeBlock(lines)).toContain(
      'go<["Go"]>(right)\n  block:edge["Edge"]\n    cdn["CDN"]\n  end\n  %% links',
    );
    await parses(writeBlock(lines));
  });

  it("moves a block past its neighbour, on a line or across two; not past a group", () => {
    const lines = readBlock(BLOCK);
    expect(writeBlock(moveToken(lines, { line: 2, token: 0 }, 1)!)).toContain(
      '  b["API"]:2 a["Frontend"]\n',
    );
    const across = moveToken(lines, { line: 5, token: 1 }, -1)!;
    expect(writeBlock(across)).toContain('    cache["Redis"] db[("Postgres")]\n');
    expect(moveToken(lines, { line: 2, token: 1 }, 1)).toBeNull();
  });

  it("removes a block with the links and styles that name it", async () => {
    const out = writeBlock(removeToken(readBlock(BLOCK), { line: 7, token: 1 }));
    expect(out).toContain('  space go<["Go"]>(right)\n');
    expect(out).not.toMatch(/--> c|style c/);
    expect(out).toContain("  a --> b\n");
    await parses(out);
  });

  it("removes a group with everything in it", async () => {
    const lines = readBlock(BLOCK.replace("  a --> b\n", "  a --> b\n  db --> a\n"));
    const out = writeBlock(removeGroup(lines, 3));
    expect(out).not.toContain("Postgres");
    expect(out).not.toContain("db --> a");
    await parses(out);
  });

  it("renames a block's id in its line, its links and its style", async () => {
    const out = writeBlock(renameBlock(readBlock(BLOCK), "c", "workers"));
    expect(out).toContain('workers(["Workers"])');
    expect(out).toContain('b -- "jobs" --> workers\n');
    expect(out).toContain("style workers fill:#f9f\n");
    expect(writeBlock(renameBlock(readBlock(BLOCK), "c", "a"))).toBe(BLOCK);
    await parses(out);
  });
});

describe("grids and groups", () => {
  it("sets columns where written, or first thing in the grid", async () => {
    expect(writeBlock(withColumns(readBlock(BLOCK), -1, "4"))).toContain(
      "block-beta\n  columns 4\n",
    );
    const added = writeBlock(withColumns(readBlock('block-beta\n  a["A"] b["B"]\n'), -1, "1"));
    expect(added).toBe('block-beta\n  columns 1\n  a["A"] b["B"]\n');
    await parses(added);
  });

  it("changes a group's label, width and columns", async () => {
    const out = writeBlock(
      withGroup(readBlock(BLOCK), 3, { label: "Storage", width: 2, columns: "1" }),
    );
    expect(out).toContain('  block:data["Storage"]:2\n    columns 1\n');
    await parses(out);
  });
});

describe("links", () => {
  it("adds, edits and labels links", async () => {
    let lines = addEdge(readBlock(BLOCK), "a", "c");
    expect(writeBlock(lines)).toContain('  b -- "jobs" --> c\n  a --> c\n  style c');
    const at = edges(lines).at(-1)!.index;
    lines = withEdge(lines, at, { label: "direct", to: "b" });
    expect(writeBlock(lines)).toContain('  a -- "direct" --> b\n');
    await parses(writeBlock(lines));
    expect(blockIds(lines)).toEqual(["a", "b", "data", "db", "cache", "c"]);
  });
});
