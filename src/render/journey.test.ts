import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `journey
  title My working day
  section Go to work
    Make tea: 5: Me
  section Work
    Do work: 1: Me, Cat
`;

describe("a user journey, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("journey")).toBe(true);
  });

  it("draws the title, the legend, the sections, the tasks and their faces", async () => {
    const { svg } = await render(DOC);
    expect(svg).toContain(">My working day</text>");
    for (const s of ["Me", "Cat"]) expect(svg).toContain(`>${s}</text>`);
    for (const s of ["Go to work", "Work", "Make tea", "Do work"])
      expect(svg).toContain(`>${s}</tspan>`);
    expect(svg.match(/<g data-id="jy\d+"/g)).toHaveLength(4);
    // A smile and a frown.
    expect(svg).toContain('d="M-7,2 A7,7 0 0 0 7,2"');
    expect(svg).toContain('d="M-7,9 A7,7 0 0 1 7,9"');
  });
});
