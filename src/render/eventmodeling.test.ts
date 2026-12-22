import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { EM_COLOURS, arrowHead, relationLine } from "./eventmodeling";

const DOC = `eventmodeling
  tf 01 ui Cart
  tf 02 cmd AddItem { "sku": "<A-1>" }
  tf 03 evt ItemAdded
  rf 04 rmo Shop.CartItems ->> 03
`;

describe("an event model, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("eventmodeling")).toBe(true);
  });

  it("draws a band per lane, labelled, and a frame in Mermaid's colours", async () => {
    const { svg } = await render(DOC);
    for (const label of ["UI/Automation", "Command/Read Model", "Events", "C/RM: Shop"]) {
      expect(svg).toContain(`>${label}</text>`);
    }
    for (const kind of ["ui", "cmd", "evt", "rmo"] as const) {
      expect(svg).toContain(`fill:${EM_COLOURS[kind].fill};stroke:${EM_COLOURS[kind].stroke}`);
    }
    // A reset frame is dashed; the namespace is the lane's, not the frame's.
    expect(svg).toContain("stroke-dasharray:6 4");
    expect(svg).toContain(">CartItems</text>");
    expect(svg).not.toContain(">Shop.CartItems</text>");
  });

  it("writes the data, escaped, and an arrow per relation", async () => {
    const { svg } = await render(DOC);
    expect(svg).toContain("&quot;sku&quot;: &quot;&lt;A-1&gt;&quot;");
    // 01 → 02 and 02 → 03 from the order, 03 → 04 written.
    expect(svg.match(/stroke-width:1\.25/g)).toHaveLength(3);
    expect(svg).not.toContain("foreignObject");
  });

  it("leaves a frame from the side facing the next", () => {
    const down = relationLine({ x: 0, y: 0, w: 90, h: 100 }, { x: 60, y: 200, w: 90, h: 100 });
    expect(down).toEqual({ x1: 60, y1: 100, x2: 90, y2: 200 });
    const up = relationLine({ x: 60, y: 200, w: 90, h: 100 }, { x: 0, y: 0, w: 90, h: 100 });
    expect(up).toEqual({ x1: 120, y1: 200, x2: 30, y2: 100 });
    expect(arrowHead(down)).toMatch(/^M90\.0,200\.0 L/);
  });
});
