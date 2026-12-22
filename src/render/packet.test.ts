import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { packetLayout } from "./packet";

const DOC = `packet-beta
  title Frame
  0-15: "Source port"
  16-47: "Payload"
`;

describe("a packet diagram, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("packet")).toBe(true);
  });

  it("draws each field's box and label, its bits over it, the title under", async () => {
    const { svg } = await render(DOC);
    for (const s of ["Frame", "Source port", "Payload", "0", "15", "16", "31", "32", "47"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    // The payload runs into the second row: two boxes.
    expect(svg.match(/>Payload<\/text>/g)).toHaveLength(2);
  });
});

describe("the geometry", () => {
  const c = {
    rowHeight: 32,
    paddingX: 5,
    paddingY: 15,
    bitWidth: 32,
    bitsPerRow: 32,
    showBits: true,
    descending: false,
  };

  it("makes a field as wide as its bits, and rows a row apart", () => {
    const { boxes, w } = packetLayout(
      [[{ start: 0, end: 15, label: "a" }], [{ start: 32, end: 39, label: "b" }]],
      c,
      true,
    );
    expect(boxes[0][0]).toMatchObject({ x: 1, w: 16 * 32 - 5, lead: 0, trail: 15 });
    expect(boxes[1][0].y - boxes[0][0].y).toBe(47);
    expect(w).toBe(32 * 32 + 2);
  });

  it("numbers from the right when the bit order is descending", () => {
    const { boxes } = packetLayout(
      [[{ start: 0, end: 7, label: "a" }]],
      { ...c, descending: true },
      false,
    );
    expect(boxes[0][0]).toMatchObject({ x: 24 * 32 + 1, lead: 7, trail: 0 });
  });
});
