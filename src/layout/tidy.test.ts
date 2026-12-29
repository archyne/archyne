import { describe, expect, it } from "vitest";
import type { AnyNode } from "../model/types";
import type { PositionMap } from "../model/positions";
import { NEAR, ROOM, tidy } from "./tidy";

interface Put {
  x: number;
  y: number;
  w?: number;
  h?: number;
  in?: string;
  group?: boolean;
  locked?: boolean;
}

const drawing = (boxes: Record<string, Put>): AnyNode[] =>
  Object.entries(boxes).map(([id, b]) => {
    const size = { width: b.w ?? 100, height: b.h ?? 40 };
    return {
      id,
      type: b.group ? "group" : "shape",
      position: { x: b.x, y: b.y },
      ...(b.in ? { parentId: b.in } : {}),
      style: size,
      data: {
        label: id,
        ...(b.group ? { subgraphId: id } : { shape: "square", direction: "TB" }),
        ...(b.locked ? { style: { locked: true } } : {}),
      },
    } as unknown as AnyNode;
  });

/** The drawing with the places taken, as the store takes them. */
const after = (nodes: AnyNode[], places: PositionMap): AnyNode[] =>
  nodes.map((n) => {
    const p = places[n.id];
    if (!p) return n;
    return {
      ...n,
      position: { x: p.x, y: p.y },
      ...(p.w === undefined ? {} : { style: { width: p.w, height: p.h } }),
    } as AnyNode;
  });

const box = (nodes: AnyNode[], id: string) => {
  const n = nodes.find((m) => m.id === id)!;
  return {
    ...n.position,
    w: Number(n.style!.width),
    h: Number(n.style!.height),
    in: n.parentId,
  };
};

const overlaps = (nodes: AnyNode[]): string[] => {
  const found: string[] = [];
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const [p, q] = [box(nodes, nodes[i].id), box(nodes, nodes[j].id)];
      if (p.in !== q.in) continue;
      const x = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
      const y = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
      if (x > 1.5 && y > 1.5) found.push(`${nodes[i].id}/${nodes[j].id} ${x}×${y}`);
    }
  return found;
};

