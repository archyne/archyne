import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { THEMES } from "../model/themes";
import { sketchLine, sketchMarkup, sketchPath } from "./sketch";
import { PALETTE } from "./boxModel";

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("lines drawn by hand", () => {
  it("are the same each time, and another node's are not", () => {
    const box = "M0 0H120V40H0Z";
    expect(sketchPath(box, "a")).toBe(sketchPath(box, "a"));
    expect(sketchPath(box, "a")).not.toBe(sketchPath(box, "b"));
  });

  it("stay by the line they are of", () => {
    for (let i = 0; i < 200; i++) {
      const n = numbers(sketchPath("M0 0H400V200H0Z", `n${i}`));
      for (let k = 0; k < n.length; k += 2) {
        expect(n[k]).toBeGreaterThan(-5);
        expect(n[k]).toBeLessThan(405);
        expect(n[k + 1]).toBeGreaterThan(-5);
        expect(n[k + 1]).toBeLessThan(205);
      }
    }
  });

  it("begin and end a link where its boxes are", () => {
    const n = numbers(
      sketchLine(
        [
          { x: 3, y: 7 },
          { x: 50, y: 7 },
          { x: 50, y: 90 },
          { x: 120, y: 90 },
        ],
        "e",
      ),
    );
    expect(n.slice(0, 2)).toEqual([3, 7]);
    expect(n.slice(-2)).toEqual([120, 90]);
  });
});

describe("a family's drawing gone over by hand", () => {
  it("keeps the fill, and has its border over it", () => {
    const out = sketchMarkup(
      '<rect data-id="a" x="0" y="0" width="90" height="40" style="fill:#eee;stroke:#111;stroke-width:2"/>',
      "#000",
    );
    expect(out).toMatch(/^<g data-id="a"><rect [^>]*stroke:none"\/><path [^>]*"\/><\/g>$/);
    expect(out).toContain("fill:none;stroke:#111;stroke-width:1.3");
  });

  it("draws a line once, as thick and as dashed as it was", () => {
    const out = sketchMarkup(
      '<line x1="0" y1="0" x2="90" y2="0" style="stroke:#111;stroke-width:4;stroke-dasharray:4 4"/>',
      "#000",
    );
    expect(out.match(/M/g)).toHaveLength(1);
    expect(out).toContain("stroke-width:4;stroke-dasharray:4 4");
  });

  it("leaves what is only filled, and what is too small", () => {
    for (const s of [
      '<rect x="0" y="0" width="90" height="40" style="fill:#eee"/>',
      '<circle cx="0" cy="0" r="5" style="fill:#eee;stroke:#111"/>',
      '<rect x="0" y="0" width="90" height="40" style="fill:#eee;stroke:none"/>',
    ])
      expect(sketchMarkup(s, "#000")).toBe(s);
  });

  it("gives a bar a border", () => {
    const bar = '<rect class="hb" x="0" y="0" width="30" height="90" style="fill:#eee"/>';
    expect(sketchMarkup(bar, "#123456")).toContain("stroke:#123456");
  });
});

