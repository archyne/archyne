import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addAxis,
  addCurve,
  axes,
  curves,
  option,
  parseTable,
  plainValue,
  readRadar,
  removeAxis,
  removeCurve,
  replaceTable,
  scale,
  withAxisLabel,
  withCurve,
  withOption,
  withValue,
  writeRadar,
} from "./radar";

const RADAR = `radar-beta
  title Grades
  axis m["Math"], s["Science"]
  axis e["English"]
  %% the class
  curve a["Alice"]{85, 90, 80}
  curve b["Bob"]{ m: 70, s: 75, e: 85 }, c{60, 65, 70}
  max 100
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();

describe("reading and writing", () => {
  it("reads axes across lines and curves in either form", () => {
    const lines = readRadar(RADAR);
    expect(axes(lines)).toEqual([
      { id: "m", label: "Math" },
      { id: "s", label: "Science" },
      { id: "e", label: "English" },
    ]);
    expect(curves(lines).map((c) => [c.id, c.label, c.values, c.keyed])).toEqual([
      ["a", "Alice", ["85", "90", "80"], false],
      ["b", "Bob", ["70", "75", "85"], true],
      ["c", undefined, ["60", "65", "70"], false],
    ]);
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeRadar(readRadar(RADAR))).toBe(RADAR);
  });

  it("rewrites only the line a value is on, keyed curves staying keyed", async () => {
    const out = writeRadar(withValue(readRadar(RADAR), 1, 2, "88,5"));
    expect(out).toBe(RADAR.replace("e: 85 }", "e: 88.5 }"));
    await parses(out);
  });
});

describe("values and labels", () => {
  it("are written as Mermaid's lexer takes them", async () => {
    expect(plainValue("-3")).toBe("0");
    expect(plainValue("1e2")).toBe("100");
    const lines = withAxisLabel(
      withCurve(readRadar(RADAR), 0, { label: 'Alice "A"' }),
      2,
      "Eng (lit)",
    );
    const out = writeRadar(lines);
    expect(out).toContain('axis e["Eng (lit)"]');
    expect(out).toContain('curve a["Alice ”A”"]{85, 90, 80}');
    await parses(out);
  });
});

describe("axes and curves", () => {
  it("adds an axis after the last, with a 0 in every curve", async () => {
    const lines = addAxis(readRadar(RADAR), "Art & design");
    expect(axes(lines).at(-1)).toEqual({ id: "art_design", label: "Art & design" });
    const out = writeRadar(lines);
    expect(out).toContain('  axis e["English"], art_design["Art & design"]\n');
    expect(out).toContain('curve a["Alice"]{85, 90, 80, 0}\n');
    expect(out).toContain("e: 85, art_design: 0 }, c{60, 65, 70, 0}\n");
    await parses(out);
  });

  it("removes an axis and its value from every curve", async () => {
    const out = writeRadar(removeAxis(readRadar(RADAR), 0));
    expect(out).toContain('  axis s["Science"]\n  axis e["English"]\n');
    expect(out).toContain('curve a["Alice"]{90, 80}');
    expect(out).toContain("{ s: 75, e: 85 }, c{65, 70}");
    await parses(out);
  });

  it("adds a curve on a line of its own, and removes one from a shared line", async () => {
    let lines = addCurve(readRadar(RADAR), "Carol");
    expect(writeRadar(lines)).toContain(
      'c{60, 65, 70}\n  curve carol["Carol"]{0, 0, 0}\n  max 100',
    );
    lines = removeCurve(lines, 1);
    expect(writeRadar(lines)).toContain("  curve c{60, 65, 70}\n");
    await parses(writeRadar(lines));
  });

  it("an id like the label, never one already used", () => {
    const lines = addCurve(addCurve(readRadar(RADAR), "A"), "A");
    expect(
      curves(lines)
        .slice(-2)
        .map((c) => c.id),
    ).toEqual(["a2", "a3"]);
  });
});

describe("options and scale", () => {
  it("reads, sets and removes options in place", async () => {
    let lines = withOption(readRadar(RADAR), "max", "120");
    expect(option(lines, "max")).toBe("120");
    lines = withOption(lines, "graticule", "polygon");
    expect(writeRadar(lines).endsWith("  max 120\n  graticule polygon\n")).toBe(true);
    lines = withOption(lines, "title", "");
    expect(writeRadar(lines)).not.toContain("title");
    await parses(writeRadar(lines));
  });

  it("draws on min and max, else on 0 and the largest value", () => {
    expect(scale(readRadar(RADAR))).toEqual({ min: 0, max: 100 });
    expect(scale(withOption(readRadar(RADAR), "max", ""))).toEqual({ min: 0, max: 90 });
  });
});

describe("a pasted table", () => {
  it("reads a quoted decimal comma in a CSV as a point", () => {
    expect(parseTable(["Skill,Ana", 'Speed,"2,5"'].join("\n"))!.columns).toEqual([["2.5"]]);
  });

  it("replaces the axes and curves, keeping title, comments and options", async () => {
    const table = parseTable("Skill\tAna\tBo\nSpeed\t3\t4\nPower\t5\t2,5\nCare\t4\t4\n")!;
    expect(table).toEqual({
      axes: ["Speed", "Power", "Care"],
      names: ["Ana", "Bo"],
      columns: [
        ["3", "5", "4"],
        ["4", "2.5", "4"],
      ],
    });
    const out = writeRadar(replaceTable(readRadar(RADAR), table));
    expect(out).toBe(`radar-beta
  title Grades
  axis speed["Speed"], power["Power"], care["Care"]
  curve ana["Ana"]{3, 5, 4}
  curve bo["Bo"]{4, 2.5, 4}
  %% the class
  max 100
`);
    await parses(out);
  });
});
