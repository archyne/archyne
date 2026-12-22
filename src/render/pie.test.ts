import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `pie showData
  title Time
  "Meetings" : 12
  "Building" : 36
`;

describe("a pie chart, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("pie")).toBe(true);
  });

  it("draws a wedge per slice with its share, the title and the legend", async () => {
    const { svg } = await render(DOC);
    for (const s of ["Time", "25%", "75%", "Meetings [12]", "Building [36]"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg.match(/<g data-id="pi\d+"[^>]*><path /g)).toHaveLength(2);
  });
});