describe("tidy", () => {
  it("leaves a drawing that is right alone", () => {
    const nodes = drawing({
      a: { x: 0, y: 0 },
      b: { x: 0, y: 100, w: 140 },
      c: { x: 200, y: 0 },
      d: { x: 200, y: 100 },
    });
    expect(tidy(nodes)).toEqual({});
  });

  it("puts a row that wavers in line", () => {
    const nodes = drawing({
      a: { x: 0, y: 0 },
      b: { x: 160, y: 7 },
      c: { x: 320, y: 0 },
      d: { x: 480, y: -5 },
    });
    const places = tidy(nodes);
    expect(places).toEqual({ b: { x: 160, y: 0 }, d: { x: 480, y: 0 } });
  });

  it("lines up what is of different sizes on the line it is nearest to", () => {
    // Left edges all but even, middles nowhere near.
    const nodes = drawing({
      a: { x: 0, y: 0, w: 100 },
      b: { x: 4, y: 100, w: 220 },
      c: { x: 0, y: 200, w: 300 },
    });
    expect(tidy(nodes)).toEqual({ b: { x: 0, y: 100 } });
  });

  it("does not take a box off the line it is exactly on", () => {
    // Even on the left; the middles are within reach of each other too.
    const nodes = drawing({
      a: { x: 0, y: 0, w: 100 },
      b: { x: 0, y: 100, w: 110 },
      c: { x: 0, y: 200, w: 120 },
    });
    expect(tidy(nodes)).toEqual({});
  });

  it("does not move what is further out of line than a slip of the hand", () => {
    const nodes = drawing({ a: { x: 0, y: 0 }, b: { x: 160, y: NEAR + 2 } });
    expect(tidy(nodes)).toEqual({});
  });

  it("parts two boxes by the shorter way, and keeps who was first", () => {
    const nodes = drawing({ a: { x: 0, y: 0 }, b: { x: 60, y: 30 } });
    const done = after(nodes, tidy(nodes));
    const [a, b] = [box(done, "a"), box(done, "b")];
    expect(b.y - (a.y + a.h)).toBeGreaterThanOrEqual(ROOM - 1);
    expect([a.x, b.x]).toEqual([0, 60]);
  });

  it("keeps boxes that touch touching", () => {
    const nodes = drawing({ a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, c: { x: 200, y: 0 } });
    expect(tidy(nodes)).toEqual({});
  });

  it("moves a column as a column", () => {
    const nodes = drawing({
      a: { x: 0, y: 0, h: 60 },
      b: { x: 90, y: 0, h: 60 },
      c: { x: 90, y: 100, h: 60 },
      d: { x: 90, y: 200, h: 60 },
    });
    const done = after(nodes, tidy(nodes));
    expect(overlaps(done)).toEqual([]);
    expect(box(done, "b").x).toBe(box(done, "c").x);
    expect(box(done, "c").x).toBe(box(done, "d").x);
    // The one box gives way rather than the three.
    expect(Math.abs(box(done, "a").x)).toBeGreaterThan(Math.abs(box(done, "b").x - 90));
  });

  it("parts two that are in the very same place", () => {
    const nodes = drawing({ a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, c: { x: 0, y: 0 } });
    expect(overlaps(after(nodes, tidy(nodes)))).toEqual([]);
  });

  it("never moves a locked node", () => {
    const nodes = drawing({
      a: { x: 0, y: 0, locked: true },
      b: { x: 30, y: 10 },
      c: { x: 200, y: 6 },
    });
    const places = tidy(nodes);
    expect(places.a).toBeUndefined();
    expect(places.c).toEqual({ x: 200, y: 0 });
    expect(overlaps(after(nodes, places))).toEqual([]);
  });

  it("leaves what is inside a locked group alone", () => {
    const nodes = drawing({
      g: { x: 0, y: 0, w: 300, h: 200, group: true, locked: true },
      a: { x: 20, y: 50, in: "g" },
      b: { x: 40, y: 60, in: "g" },
    });
    expect(tidy(nodes)).toEqual({});
  });

  it("grows a group round what was parted in it, and makes room for the group", () => {
    const nodes = drawing({
      g: { x: 0, y: 0, w: 140, h: 100, group: true },
      a: { x: 20, y: 40, in: "g" },
      b: { x: 20, y: 60, in: "g" },
      below: { x: 20, y: 110 },
    });
    const done = after(nodes, tidy(nodes));
    const g = box(done, "g");
    for (const id of ["a", "b"]) {
      const c = box(done, id);
      expect(c.y).toBeGreaterThanOrEqual(30);
      expect(c.y + c.h).toBeLessThanOrEqual(g.h);
    }
    expect(g.w).toBe(140);
    expect(overlaps(done)).toEqual([]);
  });

  it("takes in what stuck out of its group on the left", () => {
    const nodes = drawing({
      g: { x: 100, y: 100, w: 200, h: 120, group: true },
      a: { x: -30, y: 50, in: "g" },
    });
    const done = after(nodes, tidy(nodes));
    const [g, a] = [box(done, "g"), box(done, "a")];
    expect(a.x).toBe(16);
    // On the page it has not moved: the group came to it.
    expect(g.x + a.x).toBe(70);
    expect(g.x + g.w).toBe(300);
  });

  it("clears any crowd, and has nothing left to do the second time", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 150; run++) {
      const count = 3 + Math.floor(random() * 40);
      const boxes: Record<string, Put> = {};
      const groups = Math.floor(random() * 4);
      for (let g = 0; g < groups; g++)
        boxes[`g${g}`] = {
          x: random() * 900,
          y: random() * 700,
          w: 300,
          h: 220,
          group: true,
          ...(g > 1 ? { in: "g0" } : {}),
        };
      for (let i = 0; i < count; i++)
        boxes[`n${i}`] = {
          x: Math.round(random() * 900),
          y: Math.round(random() * 700),
          w: 60 + Math.round(random() * 140),
          h: 30 + Math.round(random() * 80),
          ...(groups && random() < 0.5 ? { in: `g${Math.floor(random() * groups)}` } : {}),
        };
      const nodes = drawing(boxes);
      const done = after(nodes, tidy(nodes));
      expect(overlaps(done), `run ${run}`).toEqual([]);
      expect(tidy(done), `run ${run}, twice`).toEqual({});
    }
  });
});
