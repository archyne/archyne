import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addPoint,
  axis,
  formatCoord,
  points,
  quadrantLabel,
  readQuadrant,
  removeLine,
  title,
  withAxis,
  withPoint,
  withQuadrantLabel,
  withTitle,
  writeQuadrant,
} from "./quadrant";

const CHART = `quadrantChart
  title Reach and engagement
  x-axis Low Reach --> High Reach
  y-axis Low Engagement --> High Engagement
  quadrant-1 We should expand
  quadrant-2 Need to promote
  %% the campaigns
  Campaign A: [0.3, 0.6]
  "Campaign (B)":::hot: [0.45, 0.23] radius: 10, color: #ff3300
  Campaign C: [0.57, 0.69]
  classDef hot color: #ff3300
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();

describe("reading and writing", () => {
  it("finds the points, quoted or not, with their class and styling", () => {
    const found = points(readQuadrant(CHART)).map(({ point }) => [
      point.name,
      point.x,
      point.y,
    ]);
    expect(found).toEqual([
      ["Campaign A", "0.3", "0.6"],
      ["Campaign (B)", "0.45", "0.23"],
      ["Campaign C", "0.57", "0.69"],
    ]);
    expect(points(readQuadrant(CHART))[1].point.cls).toBe(":::hot");
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeQuadrant(readQuadrant(CHART))).toBe(CHART);
  });

  it("moves a point by rewriting its line alone, its class and styling kept", async () => {
    const lines = readQuadrant(CHART);
    const b = points(lines)[1].index;
    const out = writeQuadrant(withPoint(lines, b, { x: "0.8", y: "0.123" }));
    expect(out).toBe(
      CHART.replace('"Campaign (B)":::hot: [0.45, 0.23]', '"Campaign (B)":::hot: [0.8, 0.12]'),
    );
    await parses(out);
  });
});

describe("coordinates", () => {
  it("are written as Mermaid's lexer takes them", () => {
    expect(formatCoord(1)).toBe("1");
    expect(formatCoord(0)).toBe("0");
    expect(formatCoord(1.7)).toBe("1");
    expect(formatCoord(-0.2)).toBe("0");
    expect(formatCoord(0.256)).toBe("0.26");
    expect(formatCoord(0.5)).toBe("0.5");
  });

  it("at the corners still parse", async () => {
    const lines = readQuadrant(CHART);
    await parses(writeQuadrant(withPoint(lines, points(lines)[0].index, { x: "1", y: "0" })));
  });
});

describe("the list", () => {
  it("adds after the last point, and removes", async () => {
    let lines = addPoint(readQuadrant(CHART), "Brand (new): v2", 0.1, 0.9);
    const out = writeQuadrant(lines);
    expect(out).toContain(
      `  Campaign C: [0.57, 0.69]\n  "Brand (new): v2": [0.1, 0.9]\n  classDef`,
    );
    await parses(out);
    lines = removeLine(lines, points(lines)[0].index);
    expect(points(lines).map((p) => p.point.name)).toEqual([
      "Campaign (B)",
      "Campaign C",
      "Brand (new): v2",
    ]);
  });
});

describe("labels", () => {
  it("reads the title, the axes and the quadrants", () => {
    const lines = readQuadrant(CHART);
    expect(title(lines)).toBe("Reach and engagement");
    expect(axis(lines, "x")).toEqual({ from: "Low Reach", to: "High Reach" });
    expect(quadrantLabel(lines, 2)).toBe("Need to promote");
    expect(quadrantLabel(lines, 3)).toBe("");
  });

  it("changes them in place, quoting what needs it", async () => {
    let lines = withAxis(readQuadrant(CHART), "y", "Low (cold)", "High: hot");
    lines = withQuadrantLabel(lines, 1, "Expand: now");
    const out = writeQuadrant(lines);
    expect(out).toContain('  y-axis "Low (cold)" --> "High: hot"\n');
    expect(out).toContain('  quadrant-1 "Expand: now"\n');
    expect(axis(readQuadrant(out), "y")).toEqual({ from: "Low (cold)", to: "High: hot" });
    await parses(out);
  });

  it("adds a missing one in Mermaid's order, and removes an emptied one", async () => {
    let lines = withQuadrantLabel(readQuadrant(CHART), 3, "Re-evaluate");
    expect(writeQuadrant(lines)).toContain(
      "  quadrant-2 Need to promote\n  quadrant-3 Re-evaluate\n",
    );
    lines = withTitle(lines, "");
    expect(writeQuadrant(lines)).not.toContain("title");
    const bare = writeQuadrant(
      withTitle(readQuadrant("quadrantChart\n  A: [0.1, 0.2]\n"), "Hi"),
    );
    expect(bare).toBe("quadrantChart\n  title Hi\n  A: [0.1, 0.2]\n");
    await parses(writeQuadrant(lines));
  });

  it("leaves the far end of an axis out when it is empty", () => {
    const out = writeQuadrant(withAxis(readQuadrant(CHART), "x", "Cost", ""));
    expect(out).toContain("  x-axis Cost\n");
    expect(axis(readQuadrant(out), "x")).toEqual({ from: "Cost", to: "" });
  });
});
