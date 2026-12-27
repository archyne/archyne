import { describe, expect, it } from "vitest";
import { MORE_SHAPES, SHAPES, defaultSize } from "../model/types";
import { isNamedOnly, shapeNamed } from "../model/shapeNames";
import { labelDrop } from "./namedShapes";
import { outlineDepth, shapeGeometry } from "./shapes";

describe("the shapes with no brackets", () => {
  it("have one body, drawn inside their box at any size", () => {
    for (const shape of MORE_SHAPES) {
      const own = defaultSize(shape);
      for (const [w, h] of [
        [own.width, own.height],
        [40, 20],
        [400, 300],
      ]) {
        const all = shapeGeometry(shape, w, h);
        const bodies = all.filter((p) => p.paint === "fill" || p.paint === "ghost");
        const none = shape === "f-circ" || shape.startsWith("brace");
        expect(bodies.length, shape).toBe(none ? 0 : 1);
        for (const p of bodies) {
          if (p.kind !== "polygon") continue;
          for (const [x, y] of p.points) {
            expect(Number.isFinite(x + y), shape).toBe(true);
            expect(Math.min(x, y), `${shape} ${w}×${h}`).toBeGreaterThanOrEqual(0.99);
            expect(x, `${shape} ${w}×${h}`).toBeLessThanOrEqual(w - 0.99);
            expect(y, `${shape} ${w}×${h}`).toBeLessThanOrEqual(h - 0.99);
          }
        }
        expect(Math.abs(labelDrop(shape, w, h)), shape).toBeLessThan(h / 2);
      }
    }
  });

  it("are met by a link on what is drawn, not on their box", () => {
    // A document's wave is above the bottom of its box on the right.
    expect(outlineDepth("doc", 160, 54, "bottom", 130)).toBeGreaterThan(5);
    expect(outlineDepth("doc", 160, 54, "bottom", 48)).toBeLessThan(1);
    expect(outlineDepth("tri", 150, 100, "left", 50)).toBeCloseTo(36.7, 0);
    // The sheets behind stick out at the top right.
    expect(outlineDepth("docs", 160, 70, "top", 100)).toBe(0);
    expect(outlineDepth("docs", 160, 70, "top", 4)).toBeCloseTo(10, 0);
  });
});

describe("the names of a shape", () => {
  it("are all of Mermaid's", async () => {
    // Its own table, read from the parser that would refuse a name it lacks.
    const { default: mermaid } = await import("mermaid");
    for (const shape of [...SHAPES, ...MORE_SHAPES]) {
      expect(shapeNamed(shape)).toBe(shape);
      if (!isNamedOnly(shape)) continue;
      const code = `flowchart LR\n  a@{ shape: ${shape} }\n`;
      await expect(mermaid.parse(code), shape).resolves.toBeTruthy();
    }
  });

  it("stand for the shape they name, and a box when nothing draws it", () => {
    expect(shapeNamed("database")).toBe("cylinder");
    expect(shapeNamed("document")).toBe("doc");
    expect(shapeNamed("constructor")).toBe("square");
    expect(shapeNamed(undefined)).toBe("square");
  });
});
