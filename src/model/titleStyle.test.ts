import { describe, expect, it } from "vitest";
import { render } from "../render/fromCode";
import { useGraphStore } from "../store";
import { headingFor, headingOf } from "./heading";
import { withTitle } from "./writeTitle";
import {
  carryOverTitleStyle,
  patchTitleStyle,
  readTitleStyle,
  type TitleStyle,
} from "./titleStyle";

const FLOW = "---\ntitle: Front\n---\nflowchart LR\n  a --> b\n";
const line = (json: string) => `${FLOW}%% graph:title ${json}\n`;

describe("reading how the title is drawn", () => {
  it("reads every field, and says nothing where the file does not", () => {
    expect(readTitleStyle(FLOW)).toBeNull();
    const json =
      '{"color":"#5b6ee1","size":24,"bold":false,"italic":true,"font":"serif","at":[40,-12]}';
    expect(readTitleStyle(line(json))).toEqual({
      color: "#5b6ee1",
      size: 24,
      bold: false,
      italic: true,
      font: "serif",
      at: { x: 40, y: -12 },
    });
  });

  it("takes only what can be drawn", () => {
    const bad = [
      '{"color":"red;}</style><script>"}',
      '{"size":"24"}',
      '{"size":16}',
      '{"bold":true,"italic":false,"font":"sans"}',
      '{"font":"Comic Sans"}',
      '{"at":[12]}',
      '{"at":[null,4]}',
      '{"at":[0,0]}',
      "{oops}",
    ];
    for (const json of bad) expect(readTitleStyle(line(json)), json).toBeNull();
    expect(readTitleStyle(line('{"size":9000}'))).toEqual({ size: 120 });
  });
});

describe("writing it", () => {
  const style: TitleStyle = { color: "#5b6ee1", at: { x: 3.4, y: -8.6 } };

  it("adds one line, changes that line, and takes it away", () => {
    const once = patchTitleStyle(FLOW, style);
    expect(once).toBe(line('{"color":"#5b6ee1","at":[3,-9]}'));
    expect(patchTitleStyle(once, { size: 30 })).toBe(line('{"size":30}'));
    expect(patchTitleStyle(once, null)).toBe(FLOW);
    expect(patchTitleStyle(once, { size: 16, bold: true, at: { x: 0, y: 0 } })).toBe(FLOW);
  });

  it("leaves the lines around it alone", () => {
    const code = `${FLOW}\n%% graph:title {"size":20}\r\n%% graph:nodes {}\n`;
    expect(patchTitleStyle(code, { size: 30 })).toBe(code.replace("20", "30"));
  });

  it("is carried over a rewrite, unless that has its own", () => {
    const styled = patchTitleStyle(FLOW, style);
    expect(readTitleStyle(carryOverTitleStyle(styled, FLOW))?.color).toBe("#5b6ee1");
    expect(carryOverTitleStyle(styled, line('{"size":20}'))).toBe(line('{"size":20}'));
    expect(carryOverTitleStyle(FLOW, FLOW)).toBe(FLOW);
  });
});

