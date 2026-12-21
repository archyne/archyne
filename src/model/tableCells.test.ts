import { describe, expect, it } from "vitest";
import { tableCells } from "./tableCells";
import { parseTable } from "./xychart";

const rows = (...lines: string[]) => lines.join("\n");

describe("pasted cells", () => {
  it("split on tabs, as a spreadsheet copies them, keeping commas in a cell", () => {
    expect(tableCells(rows("Month\tRevenue", "Jan, early\t2,5"))).toEqual([
      ["Month", "Revenue"],
      ["Jan, early", "2,5"],
    ]);
  });

  it("split on commas, a quoted cell holding commas and doubled quotes whole", () => {
    expect(tableCells(rows("Name,Value", '"Ana, ""the fast""","2,5"', "Bo,3"))).toEqual([
      ["Name", "Value"],
      ['Ana, "the fast"', "2,5"],
      ["Bo", "3"],
    ]);
  });

  it("split on semicolons where the comma is the decimal mark", () => {
    expect(tableCells(rows("Mese;Valore", "Gen;2,5"))).toEqual([
      ["Mese", "Valore"],
      ["Gen", "2,5"],
    ]);
  });
});

describe("an XY table pasted as CSV", () => {
  it("reads a quoted decimal comma as one value", () => {
    expect(parseTable(rows("Month,Revenue", 'Jan,"2,5"', "Feb,3"))).toEqual({
      categories: ["Jan", "Feb"],
      names: ["Revenue"],
      columns: [["2.5", "3"]],
    });
  });
});
