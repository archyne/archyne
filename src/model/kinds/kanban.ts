/**
 * Kanban boards: Mermaid's `kanban`, as columns of cards.
 *
 * Loaded on its own chunk the first time a board is opened, like the mindmap
 * and the timeline, and laid out from its order every time — columns side by
 * side, cards stacked — so there are no stored positions and the canvas ids
 * are places (`k0`, `k0.2`). What is moved is a card: dragged to another
 * column or another place in its own, it lands where it was dropped, and the
 * board closes up around it.
 *
 * Like a mindmap, a board's structure is its indentation, and Mermaid gives
 * a card written without an id (`[Write docs]`) its text as id. Whether a
 * line was written bare (`Todo`) or bracketed (`[In progress]`) is read off
 * the source, so a board read and written back is the same text.
 */
import {
  KANBAN_PRIORITIES,
  type AnyNode,
  type FlowEdge,
  type KanbanCardNode,
  type KanbanColumnNode,
  type KanbanPriority,
} from "../types";
import { unplaceholder } from "./shared";
import { cardHeight, KB } from "../../render/kanban";

interface RawNode {
  id?: string;
  label?: string;
  parentId?: string;
  isGroup?: boolean;
  assigned?: string;
  ticket?: string;
  priority?: string;
}

/** For each node line of the source, in order: written bare, without brackets. */
function bareLines(code: string): boolean[] {
  const out: boolean[] = [];
  let seenHeader = false;
  for (const line of code.replace(/\r\n?/g, "\n").split("\n")) {
    const t = line.trim();
    if (!seenHeader) {
      if (/^kanban\b/.test(t)) seenHeader = true;
      continue;
    }
    if (!t || t.startsWith("%%")) continue;
    out.push(!/[[(]/.test(t.replace(/@\{[\s\S]*\}\s*$/, "")));
  }
  return out;
}

function priorityOf(raw: unknown): KanbanPriority | undefined {
  const text = String(raw ?? "")
    .trim()
    .toLowerCase();
  return KANBAN_PRIORITIES.find((p) => p.toLowerCase() === text);
}

export function parseKanban(
  db: Record<string, (...a: unknown[]) => unknown>,
  code: string,
): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const raw = ((db.getData?.() as { nodes?: RawNode[] } | undefined)?.nodes ?? []).filter(
    (n) => n.id !== undefined,
  );
  const bare = bareLines(code);
  const nodes: AnyNode[] = [];
  const columnOf = new Map<string, string>();
  const cardsIn = new Map<string, number>();
  let columns = 0;
  raw.forEach((n, order) => {
    const label = unplaceholder(String(n.label ?? n.id ?? "")).trim();
    const kbId = n.id && n.id !== n.label ? String(n.id) : undefined;
    const style = {
      ...(kbId ? { kbId } : {}),
      ...(bare[order] && !kbId ? { bare: true } : {}),
    };
    if (n.isGroup || !n.parentId) {
      const id = `k${columns}`;
      columnOf.set(String(n.id), id);
      nodes.push({
        id,
        type: "kbcolumn",
        position: { x: 0, y: 0 },
        draggable: false,
        data: { label, index: columns++, count: 0, ...style },
      } satisfies KanbanColumnNode);
      return;
    }
    const column = columnOf.get(String(n.parentId)) ?? "k0";
    const k = cardsIn.get(column) ?? 0;
    cardsIn.set(column, k + 1);
    const priority = priorityOf(n.priority);
    nodes.push({
      id: `${column}.${k}`,
      type: "kbcard",
      position: { x: 0, y: 0 },
      // Over every column, its own included, while it is dragged across them.
      zIndex: 1,
      data: {
        label,
        column,
        ...style,
        ...(n.assigned ? { assigned: String(n.assigned) } : {}),
        ...(n.ticket ? { ticket: String(n.ticket) } : {}),
        ...(priority ? { priority } : {}),
      },
    } satisfies KanbanCardNode);
  });
  for (const n of nodes) {
    if (n.type === "kbcolumn") n.data.count = cardsIn.get(n.id) ?? 0;
  }
  return { nodes, edges: [] };
}

/* ---------- serialize ---------- */

function declaration(data: { label: string; kbId?: string; bare?: boolean }): string {
  const text = data.label.replace(/\n/g, " ").trim() || " ";
  // A bare line cannot hold brackets or an `@{`; those labels are boxed.
  if (data.bare && !data.kbId && !/[[\](){}@"]/.test(text)) return text;
  const quoted = /[[\](){}"]/.test(text) ? `"${text.replace(/"/g, "#quot;")}"` : text;
  return `${data.kbId ?? ""}[${quoted}]`;
}

function metadata(card: KanbanCardNode["data"]): string {
  const value = (v: string) => (/^[\w.-]+$/.test(v) ? v : `'${v.replace(/'/g, "’")}'`);
  const parts = [
    // A person's name quoted, a ticket number bare: Mermaid's own examples' way.
    card.assigned ? `assigned: '${card.assigned.replace(/'/g, "’")}'` : "",
    card.ticket ? `ticket: ${value(card.ticket)}` : "",
    card.priority ? `priority: '${card.priority}'` : "",
  ].filter(Boolean);
  return parts.length ? `@{ ${parts.join(", ")} }` : "";
}

function columnsInOrder(nodes: AnyNode[]): KanbanColumnNode[] {
  return nodes.filter((n): n is KanbanColumnNode => n.type === "kbcolumn");
}

function cardsOf(nodes: AnyNode[], column: string): KanbanCardNode[] {
  return nodes.filter(
    (n): n is KanbanCardNode => n.type === "kbcard" && n.data.column === column,
  );
}

export function serializeKanban(nodes: AnyNode[]): string {
  const lines = ["kanban"];
  for (const column of columnsInOrder(nodes)) {
    lines.push(`  ${declaration(column.data)}`);
    for (const card of cardsOf(nodes, column.id)) {
      lines.push(`    ${declaration(card.data)}${metadata(card.data)}`);
    }
  }
  return lines.join("\n") + "\n";
}

/** The id each node will have once written and read back. */
export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const out = new Map<string, string>();
  columnsInOrder(nodes).forEach((column, c) => {
    out.set(column.id, `k${c}`);
    cardsOf(nodes, column.id).forEach((card, k) => out.set(card.id, `k${c}.${k}`));
  });
  return out;
}

/* ---------- layout ---------- */

export function cardSize(card: KanbanCardNode): { w: number; h: number } {
  return {
    w: KB.columnW - KB.pad * 2,
    h: cardHeight(card.data.label, Boolean(card.data.assigned || card.data.ticket)),
  };
}

/** Columns side by side, each as tall as its cards; cards stacked under the header. */
export function layoutKanban(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const columns = columnsInOrder(nodes);
  const heights = columns.map((column) =>
    cardsOf(nodes, column.id).reduce((h, card) => h + cardSize(card).h + KB.cardGap, 0),
  );
  const tallest = Math.max(80, ...heights);
  columns.forEach((column, c) => {
    const x = c * (KB.columnW + KB.columnGap);
    out[column.id] = { x, y: 0, w: KB.columnW, h: KB.headerH + KB.pad + tallest + KB.pad };
    let y = KB.headerH + KB.pad;
    for (const card of cardsOf(nodes, column.id)) {
      const size = cardSize(card);
      out[card.id] = { x: x + KB.pad, y, ...size };
      y += size.h + KB.cardGap;
    }
  });
  return out;
}

/* ---------- moving cards ---------- */

/**
 * The board with `cardId` moved into `column`, before the card now at
 * `index` there (at the end past the last). Order is the node list's, so the
 * card is taken out and put back in front of the card it should precede.
 */
export function moveCard(
  nodes: AnyNode[],
  cardId: string,
  column: string,
  index: number,
): AnyNode[] {
  const card = nodes.find((n): n is KanbanCardNode => n.id === cardId && n.type === "kbcard");
  if (!card) return nodes;
  const rest = nodes.filter((n) => n.id !== cardId);
  const moved: KanbanCardNode = { ...card, data: { ...card.data, column } };
  const there = cardsOf(rest, column);
  const before = there[index];
  if (before) {
    const at = rest.indexOf(before);
    return [...rest.slice(0, at), moved, ...rest.slice(at)];
  }
  // Past the last card: after it, or after the column itself when empty.
  const anchor = there.at(-1) ?? rest.find((n) => n.id === column);
  const at = anchor ? rest.indexOf(anchor) + 1 : rest.length;
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/**
 * Where a card dropped with its middle at (`x`, `y`) belongs: the column
 * whose band holds that x (the nearest, past either end), and the place among
 * that column's other cards by height.
 */
export function dropTarget(
  nodes: AnyNode[],
  cardId: string,
  x: number,
  y: number,
): { column: string; index: number } | null {
  const columns = columnsInOrder(nodes);
  if (!columns.length) return null;
  const column = columns.reduce((best, c) => {
    const mid = (n: KanbanColumnNode) => n.position.x + KB.columnW / 2;
    return Math.abs(mid(c) - x) < Math.abs(mid(best) - x) ? c : best;
  });
  const others = cardsOf(nodes, column.id).filter((c) => c.id !== cardId);
  const index = others.filter((c) => c.position.y + cardSize(c).h / 2 < y).length;
  return { column: column.id, index };
}