describe("writing the title itself", () => {
  it("goes in the front matter, which is made and unmade for it", () => {
    const bare = "flowchart LR\n  a --> b\n";
    const titled = withTitle("flowchart", bare, "Front");
    expect(titled).toBe(FLOW);
    expect(withTitle("flowchart", titled, "")).toBe(bare);
    const config = "---\nconfig:\n  layout: elk\n---\nflowchart LR\n  a\n";
    const both = withTitle("flowchart", config, "New one");
    expect(both).toBe(config.replace("---\n", "---\ntitle: New one\n"));
    expect(withTitle("flowchart", both, "")).toBe(config);
  });

  it("reads back what it wrote, whatever is in it", () => {
    for (const text of [
      "a: b",
      'He said "no"',
      "it's",
      "# one",
      "2026",
      "true",
      "a\\b",
      "- x",
      "Ελλάδα 中文",
    ]) {
      for (const [kind, code] of [
        ["flowchart", FLOW],
        ["sequence", "sequenceDiagram\n  title Own\n  A->>B: hi\n"],
      ] as const) {
        expect(headingOf(kind, withTitle(kind, code, text)), text).toBe(text);
      }
    }
    expect(headingOf("flowchart", withTitle("flowchart", FLOW, " a\n b "))).toBe("a b");
  });

  it("goes where the family already says it", () => {
    const own = "sequenceDiagram\n  title: Own\n  A->>B: hi\n";
    expect(withTitle("sequence", own, "Other $& one")).toBe(
      own.replace("Own", () => "Other $& one"),
    );
    expect(withTitle("sequence", own, "")).toBe("sequenceDiagram\n  A->>B: hi\n");
    // A `;` would end the statement.
    const moved = withTitle("sequence", own, "a; b");
    expect(moved).toBe('---\ntitle: "a; b"\n---\nsequenceDiagram\n  A->>B: hi\n');
  });
});

describe("the title in a picture", () => {
  const titleOf = (svg: string) => /<tspan[^>]*>Front<\/tspan>/.exec(svg)![0];

  it("is drawn as the file says", async () => {
    const json = '{"color":"#5b6ee1","size":32,"bold":false,"italic":true,"font":"serif"}';
    const { svg, height } = await render(line(json));
    const drawn = titleOf(svg);
    for (const said of [
      'font-size="32"',
      "Georgia",
      'font-weight="400"',
      'font-style="italic"',
      "fill:#5b6ee1",
    ]) {
      expect(drawn).toContain(said);
    }
    expect(height).toBeGreaterThan((await render(FLOW)).height);
  });

  it("has room wherever it has been put", async () => {
    const plain = await render(FLOW);
    const below = await render(line('{"at":[0,400]}'));
    const beside = await render(line('{"at":[600,0]}'));
    expect(below.height).toBeGreaterThan(plain.height + 200);
    expect(beside.width).toBeGreaterThan(plain.width + 300);
  });

  it("is as it was for a caller that gives only the words", async () => {
    const drawn = titleOf((await render(FLOW, { heading: "Front" })).svg);
    expect(drawn).toBe(titleOf((await render(FLOW)).svg));
    expect((await render(FLOW, { heading: "" })).svg).not.toContain("Front");
  });
});

describe("the title in the editor", () => {
  const S = () => useGraphStore.getState();

  it("keeps its look through an edit of the drawing, and undoes in one step", async () => {
    await S().applyCode(FLOW);
    S().setTitleStyle({ color: "#111111" }, { burst: "color" });
    S().setTitleStyle({ color: "#222222" }, { burst: "color" });
    S().setTitleStyle({ at: { x: 10, y: 0 } });
    expect(headingFor(S().kind, S().code)).toEqual({
      text: "Front",
      color: "#222222",
      at: { x: 10, y: 0 },
    });
    S().updateNodeData("a", { label: "Changed" });
    expect(S().code).toContain('%% graph:title {"color":"#222222","at":[10,0]}');
    expect(S().code.match(/graph:title/g)).toHaveLength(1);
    const look = () => readTitleStyle(S().code);
    S().undo();
    await expect.poll(look).toHaveProperty("at");
    await expect.poll(() => S().code).not.toContain("Changed");
    S().undo();
    await expect.poll(look).toEqual({ color: "#222222" });
    S().undo();
    await expect.poll(look).toBeNull();
  });

  it("takes its look with it when it goes", async () => {
    await S().applyCode(line('{"size":30}'));
    await S().setTitle("");
    expect(S().code).toBe("flowchart LR\n  a --> b\n");
  });

  it("is picked by itself", async () => {
    await S().applyCode(FLOW);
    S().selectOnly("a", "node");
    S().selectTitle(true);
    expect(S().nodes.some((n) => n.selected)).toBe(false);
    expect(S().titleSelected).toBe(true);
  });
});
