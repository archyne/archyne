import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { cfDomainAt, cfPaths } from "./cynefin";

const DOC = `cynefin-beta
  title Work
  complex
    "New market"
  clear
    "Payroll"
  complex --> clear : "Settled"
`;

describe("a Cynefin framework, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("cynefin")).toBe(true);
  });

  it("draws the domains, what is done in each, the items and the transitions", async () => {
    const { svg } = await render(DOC);
    for (const s of [
      "Work",
      "Complex",
      "Clear",
      "Confusion",
      "Best Practices",
      "New market",
      "Payroll",
      "Settled",
    ]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg).toContain("stroke-width:4");
  });
});

describe("the geometry", () => {
  it("knows which domain a place is in, Confusion first", () => {
    expect(cfDomainAt(800, 600, 400, 300)).toBe("confusion");
    expect(cfDomainAt(800, 600, 100, 100)).toBe("complex");
    expect(cfDomainAt(800, 600, 700, 100)).toBe("complicated");
    expect(cfDomainAt(800, 600, 100, 500)).toBe("chaotic");
    expect(cfDomainAt(800, 600, 700, 500)).toBe("clear");
  });

  it("waves the same way for the same seed", () => {
    expect(cfPaths(800, 600, 1).fold).toBe(cfPaths(800, 600, 1).fold);
    expect(cfPaths(800, 600, 1).fold).not.toBe(cfPaths(800, 600, 2).fold);
  });
});
