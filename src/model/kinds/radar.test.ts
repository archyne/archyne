import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { add, canonicalIds, dropped, move, parse, serialize, withValue } from "./radar";
import type { AnyNode, RdPictureData, RdPointData } from "../types";
import { RD_C, RD_DOT, RD_R } from "../../render/radar";
import { readMermaid } from "../fromMermaid";

const DOC = `radar-beta
  title Grades
  %% the term
  axis m["Math"], s["Science"], e["English"]
  curve a["Alice"]{85, 90, 80}
  curve b["Bob"]{ m: 70, s: 75, e: 85 }
  max 100
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const at = (nodes: AnyNode[], id: string) => nodes.find((n) => n.id === id)!;

describe("reading", () => {
  it("makes each curve a node, each of its values a point on its axis", async () => {
    const { nodes } = await read(DOC);
    expect(nodes.filter((n) => n.type === "rdcurve").map((n) => n.id)).toEqual([
      "rdc0",
      "rdc1",
    ]);
    expect(nodes.filter((n) => n.type === "rdpoint")).toHaveLength(6);
    const math = at(nodes, "rd0-0");
    // 85 of 100, straight up from the centre.
    expect(math.position.x + RD_DOT).toBeCloseTo(RD_C);
    expect(math.position.y + RD_DOT).toBeCloseTo(RD_C - 0.85 * RD_R);
    expect(math.data).toMatchObject({ label: "Math", curveLabel: "Alice", value: 85 });
    const pic = nodes[0].data as RdPictureData;
    expect(pic).toMatchObject({
      title: "Grades",
      axes: ["Math", "Science", "English"],
      max: 100,
    });
    expect(pic.legend).toEqual(["Alice", "Bob"]);
    expect((at(nodes, "rdc1").data as { path: string }).path).toMatch(/^M[\d.]+,[\d.]+ C/);
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames an axis and a curve; deletes an axis everywhere, or a curve", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.id === "rd1-2"
        ? ({ ...n, data: { ...n.data, label: "Writing" } } as AnyNode)
        : n.id === "rdc0"
          ? ({ ...n, data: { ...n.data, label: "Alicia" } } as AnyNode)
          : n,
    );
    const out = serialize(renamed);
    expect(out).toContain('axis m["Math"], s["Science"], e["Writing"]\n');
    expect(out).toContain('curve a["Alicia"]{85, 90, 80}\n');
    const noScience = nodes.filter((n) => n.id !== "rd0-1");
    const cut = serialize(noScience);
    expect(cut).toContain('axis m["Math"], e["English"]\n');
    expect(cut).toContain('curve a["Alice"]{85, 80}\n');
    expect(cut).toContain('curve b["Bob"]{ m: 70, e: 85 }\n');
    expect(canonicalIds(noScience).get("rd1-2")).toBe("rd1-1");
    const noAlice = nodes.filter((n) => n.id !== "rdc0");
    expect(serialize(noAlice)).not.toContain("Alice");
    expect(canonicalIds(noAlice).get("rd1-0")).toBe("rd0-0");
  });
});

describe("edits", () => {
  it("adds an axis after, a curve; moves an axis; changes a value", async () => {
    const { nodes } = await read(DOC);
    const after = add(DOC, at(nodes, "rd1-0"), "next")!;
    expect(after.code).toContain(
      'axis m["Math"], new_axis["New axis"], s["Science"], e["English"]',
    );
    expect(after.code).toContain('curve a["Alice"]{85, 0, 90, 80}');
    expect(after.select).toBe("rd1-1");
    const curve = add(DOC, null, "curve")!;
    expect(curve.code).toContain('curve new_curve["New curve"]{0, 0, 0}');
    expect(curve.select).toBe("rdc2");
    const moved = move(DOC, at(nodes, "rd0-2"), -1)!;
    expect(moved.code).toContain('axis m["Math"], e["English"], s["Science"]');
    expect(moved.code).toContain("{85, 80, 90}");
    expect(moved.select).toBe("rd0-1");
    expect(withValue(DOC, 1, 0, "72")!.code).toContain("m: 72");
    expect(withValue(DOC, 1, 0, "-3")).toBeNull();
    for (const e of [after, curve, moved])
      await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });

  it("takes a value from where a point was dropped along its axis", async () => {
    const { nodes } = await read(DOC);
    const math = at(nodes, "rd0-0");
    // Halfway out, a little off the axis: 50.
    const half = { x: RD_C + 9 - RD_DOT, y: RD_C - RD_R / 2 - RD_DOT };
    expect(dropped(DOC, math, half, nodes)!.code).toContain('curve a["Alice"]{50, 90, 80}');
    // Past the end: held at max.
    const far = { x: RD_C - RD_DOT, y: RD_C - 2 * RD_R - RD_DOT };
    expect(dropped(DOC, math, far, nodes)!.code).toContain("{100, 90, 80}");
    expect(dropped(DOC, math, math.position, nodes)).toBeNull();
    expect((math.data as RdPointData).axis).toBe(0);
  });
});
