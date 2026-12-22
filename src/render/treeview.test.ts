import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { treeView } from "./treeview";
import { approximateTextMetrics } from "../textMetrics";

const DOC = `treeView-beta
  src/
    main.ts ## entry
  package.json
`;

describe("a tree view, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("treeview")).toBe(true);
  });

  it("draws every name, the lines between and the descriptions", async () => {
    const { svg } = await render(DOC);
    for (const s of ["/", "src", "main.ts", "package.json", "entry"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg.match(/stroke-width:1"/g)!.length).toBeGreaterThanOrEqual(5);
  });
});

describe("the geometry", () => {
  it("indents by depth, a row each, a stem down to the last child", () => {
    const leaf = (id: string, depth: number) => ({
      id,
      name: id,
      depth,
      icon: false,
      highlight: false,
      children: [],
    });
    const { rows, picture } = treeView(
      {
        ...leaf("/", 0),
        children: [{ ...leaf("a", 1), children: [leaf("b", 2)] }, leaf("c", 1)],
      },
      approximateTextMetrics(),
    );
    expect(rows.map((r) => [r.id, r.x])).toEqual([
      ["/", 0],
      ["a", 15],
      ["b", 30],
      ["c", 15],
    ]);
    expect(rows[2].y).toBeGreaterThan(rows[1].y);
    // A line into every row but the root, a stem from each node with children.
    expect(picture.lines).toHaveLength(3 + 2);
  });
});
