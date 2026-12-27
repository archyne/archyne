import { describe, expect, it } from "vitest";
import { mathBox, mathKnown, type MathBox } from "../render/mathBox";
import { loadMath } from "./index";

async function box(tex: string): Promise<MathBox> {
  await loadMath([tex]);
  const drawn = mathBox(tex);
  expect(drawn, tex).toBeTruthy();
  return drawn!;
}
/** The words of a drawing, each with where it is and how big. */
const words = (b: MathBox) =>
  [
    ...b.markup.matchAll(
      /<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"[^>]*>([^<]*)/g,
    ),
  ].map(([, x, y, size, text]) => ({ x: Number(x), y: Number(y), size: Number(size), text }));
const word = (b: MathBox, text: string) => words(b).find((w) => w.text === text)!;

describe("a formula, drawn", () => {
  it("raises a power and lowers an index, both smaller", async () => {
    const b = await box("x_i^2");
    expect(word(b, "2").y).toBeLessThan(0);
    expect(word(b, "i").y).toBeGreaterThan(0);
    expect(word(b, "2").size).toBe(70);
    expect(word(b, "x").size).toBe(100);
  });

  it("puts a fraction above and below its line, and reaches as far as both", async () => {
    const b = await box("\\frac{a}{b}");
    expect(word(b, "a").y).toBeLessThan(word(b, "b").y);
    expect(b.markup).toContain("<path");
    expect(b.ascent).toBeGreaterThan(0.8);
    expect(b.descent).toBeGreaterThan(0.4);
  });

  it("puts a sum's limits over and under it, and an integral's beside it", async () => {
    const sum = await box("\\sum_{i=0}^{n} i");
    expect(word(sum, "n").y).toBeLessThan(word(sum, "∑").y - 60);
    const integral = await box("\\int_0^1 x");
    expect(word(integral, "1").x).toBeGreaterThan(word(integral, "∫").x + 20);
  });

  it("stretches the brackets round something tall, and not round a letter", async () => {
    expect((await box("\\left(\\frac{a}{b}\\right)")).markup).toContain("scale(1,");
    expect((await box("\\left(a\\right)")).markup).not.toContain("scale(1,");
  });

  it("leaves room round a sum's sign and none after a lone minus", async () => {
    const gap = (b: MathBox, from: string, to: string) => word(b, to).x - word(b, from).x;
    expect(gap(await box("a - b"), "−", "b")).toBeGreaterThan(
      gap(await box("-b"), "−", "b") + 15,
    );
  });

  it("sets a matrix in rows and columns", async () => {
    const b = await box("\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}");
    expect(word(b, "a").y).toBe(word(b, "b").y);
    // Centred each in its column, and so within a letter of one another.
    expect(Math.abs(word(b, "a").x - word(b, "c").x)).toBeLessThan(10);
    expect(word(b, "c").y).toBeGreaterThan(word(b, "a").y);
  });

  it("draws every construction KaTeX has for a label with real numbers", async () => {
    for (const tex of [
      "\\hat{x}\\tilde{y}\\bar{z}\\vec{v}\\dot{a}\\ddot{b}\\check{c}\\breve{d}\\acute{e}\\grave{f}",
      "\\widehat{abc}\\overline{AB}\\underline{x}\\overbrace{a}^{n}\\underbrace{b}_{m}",
      "\\sqrt{x}\\sqrt[3]{y}\\binom{n}{k}\\boxed{z}\\cancel{q}\\xrightarrow{go}",
      "\\mathbb{R}\\mathcal{L}\\mathfrak{g}\\mathbf{v}\\mathrm{d}\\mathtt{t}\\text{if }\\color{red}{r}",
      "f(x)=\\begin{cases}x&x>0\\\\0&\\text{else}\\end{cases}",
      "\\begin{array}{c|c}a&b\\end{array}\\begin{aligned}a&=b\\\\c&=d\\end{aligned}",
      "\\lim_{x\\to0}\\frac{\\sin x}{x}\\quad\\langle a|b\\rangle\\phantom{x}'",
    ]) {
      const b = await box(tex);
      expect(b.markup, tex).not.toMatch(/NaN|Infinity|undefined/);
      expect(b.width).toBeGreaterThan(0.5);
      const svg = new DOMParser().parseFromString(`<svg>${b.markup}</svg>`, "image/svg+xml");
      expect(svg.querySelector("parsererror"), tex).toBeNull();
    }
  });

  it("puts nothing from the diagram in the picture but its letters", async () => {
    const b = await box('\\text{<script>"x"</script>}');
    expect(b.markup).not.toContain("<script");
    for (const tex of [
      "\\href{javascript:alert(1)}{x}",
      "\\includegraphics{https://x.y/z.png}",
    ]) {
      await loadMath([tex]);
      expect(mathBox(tex)?.markup ?? "").not.toMatch(/javascript|https/);
    }
  });

  it("has no drawing for one said wrong", async () => {
    await loadMath(["\\frac{"]);
    expect(mathKnown("\\frac{")).toBe(true);
    expect(mathBox("\\frac{")).toBeUndefined();
  });
});
