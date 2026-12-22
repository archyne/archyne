import { beforeAll, describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addFrame,
  canonicalIds,
  connectFrames,
  moveFrame,
  parseEventModeling,
  readEm,
  serializeEventModeling,
  toName,
} from "./eventmodeling";
import { emLayout, EM_ENTITY, type EmFrameIn } from "../../render/eventmodeling";
import type { AnyNode, EmFrameData, FlowEdge } from "../types";

const DOC = `eventmodeling
  %% the cart
  tf 01 ui CartScreen
  tf 02 cmd AddItem { "sku": "A-1" }
  tf 03 evt ItemAdded
  tf 04 rmo CartItems ->> 03 [[Item]]
  rf 05 ui Shop.Checkout
  tf 06 pcr Shop.Sync ->> 03 ->> 01 // both
  tf 07 evt Payments.Paid

data Item {
  "id": 1
}
note 03 {
  carried to the read model
}
gwt 02 given evt ItemAdded
  then evt ItemAdded
`;

interface MBox {
  frame: { name: string; entityIdentifier: string };
  x: number;
  dimension: { width: number; height: number };
  swimlane: { index: number; label: string; y: number; height: number };
}
interface MState {
  boxes: MBox[];
  relations: Array<{ sourceBox: MBox; targetBox: MBox }>;
  sortedSwimlanesArray: Array<{ index: number; label: string; y: number; height: number }>;
}

beforeAll(() => {
  // jsdom lays nothing out; Mermaid measures its text with getBBox.
  (
    globalThis as unknown as { SVGElement: { prototype: Record<string, unknown> } }
  ).SVGElement.prototype.getBBox = function (this: Element) {
    return { x: 0, y: 0, width: (this.textContent ?? "").length * 8, height: 19 };
  };
});

/** Mermaid's own layout of a file. */
async function mermaids(code: string): Promise<MState> {
  await expect(mermaid.parse(code)).resolves.toBeTruthy();
  const d = await mermaid.mermaidAPI.getDiagramFromText(code);
  return (d.db as unknown as { getState(): MState }).getState();
}

/** Ours, laid out with Mermaid's box sizes so the places can be compared. */
async function agrees(code: string, places = true) {
  const m = await mermaids(code);
  const read = readEm(code);
  const fs = read.stmts.filter((s) => s.kind === "frame");
  expect(fs.map((f) => f.fid)).toEqual(m.boxes.map((b) => b.frame.name));
  const byFid = new Map(fs.map((f) => [f.fid, `f${f.fid}`]));
  const input: EmFrameIn[] = fs.map((f) => ({
    id: `f${f.fid}`,
    entity: EM_ENTITY[f.type],
    name: f.name,
    reset: f.reset,
    sources: f.refs.length ? f.refs.map((r) => byFid.get(r) ?? `?${r}`) : null,
  }));
  const size = new Map(
    m.boxes.map((b) => [`f${b.frame.name}`, { w: b.dimension.width, h: b.dimension.height }]),
  );
  const ours = emLayout(input, (f) => size.get(f.id)!);
  expect(ours.relations.map((r) => `${r.source}>${r.target}`)).toEqual(
    m.relations.map((r) => `f${r.sourceBox.frame.name}>f${r.targetBox.frame.name}`),
  );
  expect(ours.lanes.map((l) => [l.label, l.y, l.height])).toEqual(
    m.sortedSwimlanesArray.map((l) => [l.label, l.y, l.height]),
  );
  for (const b of m.boxes) {
    if (!places) break;
    const o = ours.boxes.get(`f${b.frame.name}`)!;
    expect([b.frame.name, o.x, o.y]).toEqual([b.frame.name, b.x, b.swimlane.y + 15]);
  }
}

const frame = (nodes: AnyNode[], name: string) =>
  nodes.find((n) => n.type === "emframe" && n.data.label === name)!;
const data = (n: AnyNode) => n.data as EmFrameData;

