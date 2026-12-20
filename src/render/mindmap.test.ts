import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { branchColours, linkPath, shapePath } from "./mindmap";
import { canRender } from "./renderSvg";

const MAP = `mindmap
  root((Launch))
    Marketing
      [Social]
      ("\`Press **kit**\`")
    Engineering
      ::icon(fa fa-cog)
      Backend
    ))Risks((
`;

describe("a mindmap, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("mindmap")).toBe(true);
  });

  it("has every idea, marked with its id, its words as real text", async () => {
    const { svg } = await render(MAP);
    for (const id of ["mm", "mm.0", "mm.0.0", "mm.0.1", "mm.1", "mm.1.0", "mm.2"]) {
      expect(svg).toContain(`<g data-id="${id}"`);
    }
    expect(svg).not.toContain("foreignObject");
    for (const word of ["Launch", "Marketing", "Social", "Backend", "Risks"]) {
      expect(svg).toMatch(new RegExp(`<text[^>]*>[\\s\\S]*${word}`));
    }
  });

  it("draws one link per parent and child, in the child's branch colour", async () => {
    const { svg } = await render(MAP, { theme: "dark" });
    // The ids are `parent->child`, escaped in the attribute as every value is.
    const links = svg.match(/<path class="e" data-id="[^"]+-&gt;[^"]+"/g) ?? [];
    expect(links).toHaveLength(6);
    expect(svg).toContain(`stroke:${branchColours(0, "dark").line}`);
    expect(svg).toContain(`stroke:${branchColours(1, "dark").line}`);
  });

  it("writes its colours inline, so the document's own stylesheet cannot override them", async () => {
    const { svg } = await render(MAP, { theme: "light" });
    expect(svg).toMatch(/class="mmo"[^>]*style="fill:#[0-9a-f]{6};stroke:#[0-9a-f]{6}/);
    expect(svg).toContain(branchColours(-1, "light").line);
    expect(svg).not.toContain(branchColours(-1, "dark").line);
  });

  it("draws bold as bold, and leaves a bare idea unfilled", async () => {
    const { svg } = await render(MAP);
    expect(svg).toContain('<tspan font-weight="700">kit</tspan>');
    expect(svg).toMatch(/<g data-id="mm\.0"[^>]*><path class="mmo" d="[^"]*" style="fill:none/);
  });
});

describe("the shared geometry", () => {
  it("leaves a bare parent from its underline, and a boxed one from its middle", () => {
    const a = { x: 0, y: 0, w: 100, h: 30 };
    const b = { x: 200, y: 50, w: 80, h: 30 };
    expect(linkPath(a, b, "default", "rect")).toMatch(/^M 100,29 /);
    expect(linkPath(a, b, "rect", "rect")).toMatch(/^M 100,15 /);
    // A child on the left is reached from its right side.
    expect(linkPath(b, a, "rect", "rect")).toMatch(/ 100,15$/);
  });

  it("closes a circle (two arcs; one arc back to its start draws nothing)", () => {
    expect(shapePath("circle", 60, 60).match(/ A /g)).toHaveLength(2);
  });
});
