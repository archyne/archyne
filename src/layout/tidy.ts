/**
 * Tidying a drawing without redrawing it.
 *
 * Auto-layout answers "where should everything go?" and forgets where it was.
 * Somebody who has spent ten minutes placing boxes is asking something
 * smaller: the two that ended up on top of each other, the one that sits six
 * pixels below its row. So this moves as little as it can, and never changes
 * who is left of whom:
 *
 *   1. boxes *nearly* in line are put in line, on their centres or an edge;
 *   2. boxes on top of each other are parted, by the shorter way out;
 *   3. a group grows to hold what is in it, and never shrinks.
 *
 * What is already right is left alone, to the pixel: boxes in line move
 * together or not at all, boxes that touch go on touching, and a drawing
 * tidied twice is the drawing tidied once. A locked node does not move, nor
 * does anything inside a locked group.
 *
 * Pure: nodes in, places out. The store applies them.
 */
import { boxOf, type Box } from "../boxes";
import { isLocked } from "../model/order";
import type { PositionMap } from "../model/positions";
import { isGroup, type AnyNode } from "../model/types";

/** Out of line by no more than this is taken for an accident of the hand. */
export const NEAR = 16;
/** The room left between two boxes that were on top of each other. */
export const ROOM = 24;
/** A pixel either way is rounding: a centre can fall on a half. */
const EXACT = 1;
/** What a group keeps round its contents, as `elk.padding` has it. */
const INSET = { top: 40, side: 16 };

type Axis = "x" | "y";
const AXES: Axis[] = ["x", "y"];
const start = (b: Box, a: Axis) => (a === "x" ? b.x : b.y);
const length = (b: Box, a: Axis) => (a === "x" ? b.w : b.h);
/** The three lines a box can be in line on: its middle, then its two edges. */
const LINES = [0.5, 0, 1];
const lineOf = (b: Box, a: Axis, at: number) => start(b, a) + length(b, a) * at;

interface Item {
  id: string;
  /** Where the drawing had it. */
  from: Box;
  /** Where this pass found it: who is left of whom, and how close may be. */
  was: Box;
  box: Box;
  fixed: boolean;
}

/** How far apart two boxes are along an axis; negative when they overlap on it. */
const gap = (p: Box, q: Box, a: Axis) =>
  Math.max(start(p, a), start(q, a)) -
  Math.min(start(p, a) + length(p, a), start(q, a) + length(q, a));

/** How far apart they are at all: they overlap only if they do on both axes. */
const apart = (p: Box, q: Box) => Math.max(gap(p, q, "x"), gap(p, q, "y"));

/**
 * How far apart two boxes have to end up: parted if they were on top of each
 * other, and otherwise no closer than they were, up to that same room.
 */
function needed(p: Item, q: Item): number {
  const before = apart(p.was, q.was);
  return before < -EXACT ? ROOM : Math.min(ROOM, Math.max(0, before));
}

/** The boxes that move together along one axis, being in line across it. */
class Units {
  private of: number[];
  constructor(
    private items: Item[],
    private axis: Axis,
  ) {
    this.of = items.map((_, i) => i);
    for (const at of LINES) {
      const order = items
        .map((it, i) => ({ i, v: lineOf(it.box, axis, at) }))
        .sort((p, q) => p.v - q.v);
      for (let k = 1; k < order.length; k++)
        if (order[k].v - order[k - 1].v <= EXACT) this.join(order[k].i, order[k - 1].i);
    }
  }
  id = (i: number) => this.of[i];
  members = (unit: number) => this.items.filter((_, i) => this.of[i] === unit);
  fixed = (unit: number) => this.members(unit).some((it) => it.fixed);
  join(i: number, j: number) {
    const [from, to] = [this.of[i], this.of[j]];
    if (from !== to) this.of = this.of.map((u) => (u === from ? to : u));
  }
  /** On its own from here on: it cannot be parted from its line otherwise. */
  leave(i: number) {
    this.of[i] = Math.max(...this.of) + 1;
  }
  shift(unit: number, by: number) {
    for (const it of this.members(unit)) it.box[this.axis] += by;
  }
}

