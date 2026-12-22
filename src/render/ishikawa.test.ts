import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `ishikawa-beta
  Late <deliveries>
    People
      Untrained drivers
    Process
      No route planning
    Equipment
      Old vans
`;

describe("a fishbone, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("ishikawa")).toBe(true);
  });

  it("draws the spine with its arrowhead, a bone per category, a tick per cause", async () => {
    const { svg } = await render(DOC);
    expect(svg.match(/<line /g)).toHaveLength(1 + 3 + 3);
    expect(svg).toMatch(/<path d="M0,0 l-12,-6 v12 Z"/);
  });

  it("boxes the effect and the categories, writes the causes, all escaped", async () => {
    const { svg } = await render(DOC);
    expect(svg.match(/<rect class="sf"/g)).toHaveLength(4);
    for (const word of ["People", "Process", "Equipment", "Untrained drivers", "Old vans"]) {
      expect(svg).toMatch(new RegExp(`>${word}</text>`));
    }
    expect(svg).toContain("Late &lt;deliveries&gt;");
    expect(svg).not.toContain("foreignObject");
  });
});
