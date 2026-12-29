import type { Connection } from "@xyflow/react";
import { absoluteBoxes, type Box } from "./boxes";
import { GRID } from "./guides";
import { measureNode } from "./measureNode";
import { flowLike, isGroup, type AnyNode, type NodeSeed, type Shape } from "./model/types";
import { useGraphStore } from "./store";

/**
 * The next node of a drawing: one made already joined to the node it follows,
 * from a line let go over the empty canvas, from the plus beside a node, or
 * from the keyboard.
 */

export type Side = "L" | "R" | "T" | "B";

interface Point {
  x: number;
  y: number;
}

/** What `addNode` does with a node that follows another. */
export interface NextLink extends Omit<Connection, "target"> {
  /** All the nodes, the new one last: put it where it goes. */
  place: (nodes: AnyNode[], added: AnyNode) => AnyNode[];
}

export const OPPOSITE: Record<Side, Side> = { L: "R", R: "L", T: "B", B: "T" };

/** What layout leaves between two ranks, and between two nodes of one. */
const AHEAD = 70;
const BESIDE = 40;
/** What a container keeps round what it holds: its title is at the top. */
const INSET = { side: 24, top: 40 };

/** Shapes that say "a step" and not "a choice" or "the start": the next is like it. */
const PLAIN = new Set<Shape>(["square", "round", "subroutine", "hexagon"]);

/** What follows a node, or null where nothing does: a family laid out by itself, an end. */
export function seedAfter(node: AnyNode): NodeSeed | null {
  const { kind } = useGraphStore.getState();
  switch (node.type) {
    case "shape":
      if (!flowLike(kind)) return null;
      return {
        type: "shape",
        shape:
          !node.data.img && !node.data.icon && PLAIN.has(node.data.shape)
            ? node.data.shape
            : kind === "agentflow"
              ? "round"
              : "square",
      };
    case "group":
      if (flowLike(kind)) return { type: "shape", shape: "square" };
      return kind === "state" ? { type: "state", stateType: "normal" } : null;
    case "state":
      return node.data.stateType === "end" ? null : { type: "state", stateType: "normal" };
    case "entity":
      return { type: "entity" };
    case "class":
      return { type: "class" };
    case "service":
    case "junction":
      return { type: "service", icon: "server" };
    case "c4":
      return {
        type: "c4",
        c4Shape: node.data.c4Shape === "person" ? "system" : node.data.c4Shape,
      };
    case "requirement":
      return { type: "requirement", reqType: "requirement" };
    case "ucactor":
      return { type: "uccase", shape: "ellipse" };
    case "uccase":
      return { type: "uccase", shape: node.data.shape };
    default:
      return null;
  }
}

/** The way a diagram runs, which is the side the next node is on when none is asked for. */
export function sideAhead(): Side {
  const direction = useGraphStore.getState().direction;
  return ({ LR: "R", RL: "L", BT: "T" } as Record<string, Side>)[direction] ?? "B";
}

const touches = (a: Box, b: Box, gap: number) =>
  a.x < b.x + b.w + gap &&
  b.x < a.x + a.w + gap &&
  a.y < b.y + b.h + gap &&
  b.y < a.y + a.h + gap;

const holds = (b: Box, p: Point) =>
  p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

/** A free place beside a node: straight ahead, or as little to one side as clears the rest. */
export function placeBeside(
  from: Box,
  side: Side,
  size: { width: number; height: number },
  taken: Box[],
): Point {
  const flat = side === "L" || side === "R";
  const ahead = {
    L: { x: from.x - AHEAD - size.width, y: from.y + (from.h - size.height) / 2 },
    R: { x: from.x + from.w + AHEAD, y: from.y + (from.h - size.height) / 2 },
    T: { x: from.x + (from.w - size.width) / 2, y: from.y - AHEAD - size.height },
    B: { x: from.x + (from.w - size.width) / 2, y: from.y + from.h + AHEAD },
  }[side];
  const step = (flat ? size.height : size.width) + BESIDE;
  for (let i = 0; i < 200; i++) {
    // Straight on, then one place after it, one before it, two after it…
    const by = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * step;
    const at = {
      x: Math.round(ahead.x + (flat ? 0 : by)),
      y: Math.round(ahead.y + (flat ? by : 0)),
    };
    const box = { ...at, w: size.width, h: size.height };
    if (!taken.some((other) => touches(box, other, BESIDE / 2))) return at;
  }
  return { x: Math.round(ahead.x), y: Math.round(ahead.y) };
}

