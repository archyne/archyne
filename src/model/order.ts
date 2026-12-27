import type { AnyNode } from "./types";
import type { NodeStyle } from "./nodeStyle";

/** As much of a node as its place in the order asks for. */
interface Drawn {
  id: string;
  type?: string;
  parentId?: string;
  data: Record<string, unknown>;
}

const isGroup = (n: Drawn) => n.type === "group";
const styleOf = (n: Drawn) => (n.data as { style?: NodeStyle }).style;

/** Held where it is: not dragged, resized or deleted until it is let go. */
export const isLocked = (n: Drawn): boolean => styleOf(n)?.locked === true;

const depthOf = (n: Drawn): number => styleOf(n)?.z ?? 0;

/**
 * The nodes in the order they are drawn, the last on top: the file's own,
 * but for those brought to the front or sent to the back.
 *
 * A container is under everything that is not one, wherever it was sent, and
 * comes before what it holds, as both drawings need. With nothing moved these
 * are the same nodes in the same array.
 */
export function inOrder<N extends Drawn>(nodes: N[]): N[] {
  if (!nodes.some(depthOf)) return nodes;
  const byDepth = (list: N[]) => [...list].sort((a, b) => depthOf(a) - depthOf(b));
  const groups = nodes.filter((n) => isGroup(n));
  const ids = new Set(groups.map((g) => g.id));
  const within = new Map<string, N[]>();
  for (const g of groups) {
    const holder = g.parentId && ids.has(g.parentId) ? g.parentId : "";
    within.set(holder, [...(within.get(holder) ?? []), g]);
  }
  const out: N[] = [];
  const add = (holder: string) => {
    for (const g of byDepth(within.get(holder) ?? [])) {
      out.push(g);
      add(g.id);
    }
  };
  add("");
  return [...out, ...byDepth(nodes.filter((n) => !isGroup(n)))];
}

/**
 * The place in the order that puts these nodes over, or under, all the others
 * of their sort. Among themselves they keep the order they have.
 */
export function placesAt(
  end: "front" | "back",
  nodes: AnyNode[],
  ids: Set<string>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const groups of [true, false]) {
    const sort = inOrder(nodes).filter((n) => isGroup(n) === groups);
    const chosen = sort.filter((n) => ids.has(n.id));
    const rest = sort.filter((n) => !ids.has(n.id)).map(depthOf);
    const edge = end === "front" ? Math.max(0, ...rest) + 1 : Math.min(0, ...rest) - 1;
    chosen.forEach((n, i) => {
      out.set(n.id, end === "front" ? edge + i : edge - (chosen.length - 1 - i));
    });
  }
  return out;
}

/** The room kept between a container's edge and what is in it. */
const MARGIN = 20;

export interface Place {
  x: number;
  y: number;
  w?: number;
  h?: number;
}

/**
 * An arrangement that leaves the locked nodes where they are. The rest are
 * moved with the first of them, so that they stand round it as they were
 * arranged to; a second one stays put and may end up under a neighbour.
 */
export function aroundLocked(
  nodes: AnyNode[],
  places: Record<string, Place>,
): { places: Record<string, Place>; dx: number; dy: number } {
  const held = nodes.filter((n) => isLocked(n) && places[n.id]);
  if (held.length === 0) return { places, dx: 0, dy: 0 };
  const first = held.find((n) => !n.parentId);
  const dx = first ? first.position.x - places[first.id].x : 0;
  const dy = first ? first.position.y - places[first.id].y : 0;
  const top = new Set(nodes.filter((n) => !n.parentId).map((n) => n.id));
  const out: Record<string, Place> = {};
  for (const [id, p] of Object.entries(places)) {
    out[id] = top.has(id) ? { ...p, x: p.x + dx, y: p.y + dy } : p;
  }
  for (const n of held) {
    const { x, y } = n.position;
    out[n.id] = { ...out[n.id], x, y };
    // Its container was sized for where it would have gone.
    const holder = n.parentId ? out[n.parentId] : undefined;
    if (holder?.w === undefined || holder.h === undefined) continue;
    out[n.parentId!] = {
      ...holder,
      w: Math.max(holder.w, x + (n.measured?.width ?? 0) + MARGIN),
      h: Math.max(holder.h, y + (n.measured?.height ?? 0) + MARGIN),
    };
  }
  return { places: out, dx, dy };
}
