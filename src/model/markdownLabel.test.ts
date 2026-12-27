import { describe, expect, it } from "vitest";
import { hasBold, labelRuns, plainLines } from "./markdownLabel";

const r = (text: string, bold = false, italic = false) => ({ text, bold, italic });

describe("a markdown label, as runs", () => {
  it("reads strong and emphasis, either spelling", () => {
    expect(labelRuns("**Bold** and _italic_ and *also* __strong__", true)).toEqual([
      [
        r("Bold", true),
        r(" and "),
        r("italic", false, true),
        r(" and "),
        r("also", false, true),
        r(" "),
        r("strong", true),
      ],
    ]);
  });

  it("nests them", () => {
    expect(labelRuns("**bold _both_ bold**", true)).toEqual([
      [r("bold ", true), r("both", true, true), r(" bold", true)],
    ]);
  });

  it("breaks lines on newlines and on <br>", () => {
    expect(plainLines("one\ntwo<br>three", true)).toEqual(["one", "two", "three"]);
  });

  it("leaves an underscore inside a word alone", () => {
    expect(labelRuns("call snake_case_name now", true)).toEqual([
      [r("call snake_case_name now")],
    ]);
  });

  it("prints an unmatched or spaced-out marker as it is", () => {
    expect(plainLines("2 * 3 = 6 and **open", true)).toEqual(["2 * 3 = 6 and **open"]);
    expect(labelRuns("a ** b ** c", true)).toEqual([[r("a ** b ** c")]]);
  });

  it("decodes the entities a label can carry, and shows markup that was escaped", () => {
    expect(plainLines("**R&amp;D** &lt;b&gt;x", true)).toEqual(["R&D <b>x"]);
  });

  it("treats a plain label as plain: asterisks are characters there", () => {
    expect(labelRuns("**not bold**")).toEqual([[r("**not bold**")]]);
    expect(plainLines("a\nb")).toEqual(["a\nb"]);
  });

  it("knows when a label has bold in it", () => {
    expect(hasBold("x **y**", true)).toBe(true);
    expect(hasBold("x _y_", true)).toBe(false);
    expect(hasBold("x **y**", false)).toBe(false);
  });
});
