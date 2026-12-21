import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { actorFigure, actorSize, caseSize, UC } from "./usecase";
import { textMetrics } from "../textMetrics";

const DOC = `usecase-beta
  direction LR
  actor Customer, Clerk(Shop <clerk>)
  systemBoundary shop[Online shop]
    Browse(Browse the catalogue)
    Buy[Check out]
  end
  Customer --> Browse
  Customer -- "pays" --> Buy
  Buy ..>:include Pay(Pay by card)
  Clerk --|> Customer
  style Buy fill:#ff8800
`;

describe("a use case diagram, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("usecase")).toBe(true);
  });

  it("draws actors as figures, use cases as ellipses or boxes, the boundary as a frame", async () => {
    const { svg } = await render(DOC);
    for (const id of ["Customer", "Clerk", "shop", "Browse", "Buy", "Pay"]) {
      expect(svg).toContain(`data-id="${id}"`);
    }
    expect(svg.match(/<ellipse class="sf"/g)).toHaveLength(2);
    expect(svg).toMatch(/<rect class="sf"[^>]*fill:#ff8800/);
    expect(svg.match(/<circle cx="[\d.]+" cy="9" r="8" class="sl"/g)).toHaveLength(2);
    expect(svg).not.toContain("foreignObject");
  });

  it("draws every relationship, with its head, an include dashed with its keyword", async () => {
    const { svg } = await render(DOC);
    expect(svg.match(/<path class="e"/g)).toHaveLength(4);
    expect(svg).toContain("«include»");
    expect(svg).toContain("pays");
    expect(svg).toContain('marker-end="url(#cls-extension)"');
    expect(svg).toContain('marker-end="url(#seq-open)"');
  });

  it("writes names as real text, escaped", async () => {
    const { svg } = await render(DOC);
    expect(svg).toContain("Shop &lt;clerk&gt;");
    expect(svg).toMatch(/>Browse the catalogue</);
  });
});

describe("sizes", () => {
  const m = textMetrics();
  it("gives an actor its figure and a line for its name", () => {
    expect(actorSize("Bob", m)).toEqual({
      width: UC.minActorW,
      height: UC.figureH + UC.nameGap + UC.nameLineH,
    });
    expect(actorSize("A rather long actor name", m).width).toBeGreaterThan(UC.minActorW);
  });

  it("gives an ellipse more room than a box for the same name, within bounds", () => {
    const e = caseSize("Check out the basket", "ellipse", m);
    const r = caseSize("Check out the basket", "rect", m);
    expect(e.width).toBeGreaterThan(r.width);
    expect(caseSize("x", "ellipse", m).width).toBe(UC.minCaseW);
    const long = caseSize(
      "A use case whose name goes on and on and on past any box",
      "ellipse",
      m,
    );
    expect(long.width).toBe(UC.maxCaseW);
    expect(long.height).toBeGreaterThan(UC.caseH);
  });

  it("centres the figure across its box", () => {
    const fig = actorFigure(100);
    expect(fig.head.cx).toBe(50);
    expect(fig.body.startsWith("M50,")).toBe(true);
  });
});
