/**
 * What is written at the two ends of a connection: a class diagram's `"1"` and
 * `"0..*"`.
 *
 * Beside the line and next to the box, as UML has them. The side is the one with
 * nothing on it; where both have something, it goes a little further along. They
 * are placed before the connections' names, which have the whole line to be on.
 */
import type { Rect } from "./avoid";
import type { Drawn } from "./labels";
import type { FlowEdge } from "./model/types";
import type { Point } from "./routing";
import { NODE_FONT, textMetrics } from "./textMetrics";

export interface EndLabel {
  text: string;
  /** The middle of the words. */
  at: Point;
  box: Rect;
}

const FONT = { family: NODE_FONT.family, size: 11 };
/** From the line to the words: half the widest head, and some air. */
const OFF_LINE = 10;
/** From the box to the words. */
const OFF_BOX = 3;
/** How far along the line it is tried. */
const ALONG = [0, 8, 16, 24, 32];
/** What the largest head takes: along its line, and to each side of it. */
const HEAD = { long: 18, half: 7 };

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

const covered = (box: Rect, line: Point[]): number =>
  line.filter(
    (p) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h,
  ).length;

/** Which way a route leaves its first point: level or upright, and forwards or back. */
function leaving(route: Point[]): { from: Point; level: boolean; way: number } {
  const [from] = route;
  const to = route.find((p) => p.x !== from.x || p.y !== from.y) ?? from;
  const level = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  return { from, level, way: Math.sign(level ? to.x - from.x : to.y - from.y) || 1 };
}

function headBox(route: Point[]): Rect {
  const { from, level, way } = leaving(route);
  const back = way < 0 ? HEAD.long : 0;
  return level
    ? { x: from.x - back, y: from.y - HEAD.half, w: HEAD.long, h: HEAD.half * 2 }
    : { x: from.x - HEAD.half, y: from.y - back, w: HEAD.half * 2, h: HEAD.long };
}

/** `route` starts at the end the words are for. */
function place(text: string, route: Point[], taken: Rect[], lines: Drawn[]): EndLabel {
  const { width: w, height: h } = textMetrics().measure(text, FONT);
  const { from, level, way } = leaving(route);
  let best: { at: Point; box: Rect } | null = null;
  let least = Infinity;
  for (const along of ALONG) {
    // Above a level line, to the right of an upright one; then the other side.
    for (const side of level ? [-1, 1] : [1, -1]) {
      const at = level
        ? {
            x: from.x + way * (OFF_BOX + along + w / 2),
            y: from.y + side * (OFF_LINE + h / 2),
          }
        : {
            x: from.x + side * (OFF_LINE + w / 2),
            y: from.y + way * (OFF_BOX + along + h / 2),
          };
      const box = { x: at.x - w / 2, y: at.y - h / 2, w, h };
      const cost =
        taken.reduce((sum, r) => sum + overlap(box, r), 0) +
        lines.reduce((sum, l) => sum + covered(box, l.line), 0);
      if (cost < least) {
        best = { at, box };
        least = cost;
      }
      if (cost === 0) return { text, at, box };
    }
  }
  return { text, ...best! };
}

/** Every one of them, by the connection it is on, in the order of the file. */
export function placeEnds(
  edges: FlowEdge[],
  routes: Map<string, Point[]>,
  obstacles: Rect[],
  lines: Drawn[],
): Map<string, EndLabel[]> {
  const out = new Map<string, EndLabel[]>();
  if (!edges.some((e) => e.data?.cls?.card1 || e.data?.cls?.card2)) return out;
  const taken = [...obstacles];
  for (const route of routes.values()) {
    if (route.length > 1) taken.push(headBox(route), headBox([...route].reverse()));
  }
  for (const edge of edges) {
    const route = routes.get(edge.id);
    if (!route || route.length < 2) continue;
    const { card1, card2 } = edge.data?.cls ?? {};
    const ends: EndLabel[] = [];
    if (card1) ends.push(place(card1, route, taken, lines));
    taken.push(...ends.map((e) => e.box));
    if (card2) {
      const label = place(card2, [...route].reverse(), taken, lines);
      ends.push(label);
      taken.push(label.box);
    }
    if (ends.length > 0) out.set(edge.id, ends);
  }
  return out;
}
