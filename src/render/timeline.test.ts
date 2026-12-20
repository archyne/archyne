import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { periodParts, sectionColours, TL } from "./timeline";

const DOC = `timeline
  title Roadmap
  2023 : Idea
  section Discovery
    Q1 : Interviews : Survey
`;

describe("a timeline, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("timeline")).toBe(true);
  });

  it("has its title, section, periods and events as real text, each marked with its id", async () => {
    const { svg } = await render(DOC);
    for (const id of ["title", "s0", "p0", "p1"]) expect(svg).toContain(`<g data-id="${id}"`);
    for (const word of ["Roadmap", "Discovery", "2023", "Q1", "Interviews", "Survey"]) {
      expect(svg).toMatch(new RegExp(`<text[^>]*>[\\s\\S]*${word}`));
    }
    expect(svg).not.toContain("foreignObject");
  });

  it("colours a period by its section, inline", async () => {
    const { svg } = await render(DOC, { theme: "dark" });
    expect(svg).toContain(`stroke:${sectionColours(0, "dark").line}`);
    expect(svg).toContain(`stroke:${sectionColours(-1, "dark").line}`);
  });
});

describe("a period's parts", () => {
  it("left to right: the axis reaches half a gap past each side, so periods join", () => {
    const parts = periodParts(140, 2, "LR", 0);
    expect(parts.axis[0]).toBe(-TL.colGap / 2);
    expect(parts.axis[2]).toBe(140 + TL.colGap / 2);
    expect(parts.events).toHaveLength(2);
    expect(parts.events[1].y).toBeGreaterThan(parts.events[0].y + parts.events[0].h);
  });

  it("top to bottom: the name on the left, the events right of the axis", () => {
    const parts = periodParts(400, 1, "TD", 120);
    expect(parts.header.w).toBe(120);
    expect(parts.events[0].x).toBe(120 + TL.axisGap);
    expect(parts.axis[0]).toBe(parts.axis[2]);
  });
});