/** Put what is nearly in line in line. True when something moved. */
function straighten(items: Item[], axis: Axis): boolean {
  const units = new Units(items, axis);
  const refused = new Set<string>();
  let moved = false;

  for (;;) {
    // The longest line there is to make, then the one that moves things least.
    let best: { at: number; inLine: number[]; cost: number } | null = null;
    for (const at of LINES) {
      const order = items
        .map((it, i) => ({ i, v: lineOf(it.box, axis, at) }))
        .sort((p, q) => p.v - q.v);
      for (let lo = 0, hi = 0; lo < order.length; lo++) {
        hi = Math.max(hi, lo);
        while (hi + 1 < order.length && order[hi + 1].v - order[lo].v <= NEAR) hi++;
        const inLine = order.slice(lo, hi + 1).map((o) => o.i);
        if (new Set(inLine.map(units.id)).size < 2) continue;
        if (refused.has(`${at}:${inLine.join()}`)) continue;
        const cost = order[hi].v - order[lo].v;
        if (
          !best ||
          inLine.length > best.inLine.length ||
          (inLine.length === best.inLine.length && cost < best.cost)
        )
          best = { at, inLine, cost };
      }
    }
    if (!best) return moved;

    // The others come to the one that is held, or else to the most of them.
    const { at, inLine } = best;
    const byUnit = new Map<number, number>();
    for (const i of inLine) if (!byUnit.has(units.id(i))) byUnit.set(units.id(i), i);
    const weight = (u: number) => (units.fixed(u) ? 1e9 : 0) + units.members(u).length;
    const [anchor, ...rest] = [...byUnit.keys()].sort((u, v) => weight(v) - weight(u));
    const line = lineOf(items[byUnit.get(anchor)!].box, axis, at);

    let joined = false;
    for (const unit of rest) {
      if (units.fixed(unit)) continue;
      const i = byUnit.get(unit)!;
      const by = line - lineOf(items[i].box, axis, at);
      const movers = new Set(units.members(unit));
      const others = items.filter((it) => !movers.has(it));
      const tight = () => {
        let worst = 0;
        for (const p of movers)
          for (const q of others) worst += Math.max(0, needed(p, q) - apart(p.box, q.box));
        return worst;
      };
      // Not at the price of two boxes on top of each other.
      const before = tight();
      units.shift(unit, by);
      if (tight() > before + 0.01) {
        units.shift(unit, -by);
        continue;
      }
      units.join(i, byUnit.get(anchor)!);
      joined = true;
      if (Math.abs(by) > 0.01) moved = true;
    }
    if (!joined) refused.add(`${at}:${inLine.join()}`);
  }
}

/** Part what is on top of each other. True when something moved. */
function part(items: Item[]): boolean {
  const units = { x: new Units(items, "x"), y: new Units(items, "y") };
  const pairs: Array<[number, number, number]> = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (!items[i].fixed || !items[j].fixed) pairs.push([i, j, needed(items[i], items[j])]);

  let moved = false;
  // Pushing one pair apart can push another together, so it goes round until
  // nothing is left to push. A crowd with no way out is settled below.
  const rounds = Math.max(20, Math.min(400, Math.round(4e7 / Math.max(1, pairs.length))));
  for (let round = 0; round < rounds; round++) {
    let pushed = false;
    for (const [i, j, need] of pairs) {
      const [p, q] = [items[i], items[j]];
      if (need - apart(p.box, q.box) <= 0.5) continue;
      const push = (a: Axis) => need - gap(p.box, q.box, a);
      const can = (a: Axis) => {
        const [u, v] = [units[a].id(i), units[a].id(j)];
        return u !== v && !(units[a].fixed(u) && units[a].fixed(v));
      };
      let axis = push("x") < push("y") ? AXES[0] : AXES[1];
      if (!can(axis)) {
        const other: Axis = axis === "x" ? "y" : "x";
        if (can(other)) axis = other;
        else units[axis].leave(p.fixed ? j : i);
      }
      const moves = units[axis];
      if (!can(axis)) moves.leave(p.fixed ? j : i);
      const [u, v] = [moves.id(i), moves.id(j)];
      const by = push(axis);
      // Who was first stays first; the smaller of the two gives way more.
      const middle = (it: Item) => lineOf(it.was, axis, 0.5);
      const sign = middle(p) <= middle(q) ? 1 : -1;
      const [m, n] = [moves.members(u).length, moves.members(v).length];
      const share = moves.fixed(u) ? 0 : moves.fixed(v) ? 1 : n / (m + n);
      if (share > 0) moves.shift(u, -sign * by * share);
      if (share < 1) moves.shift(v, sign * by * (1 - share));
      pushed = moved = true;
    }
    if (!pushed) return moved;
  }

  // One after another in reading order, each moved on until it is clear of
  // those before it. Always onwards, so it ends.
  const placed = items.filter((it) => it.fixed);
  const queue = items
    .filter((it) => !it.fixed)
    .sort((p, q) => p.box.y - q.box.y || p.box.x - q.box.x);
  for (const it of queue) {
    for (;;) {
      const hit = placed.find((q) => needed(it, q) - apart(it.box, q.box) > 0.5);
      if (!hit) break;
      const need = needed(it, hit);
      const right = start(hit.box, "x") + hit.box.w + need - it.box.x;
      const down = start(hit.box, "y") + hit.box.h + need - it.box.y;
      if (right < down) it.box.x += right;
      else it.box.y += down;
    }
    placed.push(it);
  }
  return moved;
}

