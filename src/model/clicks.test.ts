import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { readClicks, writeClicks } from "./clicks";
import { editSource } from "./editSource";
import { parseDiagram, serializeDiagram } from "./diagram";
import type { AnyNode, NodeLink } from "./types";

/** The file after `change` was made to its nodes' links, as the store writes it. */
async function edited(code: string, change: Record<string, NodeLink | undefined>) {
  const { kind, nodes } = await parseDiagram(code);
  const next = nodes.map((n) =>
    n.id in change ? ({ ...n, data: { ...n.data, link: change[n.id] } } as AnyNode) : n,
  );
  const out = writeClicks(code, kind, next);
  // Whatever is written, Mermaid reads, and Archyne reads back the same.
  await mermaid.parse(out);
  const back = await parseDiagram(out);
  for (const n of next) {
    expect(back.nodes.find((m) => m.id === n.id)?.data.link, n.id).toEqual(n.data.link);
  }
  return out;
}

const FLOW = "flowchart TD\n  a --> b\n  b --> c\n";

describe("reading what a node opens", () => {
  it("takes the spellings of a flowchart, the last one on a node winning", () => {
    const links = readClicks(
      `flowchart TD
  a --> b & c & d & e & f
  click a "https://one.example"
  click a href "https://two.example" "Two" _blank
  click b,c "docs/x.md"
  click d callback "tip"
  click e call open() "tip"
  click f "https://f.example" "say #quot;hi#quot;"`,
      "flowchart",
    );
    expect(Object.fromEntries(links)).toEqual({
      a: { href: "https://two.example", tip: "Two", target: "_blank" },
      b: { href: "docs/x.md" },
      c: { href: "docs/x.md" },
      f: { href: "https://f.example", tip: 'say "hi"' },
    });
  });

  it("takes those of a class and of a state diagram", () => {
    const cls = readClicks(
      'classDiagram\n  class `a b`\n  class L~T~\n  class C\n  click `a b` href "u"\n  click L~T~ href "v" "t" _self\n  link C "w"\n  callback C "fn"',
      "class",
    );
    expect(Object.fromEntries(cls)).toEqual({
      "a b": { href: "u" },
      L: { href: "v", tip: "t", target: "_self" },
      C: { href: "w" },
    });
    const state = readClicks(
      'stateDiagram-v2\n  a --> b\n  click a "u" "t"\n  click b href "v"',
      "state",
    );
    expect(Object.fromEntries(state)).toEqual({ a: { href: "u", tip: "t" }, b: { href: "v" } });
  });

  it("keeps the address as the file has it, not as Mermaid cleans it", async () => {
    const { nodes } = await parseDiagram(`${FLOW}  click a "https://x.example"\n`);
    expect(nodes.find((n) => n.id === "a")!.data.link).toEqual({ href: "https://x.example" });
  });
});

