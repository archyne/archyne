import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, move, parse, rules, serialize, withDefinition } from "./railroad";
import type { AnyNode, RrRuleData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `railroad-beta
  title Numbers
  %% the digits
  digit = choice(terminal("0"), terminal("1"));
  number = sequence(optional(terminal("-")), oneOrMore(nonterminal("digit")));
  list = sequence(nonterminal("number"), zeroOrMore(sequence(terminal(","), nonterminal('number'))));
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const rule = (nodes: AnyNode[], name: string) =>
  nodes.find((n) => n.type === "rrrule" && n.data.label === name)!;
const data = (n: AnyNode) => n.data as RrRuleData;

describe("reading", () => {
  it("finds each rule's text, outside strings and comments", () => {
    const spans = rules(DOC)!;
    expect(spans.map((s) => s.name)).toEqual(["digit", "number", "list"]);
    expect(DOC.slice(spans[0].defStart, spans[0].defEnd).trim()).toBe(
      'choice(terminal("0"), terminal("1"))',
    );
    expect(rules('railroad-beta\n  a = terminal(";");\n')![0].defEnd).toBe(33);
  });

  it("draws a node per rule, its track laid out as Mermaid lays it", async () => {
    const { nodes } = await read(DOC);
    const digit = rule(nodes, "digit");
    expect(digit.id).toBe("rr0");
    const d = data(digit).drawing;
    expect(d.boxes.map((b) => [b.kind, b.text])).toEqual([
      ["terminal", "0"],
      ["terminal", "1"],
    ]);
    // A choice: the second branch under the first.
    expect(d.boxes[1].y).toBeGreaterThan(d.boxes[0].y);
    expect(d.markers).toHaveLength(2);
    const number = data(rule(nodes, "number")).drawing;
    expect(number.boxes.map((b) => b.kind)).toEqual(["terminal", "nonterminal"]);
    expect(rule(nodes, "number").position.y).toBeGreaterThan(digit.position.y);
    expect(nodes.find((n) => n.type === "rrtitle")?.data.label).toBe("Numbers");
  });

  it("draws a dialect's rules and leaves them to the code", async () => {
    const code = 'railroad-ebnf-beta\n  digit = "0" | "1" ;\n';
    const { nodes } = await read(code);
    expect(data(rule(nodes, "digit")).editable).toBe(false);
    expect(data(rule(nodes, "digit")).drawing.boxes).toHaveLength(2);
    expect(serialize(nodes)).toBe(code);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames a rule and every nonterminal naming it; deletes one", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "number" ? ({ ...n, data: { ...n.data, label: "num" } } as AnyNode) : n,
    );
    const out = serialize(renamed);
    expect(out).toContain("  num = sequence(");
    expect(out).toContain('nonterminal("num"), zeroOrMore');
    expect(out).toContain("nonterminal('num')");
    const left = nodes.filter((n) => n.data.label !== "digit");
    const cut = serialize(left);
    expect(cut).not.toContain("digit =");
    expect(cut).toContain("  %% the digits\n  number =");
    expect(canonicalIds(left).get("rr2")).toBe("rr1");
    for (const c of [out, cut]) await expect(mermaid.parse(c)).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("rewrites a definition, adds after, moves", async () => {
    const { nodes } = await read(DOC);
    const def = withDefinition(DOC, 0, 'choice(terminal("0"), terminal("9"));')!;
    expect(def.code).toContain('  digit = choice(terminal("0"), terminal("9"));\n');
    const after = add(DOC, rule(nodes, "digit"), "next")!;
    expect(after.code).toContain('terminal("1"));\n  rule = terminal("text");\n  number');
    expect(after.select).toBe("rr1");
    const moved = move(DOC, rule(nodes, "number"), -1)!;
    expect(moved.code.indexOf("number =")).toBeLessThan(moved.code.indexOf("digit ="));
    for (const e of [def, after, moved])
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });
});
