import { beforeEach, describe, expect, it } from "vitest";
import { parseDiagram, serializeDiagram } from "../diagram";
import { dropTarget, layoutKanban, moveCard } from "./kanban";
import { useGraphStore } from "../../store";
import type { AnyNode, KanbanCardNode } from "../types";

const BOARD = `kanban
  Todo
    [Write the brief]
    docs[Draft the docs]
  [In progress]
    [Design the poster]@{ assigned: 'Ana', ticket: MC-12, priority: 'High' }
  done[Done]
`;

const cards = (nodes: AnyNode[]) =>
  nodes.filter((n): n is KanbanCardNode => n.type === "kbcard");
const write = (nodes: AnyNode[]) =>
  serializeDiagram({ kind: "kanban", direction: "TB", nodes, edges: [] });

describe("reading a board", () => {
  it("has its columns and cards, in order, with positional ids", async () => {
    const p = await parseDiagram(BOARD);
    expect(p.kind).toBe("kanban");
    expect(p.nodes.map((n) => n.id)).toEqual(["k0", "k0.0", "k0.1", "k1", "k1.0", "k2"]);
    expect(cards(p.nodes).map((c) => [c.data.label, c.data.column])).toEqual([
      ["Write the brief", "k0"],
      ["Draft the docs", "k0"],
      ["Design the poster", "k1"],
    ]);
  });

  it("keeps a card's assignee, ticket and priority", async () => {
    const poster = cards((await parseDiagram(BOARD)).nodes)[2];
    expect(poster.data).toMatchObject({ assigned: "Ana", ticket: "MC-12", priority: "High" });
  });
});

describe("writing it back", () => {
  it("is the same text when nothing changed: bare, bracketed and named lines alike", async () => {
    expect(write((await parseDiagram(BOARD)).nodes)).toBe(BOARD);
  });

  it("boxes a bare label that brackets would break", async () => {
    const p = await parseDiagram(BOARD);
    const todo = p.nodes[0];
    (todo.data as { label: string }).label = "To do (this week)";
    const back = await parseDiagram(write(p.nodes));
    expect(back.nodes[0].data.label).toBe("To do (this week)");
  });
});

describe("the layout", () => {
  it("puts columns side by side, cards stacked inside their column", async () => {
    const p = await parseDiagram(BOARD);
    const at = layoutKanban(p.nodes);
    expect(at.k0.x).toBeLessThan(at.k1.x);
    expect(at["k0.0"].y).toBeLessThan(at["k0.1"].y);
    expect(at["k1.0"].x).toBeGreaterThan(at.k1.x);
    expect(at["k1.0"].x + at["k1.0"].w).toBeLessThan(at.k1.x + at.k1.w);
    // Every column as tall as the tallest, so the board reads as one.
    expect(at.k2.h).toBe(at.k0.h);
  });
});

describe("moving cards", () => {
  it("lands a card before the one at the index, or at the end", async () => {
    const p = await parseDiagram(BOARD);
    const moved = moveCard(p.nodes, "k1.0", "k0", 1);
    expect(write(moved)).toMatch(
      /Write the brief\]\n {4}\[Design the poster\][^\n]*\n {4}docs/,
    );
    const toEmpty = moveCard(p.nodes, "k0.0", "k2", 0);
    expect(write(toEmpty)).toMatch(/done\[Done\]\n {4}\[Write the brief\]\n$/);
  });

  it("finds the column and place a card was dropped at", async () => {
    const p = await parseDiagram(BOARD);
    const at = layoutKanban(p.nodes);
    const placed = p.nodes.map((n) => ({
      ...n,
      position: { x: at[n.id].x, y: at[n.id].y },
    })) as AnyNode[];
    // Dropped over the third column, near the top.
    expect(dropTarget(placed, "k0.0", at.k2.x + 100, at.k2.y + 40)).toEqual({
      column: "k2",
      index: 0,
    });
    // Dropped in its own column below the other card: after it.
    expect(dropTarget(placed, "k0.0", at.k0.x + 100, at["k0.1"].y + 200)).toEqual({
      column: "k0",
      index: 1,
    });
  });
});

describe("editing on the canvas", () => {
  const settle = () => new Promise((r) => setTimeout(r, 400));
  beforeEach(async () => {
    await useGraphStore.getState().applyCode(BOARD, { record: false });
  });

  it("adds a card after the selected one, selected", async () => {
    const s = useGraphStore.getState();
    s.onNodesChange([{ type: "select", id: "k0.0", selected: true }]);
    s.addKanbanCard();
    await settle();
    expect(useGraphStore.getState().code).toMatch(
      /Write the brief\]\n {4}\[New card\]\n {4}docs/,
    );
    expect(
      useGraphStore
        .getState()
        .nodes.filter((n) => n.selected)
        .map((n) => n.id),
    ).toEqual(["k0.1"]);
  });

  it("adds a column at the end with a card in it", async () => {
    useGraphStore.getState().addKanbanCard({ column: "new" });
    await settle();
    expect(useGraphStore.getState().code).toMatch(/\[New column\]\n {4}\[New card\]\n$/);
  });

  it("steps a card to the next column, and down within one", async () => {
    useGraphStore.getState().stepKanbanCard("k0.0", 1, 0);
    await settle();
    expect(useGraphStore.getState().code).toMatch(/\[In progress\]\n {4}\[Write the brief\]/);
    useGraphStore.getState().stepKanbanCard("k1.0", 0, 1);
    await settle();
    expect(useGraphStore.getState().code).toMatch(
      /\[Design the poster\][^\n]*\n {4}\[Write the brief\]/,
    );
  });

  it("deletes a column with its cards", async () => {
    useGraphStore.getState().onNodesChange([{ type: "remove", id: "k0" }]);
    await settle();
    const code = useGraphStore.getState().code;
    expect(code).not.toContain("Todo");
    expect(code).not.toContain("Write the brief");
    expect(code).toContain("Design the poster");
  });
});

describe("letting a card go where it was", () => {
  it("puts it back without a step of undo", async () => {
    await useGraphStore.getState().applyCode(BOARD, { record: false });
    const before = useGraphStore.getState().canUndo;
    useGraphStore.getState().moveKanbanCard("k0.1", "k0", 1);
    await new Promise((r) => setTimeout(r, 300));
    expect(useGraphStore.getState().code).toBe(BOARD);
    expect(useGraphStore.getState().canUndo).toBe(before);
  });
});
