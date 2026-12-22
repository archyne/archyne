import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { qdColours } from "./quadrant";

const DOC = `quadrantChart
  title Ideas
  x-axis Low --> High
  y-axis Small --> Big
  quadrant-1 Plan
  quadrant-2 Do
  Dark mode: [0.25, 0.7]
  Rewrite: [0.9, 0.3]
`;

describe("a quadrant chart, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("quadrant")).toBe(true);
  });

  it("draws the quadrants, their labels, the axes, the title and the points", async () => {
    const { svg } = await render(DOC, { theme: "light" });
    for (const s of [
      "Ideas",
      "Low",
      "High",
      "Small",
      "Big",
      "Plan",
      "Do",
      "Dark mode",
      "Rewrite",
    ]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    const c = qdColours("light");
    expect(svg).toContain(`fill:${c.fills[0]}`);
    expect(svg.match(/<g data-id="qd\d+"><circle /g)).toHaveLength(2);
    expect(svg).toContain("rotate(-90");
  });
});