/** A container and those round it made to hold `box`, what they hold left where it is. */
function grown(nodes: AnyNode[], id: string | undefined, box: Box): AnyNode[] {
  let inner = box;
  let all = nodes;
  for (let at = id; at; at = all.find((n) => n.id === at)?.parentId) {
    const was = absoluteBoxes(all).get(at);
    if (!was) break;
    const x = Math.min(was.x, inner.x - INSET.side);
    const y = Math.min(was.y, inner.y - INSET.top);
    const right = Math.max(was.x + was.w, inner.x + inner.w + INSET.side);
    const bottom = Math.max(was.y + was.h, inner.y + inner.h + INSET.side);
    const now = { x, y, w: right - x, h: bottom - y };
    const [dx, dy] = [was.x - x, was.y - y];
    if (dx || dy || now.w !== was.w || now.h !== was.h) {
      all = all.map((n) => {
        if (n.id === at) {
          return {
            ...n,
            position: { x: n.position.x - dx, y: n.position.y - dy },
            width: now.w,
            height: now.h,
            style: { ...n.style, width: now.w, height: now.h },
          } as AnyNode;
        }
        return n.parentId === at
          ? ({ ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } as AnyNode)
          : n;
      });
    }
    inner = now;
  }
  return all;
}

/** The innermost container at a point. */
function groupAt(nodes: AnyNode[], boxes: Map<string, Box>, at: Point): string | undefined {
  let found: { id: string; area: number } | undefined;
  for (const n of nodes) {
    const box = isGroup(n) ? boxes.get(n.id) : undefined;
    if (!box || !holds(box, at)) continue;
    if (!found || box.w * box.h < found.area) found = { id: n.id, area: box.w * box.h };
  }
  return found?.id;
}

/**
 * Make the node that follows `from`, and join the two: on a side of it, or in
 * the middle of `at`, where a line was let go.
 */
export function addNext(from: string, where: Side | { at: Point; side: Side }): boolean {
  const s = useGraphStore.getState();
  const source = s.nodes.find((n) => n.id === from);
  const seed = source && seedAfter(source);
  if (!source || !seed || s.unsupported) return false;
  const side = typeof where === "string" ? where : where.side;
  s.addNode(
    seed,
    { x: 0, y: 0 },
    {
      source: from,
      sourceHandle: side,
      targetHandle: OPPOSITE[side],
      place: (nodes, added) => {
        const others = nodes.filter((n) => n.id !== added.id);
        const boxes = absoluteBoxes(others);
        const size = measureNode(added);
        let at: Point;
        let parent: string | undefined;
        if (typeof where === "string") {
          // Round the containers it is in, which make room for it, and clear of the rest.
          const round = new Set<string>();
          for (let p = source.parentId; p; p = others.find((n) => n.id === p)?.parentId)
            round.add(p);
          const lanes = s.kind === "swimlane";
          at = placeBeside(
            boxes.get(from)!,
            side,
            size,
            others.flatMap((n) =>
              round.has(n.id) || n.id === from || (lanes && isGroup(n)) ? [] : boxes.get(n.id)!,
            ),
          );
          const middle = { x: at.x + size.width / 2, y: at.y + size.height / 2 };
          // Across the lanes is the lane there; out past the last is still in this one.
          parent = (lanes ? groupAt(others, boxes, middle) : undefined) ?? source.parentId;
        } else {
          const snap = (v: number) => Math.round(v / GRID) * GRID;
          at = { x: snap(where.at.x - size.width / 2), y: snap(where.at.y - size.height / 2) };
          parent = groupAt(others, boxes, where.at);
        }
        const box = { ...at, w: size.width, h: size.height };
        const roomy = grown(others, parent, box);
        const base = parent ? absoluteBoxes(roomy).get(parent)! : { x: 0, y: 0 };
        return [
          ...roomy,
          {
            ...added,
            position: { x: at.x - base.x, y: at.y - base.y },
            ...(parent ? { parentId: parent } : {}),
          } as AnyNode,
        ];
      },
    },
  );
  const made = useGraphStore.getState().nodes.at(-1);
  if (made) void beginNaming(made.id);
  return true;
}

/** Alt+Shift and an arrow, on the one node picked. */
export function addNextByKey(key: string): void {
  const picked = useGraphStore.getState().nodes.filter((n) => n.selected);
  const side = ({ ArrowUp: "T", ArrowRight: "R", ArrowDown: "B" } as Record<string, Side>)[key];
  if (picked.length === 1) addNext(picked[0].id, side ?? "L");
}

/** Its name, open to be typed over, once it is drawn. */
async function beginNaming(id: string): Promise<void> {
  for (let frame = 0; frame < 60; frame++) {
    await new Promise(requestAnimationFrame);
    const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
    if (!el) continue;
    const field = el.querySelector("textarea");
    if (field && field === document.activeElement) {
      field.select();
      // A menu that is closing gives the focus back to what had it.
      await new Promise(requestAnimationFrame);
      if (field === document.activeElement) return;
    } else if (field) field.focus();
    else {
      // Every family opens its name on a double click, each on its own element.
      const on = el.querySelector(".table-title") ?? el.firstElementChild;
      on?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    }
  }
}