describe("reading", () => {
  it("lays out, and relates, as Mermaid does", async () => {
    await agrees(
      DOC.replace("rf 05 ui Shop.Checkout", "rf 05 ui Checkout").replace(
        "tf 07 evt Payments.Paid",
        "tf 07 evt Paid",
      ),
    );
    await agrees("eventmodeling\n  tf 01 ui A\n  tf 02 ui B\n  tf 03 ui C\n");
    await agrees(
      "eventmodeling\ntf 01 rmo A\ntf 02 ui B\ntf 03 cmd C ->> 02\ntf 04 evt D ->> 03\ntf 05 rmo E ->> 04\n",
      // Places apart: see the next test.
      false,
    );
    // A `->>` to a frame written later, or to none, is not drawn, and keeps
    // the frame from one drawn from order.
    await agrees("eventmodeling\ntf 01 ui A\ntf 02 cmd B ->> 03\ntf 03 evt C ->> 09\n");
    // A frame's namespace opens a lane of its own.
    await agrees("eventmodeling\ntf 01 ui A\ntf 02 evt Shop.B\ntf 03 ui Shop.C\n");
  });

  it("never puts a frame on the one before it in its lane, which Mermaid does", () => {
    // A read model, a screen, then a command: back in the read model's lane
    // after one step, where Mermaid starts it inside the read model.
    const { nodes } = parseEventModeling(
      "eventmodeling\ntf 01 rmo A\ntf 02 ui B\ntf 03 cmd C\n",
    );
    const a = frame(nodes, "A");
    expect(frame(nodes, "C").position.x).toBeGreaterThanOrEqual(a.position.x + Number(a.width));
  });

  it("keeps a namespace's frames in one lane, which Mermaid 12.3 does not", () => {
    const { nodes } = parseEventModeling(
      "eventmodeling\ntf 01 evt Shop.A\ntf 02 ui B\ntf 03 evt Shop.C\n",
    );
    const lanes = nodes.find((n) => n.type === "emlanes")!.data.lanes as Array<{
      label: string;
    }>;
    expect(lanes.map((l) => l.label)).toEqual(["UI/Automation", "Stream: Shop"]);
    expect(frame(nodes, "Shop.A").position.y).toBe(frame(nodes, "Shop.C").position.y);
  });

  it("reads each frame's kind, reset, data and `->>`", () => {
    const { nodes, edges } = parseEventModeling(DOC);
    expect(data(frame(nodes, "AddItem"))).toMatchObject({
      entity: "cmd",
      fid: "02",
      inline: '"sku": "A-1"',
      data: '"sku": "A-1"',
    });
    expect(data(frame(nodes, "CartItems"))).toMatchObject({ dataRef: "Item", data: '"id": 1' });
    expect(data(frame(nodes, "Shop.Checkout")).reset).toBe(true);
    const rel = (e: FlowEdge) =>
      `${nodes.find((n) => n.id === e.source)!.data.label}>${nodes.find((n) => n.id === e.target)!.data.label}${e.data?.em?.explicit ? "" : " (order)"}`;
    expect(edges.map(rel)).toEqual([
      "CartScreen>AddItem (order)",
      "AddItem>ItemAdded (order)",
      "ItemAdded>CartItems",
      "CartScreen>Shop.Sync",
      "ItemAdded>Shop.Sync",
      "Shop.Sync>Payments.Paid (order)",
    ]);
  });

  it("does not edit a file whose frames run over lines", () => {
    const code = "eventmodeling\ntf 01 ui A\ntf 02 cmd B\n  ->> 01\n";
    expect(readEm(code).ok).toBe(false);
    const { nodes, edges } = parseEventModeling(code);
    expect(serializeEventModeling(nodes.slice(0, 2), edges)).toBe(code);
  });
});

