import { describe, expect, it } from "vitest";
import shop from "../../tests/fixtures/shop.d2?raw";
import { d2Label, readD2, type D2Shape } from "./d2";
import { parseDiagram } from "./diagram";
import { d2ToMermaid } from "./fromD2";

/** The shapes of a file by their full names, as D2 would list them. */
function shapes(source: string): Record<string, string> {
  const [b] = readD2(source);
  const out: Record<string, string> = {};
  const visit = (s: D2Shape, before: string) => {
    for (const c of s.children.values()) {
      out[before + c.name] = [d2Label(b, c), b.get(c, "shape"), b.get(c, "style.fill")]
        .filter(Boolean)
        .join(" ");
      visit(c, `${before}${c.name}.`);
    }
  };
  visit(b.root, "");
  return out;
}
const flow = (source: string) => d2ToMermaid(source).code;

describe("reading D2", () => {
  // The answers are those of D2's own compiler (0.5.1) for the same text.
  it("finds the shapes and the lines of the fixture", () => {
    expect(shapes(shop)).toEqual({
      customer: "Customer person",
      shop: "Bottega",
      "shop.web": "Web shop",
      "shop.api": "Orders API",
      "shop.db": "Orders cylinder #e0f2fe",
      mail: "**Mail** service",
      queue: "Jobs queue",
    });
    expect(readD2(shop)[0].links).toHaveLength(6);
  });

  it("takes a shape said twice for one, whatever its capitals", () => {
    expect(shapes("a: One\nA: Two\na.b\nA.B.c")).toEqual({
      a: "Two",
      "a.b": "b",
      "a.b.c": "c",
    });
  });

  it("makes a line for every arrow of a chain, and again when it is said again", () => {
    const [b] = readD2("a -> b <- c: x\na -> b");
    expect(b.links.map((l) => [l.from.name, l.to.name, d2Label(b, l)])).toEqual([
      ["a", "b", "x"],
      ["b", "c", "x"],
      ["a", "b", ""],
    ]);
  });

  it("changes a line it points back to", () => {
    const [b] = readD2("a -> b: old\n(a -> b)[0]: new\n(a -> b)[0].style.stroke-dash: 3");
    expect(b.links).toHaveLength(1);
    expect(d2Label(b, b.links[0])).toBe("new");
  });

  it("puts variables in, and the look of a class", () => {
    expect(
      shapes(
        'vars: {\n  who: World\n}\nclasses.hot.style.fill: red\na: "Hello ${who}" {class: hot}',
      ),
    ).toEqual({ a: "Hello World red" });
  });

  it("speaks of shapes that come later with a star", () => {
    expect(shapes("*.style.fill: red\na\nb: {c}")).toEqual({
      a: "a red",
      b: "b red",
      "b.c": "c",
    });
  });

  it("goes up with an underscore, and takes away with null", () => {
    const [b] = readD2("a: {\n  x -> _.b\n}\nb\ngone\ngone: null");
    expect([...b.root.children.keys()]).toEqual(["a", "b"]);
    expect(b.links[0].to.name).toBe("b");
  });
});

describe("D2 into Mermaid", () => {
  it("offers its boards as pages, and opens each again in Mermaid", async () => {
    const { pages } = d2ToMermaid(shop);
    expect(pages).toEqual(["index", "layers.checkout", "layers.tables"]);
    for (let page = 0; page < pages.length; page++)
      for (const as of d2ToMermaid(shop, undefined, page).families) {
        const { code, nodes, edges } = d2ToMermaid(shop, as, page);
        const back = await parseDiagram(code);
        expect([as, back.nodes.length, back.edges.length]).toEqual([as, nodes, edges]);
      }
  });

  it("draws a flowchart, with its boxes, shapes, looks and links", () => {
    const { code, families } = d2ToMermaid(shop);
    expect(families).toEqual(["flowchart"]);
    expect(code).toMatch(/^flowchart LR/);
    expect(code).toContain('subgraph shop ["Bottega"]');
    expect(code).toContain('customer@{ shape: person, label: "Customer" }');
    expect(code).toContain('    db[("Orders")]');
    expect(code).toContain('api -.->|"writes"| db');
    expect(code).toContain('mail["`**Mail** service`"]');
    expect(code).toContain('click api href "https://example.com/api"');
    expect(code).toMatch(/style db fill:#e0f2fe/);
  });

  it("takes messages between actors for a sequence", () => {
    const { code, families } = d2ToMermaid(shop, undefined, 1);
    expect(families).toEqual(["sequence", "flowchart"]);
    expect(code).toContain("actor c as Customer");
    expect(code).toContain("  opt paid\n    p-->>a: ok\n    a->>c: receipt\n  end");
  });

  it("takes nothing but tables for an ER diagram, and the keys for the ends", () => {
    const { code, families } = d2ToMermaid(shop, undefined, 2);
    expect(families).toEqual(["er", "flowchart"]);
    expect(code).toContain("int id PK");
    expect(code).toContain("varchar(80) email UK");
    expect(code).toContain('orders }o--|| customers : "customer_id"');
  });

  it("takes nothing but classes for a class diagram", () => {
    const { code, families } = d2ToMermaid(
      "Parser: {\n  shape: class\n  +reader: io.Reader\n  parse(s string): bool\n}",
    );
    expect(families).toEqual(["class", "flowchart"]);
    expect(code).toMatch(/^classDiagram/);
    expect(code).toContain("parse(s string)");
  });

  it("counts a file it would have to go and read", () => {
    expect(d2ToMermaid("a: @other\nb").dropped).toBe(1);
  });

  it("keeps what Mermaid would take for its own", async () => {
    const code = flow('end: "a [b] <i> \\"c\\""\nend -> graph: x | y');
    const back = await parseDiagram(code);
    expect(back.nodes).toHaveLength(2);
    expect(back.edges).toHaveLength(1);
  });

  it("refuses a file with nothing to draw", () => {
    expect(() => d2ToMermaid("vars: {\n  a: 1\n}")).toThrow(/no shapes/);
  });
});
