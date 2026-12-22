import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { WL, project, stagesOf, unproject } from "./wardley";

const DOC = `wardley-beta
  title Tea
  anchor Business [0.95, 0.63]
  component Kettle [0.43, 0.35] (build) inertia
  component Power [0.10, 0.70]
  Business -> Kettle
  Kettle -.-> Power
  evolve Kettle 0.62
  note "Kettles evolve" [0.30, 0.49]
`;

describe("a Wardley map, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("wardley")).toBe(true);
  });

  it("draws the axes, the stages, components, anchors, links, evolve arrows and notes", async () => {
    const { svg } = await render(DOC);
    for (const s of [
      "Tea",
      "Genesis",
      "Commodity",
      "Evolution",
      "Visibility",
      "Business",
      "Kettle",
      "Power",
      "Kettles evolve",
    ]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg).toContain("stroke-dasharray:6 6");
    expect(svg).toContain("stroke-width:6");
    expect(svg).toMatch(/#dc3545|#ff6b7a/);
    expect(svg).not.toContain("foreignObject");
  });
});

describe("the frame", () => {
  const f = { w: WL.width, h: WL.height };

  it("projects evolution right and visibility up, and back", () => {
    const p = project(f, 25, 75);
    expect(p.x).toBeCloseTo(WL.pad + (f.w - 2 * WL.pad) / 4);
    expect(p.y).toBeCloseTo(WL.pad + (f.h - 2 * WL.pad) / 4);
    expect(unproject(f, p.x, p.y)).toEqual({ evolution: 0.25, visibility: 0.75 });
  });

  it("spaces stages evenly unless each says where it ends", () => {
    expect(stagesOf(f, ["a", "b"], []).map((s) => s.from)).toEqual([WL.pad, f.w / 2]);
    expect(stagesOf(f, ["a", "b"], [0.25, 1])[1].from).toBeCloseTo(
      WL.pad + 0.25 * (f.w - 2 * WL.pad),
    );
  });
});