describe("writing", () => {
  const parsed = () => parseEventModeling(DOC);
  const change = (name: string, patch: Partial<EmFrameData>) => {
    const { nodes, edges } = parsed();
    return {
      nodes: nodes.map((n) =>
        n.type === "emframe" && n.data.label === name
          ? ({ ...n, data: { ...n.data, ...patch } } as AnyNode)
          : n,
      ),
      edges,
    };
  };

  it("writes the file back as it was", () => {
    const { nodes, edges } = parsed();
    expect(serializeEventModeling(nodes, edges)).toBe(DOC);
  });

  it("renames, retypes and resets a frame in its line", async () => {
    let { nodes, edges } = change("AddItem", { label: "add to cart", entity: "rmo" });
    let out = serializeEventModeling(nodes, edges);
    expect(out).toContain('  tf 02 rmo AddToCart { "sku": "A-1" }\n');
    ({ nodes, edges } = change("Shop.Sync", { reset: true, label: "Shop.Sync all" }));
    out = serializeEventModeling(nodes, edges);
    expect(out).toContain("  rf 06 pcr Shop.SyncAll ->> 03 ->> 01 // both\n");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });

  it("writes, changes and takes out inline data", async () => {
    let { nodes, edges } = change("ItemAdded", { inline: '"qty": 2' });
    let out = serializeEventModeling(nodes, edges);
    expect(out).toContain('  tf 03 evt ItemAdded { "qty": 2 }\n');
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
    ({ nodes, edges } = change("AddItem", { inline: "" }));
    out = serializeEventModeling(nodes, edges);
    expect(out).toContain("  tf 02 cmd AddItem\n");
  });

  it("deletes a frame with its notes, scenarios and the `->>` naming it", async () => {
    const { nodes, edges } = parsed();
    const gone = frame(nodes, "ItemAdded").id;
    const out = serializeEventModeling(
      nodes.filter((n) => n.id !== gone),
      edges.filter((e) => e.source !== gone && e.target !== gone),
    );
    expect(out).not.toContain("tf 03");
    expect(out).not.toContain("note 03");
    expect(out).toContain("  tf 04 rmo CartItems [[Item]]\n");
    expect(out).toContain("  tf 06 pcr Shop.Sync ->> 01 // both\n");
    await expect(mermaid.parse(out)).resolves.toBeTruthy();
  });

  it("drops a `->>` whose relation is deleted, and keeps those not drawn", () => {
    const code = "eventmodeling\ntf 01 ui A\ntf 02 cmd B ->> 01 ->> 03\ntf 03 evt C\n";
    const { nodes, edges } = parseEventModeling(code);
    const out = serializeEventModeling(
      nodes,
      edges.filter((e) => !e.data?.em?.explicit),
    );
    expect(out).toContain("tf 02 cmd B ->> 03\n");
  });

  it("keeps ids by order once written", () => {
    const { nodes, edges } = parsed();
    const gone = frame(nodes, "AddItem").id;
    const ids = canonicalIds(
      nodes.filter((n) => n.id !== gone),
      edges,
    );
    // ItemAdded, on line 4, is read back from line 3 once AddItem is gone.
    expect(frame(nodes, "ItemAdded").id).toBe("em4");
    expect(ids.get("em4")).toBe("em3");
  });
});

describe("edits", () => {
  it("adds a frame after the one picked, with an id not taken", async () => {
    const at = readEm(DOC).stmts.find((s) => s.kind === "frame" && s.fid === "02")!.line;
    const edit = addFrame(DOC, at, "evt")!;
    expect(edit.code.split("\n")[edit.line]).toBe("  tf 08 evt NewEvent");
    expect(edit.line).toBe(at + 1);
    await expect(mermaid.parse(edit.code)).resolves.toBeTruthy();
    // With none picked, after the last; in a file with none, under the header.
    expect(addFrame(DOC, null, "ui")!.line).toBe(9);
    expect(addFrame("eventmodeling\n", null, "ui")!.code).toBe(
      "eventmodeling\n  tf 01 ui NewScreen\n",
    );
  });

  it("moves a frame past its neighbour on the timeline", () => {
    const lines = readEm(DOC).lines;
    const edit = moveFrame(DOC, 3, 1)!;
    expect(edit.line).toBe(4);
    expect(edit.code.split("\n").slice(2, 5)).toEqual([lines[2], lines[4], lines[3]]);
    expect(moveFrame(DOC, 2, -1)).toBeNull();
  });

  it("connects a frame to one after it, and refuses the rest", async () => {
    const edit = connectFrames(DOC, 2, 4);
    expect(edit && "code" in edit && edit.code.split("\n")[4]).toBe(
      "  tf 03 evt ItemAdded ->> 01",
    );
    if (edit && "code" in edit) await expect(mermaid.parse(edit.code)).resolves.toBeTruthy();
    expect(connectFrames(DOC, 4, 2)).toEqual({ refused: "later" });
    expect(connectFrames(DOC, 4, 4)).toEqual({ refused: "self" });
    expect(connectFrames(DOC, 4, 5)).toEqual({ refused: "already" });
  });

  it("makes names the grammar takes", () => {
    expect(toName("add item")).toBe("AddItem");
    expect(toName("Shop.check out")).toBe("Shop.CheckOut");
    expect(toName("2fa")).toBe("_2fa");
    expect(toName("  ")).toBeNull();
  });
});