/** One level of the drawing: what shares a parent. */
function settle(items: Item[]): void {
  // Parting two boxes can bring another nearly into line, so both again; it
  // settles in two or three, and always ends on nothing overlapping.
  for (let pass = 0; pass < 8; pass++) {
    for (const it of items) {
      if (pass > 0) it.box = { ...it.box, x: Math.round(it.box.x), y: Math.round(it.box.y) };
      it.was = { ...it.box };
    }
    const straight = [straighten(items, "x"), straighten(items, "y")].some(Boolean);
    const parted = part(items);
    if (!straight && !parted) return;
  }
}

/** Where each node that has to move goes, and the size of a group that grew. */
export function tidy(nodes: AnyNode[]): PositionMap {
  const inside = new Map<string | undefined, AnyNode[]>();
  const known = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    const parent = n.parentId && known.has(n.parentId) ? n.parentId : undefined;
    inside.set(parent, [...(inside.get(parent) ?? []), n]);
  }
  const out: PositionMap = {};

  /** Tidy what `parent` holds; answers with how the parent has to grow. */
  const level = (parent: AnyNode | undefined): Box | null => {
    const items = (inside.get(parent?.id) ?? []).map((n): Item => {
      const was = boxOf(n);
      const fixed = isLocked(n);
      // From the inside out: a group is as big as what it holds needs.
      const grown = isGroup(n) && !fixed ? level(n) : null;
      return { id: n.id, from: was, was, box: grown ?? { ...was }, fixed };
    });
    if (items.length === 0) return parent ? boxOf(parent) : null;
    settle(items);

    const frame = parent ? boxOf(parent) : null;
    let dx = 0;
    let dy = 0;
    if (frame) {
      // The room its contents had is kept where it was less than usual: that
      // was somebody's choice. What stuck out is taken in with the usual.
      const edge = (b: (it: Item) => Box, a: Axis, far: boolean) =>
        far
          ? Math.max(...items.map((it) => start(b(it), a) + length(b(it), a)))
          : Math.min(...items.map((it) => start(b(it), a)));
      const room = (had: number, usual: number) => (had >= 0 ? Math.min(had, usual) : usual);
      const was = (it: Item) => it.from;
      const now = (it: Item) => it.box;
      const left = room(edge(was, "x", false), INSET.side);
      const top = room(edge(was, "y", false), INSET.top);
      const right = room(frame.w - edge(was, "x", true), INSET.side);
      const bottom = room(frame.h - edge(was, "y", true), INSET.side);
      dx = Math.max(0, Math.ceil(left - edge(now, "x", false) - 0.5));
      dy = Math.max(0, Math.ceil(top - edge(now, "y", false) - 0.5));
      // A held node keeps its place in the group, so the group cannot grow
      // back over it: the rest is as it is.
      if (items.some((it) => it.fixed)) dx = dy = 0;
      frame.x -= dx;
      frame.y -= dy;
      frame.w = Math.max(frame.w + dx, Math.round(edge(now, "x", true) + dx + right));
      frame.h = Math.max(frame.h + dy, Math.round(edge(now, "y", true) + dy + bottom));
    }

    for (const it of items) {
      const x = Math.round(it.box.x + dx);
      const y = Math.round(it.box.y + dy);
      const moved = Math.abs(x - it.from.x) >= 1 || Math.abs(y - it.from.y) >= 1;
      const grew = it.box.w > it.from.w || it.box.h > it.from.h;
      if (!moved && !grew) continue;
      out[it.id] = {
        x: moved ? x : it.from.x,
        y: moved ? y : it.from.y,
        ...(grew ? { w: it.box.w, h: it.box.h } : {}),
      };
    }
    return frame;
  };
  level(undefined);
  return out;
}
