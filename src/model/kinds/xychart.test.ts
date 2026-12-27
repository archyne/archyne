import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, dropped, move, parse, serialize, withValue } from "./xychart";
import type { AnyNode, XyPictureData, XyPointData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `xychart-beta
  title "Monthly sales"
  %% the year so far
  x-axis [Jan, Feb, Mar]
  y-axis "Revenue" 0 --> 60
  bar "Revenue" [20, 30, 40]
  line "Target" [25, 30, 35]
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const data = (n: AnyNode) => n.data as XyPointData;
const at = (nodes: AnyNode[], id: string) => nodes.find((n) => n.id === id)!;

describe("reading", () => {
  it("makes each bar and each point on a line a node, behind them the axes", async () => {
    const { nodes } = await read(DOC);
    const bars = nodes.filter((n) => n.type === "xybar");
    const points = nodes.filter((n) => n.type === "xypoint");
    expect(bars.map((n) => n.id)).toEqual(["xy5-0", "xy5-1", "xy5-2"]);
    expect(points.map((n) => n.id)).toEqual(["xy6-0", "xy6-1", "xy6-2"]);
    expect(data(at(nodes, "xy5-1"))).toMatchObject({
      label: "Feb",
      value: 30,
      series: "Revenue",
    });
    // Taller for more.
    expect(at(nodes, "xy5-2").height!).toBeGreaterThan(at(nodes, "xy5-0").height!);
    // The line behind its points, after the bars.
    expect(nodes.findIndex((n) => n.type === "xyline")).toBeGreaterThan(
      nodes.findIndex((n) => n.id === "xy5-2"),
    );
    const pic = nodes[0].data as XyPictureData;
    const texts = pic.back.texts.map((t) => t.text);
    for (const t of ["Monthly sales", "Jan", "Revenue", "Target", "60"])
      expect(texts).toContain(t);
    expect(pic.scale).not.toBeNull();
  });

  it("lays a horizontal chart's bars along x", async () => {
    const { nodes } = await read(DOC.replace("xychart-beta", "xychart-beta horizontal"));
    const [a, b] = ["xy5-0", "xy5-2"].map((id) => at(nodes, id));
    expect(b.width!).toBeGreaterThan(a.width!);
    expect(data(a).horizontal).toBe(true);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames a category; deleting a value deletes its row in every series", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.id === "xy6-0" ? ({ ...n, data: { ...n.data, label: "January" } } as AnyNode) : n,
    );
    expect(serialize(renamed)).toContain("x-axis [January, Feb, Mar]\n");
    const left = nodes.filter((n) => n.id !== "xy5-1");
    const out = serialize(left);
    expect(out).toContain("x-axis [Jan, Mar]\n");
    expect(out).toContain('bar "Revenue" [20, 40]\n');
    expect(out).toContain('line "Target" [25, 35]\n');
    expect(canonicalIds(left).get("xy6-2")).toBe("xy6-1");
  });
});

describe("edits", () => {
  it("adds a category after, moves one, changes a value", async () => {
    const { nodes } = await read(DOC);
    const after = add(DOC, at(nodes, "xy5-0"), "next")!;
    expect(after.code).toContain("x-axis [Jan, New, Feb, Mar]");
    expect(after.code).toContain('bar "Revenue" [20, 0, 30, 40]');
    expect(after.select).toBe("xy5-1");
    const moved = move(DOC, at(nodes, "xy6-2"), -1)!;
    expect(moved.code).toContain("x-axis [Jan, Mar, Feb]");
    expect(moved.select).toBe("xy6-1");
    expect(withValue(DOC, 5, 1, "33")!.code).toContain('bar "Revenue" [20, 33, 40]');
    expect(withValue(DOC, 5, 1, "x")).toBeNull();
    const line = add(DOC, null, "line")!;
    expect(line.code).toContain("  line [0, 0, 0]\n");
    expect(line.select).toBe("xy7-0");
    for (const e of [after, moved, line])
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });

  it("takes a value from where a bar or point was dropped along the value axis", async () => {
    const { nodes } = await read(DOC);
    const pic = nodes[0].data as XyPictureData;
    const s = pic.scale!;
    const pixel = (v: number) => s.p0 + ((v - s.v0) * (s.p1 - s.p0)) / (s.v1 - s.v0);
    const bar = at(nodes, "xy5-0");
    const edit = dropped(DOC, bar, { x: bar.position.x, y: pixel(50) - data(bar).pin }, nodes)!;
    expect(edit.code).toContain('bar "Revenue" [50, 30, 40]');
    const point = at(nodes, "xy6-1");
    const up = dropped(DOC, point, { x: 0, y: pixel(44.4) - data(point).pin }, nodes)!;
    expect(up.code).toContain('line "Target" [25, 44, 35]');
    // Held inside the range the y axis gives.
    const high = dropped(DOC, point, { x: 0, y: pixel(500) }, nodes)!;
    expect(high.code).toContain('line "Target" [25, 60, 35]');
    // Back where it was: nothing to write.
    expect(dropped(DOC, point, point.position, nodes)).toBeNull();
  });
});
