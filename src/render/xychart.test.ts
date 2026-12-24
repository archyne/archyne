import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `xychart-beta
  title "Sales"
  x-axis [Jan, Feb]
  bar "Revenue" [10, 20]
  line "Target" [12, 18]
`;

describe("an XY chart, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("xychart")).toBe(true);
  });

  it("draws the title, the axes' labels, the legend, a bar per value and the line", async () => {
    const { svg } = await render(DOC);
    for (const s of ["Sales", "Jan", "Feb", "Revenue", "Target"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg.match(/<g data-id="xy\d+-\d+"[^>]*><rect /g)).toHaveLength(2);
    expect(svg).toMatch(/<path [^>]*d="M[\d.]+,[\d.]+L/);
  });
});
