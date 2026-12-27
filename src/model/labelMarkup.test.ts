import { describe, expect, it } from "vitest";
import { labelRuns, plainLines, textRuns, type Run } from "./markdownLabel";

/** The runs of a label, without the flags that are off. */
const read = (label: string, markdown = false) =>
  labelRuns(label, markdown).map((line) =>
    line.map(({ bold, italic, ...rest }: Run) => ({
      ...rest,
      ...(bold ? { bold } : {}),
      ...(italic ? { italic } : {}),
    })),
  );

describe("the HTML in a label", () => {
  it("is read as how its words look", () => {
    expect(read("<b>Bold</b> and <I>it</I>")).toEqual([
      [{ text: "Bold", bold: true }, { text: " and " }, { text: "it", italic: true }],
    ]);
    expect(read("H<sub>2</sub>O")).toEqual([
      [{ text: "H" }, { text: "2", script: "sub" }, { text: "O" }],
    ]);
    expect(read("<u>a</u><s>b</s><code>c</code><small>d</small><mark>e</mark>")).toEqual([
      [
        { text: "a", underline: true },
        { text: "b", strike: true },
        { text: "c", code: true },
        { text: "d", small: true },
        { text: "e", mark: true },
      ],
    ]);
  });

  it("nests, and closes what it opened", () => {
    expect(read("<b>a <i>b</b> c</i> d")).toEqual([
      [{ text: "a ", bold: true }, { text: "b", bold: true, italic: true }, { text: " c d" }],
    ]);
    expect(read("<b>open")).toEqual([[{ text: "open", bold: true }]]);
    expect(read("a</b> b")).toEqual([[{ text: "a b" }]]);
  });

  it("takes a colour from a style or a font, and only a colour", () => {
    expect(read("<span style='color: #f00; font-weight:bold'>a</span>")).toEqual([
      [{ text: "a", color: "#f00", bold: true }],
    ]);
    expect(read('<font color="blue">a</font>')).toEqual([[{ text: "a", color: "blue" }]]);
    expect(read("<span style='color:rgb(1, 2, 3)'>a</span>")).toEqual([
      [{ text: "a", color: "rgb(1, 2, 3)" }],
    ]);
    for (const bad of [
      "url(https://x.y)",
      "red}body{display:none",
      "var(--x)",
      "expression(1)",
    ]) {
      expect(read(`<span style="color:${bad}">a</span>`), bad).toEqual([[{ text: "a" }]]);
    }
  });

  it("puts each block on lines of its own, and a bullet by an item", () => {
    const lines = (label: string) => plainLines(label);
    expect(lines("<ul><li>one</li><li>two</li></ul>")).toEqual(["• one", "• two"]);
    expect(lines("Steps<ol><li>one<li>two</ol>then")).toEqual([
      "Steps",
      "1. one",
      "2. two",
      "then",
    ]);
    expect(lines("<div>a</div> <div>b</div>")).toEqual(["a", "b"]);
    expect(lines("one<p>two</p>")).toEqual(["one", "two"]);
    expect(lines("a<br><br>b")).toEqual(["a", "", "b"]);
  });

  it("shows a tag that was escaped, and one that it does not know", () => {
    expect(plainLines("&lt;b&gt;x&lt;/b&gt;")).toEqual(["<b>x</b>"]);
    expect(plainLines("#lt;b#gt;")).toEqual(["<b>"]);
    expect(plainLines("a &lt;br&gt; b")).toEqual(["a <br> b"]);
    expect(plainLines("List<String> of <b>x</b>")).toEqual(["List<String> of x"]);
    expect(plainLines("<constructor>x")).toEqual(["<constructor>x"]);
    expect(plainLines("a < b and c > d")).toEqual(["a < b and c > d"]);
    expect(plainLines('<img src=x onerror="boom">')).toEqual(['<img src=x onerror="boom">']);
  });

  it("crosses with a markdown label's emphasis", () => {
    expect(read("**a <u>b</u> c** _d_", true)).toEqual([
      [
        { text: "a ", bold: true },
        { text: "b", bold: true, underline: true },
        { text: " c", bold: true },
        { text: " " },
        { text: "d", italic: true },
      ],
    ]);
  });
});

describe("the drawings in a label", () => {
  it("finds an icon in either spelling", () => {
    expect(read("fa:fa-user Me")).toEqual([
      [{ text: "\uFFFC", icon: "fa:user" }, { text: " Me" }],
    ]);
    expect(read("<i class='fab fa-github'></i>")).toEqual([
      [{ text: "\uFFFC", icon: "fab:github" }],
    ]);
    expect(read("<i class='fa-solid fa-house'></i>")).toEqual([
      [{ text: "\uFFFC", icon: "fas:house" }],
    ]);
    // Emphasis, when it has no icon to its name.
    expect(read("<i class='x'>a</i>")).toEqual([[{ text: "a", italic: true }]]);
    expect(plainLines("sofa:fa-x")).toEqual(["sofa:fa-x"]);
    expect(plainLines("fa:fa-user Me")).toEqual(["Me"]);
  });

  it("finds a formula, and reads nothing in it", () => {
    expect(read("so $$a_1 &lt; b*c*$$ holds", true)).toEqual([
      [{ text: "so " }, { text: "\uFFFC", math: "a_1 < b*c*" }, { text: " holds" }],
    ]);
    expect(read("$$x$$ and $$y$$")[0].filter((r) => r.math)).toHaveLength(2);
    expect(plainLines("costs $5 or $$")).toEqual(["costs $5 or $$"]);
  });

  it("finds only the formula in a sequence diagram's text", () => {
    expect(textRuns("<b>a</b> fa:fa-user $$x^2$$<br>b", true)).toEqual([
      [
        { text: "<b>a</b> fa:fa-user ", bold: false, italic: false },
        { text: "\uFFFC", bold: false, italic: false, math: "x^2" },
      ],
      [{ text: "b", bold: false, italic: false }],
    ]);
  });
});

describe("a character said by name", () => {
  it("is that character, once", () => {
    expect(plainLines("#infin; &rarr; &#8594; &#x2192; #9829;")).toEqual(["∞ → → → ♥"]);
    expect(plainLines("&amp;lt; #nosuch; &rArr;")).toEqual(["&lt; #nosuch; ⇒"]);
  });
});
