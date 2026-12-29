import { describe, expect, it } from "vitest";
import { NEW_DIAGRAM } from "../store";
import { TEMPLATES } from "../templates";
import { parseDiagram } from "./diagram";
import { placeAt, placesOf } from "./places";

const read = async (code: string) => {
  const drawn = await parseDiagram(code);
  return { ...drawn, places: placesOf(code, drawn) };
};
const lineOf = (code: string, words: string) =>
  code.split("\n").findIndex((l) => l.includes(words));

describe("where each thing is said", () => {
  const all = [
    ...Object.entries(NEW_DIAGRAM),
    ...TEMPLATES.map((t) => [`${t.kind}: ${t.id}`, t.code] as const),
  ];
  it.each(all)("%s", async (_, code) => {
    const { nodes, edges, places } = await read(code);
    const lines = code.split("\n");
    const lost: string[] = [];
    for (const n of nodes) {
      // A chart's axes and rings, and a bar's name, which is another line's.
      if (n.selectable === false || /picture$|^xy|bones$|lanes$/.test(n.type!)) continue;
      const at = places.find((p) => p.what === "node" && p.id === n.id);
      const label = String((n.data as { label?: unknown }).label ?? "");
      const text = at ? lines.slice(at.from, at.to + 1).join("\n") : "";
      const word = /_(start|end)$/.test(label)
        ? "[*]"
        : (/[\p{L}\p{N}]+/u.exec(label)?.[0] ?? "");
      if (!at || (!text.includes(word) && !text.includes(n.id)))
        lost.push(`${n.type} ${n.id} «${label}» → ${at ? text : "nowhere"}`);
    }
    for (const e of edges) {
      const at = places.find((p) => p.what === "edge" && p.id === e.id);
      if (!at) lost.push(`${e.source} → ${e.target}`);
    }
    expect(lost).toEqual([]);
  });

  it("is the line that says the most of a node, and not the first to name it", async () => {
    const code = "flowchart LR\n  a --> b\n  b --> c\n  b[Two]\n  c --> d[Four] --> a\n";
    const { places } = await read(code);
    const at = (id: string) => places.find((p) => p.id === id)!.from;
    expect([at("a"), at("b"), at("c"), at("d")]).toEqual([1, 3, 2, 4]);
  });

  it("tells two links between the same nodes apart", async () => {
    const code = "flowchart LR\n  a -->|one| b\n  a -->|two| b\n";
    const { edges, places } = await read(code);
    const lines = edges.map((e) => places.find((p) => p.id === e.id)!.from);
    expect(lines).toEqual([1, 2]);
  });

  it("reads past front matter, comments and a header with more on its line", async () => {
    const code = "---\ntitle: T\n---\n%% said\ngraph LR; a --> b\n%% more\n  b --> c\n";
    const { places } = await read(code);
    const at = (id: string) => places.find((p) => p.id === id)!.from;
    expect([at("a"), at("c")]).toEqual([4, 6]);
  });

  it("is all of a class, and where a group opens", async () => {
    const cls = await read("classDiagram\n  class Duck {\n    +swim()\n  }\n");
    expect(cls.places[0]).toMatchObject({ id: "Duck", from: 1, to: 3 });
    const flow = await read("flowchart LR\n  subgraph g [G]\n    a\n  end\n");
    expect(flow.places.find((p) => p.id === "g")).toMatchObject({ from: 1, to: 1 });
  });
});

describe("what the caret is on", () => {
  const at = async (code: string, words: string, inside = 0) => {
    const { places } = await read(code);
    const line = lineOf(code, words);
    const p = placeAt(code, places, line, code.split("\n")[line].indexOf(words) + inside);
    return p && `${p.what} ${p.id.split("_")[0]}`;
  };
  const code =
    "flowchart LR\n  a[One] --> b\n  b --> cat\n  style b fill:red\n%% graph:nodes {}\n";

  it("a node by its name", async () => {
    expect(await at(code, "b --> cat")).toBe("node b");
    expect(await at(code, "cat", 1)).toBe("node cat");
    expect(await at(code, "One", 1)).toBe("node a");
    expect(await at(code, "b fill")).toBe("node b");
  });
  it("the link between them, or nothing", async () => {
    expect(await at(code, "--> cat", 1)).toMatch(/^edge/);
    expect(await at(code, "%% graph", 4)).toBe(null);
    expect(await at(code, "flowchart", 2)).toBe(null);
  });
  it("a member is its class", async () => {
    expect(await at("classDiagram\n  class Duck {\n    +swim()\n  }\n", "+swim", 2)).toBe(
      "node Duck",
    );
  });
  it("a slice, a task, a commit", async () => {
    expect(await at('pie\n  "Dogs" : 3\n  "Cats" : 5\n', "Cats", 1)).toBe("node pi2");
    expect(await at('pie\n  "Dogs" : 3\n  "Cats" : 5\n', "5")).toBe("node pi2");
  });
});
