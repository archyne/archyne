import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `radar-beta
  title Grades
  axis m["Math"], s["Science"], e["English"]
  curve a["Alice"]{85, 90, 80}
  curve b["Bob"]{70, 75, 85}
  max 100
  graticule polygon
`;

describe("a radar chart, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("radar")).toBe(true);
  });

  it("draws the rings, the axes' labels, a shape per curve, the title and legend", async () => {
    const { svg } = await render(DOC);
    for (const s of ["Grades", "Math", "Science", "English", "Alice", "Bob"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg.match(/<g data-id="rdc\d+"[^>]*><path /g)).toHaveLength(2);
    expect(svg.match(/<polygon /g)).toHaveLength(5);
  });
});
