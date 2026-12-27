import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";

const DOC = `block-beta
  columns 3
  web["Web app"] api["API &lt;b&gt;"]:2
  block:data["Data"]:3
    db[("Postgres")] cache["Redis"]
  end
  web --> api
  api -- "reads" --> db
  style web fill:#ff8800
`;

describe("a block diagram, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("block")).toBe(true);
  });

  it("draws every block in its shape, the group as a frame, every link", async () => {
    const { svg } = await render(DOC);
    for (const id of ["web", "api", "data", "db", "cache"]) {
      expect(svg).toContain(`data-id="${id}"`);
    }
    expect(svg.match(/<path class="e"/g)).toHaveLength(2);
    expect(svg).not.toContain("foreignObject");
    expect(svg).not.toContain("graph:positions");
  });

  it("writes labels as real text, escaped, a link's label too", async () => {
    const { svg } = await render(DOC);
    for (const word of ["Web app", "Postgres", "Redis", "Data", "reads"]) {
      expect(svg).toMatch(new RegExp(`>${word}<`));
    }
    expect(svg).toContain("API &lt;b&gt;");
  });

  it("paints a block the colour its style line gives it", async () => {
    const { svg } = await render(DOC);
    expect(svg).toMatch(/data-id="web"[^]*?fill:#ff8800/);
  });

  it("places the group's blocks inside it, and the spanning block across two columns", async () => {
    const { svg } = await render(DOC);
    const at = (id: string) =>
      new RegExp(`data-id="${id}" transform="translate\\(([\\d.-]+),([\\d.-]+)\\)`).exec(svg)!;
    const [, wx] = at("web");
    const [, ax] = at("api");
    const [, dx, dy] = at("data");
    const [, bx, by] = at("db");
    expect(Number(ax)).toBeGreaterThan(Number(wx));
    expect(Number(bx)).toBeGreaterThan(Number(dx));
    expect(Number(by)).toBeGreaterThan(Number(dy));
  });
});
