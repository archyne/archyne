import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addClassDef,
  addAfter,
  addInside,
  addTop,
  classDefs,
  fillOf,
  flatten,
  freshClass,
  indentNode,
  indentUnit,
  moveNode,
  outdentNode,
  problems,
  readTreemap,
  removeClassDef,
  removeNode,
  title,
  tree,
  trimTrailing,
  withClassDef,
  withFill,
  withNode,
  withTitle,
  writeTreemap,
  type TreeNode,
  type TreemapLine,
} from "./treemap";

const BUDGET = `treemap-beta
title Monthly budget
%% the essentials first
"Home"
    "Rent": 1,200
    "Bills":::utility
        "Power": 80
        "Water", 30
"Food"
    'Groceries': 400
    "Eating out": 150.5
classDef utility fill:#4c78a8,color:#fff
`;

type Shape = { name: string; value?: number; cls?: string; kids?: Shape[] };

/** The tree as Mermaid builds it from `code`. */
async function mermaids(code: string): Promise<Shape[]> {
  const d = await mermaid.mermaidAPI.getDiagramFromText(code);
  const root = (d.db as unknown as { getRoot(): { children: unknown[] } }).getRoot();
  type N = { name: string; value?: number; classSelector?: string; children?: N[] };
  const strip = (n: N): Shape => ({
    name: n.name,
    ...(n.value !== undefined ? { value: n.value } : {}),
    ...(n.classSelector ? { cls: n.classSelector } : {}),
    ...(n.children?.length ? { kids: n.children.map(strip) } : {}),
  });
  return (root.children as N[]).map(strip);
}

/** The tree as read here. */
function ours(lines: TreemapLine[]): Shape[] {
  const strip = (n: TreeNode): Shape => ({
    name: n.node.name,
    ...(n.node.value !== null ? { value: n.node.value } : {}),
    ...(n.node.cls ? { cls: n.node.cls } : {}),
    ...(n.children.length ? { kids: n.children.map(strip) } : {}),
  });
  return tree(lines).map(strip);
}

/** Mermaid takes `code`, and builds the tree read here. */
async function agrees(code: string) {
  await expect(mermaid.parse(code)).resolves.toBeTruthy();
  expect(ours(readTreemap(code))).toEqual(await mermaids(code));
}

const names = (lines: TreemapLine[]) =>
  flatten(tree(lines)).map((n) => `${"  ".repeat(n.depth)}${n.node.name}`);
const at = (lines: TreemapLine[], name: string) =>
  lines.findIndex((l) => l.kind === "node" && l.name === name);

describe("reading", () => {
  it("builds the tree Mermaid builds", async () => {
    await agrees(BUDGET);
    const roots = tree(readTreemap(BUDGET));
    expect(roots.map((r) => [r.node.name, r.total])).toEqual([
      ["Home", 1310],
      ["Food", 550.5],
    ]);
  });

  it("keeps the file as written", () => {
    expect(writeTreemap(readTreemap(BUDGET))).toBe(BUDGET);
  });

  it("reads indents of any width, tabs, and a first level indented", async () => {
    await agrees(`treemap\n\t"A"\n\t\t"a": 1\n"B": 2\n`);
    await agrees(`treemap-beta\n  "A"\n        "deep": 1\n     "less deep": 2\n  "B": 3\n`);
  });

  it("puts rows indented under a leaf beside it, as Mermaid does", async () => {
    const code = `treemap-beta\n"A"\n    "leaf": 5\n        "under": 1\n    "after": 2\n`;
    await agrees(code);
    expect(problems(readTreemap(code))).toEqual([{ kind: "stranded", index: 3, leaf: 2 }]);
  });

  it("knows the spaces after a line Mermaid refuses", async () => {
    const code = `treemap-beta\n"A"  \n    "a": 1\n`;
    await expect(mermaid.parse(code)).rejects.toThrow();
    const lines = readTreemap(code);
    expect(problems(lines)).toEqual([{ kind: "trailing", index: 1 }]);
    await agrees(writeTreemap(trimTrailing(lines)));
  });

  it("reads the title", () => {
    expect(title(readTreemap(BUDGET))).toBe("Monthly budget");
  });
});

