import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addRow,
  addSeries,
  axis,
  isHorizontal,
  moveRow,
  parseTable,
  plainNumber,
  readXy,
  removeRow,
  removeSeries,
  replaceTable,
  rowCount,
  series,
  title,
  withAxis,
  withCategory,
  withCell,
  withHorizontal,
  withSeries,
  withTitle,
  writeXy,
} from "./xychart";

const CHART = `xychart-beta
  title "Sales Revenue"
  x-axis "Month" [jan, feb, "Mar (q1)"]
  y-axis "Revenue" 0 --> 100
  %% two series
  bar "2025" [10, 20, 30]
  line [5, 25.5, -3]
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();

describe("reading and writing", () => {
  it("reads the title, axes and series", () => {
    const lines = readXy(CHART);
    expect(title(lines)).toBe("Sales Revenue");
    expect(axis(lines, "x")).toEqual({
      title: "Month",
      categories: ["jan", "feb", "Mar (q1)"],
      min: "",
      max: "",
    });
    expect(axis(lines, "y")).toEqual({
      title: "Revenue",
      categories: null,
      min: "0",
      max: "100",
    });
    expect(series(lines).map((s) => [s.series.type, s.series.name, s.series.values])).toEqual([
      ["bar", "2025", ["10", "20", "30"]],
      ["line", "", ["5", "25.5", "-3"]],
    ]);
    expect(rowCount(lines)).toBe(3);
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeXy(readXy(CHART))).toBe(CHART);
  });

  it("rewrites only the series a cell belongs to", async () => {
    const lines = readXy(CHART);
    const out = writeXy(withCell(lines, series(lines)[0].index, 1, "22,5"));
    expect(out).toBe(CHART.replace('bar "2025" [10, 20, 30]', 'bar "2025" [10, 22.5, 30]'));
    await parses(out);
  });

  it("reads a range x axis, and an axis with only a title", () => {
    const lines = readXy(
      `xychart-beta\n  x-axis "Day" 1 --> 30\n  y-axis "Only"\n  bar [1, 2]\n`,
    );
    expect(axis(lines, "x")).toEqual({ title: "Day", categories: null, min: "1", max: "30" });
    expect(axis(lines, "y")).toEqual({ title: "Only", categories: null, min: "", max: "" });
    expect(rowCount(lines)).toBe(2);
  });
});

describe("numbers and text", () => {
  it("writes numbers as Mermaid's lexer takes them", () => {
    expect(plainNumber("1e3")).toBe("1000");
    expect(plainNumber("-2,5")).toBe("-2.5");
    expect(plainNumber("abc")).toBe("0");
    expect(plainNumber("07")).toBe("07");
  });

  it("quotes what needs it, quotes inside made curly", async () => {
    let lines = withCategory(readXy(CHART), 0, 'Jan "early"');
    lines = withSeries(lines, series(lines)[1].index, { name: 'Cost "net"' });
    lines = withTitle(lines, "Sales: 2025");
    const out = writeXy(lines);
    expect(out).toContain('x-axis "Month" ["Jan ”early”", feb, "Mar (q1)"]');
    expect(out).toContain('line "Cost ”net”" [5, 25.5, -3]');
    expect(out).toContain('title "Sales: 2025"');
    await parses(out);
  });
});

describe("the table", () => {
  it("adds, moves and removes a row across the categories and every series", async () => {
    let lines = addRow(readXy(CHART), 0, "Q");
    expect(axis(lines, "x").categories).toEqual(["jan", "Q", "feb", "Mar (q1)"]);
    expect(series(lines).map((s) => s.series.values)).toEqual([
      ["10", "0", "20", "30"],
      ["5", "0", "25.5", "-3"],
    ]);
    await parses(writeXy(lines));
    lines = moveRow(lines, 1, 1);
    expect(axis(lines, "x").categories).toEqual(["jan", "feb", "Q", "Mar (q1)"]);
    expect(series(lines)[0].series.values).toEqual(["10", "20", "0", "30"]);
    lines = removeRow(lines, 2);
    expect(writeXy(lines)).toBe(CHART);
  });

  it("adds a series with a value per row, and removes one", async () => {
    let lines = addSeries(readXy(CHART), "line", "Target");
    expect(writeXy(lines)).toContain('  line "Target" [0, 0, 0]\n');
    await parses(writeXy(lines));
    lines = removeSeries(lines, series(lines)[0].index);
    expect(series(lines).map((s) => s.series.name)).toEqual(["", "Target"]);
  });

  it("turns horizontal and back, and sets the y range", async () => {
    let lines = withHorizontal(readXy(CHART), true);
    expect(isHorizontal(lines)).toBe(true);
    expect(writeXy(lines).startsWith("xychart-beta horizontal\n")).toBe(true);
    lines = withAxis(lines, "y", { min: "", max: "" });
    expect(writeXy(lines)).toContain('  y-axis "Revenue"\n');
    await parses(writeXy(lines));
    lines = withAxis(withHorizontal(lines, false), "y", { title: "", min: "0", max: "50" });
    expect(writeXy(lines)).toContain("  y-axis 0 --> 50\n");
    await parses(writeXy(lines));
  });

  it("adds a missing title and y axis in order after the header", () => {
    const bare = readXy(`xychart-beta\n  x-axis [a, b]\n  bar [1, 2]\n`);
    const out = writeXy(withAxis(withTitle(bare, "T"), "y", { title: "Units" }));
    expect(out).toBe(
      `xychart-beta\n  title T\n  x-axis [a, b]\n  y-axis "Units"\n  bar [1, 2]\n`,
    );
  });
});

describe("a pasted table", () => {
  it("reads a heading row as series names, the first column as categories", () => {
    expect(parseTable("Month\tRevenue\tCost\nJan\t10\t4\nFeb\t12,5\t5\n")).toEqual({
      categories: ["Jan", "Feb"],
      names: ["Revenue", "Cost"],
      columns: [
        ["10", "12.5"],
        ["4", "5"],
      ],
    });
    expect(parseTable("a,1\nb,2")).toEqual({
      categories: ["a", "b"],
      names: [""],
      columns: [["1", "2"]],
    });
    expect(parseTable("just text")).toBeNull();
  });

  it("replaces categories and series, keeping each series' kind", async () => {
    const table = parseTable("Q\tA\tB\tC\nq1\t1\t2\t3\nq2\t4\t5\t6\n")!;
    const out = writeXy(replaceTable(readXy(CHART), table));
    expect(out).toBe(`xychart-beta
  title "Sales Revenue"
  x-axis "Month" [q1, q2]
  y-axis "Revenue" 0 --> 100
  %% two series
  bar "A" [1, 4]
  line "B" [2, 5]
  line "C" [3, 6]
`);
    await parses(out);
  });
});
