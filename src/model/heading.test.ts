import { describe, expect, it } from "vitest";
import { render } from "../render/fromCode";
import { headingOf } from "./heading";

const front = (body: string) => `---\ntitle: "Front"\n---\n${body}`;
const texts = (svg: string, word: string) => svg.split(`>${word}</`).length - 1;

describe("the title over a drawing", () => {
  it("is the front matter's", () => {
    expect(headingOf("flowchart", front("flowchart LR\n  title --> b"))).toBe("Front");
    expect(headingOf("er", front("erDiagram\n  A"))).toBe("Front");
    expect(headingOf("flowchart", "flowchart LR\n  a --> b")).toBeNull();
  });

  it("is the family's own, where that is a statement", () => {
    expect(headingOf("sequence", front("sequenceDiagram\n  title: Own"))).toBe("Own");
    expect(headingOf("sequence", "sequenceDiagram\n  title Own one")).toBe("Own one");
    expect(headingOf("c4", 'C4Context\n  title Own\n  Person(a, "A")')).toBe("Own");
  });

  it("is no message from somebody called title", () => {
    expect(headingOf("sequence", "sequenceDiagram\n  title ->> Bob: hi")).toBeNull();
    expect(headingOf("sequence", "sequenceDiagram\n  title->>Bob: hi")).toBeNull();
  });

  it("is drawn once, and escaped", async () => {
    expect(texts((await render(front("flowchart LR\n  a --> b"))).svg, "Front")).toBe(1);
    const own = (await render(front('pie\n  title Own\n  "a" : 3'))).svg;
    expect([texts(own, "Own"), texts(own, "Front")]).toEqual([1, 0]);
    expect(texts((await render(front('pie\n  "a" : 3'))).svg, "Front")).toBe(1);
    const { svg } = await render("---\ntitle: a <b> & c\n---\nflowchart LR\n  a");
    expect(svg).toContain("a &lt;b&gt; &amp; c");
  });

  it("has room in the picture", async () => {
    const bare = await render("flowchart LR\n  a");
    const long = "A title a good deal longer than the one small box under it is wide";
    const titled = await render(`---\ntitle: ${long}\n---\nflowchart LR\n  a`);
    expect(titled.height).toBeGreaterThan(bare.height + 20);
    expect(titled.width).toBeGreaterThan(bare.width + 100);
  });
});

describe("what an ER attribute is for", () => {
  const code = (comment: string) =>
    `erDiagram\n  USER {\n    int id PK "${comment}"\n    string name\n  }`;
  it("is a column of the table, in italics", async () => {
    const { svg, width } = await render(code("The key it goes by"));
    expect(svg).toMatch(/<tspan[^>]*font-style="italic"[^>]*>The key it goes by</);
    expect(width).toBeGreaterThan((await render(code(""))).width);
  });
  it("wraps rather than widen the box without end", async () => {
    const long = await render(code("word ".repeat(60).trim()));
    expect(long.width).toBeLessThan(500);
    expect(long.height).toBeGreaterThan((await render(code("word"))).height + 40);
  });
});