describe("nodes", () => {
  it("renames and revalues a node by its line alone", async () => {
    let lines = readTreemap(BUDGET);
    lines = withNode(lines, at(lines, "Rent"), { name: "Mortgage", value: 950 });
    lines = withNode(lines, at(lines, "Groceries"), { name: "Market" });
    const code = writeTreemap(lines);
    expect(code).toContain(`\n    "Mortgage": 950\n`);
    expect(code).toContain(`\n    'Market': 400\n`);
    expect(code.replace(/.*Mortgage.*\n|.*Market.*\n/g, "")).toBe(
      BUDGET.replace(/.*Rent.*\n|.*Groceries.*\n/g, ""),
    );
    await agrees(code);
  });

  it("quotes a name in what it does not hold", async () => {
    let lines = readTreemap(BUDGET);
    lines = withNode(lines, at(lines, "Rent"), { name: 'The "flat"' });
    lines = withNode(lines, at(lines, "Groceries"), { name: "Bob's" });
    lines = withNode(lines, at(lines, "Power"), { name: `Bob's "flat"` });
    const code = writeTreemap(lines);
    expect(code).toContain(`'The "flat"': 1200`);
    expect(code).toContain(`"Bob's": 400`);
    expect(code).toContain(`"Bob's ”flat”": 80`);
    await agrees(code);
  });

  it("writes values plainly, and a class after them", async () => {
    let lines = readTreemap(BUDGET);
    lines = withNode(lines, at(lines, "Rent"), { value: 0.0000001, cls: "utility" });
    const code = writeTreemap(lines);
    expect(code).toContain(`"Rent": 0.0000001:::utility\n`);
    await agrees(code);
  });

  it("adds a leaf after a node and all it holds, worth what the one before is", async () => {
    const lines = readTreemap(BUDGET);
    const added = addAfter(lines, at(lines, "Bills"), "Insurance");
    expect(added.at).toBe(at(added.lines, "Insurance"));
    expect(names(added.lines)).toEqual([
      "Home",
      "  Rent",
      "  Bills",
      "    Power",
      "    Water",
      "  Insurance",
      "Food",
      "  Groceries",
      "  Eating out",
    ]);
    expect(writeTreemap(added.lines)).toContain(`\n    "Insurance": 1200\n`);
    await agrees(writeTreemap(added.lines));
  });

  it("adds a leaf inside a leaf: the value moves to it, the size stays", async () => {
    const lines = readTreemap(BUDGET);
    const added = addInside(lines, at(lines, "Rent"), "Base rent");
    const code = writeTreemap(added.lines);
    expect(code).toContain(`\n    "Rent"\n        "Base rent": 1200\n    "Bills"`);
    expect(tree(added.lines)[0].total).toBe(1310);
    await agrees(code);
  });

  it("adds a leaf at the end of a section, indented like the rest", async () => {
    const lines = readTreemap(`treemap\n"A"\n  "a": 1\n"B"\n  "b": 2\n`);
    const added = addInside(lines, at(lines, "A"), "new");
    expect(writeTreemap(added.lines)).toBe(
      `treemap\n"A"\n  "a": 1\n  "new": 1\n"B"\n  "b": 2\n`,
    );
  });

  it("adds a section at the first level, after everything, before the classes", async () => {
    const lines = readTreemap(BUDGET);
    const added = addTop(lines, "Travel", "Flights");
    const code = writeTreemap(added.lines);
    expect(code).toContain(`"Eating out": 150.5\n"Travel"\n    "Flights": 10\nclassDef`);
    await agrees(code);
    const empty = addTop(readTreemap("treemap-beta\n"), "First", "Part");
    expect(writeTreemap(empty.lines)).toBe(`treemap-beta\n"First"\n    "Part": 10\n`);
    await agrees(writeTreemap(empty.lines));
  });

  it("removes a node with all it holds", async () => {
    const lines = readTreemap(BUDGET);
    const code = writeTreemap(removeNode(lines, at(lines, "Bills")));
    expect(code).not.toMatch(/Bills|Power|Water/);
    expect(code).toContain(`"Rent": 1,200\n"Food"`);
    await agrees(code);
  });
});

