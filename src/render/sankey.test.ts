import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { bandPath, SK } from "./sankey";

const DOC = `sankey-beta
Solar,Grid,40
Wind,Grid,25
Grid,Homes,45
Grid,"Losses <script>",20
`;

describe("a sankey diagram, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("sankey")).toBe(true);
  });

  it("draws every flow as a band and every node as a bar, each marked with its id", async () => {
    const { svg } = await render(DOC);
    for (const id of ["f0", "f1", "f2", "f3"]) expect(svg).toContain(`<path data-id="${id}"`);
    for (const id of ["s0", "s1", "s2", "s3", "s4"])
      expect(svg).toContain(`<rect class="sk" data-id="${id}"`);
    expect(svg.match(/<linearGradient /g)).toHaveLength(4);
    expect(svg).not.toContain("foreignObject");
    expect(svg).not.toContain("graph:positions");
  });

  it("names each bar with what passes through it, as real text, escaped", async () => {
    const { svg } = await render(DOC);
    expect(svg).toMatch(/<text[^>]*>Grid <tspan opacity="0.7">65<\/tspan><\/text>/);
    expect(svg).toMatch(/<text[^>]*>Solar <tspan opacity="0.7">40<\/tspan><\/text>/);
    expect(svg).toContain("Losses &lt;script&gt;");
    expect(svg).not.toContain("<script>");
    // The last column's names go before their bars.
    expect(svg).toMatch(/<text[^>]*text-anchor="end"[^>]*>Homes /);
  });

  it("is wide enough for the names past the bars", async () => {
    const { svg } = await render(DOC);
    const width = Number(/width="(\d+)"/.exec(svg)![1]);
    // Three columns of bars, and the first column's names after them.
    expect(width).toBeGreaterThan(2 * (SK.nodeW + SK.columnGap) + SK.nodeW + 40);
  });

  it("marks a flow that loops, which Mermaid cannot draw, in its own colour", async () => {
    const { svg } = await render(`sankey-beta\nA,B,5\nB,A,2\n`);
    expect(svg.match(/<linearGradient /g)).toBeNull();
    expect(svg.match(/fill-opacity:0.8/g)).toHaveLength(2);
  });
});

describe("a band", () => {
  it("is one closed shape, its top bent halfway along and as deep as its value", () => {
    expect(bandPath(0, 10, 100, 50, 20)).toBe(
      "M0,10 C50,10 50,50 100,50 L100,70 C50,70 50,30 0,30 Z",
    );
  });
});
