import { describe, expect, it } from "vitest";
import { mathFaultOf } from "../render/mathBox";
import { formulaFault } from "../labelFaults";
import { loadMath, mathFaultsIn } from "./index";

async function fault(tex: string) {
  await loadMath([tex]);
  const found = mathFaultOf(tex);
  return found && [found.kind, found.at, ...found.like];
}

describe("what is wrong with a formula", () => {
  it.each([
    ["\\fraz{a}{b}", ["command", "\\fraz", "\\frac"]],
    ["\\aplha + 1", ["command", "\\aplha", "\\alpha"]],
    ["\\zzzzzz", ["command", "\\zzzzzz"]],
    ["\\begin{pmatrx}a\\end{pmatrx}", ["command", "pmatrx", "pmatrix"]],
    ["\\frac{a}{b", ["open", ""]],
    ["x_{", ["open", ""]],
    ["\\frac{a}{b}}", ["close", ""]],
    ["x^", ["missing", "^"]],
    ["\\sqrt", ["missing", "\\sqrt"]],
    ["\\frac", ["missing", "\\frac"]],
    ["x^2^3", ["double", "^"]],
    ["x_1_2", ["double", "_"]],
    ["\\left( x", ["pair", ""]],
    ["x \\right)", ["pair", ""]],
    ["\\begin{matrix} a", ["pair", ""]],
    ["a & b", ["other", ""]],
  ])("%s", async (tex, said) => {
    expect(await fault(tex)).toEqual(said);
  });

  it("is nothing for one that is right", async () => {
    expect(await fault("\\frac{a}{b}")).toBeUndefined();
  });

  it("is said in words, and with where KaTeX stopped left out", async () => {
    await loadMath(["\\fraz{a}", "a & b"]);
    expect(formulaFault(mathFaultOf("\\fraz{a}")!)).toBe(
      "There is no command called \\fraz. Did you mean \\frac?",
    );
    expect(formulaFault(mathFaultOf("a & b")!)).toBe(
      "This formula cannot be read: Expected 'EOF', got '&'.",
    );
  });

  it("is found in a diagram by its line", async () => {
    const code = 'flowchart LR\n  a["$$x^2$$"]\n  b["$$x^$$"] --> c["$$\\fraz$$"]\n';
    expect((await mathFaultsIn(code)).map((f) => [f.line, f.tex])).toEqual([
      [3, "x^"],
      [3, "\\fraz"],
    ]);
  });
});
