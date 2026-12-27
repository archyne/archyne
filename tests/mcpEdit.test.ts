import { describe, expect, it } from "vitest";
import { carriedOver, edited } from "../mcp/edit";
import { parseDiagram } from "../src/model/diagram";
import { forResvg } from "../mcp/picture";

const FLOW = `flowchart LR
  %% why this is here
  a[One] --> b[Two]
  b --> c
`;
const LAYOUT = '%% graph:positions {"a":{"x":0,"y":0},"b":{"x":200,"y":0},"c":{"x":400,"y":0}}';

describe("an agent's edit of a file", () => {
  it("changes the lines it is about, and no others", async () => {
    expect(await edited(FLOW, [{ op: "set_label", id: "a", label: "Uno" }])).toBe(
      FLOW.replace("a[One]", 'a["Uno"]'),
    );
    const removed = await edited(FLOW, [{ op: "remove", id: "c" }]);
    expect(removed).toContain("  %% why this is here\n  a[One] --> b[Two]");
    expect(removed).not.toContain("b --> c");
  });

  it("adds before the layout, which stays last", async () => {
    const next = await edited(`${FLOW}\n${LAYOUT}\n`, [{ op: "append", text: "  c --> d\n" }]);
    expect(next).toBe(`${FLOW}  c --> d\n\n${LAYOUT}\n`);
    expect(await edited(FLOW, [{ op: "append", text: "  c --> d" }])).toBe(
      `${FLOW}  c --> d\n`,
    );
  });

  it("gives a file a layout when it is told a place, and not before", async () => {
    const same = await edited(FLOW, [{ op: "set_label", id: "a", label: "Uno" }]);
    expect(same).not.toContain("graph:positions");
    const moved = await edited(FLOW, [{ op: "move", id: "b", x: 10, y: 300 }]);
    expect(moved).toContain('"b":{"x":10,"y":300}');
    expect(moved.startsWith(FLOW.trimEnd())).toBe(true);
  });

  it("makes each on what the one before left", async () => {
    const next = await edited(FLOW, [
      { op: "append", text: "  c --> d[Four]" },
      { op: "set_label", id: "d", label: "Five" },
      { op: "replace", old_text: "One", new_text: "1" },
    ]);
    expect(next).toContain('d["Five"]');
    expect(next).toContain("a[1]");
  });

  it("may pass through a diagram with nothing in it", async () => {
    const next = await edited("classDiagram\n  class A\n", [
      { op: "remove", id: "A" },
      { op: "append", text: "  class B" },
    ]);
    expect(next).toContain("class B");
    expect(next).not.toContain("class A");
  });

  it("keeps the line endings of the file", async () => {
    const next = await edited(FLOW.replace(/\n/g, "\r\n"), [
      { op: "replace", old_text: "a[One] --> b[Two]\n  b", new_text: "a --> b\n  b" },
    ]);
    expect(next).toContain("a --> b\r\n  b --> c\r\n");
    expect(next.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("says which one failed, and why", async () => {
    const fails = (code: string, ops: Parameters<typeof edited>[1]) =>
      expect(edited(code, ops)).rejects;
    await fails(FLOW, [{ op: "remove", id: "z" }]).toThrow("no node z. There are: a, b, c");
    await fails(FLOW, [{ op: "replace", old_text: "zzz", new_text: "" }]).toThrow(
      "does not have",
    );
    await fails(FLOW, [{ op: "replace", old_text: "b", new_text: "" }]).toThrow("2 times");
    await fails(FLOW, [{ op: "append", text: "a --> --> b" }]).toThrow("not valid mermaid");
    await fails("mindmap\n  root\n    a\n", [
      { op: "append", text: "    b" },
      { op: "move", id: "m1", x: 0, y: 0 },
    ]).toThrow(/Operation 2 \(move\)/);
    const locked = `${FLOW}\n%% graph:nodes {"a":{"locked":true}}\n`;
    await fails(locked, [{ op: "remove", id: "a" }]).toThrow("locked");
    await fails(locked, [{ op: "move", id: "a", x: 1, y: 1 }]).toThrow("locked");
  });
});

describe("a file an agent writes again", () => {
  const kept = [
    LAYOUT,
    '%% graph:waypoints {"a>b":[[100,50]]}',
    '%% graph:edges {"b>c":{"route":"straight"}}',
    '%% graph:nodes {"a":{"locked":true},"c":{"z":2}}',
  ];
  const old = `${FLOW}\n${kept.join("\n")}\n`;
  const written = async (code: string) => carriedOver(old, code, await parseDiagram(code));

  it("has what was arranged by hand, for what is still there", async () => {
    const next = await written("flowchart LR\n  a[Uno] --> b\n");
    expect(next).toContain('graph:positions {"a":{"x":0,"y":0},"b":{"x":200,"y":0}}');
    expect(next).toContain(kept[1]);
    expect(next).toContain('graph:nodes {"a":{"locked":true}}');
    expect(next).not.toContain("graph:edges");
    expect(await written(FLOW)).toContain(kept[2]);
  });

  it("has its own where it brings its own", async () => {
    const next = await written(`${FLOW}\n%% graph:nodes {"b":{"z":1}}\n`);
    expect(next).toContain('graph:nodes {"b":{"z":1}}');
    expect(next).not.toContain("locked");
  });

  it("has the icons it still uses", async () => {
    const icons =
      'graph:icons {"mine":"<svg viewBox=\\"0 0 8 8\\"><path d=\\"M0 0h8\\"/></svg>"}';
    const from = `architecture-beta\n  service a(custom:mine)[A]\n\n%% ${icons}\n`;
    const code = "architecture-beta\n  service a(custom:mine)[B]\n";
    expect(carriedOver(from, code, await parseDiagram(code))).toContain("graph:icons");
    const without = "architecture-beta\n  service a(server)[B]\n";
    expect(carriedOver(from, without, await parseDiagram(without))).toBe(without);
  });
});

describe("an SVG as resvg can draw it", () => {
  it("turns the marker at the start of a line by hand", () => {
    const svg = forResvg(
      '<marker id="m" refX="10" refY="6" orient="auto-start-reverse"><path d="M0,0"/></marker>' +
        '<path marker-start="url(#m)" marker-end="url(#m)"/>',
    );
    expect(svg).not.toContain("auto-start-reverse");
    expect(svg).toContain('id="m-start"');
    expect(svg).toContain('rotate(180 10 6)"><path d="M0,0"/>');
    expect(svg).toContain('marker-start="url(#m-start)" marker-end="url(#m)"');
  });

  it("fades a piece of text by its fill", () => {
    expect(forResvg('<tspan x="1" opacity="0.7">a</tspan>')).toBe(
      '<tspan x="1" fill-opacity="0.7">a</tspan>',
    );
  });
});
