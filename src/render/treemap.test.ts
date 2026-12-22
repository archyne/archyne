import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { tmValue } from "./treemap";

const DOC = `treemap-beta
title Budget
"Home"
    "Rent": 1200
    "Bills": 80
"Food"
    "Groceries": 400
`;

describe("a treemap, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("treemap")).toBe(true);
  });

  it("draws the title, each section with its total, each leaf with its value", async () => {
    const { svg } = await render(DOC);
    for (const s of ["Budget", "Home", "Food", "Rent", "Groceries", "1,280", "1,200", "400"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg).toContain("fill-opacity:0.6");
    expect(svg).toContain("fill-opacity:0.3");
  });

  it("writes values grouped in thousands, as Mermaid's default format does", () => {
    expect(tmValue(1234567.5)).toBe("1,234,567.5");
  });
});
