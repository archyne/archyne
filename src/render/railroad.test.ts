import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { railroadRule } from "./railroad";
import { approximateTextMetrics } from "../textMetrics";

const DOC = `railroad-beta
  digit = choice(terminal("0"), terminal("1"));
  number = oneOrMore(nonterminal("digit"));
`;

describe("a railroad diagram, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("railroad")).toBe(true);
  });

  it("draws each rule's name, boxes and track", async () => {
    const { svg } = await render(DOC);
    for (const s of ["digit =", "number =", "0", "1", "digit"])
      expect(svg).toContain(`>${s}</text>`);
    expect(svg).toContain('rx="10"');
    expect(svg.match(/<circle /g)!.length).toBeGreaterThanOrEqual(4);
  });
});

describe("the geometry", () => {
  const m = approximateTextMetrics();

  it("puts a sequence's parts side by side, a choice's under each other", () => {
    const seq = railroadRule(
      "s",
      {
        type: "sequence",
        elements: [
          { type: "terminal", value: "a" },
          { type: "terminal", value: "b" },
        ],
      },
      m,
    );
    expect(seq.boxes[1].x).toBeGreaterThan(seq.boxes[0].x + seq.boxes[0].w);
    expect(seq.boxes[1].y).toBe(seq.boxes[0].y);
    const choice = railroadRule(
      "c",
      {
        type: "choice",
        alternatives: [
          { type: "terminal", value: "a" },
          { type: "terminal", value: "b" },
        ],
      },
      m,
    );
    expect(choice.boxes[1].y).toBeGreaterThan(choice.boxes[0].y);
  });

  it("bypasses an optional part over it, loops a repetition under it", () => {
    const opt = railroadRule(
      "o",
      { type: "optional", element: { type: "terminal", value: "a" } },
      m,
    );
    const rep = railroadRule(
      "r",
      { type: "repetition", min: 1, element: { type: "terminal", value: "a" } },
      m,
    );
    // The bypass leaves room above the box; the loop none.
    expect(opt.boxes[0].y).toBeGreaterThan(rep.boxes[0].y);
    expect(rep.h).toBeGreaterThan(rep.boxes[0].h);
  });
});
