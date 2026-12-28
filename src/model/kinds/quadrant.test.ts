import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, dropped, parse, placed, serialize } from "./quadrant";
import type { AnyNode, QdChartData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `quadrantChart
  title Which ideas first
  x-axis Low effort --> High effort
  y-axis Low impact --> High impact
  quadrant-1 Plan carefully
  %% the ideas
  Dark mode: [0.25, 0.7]
  "Offline: sync": [0.8, 0.85]
  Rewrite:::hot: [0.9, 0.3] radius: 10
  classDef hot color: #ff0000
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const point = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;
const chartOf = (nodes: AnyNode[]) =>
  (nodes.find((n) => n.type === "qdchart")!.data as QdChartData).chart;

describe("reading", () => {
  it("places the points where Mermaid does, each on its line", async () => {
    const { nodes } = await read(DOC);
    const chart = chartOf(nodes);
    expect(chart.quadrants).toHaveLength(4);
    expect(chart.title?.text).toBe("Which ideas first");
    const dark = point(nodes, "Dark mode");
    expect(dark.id).toBe("qd6");
    const p = chart.plot;
    expect(dark.position.x + 5).toBeCloseTo(p.x + 0.25 * p.w, 0);
    expect(dark.position.y + 5).toBeCloseTo(p.y + 0.3 * p.h, 0);
    const hot = point(nodes, "Rewrite");
    expect(hot.data).toMatchObject({ radius: 10, fill: "#ff0000" });
    expect(point(nodes, "Offline: sync").id).toBe("qd7");
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames and deletes points in their lines", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.data.label === "Dark mode"
        ? ({ ...n, data: { ...n.data, label: "Dark [theme]" } } as AnyNode)
        : n,
    );
    expect(serialize(renamed)).toContain('  "Dark [theme]": [0.25, 0.7]\n');
    const gone = point(nodes, "Dark mode").id;
    const left = nodes.filter((n) => n.id !== gone);
    expect(serialize(left)).not.toContain("Dark mode");
    expect(canonicalIds(left).get("qd8")).toBe("qd7");
    await expect(mermaid.parse(serialize(renamed))).resolves.toBeTruthy();
  });
});

describe("edits", () => {
  it("moves a dropped point to where it was let go", async () => {
    const { nodes } = await read(DOC);
    const p = chartOf(nodes).plot;
    const dark = point(nodes, "Dark mode");
    const edit = dropped(DOC, dark, { x: p.x + 0.6 * p.w - 5, y: p.y + 0.9 * p.h - 5 }, nodes)!;
    expect(edit.code).toContain("  Dark mode: [0.6, 0.1]\n");
    // Off the chart: held at its edge.
    expect(placed(DOC, 6, 1.4, -0.2)!.code).toContain("  Dark mode: [1, 0]\n");
    await expect(mermaid.parse(edit.code)).resolves.toBeTruthy();
  });

  it("adds a point beside the one picked, or in the middle", async () => {
    const { nodes } = await read(DOC);
    const beside = add(DOC, point(nodes, "Dark mode"), "next")!;
    expect(beside.code).toContain("radius: 10\n  New point: [0.3, 0.65]\n");
    expect(beside.select).toBe("qd9");
    expect(add(beside.code, null, "point")!.code).toContain("  New point 2: [0.5, 0.5]\n");
    await expect(mermaid.parse(beside.code)).resolves.toBeTruthy();
  });
});
