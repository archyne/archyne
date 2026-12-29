import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { THEMES } from "../model/drawingTheme";
import { sketchLine, sketchPath } from "./sketch";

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