describe("writing what a node opens", () => {
  it("returns a file whose links are as they were, to the character", async () => {
    const code =
      'flowchart TD\r\n  a-->b;  click a "https://x.example"  "t"  _blank\r\n%% end\r\n';
    const { kind, nodes } = await parseDiagram(code.replace(/ {2}"t" {2}/, ' "t" '));
    expect(writeClicks(code, kind, nodes)).toBe(code);
    expect(writeClicks(FLOW, "flowchart", [])).toBe(FLOW);
  });

  it("adds one after the diagram and before what follows it", async () => {
    expect(await edited(`${FLOW}\n%% the end\n`, { b: { href: "https://b.example" } })).toBe(
      `${FLOW}  click b href "https://b.example"\n\n%% the end\n`,
    );
    expect(
      await edited("flowchart TD\n  subgraph s\n    a --> b\n  end", {
        a: { href: "u", tip: 'a "b"', target: "_blank" },
      }),
    ).toBe(
      'flowchart TD\n  subgraph s\n    a --> b\n  end\n  click a href "u" "a #quot;b#quot;" _blank',
    );
  });

  it("adds one beside the others, spelled as they are", async () => {
    expect(
      await edited(`${FLOW}  click a "u"\n  style a fill:#abc\n`, { b: { href: "v" } }),
    ).toBe(`${FLOW}  click a "u"\n  click b "v"\n  style a fill:#abc\n`);
  });

  it("changes one in its own line, and takes away the ones it overrode", async () => {
    expect(
      await edited(`${FLOW}  click a "one"\n  click b "b"\n  click a href "two" "tip"\n`, {
        a: { href: "three", tip: "tip" },
      }),
    ).toBe(`${FLOW}  click b "b"\n  click a href "three" "tip"\n`);
  });

  it("takes one away, and leaves a function on the same node", async () => {
    expect(
      await edited(`${FLOW}  click a call open()\n  click a "u"\n  click b "v"\n`, {
        a: undefined,
      }),
    ).toBe(`${FLOW}  click a call open()\n  click b "v"\n`);
  });

  it("parts a line two nodes share when only one of them changes", async () => {
    const code = `${FLOW}  click a,b "u" "t"\n`;
    expect(await edited(code, { a: { href: "v" } })).toBe(
      `${FLOW}  click b "u" "t"\n  click a "v"\n`,
    );
    expect(await edited(code, { a: undefined })).toBe(`${FLOW}  click b "u" "t"\n`);
  });

  it("keeps the statements a line has beside it, the header's too", async () => {
    expect(await edited('graph TD; a --> b; click a "u"\n  b --> c', { a: undefined })).toBe(
      "graph TD; a --> b\n  b --> c",
    );
    expect(
      await edited('graph TD\n  a --> b; click a "u"; b --> c', { a: { href: "v" } }),
    ).toBe('graph TD\n  a --> b; click a "v"; b --> c');
  });

  it("writes an address that would end its quotes, or that Mermaid would misread", async () => {
    const { nodes } = await parseDiagram(FLOW);
    const next = nodes.map((n) =>
      n.id === "a"
        ? ({
            ...n,
            data: { ...n.data, link: { href: ' https://x.example/a b"c#d; ' } },
          } as AnyNode)
        : n,
    );
    const out = writeClicks(FLOW, "flowchart", next);
    expect(out).toContain('click a href "https://x.example/a%20b%22c#d%3B"');
    // Said the same way twice, it is not a change.
    expect(writeClicks(out, "flowchart", next)).toBe(out);
  });

  it("writes a class's and a state's the way each family reads them", async () => {
    expect(
      await edited("classDiagram\n  class `a b`\n  class L~T~\n", {
        "a b": { href: "u", target: "_self" },
        L: { href: "v" },
      }),
    ).toBe(
      'classDiagram\n  class `a b`\n  class L~T~\n  click `a b` href "u" _self\n  click L href "v"\n',
    );
    expect(await edited('classDiagram\n  class C\n  link C "w"\n', { C: { href: "x" } })).toBe(
      'classDiagram\n  class C\n  link C "x"\n',
    );
    const state = "stateDiagram-v2\n  a --> b\n";
    const tipped = await edited(state, { a: { href: "u", tip: "t" }, b: { href: "v" } });
    expect(tipped).toBe(`${state}  click a "u" "t"\n  click b href "v"\n`);
    expect(await edited(tipped, { a: { href: "u" } })).toBe(
      `${state}  click a href "u"\n  click b href "v"\n`,
    );
  });

  it("leaves a subgraph's alone, where Mermaid reads one and does nothing", async () => {
    const code = 'flowchart TD\n  subgraph s\n    a\n  end\n  click s "u"\n';
    expect(await edited(code, { a: { href: "v" } })).toBe(`${code}  click a "v"\n`);
  });
});

it("does not write twice what the header's line says, when nothing changed", async () => {
  const code = "graph TD; a --> b\n b --> c\n";
  const text = serializeDiagram(await parseDiagram(code));
  expect(editSource(code, text, text, "flowchart")).toBe(code);
});
