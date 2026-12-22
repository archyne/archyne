import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `venn-beta
  title Skills
  set Design: 20
  set Code: 30
  union Design,Code ["Front-end"]: 8
`;

describe("a Venn diagram, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("venn")).toBe(true);
  });

  it("draws a circle per set, every name and the overlap's label, the title", async () => {
    const { svg } = await render(DOC);
    for (const s of ["Skills", "Design", "Code", "Front-end"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg.match(/<g data-id="vn\d+"><circle /g)).toHaveLength(2);
    expect(svg).toContain("fill-opacity:0.1");
  });
});