describe("structure", () => {
  it("moves a node past its sibling, with all both hold", async () => {
    const lines = readTreemap(BUDGET);
    const up = moveNode(lines, at(lines, "Food"), -1)!;
    expect(names(up.lines)).toEqual([
      "Food",
      "  Groceries",
      "  Eating out",
      "Home",
      "  Rent",
      "  Bills",
      "    Power",
      "    Water",
    ]);
    expect(up.at).toBe(at(up.lines, "Food"));
    const down = moveNode(lines, at(lines, "Rent"), 1)!;
    expect(names(down.lines).slice(0, 5)).toEqual([
      "Home",
      "  Bills",
      "    Power",
      "    Water",
      "  Rent",
    ]);
    expect(down.at).toBe(at(down.lines, "Rent"));
    await agrees(writeTreemap(up.lines));
    await agrees(writeTreemap(down.lines));
  });

  it("will not move the first one earlier, nor the last one later", () => {
    const lines = readTreemap(BUDGET);
    expect(moveNode(lines, at(lines, "Home"), -1)).toBeNull();
    expect(moveNode(lines, at(lines, "Water"), 1)).toBeNull();
  });

  it("indents a node into the section before it, as its last part", async () => {
    const lines = readTreemap(BUDGET);
    const moved = indentNode(lines, at(lines, "Food"))!;
    expect(names(moved.lines)).toEqual([
      "Home",
      "  Rent",
      "  Bills",
      "    Power",
      "    Water",
      "  Food",
      "    Groceries",
      "    Eating out",
    ]);
    expect(writeTreemap(moved.lines)).toContain(`\n    "Food"\n        'Groceries': 400\n`);
    await agrees(writeTreemap(moved.lines));
  });

  it("will not indent a node under a leaf, nor the first", () => {
    const lines = readTreemap(BUDGET);
    expect(indentNode(lines, at(lines, "Bills"))).toBeNull(); // Rent has a value
    expect(indentNode(lines, at(lines, "Home"))).toBeNull();
  });

  it("outdents a node to just after its section, past what follows it", async () => {
    const lines = readTreemap(BUDGET);
    const moved = outdentNode(lines, at(lines, "Rent"))!;
    expect(names(moved.lines)).toEqual([
      "Home",
      "  Bills",
      "    Power",
      "    Water",
      "Rent",
      "Food",
      "  Groceries",
      "  Eating out",
    ]);
    expect(moved.at).toBe(at(moved.lines, "Rent"));
    await agrees(writeTreemap(moved.lines));
    const bills = outdentNode(lines, at(lines, "Bills"))!;
    expect(writeTreemap(bills.lines)).toContain(`\n"Bills":::utility\n    "Power": 80\n`);
    await agrees(writeTreemap(bills.lines));
    expect(outdentNode(lines, at(lines, "Home"))).toBeNull();
  });

  it("indents as the file does", () => {
    expect(indentUnit(readTreemap(BUDGET))).toBe("    ");
    expect(indentUnit(readTreemap(`treemap\n"A"\n\t"a": 1\n`))).toBe("\t");
    expect(indentUnit(readTreemap(`treemap\n"A": 1\n`))).toBe("    ");
  });
});

describe("the title and classes", () => {
  it("sets, changes and clears the title", async () => {
    let lines = readTreemap(BUDGET);
    lines = withTitle(lines, "Yearly");
    expect(writeTreemap(lines)).toContain("treemap-beta\ntitle Yearly\n");
    lines = withTitle(lines, "");
    expect(writeTreemap(lines)).not.toContain("title");
    lines = withTitle(lines, "Again");
    expect(writeTreemap(lines)).toContain("treemap-beta\ntitle Again\n");
    await agrees(writeTreemap(lines));
  });

  it("renames a class and the nodes in it", async () => {
    const lines = readTreemap(BUDGET);
    const { index } = classDefs(lines)[0];
    const code = writeTreemap(withClassDef(lines, index, { name: "bills" }));
    expect(code).toContain(`"Bills":::bills\n`);
    expect(code).toContain(`classDef bills fill:#4c78a8,color:#fff\n`);
    await agrees(code);
  });

  it("refuses a class name Mermaid would, or one taken", () => {
    let lines = addClassDef(readTreemap(BUDGET), "other", "fill:red");
    const { index } = classDefs(lines)[0];
    expect(withClassDef(lines, index, { name: "x" })).toBe(lines);
    expect(withClassDef(lines, index, { name: "my-class" })).toBe(lines);
    expect(withClassDef(lines, index, { name: "other" })).toBe(lines);
    lines = withClassDef(lines, index, { name: "ok_2" });
    expect(classDefs(lines).map(({ def }) => def.name)).toEqual(["ok_2", "other"]);
  });

  it("restyles a class, its fill by itself", async () => {
    const lines = readTreemap(BUDGET);
    const { index, def } = classDefs(lines)[0];
    expect(fillOf(def.style)).toBe("#4c78a8");
    const style = withFill(def.style, "#e45756");
    expect(style).toBe("fill:#e45756,color:#fff");
    expect(withFill("color:#fff", "#000")).toBe("fill:#000,color:#fff");
    expect(withFill("", "#000")).toBe("fill:#000");
    const code = writeTreemap(withClassDef(lines, index, { style }));
    expect(code).toContain("classDef utility fill:#e45756,color:#fff\n");
    await agrees(code);
  });

  it("adds a class, and removes one with every mention of it", async () => {
    let lines = readTreemap(BUDGET);
    const name = freshClass(lines, "utility");
    expect(name).toBe("utility2");
    lines = addClassDef(lines, name, "fill:#72b7b2");
    lines = withNode(lines, at(lines, "Rent"), { cls: name });
    await agrees(writeTreemap(lines));
    lines = removeClassDef(lines, classDefs(lines)[0].index);
    const code = writeTreemap(lines);
    expect(code).not.toContain("utility\n");
    expect(code).toContain(`"Bills"\n`);
    expect(code).toContain(`"Rent": 1200:::utility2\n`);
    await agrees(code);
  });

  it("makes a class name Mermaid takes from anything", () => {
    const lines = readTreemap("treemap\n");
    expect(freshClass(lines, "Héllo world")).toBe("Hlloworld");
    expect(freshClass(lines, "x")).toBe("x_");
    expect(freshClass(lines, "12")).toBe("style");
  });
});
