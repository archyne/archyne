import { describe, expect, it } from "vitest";
import type { Rect } from "./avoid";
import { absoluteBoxes } from "./boxes";
import { allEndLabels, allLabels } from "./labels";
import { prepare } from "./render/fromCode";
import { renderSvg } from "./render/renderSvg";

const over = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const drawn = async (code: string) => {
  const g = await prepare(code);
  const ends = allEndLabels(g.nodes, g.edges, g.kind);
  const boxes = absoluteBoxes(g.nodes);
  return { ...g, ends, boxes, names: allLabels(g.nodes, g.edges, g.kind) };
};

describe("what a class diagram says at the ends of its relations", () => {
  for (const direction of ["TB", "LR"]) {
    it(`is by its own box and over nothing, ${direction}`, async () => {
      const { edges, ends, boxes, names } = await drawn(
        `classDiagram\ndirection ${direction}\nCustomer "1" --> "0..*" Order : places\nOrder "1" *-- "1..*" Line\nOrder "0..*" --> "1" Address : ships to\nCustomer "1" o-- "1..5" Address`,
      );
      expect(edges.map((e) => ends.get(e.id)?.map((l) => l.text))).toEqual([
        ["1", "0..*"],
        ["1", "1..*"],
        ["0..*", "1"],
        ["1", "1..5"],
      ]);
      const all = [...ends.values()].flat();
      for (const { box } of all) {
        for (const node of boxes.values()) expect(over(box, node)).toBe(false);
        for (const name of names.values()) expect(over(box, name.box)).toBe(false);
        for (const other of all)
          if (other.box !== box) expect(over(box, other.box)).toBe(false);
      }
      for (const edge of edges) {
        [edge.source, edge.target].forEach((id, i) => {
          const b = boxes.get(id)!;
          const { at } = ends.get(edge.id)![i];
          const dx = Math.max(b.x - at.x, 0, at.x - b.x - b.w);
          const dy = Math.max(b.y - at.y, 0, at.y - b.y - b.h);
          expect(Math.hypot(dx, dy)).toBeLessThan(50);
        });
      }
    });
  }

  it("is in the picture, escaped, and only where there is something to say", async () => {
    const { nodes, edges, kind, ends } = await drawn('classDiagram\nA "1 & up" --> B\nB --> C');
    expect(ends.size).toBe(1);
    expect(renderSvg(nodes, edges, kind)).toContain(">1 &amp; up</text>");
  });
});