/** Those with colours of their own, that a theme has to reach one by one. */
const FAMILIES = {
  mindmap: "mindmap\n  root((Shop))\n    Cart\n    Payment\n",
  timeline: "timeline\n  section Early\n    2024 : Something\n",
  kanban: "kanban\n  todo[To do]\n    t1[Write it]\n",
  pie: 'pie title Orders\n  "Paid" : 40\n  "Open" : 25\n',
  gantt: "gantt\n  dateFormat YYYY-MM-DD\n  section Build\n  Code :a1, 2026-01-01, 10d\n",
  git: "gitGraph\n  commit\n  branch dev\n  checkout dev\n  commit\n",
  radar: 'radar-beta\n  axis a["A"], b["B"], c["C"]\n  curve x["Anna"]{4, 3, 5}\n',
  xychart: "xychart-beta\n  x-axis [jan, feb]\n  bar [30, 60]\n  line [20, 50]\n",
  treemap: 'treemap-beta\n"A"\n  "A1": 20\n  "A2": 10\n',
  venn: 'venn-beta\n  set A["Apples"]:10\n  set B["Pears"]:8\n  union A,B["Both"]:3\n',
  quadrant: "quadrantChart\n  title Reach\n  Camp A: [0.3, 0.6]\n",
  packet: 'packet-beta\n  0-15: "Source"\n  16-31: "Destination"\n',
  journey: "journey\n  title My day\n  section Work\n    Make tea: 5: Me\n",
  cynefin: 'cynefin-beta\n  complex\n    "Research"\n',
  railroad: 'railroad-beta\n  digit = choice(terminal("0"), terminal("1"));\n',
  wardley: "wardley-beta\n  title Tea\n  component Tea [0.8, 0.6]\n",
  eventmodeling: "eventmodeling\n\ntf 01 ui CartUI\ntf 02 cmd AddItem\n",
  ishikawa: "ishikawa-beta\n  Late orders\n    People\n      Too few\n",
  treeview: 'treeView-beta\n  "src"\n    "main.ts"\n',
  usecase: "usecase-beta\n  actor User\n  Buy(Buy)\n  User --> Buy\n",
};

describe("a diagram in a theme", () => {
  const drawn = async (config: string, body: string) =>
    (await render(`---\nconfig:\n${config}---\n${body}`, { theme: "dark" })).svg;

  it("is in its colours, whatever the theme asked for", async () => {
    for (const [name, { colours }] of Object.entries(THEMES)) {
      const svg = await drawn(`  theme: ${name}\n`, "flowchart LR\n  a --> b\n");
      expect(svg).toContain(`fill="${colours.bg}"`);
      expect(svg).toContain(`.sf{fill:${colours.nodeFill};stroke:${colours.nodeStroke}`);
    }
  });

  it("has none of Archyne's colours left in it, whatever its family", async () => {
    const { text, nodeFill, nodeStroke, edge } = PALETTE.dark;
    for (const body of Object.values(FAMILIES)) {
      for (const name of Object.keys(THEMES)) {
        const svg = await drawn(`  theme: ${name}\n`, body);
        for (const colour of [
          text,
          nodeFill,
          nodeStroke,
          edge,
          "#4e79a7",
          "#e8956a",
          "#8a90dd",
        ])
          expect(svg, `${name}: ${body}`).not.toContain(colour);
      }
    }
  });

  it("has the lines of every family gone over by hand", async () => {
    for (const body of Object.values(FAMILIES)) {
      const [plain, hand] = [
        await drawn("  theme: neutral\n  look: classic\n", body),
        await drawn("  theme: neutral\n  look: handDrawn\n", body),
      ];
      expect(hand, body).toContain("stroke-linecap:round");
      expect(plain, body).not.toContain("stroke-width:1.3;stroke-linecap:round");
      // What tells the parts of the drawing apart is still there, and once.
      const ids = (svg: string) => (svg.match(/data-id="[^"]*"/g) ?? []).sort();
      expect(ids(hand), body).toEqual(ids(plain));
    }
  });

  it("has every kind of box gone over by hand", async () => {
    for (const body of [
      "flowchart LR\n  a\n",
      "classDiagram\n  class A\n",
      "erDiagram\n  A {\n    int id\n  }\n",
      "stateDiagram-v2\n  a: A\n",
      "sequenceDiagram\n  participant A\n",
      'C4Context\n  Person(a, "A")\n',
      "architecture-beta\n  service a(server)[A]\n",
    ]) {
      expect(await drawn("  look: handDrawn\n", body), body).toMatch(
        /<path class="[^"]*\bsk\b/,
      );
      expect((await render(body)).svg, body).not.toMatch(/<path class="[^"]*\bsk\b/);
    }
  });
});
