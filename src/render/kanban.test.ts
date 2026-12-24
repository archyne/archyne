import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import {
  cardHeight,
  cardTextWidth,
  KB,
  kanbanColours,
  priorityColour,
  wrapWords,
} from "./kanban";

const DOC = `kanban
  Todo
    [Write the brief]
  [In progress]
    [Design the poster]@{ assigned: 'Ana', ticket: MC-12, priority: 'High' }
  Done
`;

describe("a board, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("kanban")).toBe(true);
  });

  it("has its columns, cards, counts and card details as real text, each marked with its id", async () => {
    const { svg } = await render(DOC);
    for (const id of ["k0", "k0.0", "k1", "k1.0", "k2"]) {
      expect(svg).toContain(`<g data-id="${id}"`);
    }
    for (const word of [
      "Todo",
      "In progress",
      "Done",
      "Write the brief",
      "Design the poster",
      "MC-12",
      "Ana",
    ]) {
      expect(svg).toMatch(new RegExp(`<text[^>]*>${word}</text>`));
    }
    // Every column's count: one, one, none.
    expect(svg.match(/<text[^>]*text-anchor="middle"[^>]*>1<\/text>/g)).toHaveLength(2);
    expect(svg).toMatch(/<text[^>]*text-anchor="middle"[^>]*>0<\/text>/);
    expect(svg).not.toContain("foreignObject");
    // No positions comment to obey or write: a board is its order.
    expect(svg).not.toContain("graph:positions");
  });

  it("colours a card's edge by its priority, inline, and the plain edge without one", async () => {
    const { svg } = await render(DOC, { theme: "light" });
    expect(svg).toContain(`fill:${priorityColour("High", "light")}`);
    expect(svg).toContain(`fill:${priorityColour(undefined, "light")}`);
    expect(svg).toContain(`fill:${kanbanColours("light").column}`);
  });

  it("columns side by side, every one as tall as the tallest", async () => {
    const { svg } = await render(DOC);
    const columns = [
      ...svg.matchAll(
        /<g data-id="k\d" transform="translate\(([\d.]+),([\d.]+)\)"><rect[^>]*height="([\d.]+)"/g,
      ),
    ];
    expect(columns).toHaveLength(3);
    const xs = columns.map((m) => Number(m[1]));
    expect(xs[1] - xs[0]).toBe(KB.columnW + KB.columnGap);
    expect(new Set(columns.map((m) => m[3])).size).toBe(1);
  });
});

describe("a card's words", () => {
  it("wrap at the card's inner width, and the card grows a line for each", () => {
    const long = "Collect every quote from the printers and compare their paper weights";
    const lines = wrapWords(long, cardTextWidth());
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe(long);
    expect(cardHeight(long, false)).toBe(KB.cardPadY * 2 + lines.length * KB.lineH);
    expect(cardHeight(long, true)).toBe(cardHeight(long, false) + KB.metaH);
  });
});
