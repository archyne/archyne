import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addSlice,
  moveSlice,
  parseRows,
  readPie,
  removeLine,
  replaceSlices,
  showsData,
  slices,
  sortSlices,
  title,
  withShowData,
  withSlice,
  withTitle,
  writePie,
} from "./pie";

const PIE = `pie
  title Pets adopted
  %% counted in March
  "Dogs" : 386
  'Cats "indoor"' : 85.5
  "Rats" :15
`;

const labels = (code: string) => slices(readPie(code)).map((s) => s.slice.label);

describe("reading and writing", () => {
  it("finds the slices, in either quote, with their values as written", () => {
    const found = slices(readPie(PIE)).map((s) => [s.slice.label, s.slice.value]);
    expect(found).toEqual([
      ["Dogs", "386"],
      ['Cats "indoor"', "85.5"],
      ["Rats", "15"],
    ]);
  });

  it("writes back the same text when nothing changed", () => {
    expect(writePie(readPie(PIE))).toBe(PIE);
  });

  it("rewrites only the slice that changed", () => {
    const lines = readPie(PIE);
    const rats = slices(lines)[2].index;
    const out = writePie(withSlice(lines, rats, { value: "20" }));
    expect(out).toBe(PIE.replace('"Rats" :15', '"Rats" : 20'));
  });

  it("quotes a label that holds quotes so Mermaid still reads it", async () => {
    const lines = readPie(PIE);
    const dogs = slices(lines)[0].index;
    const out = writePie(withSlice(lines, dogs, { label: `Dogs "big" & 'small'` }));
    expect(out).toContain(`"Dogs ”big” & 'small'" : 386`);
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });
});

describe("values", () => {
  it("are written as Mermaid's lexer reads them: no exponent, no sign", async () => {
    const lines = readPie(PIE);
    const at = slices(lines)[0].index;
    const big = writePie(withSlice(lines, at, { value: "1e3" }));
    expect(big).toContain('"Dogs" : 1000');
    await expect(mermaid.parse(big)).resolves.toBeTruthy();
    expect(writePie(withSlice(lines, at, { value: "-3" }))).toContain('"Dogs" : 0');
    expect(writePie(withSlice(lines, at, { value: "0.25" }))).toContain('"Dogs" : 0.25');
  });
});

describe("the list", () => {
  it("adds, moves and removes slices, keeping the comment in place", () => {
    let lines = readPie(PIE);
    lines = addSlice(lines, slices(lines)[0].index, "Birds", "4");
    expect(labels(writePie(lines))).toEqual(["Dogs", "Birds", 'Cats "indoor"', "Rats"]);
    lines = moveSlice(lines, slices(lines)[1].index, 1);
    expect(labels(writePie(lines))).toEqual(["Dogs", 'Cats "indoor"', "Birds", "Rats"]);
    lines = removeLine(lines, slices(lines)[0].index);
    expect(labels(writePie(lines))).toEqual(['Cats "indoor"', "Birds", "Rats"]);
    expect(writePie(lines)).toContain("%% counted in March");
  });

  it("sorts largest first, in the slices' own places", () => {
    const sorted = writePie(
      sortSlices(readPie(`pie\n  "a" : 1\n  %% x\n  "b" : 3\n  "c" : 2\n`)),
    );
    expect(sorted).toBe(`pie\n  "b" : 3\n  %% x\n  "c" : 2\n  "a" : 1\n`);
  });

  it("reads rows pasted from a spreadsheet, a CSV, or with decimal commas", () => {
    expect(parseRows("Animal\tCount\nDogs\t386\nCats\t85\n")).toEqual([
      { label: "Dogs", value: "386" },
      { label: "Cats", value: "85" },
    ]);
    expect(parseRows('"Dogs, big",12\nCats,3.5')).toEqual([
      { label: "Dogs, big", value: "12" },
      { label: "Cats", value: "3.5" },
    ]);
    expect(parseRows("Cani;12,5")).toEqual([{ label: "Cani", value: "12.5" }]);
  });

  it("replaces every slice with pasted rows, where the slices were", () => {
    const out = writePie(replaceSlices(readPie(PIE), [{ label: "Fish", value: "7" }]));
    expect(out).toBe(`pie\n  title Pets adopted\n  %% counted in March\n  "Fish" : 7\n`);
  });
});

describe("title and showData", () => {
  it("reads a title on its own line or on the header", () => {
    expect(title(readPie(PIE))).toBe("Pets adopted");
    expect(title(readPie(`pie showData title Pets\n  "a" : 1\n`))).toBe("Pets");
  });

  it("changes the title where it is written, and adds one after the header", () => {
    expect(writePie(withTitle(readPie(PIE), "Pets in March"))).toContain(
      "  title Pets in March\n",
    );
    expect(writePie(withTitle(readPie(`pie title Pets\n  "a" : 1\n`), "Cats"))).toBe(
      `pie title Cats\n  "a" : 1\n`,
    );
    expect(writePie(withTitle(readPie(`pie\n  "a" : 1\n`), "New"))).toBe(
      `pie\n  title New\n  "a" : 1\n`,
    );
    expect(writePie(withTitle(readPie(PIE), ""))).not.toContain("title");
  });

  it("turns showData on and off on the header, keeping a title there", async () => {
    const on = writePie(withShowData(readPie(`pie title Pets\n  "a" : 1\n`), true));
    expect(on).toBe(`pie showData title Pets\n  "a" : 1\n`);
    expect(showsData(readPie(on))).toBe(true);
    await expect(mermaid.parse(on)).resolves.toBeTruthy();
    expect(writePie(withShowData(readPie(on), false))).toBe(`pie title Pets\n  "a" : 1\n`);
  });
});
