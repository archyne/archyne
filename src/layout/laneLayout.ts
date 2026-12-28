/**
 * A swimlane diagram's layout: lanes side by side, the flow running along
 * them.
 *
 * Mermaid's `swimlane-beta` is a flowchart whose top-level subgraphs are
 * lanes. Laid out as one, it would box each lane round its own nodes
 * wherever ELK put them; a swimlane is the other way round — the lanes are
 * fixed bands across the page, each as long as the whole process, and a
 * step sits in its own lane at the point in the flow where it happens.
 *
 * So ELK ranks the steps along the flow, lanes ignored — that is the order
 * that matters — and each step is then put in its lane's band: across the
 * flow in the band, along it where ELK put it. Two steps of one lane that
 * would overlap along the flow sit side by side, and the band widens for
 * them. Steps in no lane go in a band of their own after the lanes, as
 * Mermaid gives them a lane of its own; it is not drawn.
 *
 * Top to bottom, the lanes are columns; left to right, rows.
 */
import type { AnyNode, Direction, FlowEdge } from "../model/types";
import { isGroup } from "../model/types";
import { measureNode } from "../measureNode";
import { currentFace, inFace } from "../textMetrics";
import type { PositionMap } from "../model/positions";

export const LANE = {
  /** Inside a lane, round its steps. */
  pad: 24,
  /** A lane's title strip, before its steps. */
  header: 36,
  /** Between two steps of one lane that sit side by side. */
  gap: 24,
} as const;

type Layout = (
  nodes: AnyNode[],
  edges: FlowEdge[],
  direction: Direction,
) => Promise<{ positions: PositionMap }>;

/**
 * The lanes and what is in them, or null when this is not a plain lane
 * diagram — a lane holding a subgraph of its own — which `flat` then lays
 * out as a flowchart.
 */
function lanesOf(nodes: AnyNode[]): { lanes: AnyNode[]; laneOf: Map<string, string> } | null {
  const lanes = nodes.filter((n) => isGroup(n) && !n.parentId);
  if (nodes.some((n) => isGroup(n) && n.parentId)) return null;
  const laneOf = new Map<string, string>();
  for (const n of nodes) {
    if (!isGroup(n)) laneOf.set(n.id, n.parentId ?? "");
  }
  return { lanes, laneOf };
}

export async function laneLayout(
  nodes: AnyNode[],
  edges: FlowEdge[],
  direction: Direction,
  flat: Layout,
): Promise<{ positions: PositionMap }> {
  const found = lanesOf(nodes);
  if (!found) return flat(nodes, edges, direction);
  const { lanes, laneOf } = found;
  const steps = nodes.filter((n) => !isGroup(n));
  const face = currentFace();
  // The flow, lanes ignored.
  const ranked = await flat(
    steps.map((n) => ({ ...n, parentId: undefined }) as AnyNode),
    edges,
    direction,
  );
  const across = direction === "LR" || direction === "RL";
  const size = new Map(
    steps.map((n) => {
      const stated = n.measured?.width ?? n.width;
      const m = inFace(face, () => measureNode(n, undefined, stated));
      return [n.id, { w: stated ?? m.width, h: n.measured?.height ?? n.height ?? m.height }];
    }),
  );
  /** Along the flow and across it, for a step. */
  const along = (id: string) => (across ? ranked.positions[id].x : ranked.positions[id].y);
  const length = (id: string) => (across ? size.get(id)!.w : size.get(id)!.h);
  const breadth = (id: string) => (across ? size.get(id)!.h : size.get(id)!.w);

  const start = Math.min(0, ...steps.map((n) => along(n.id)));
  const end = Math.max(0, ...steps.map((n) => along(n.id) + length(n.id)));
  const out: PositionMap = {};

  // Each lane in turn: its steps in columns where they would overlap.
  const bands = [...lanes.map((l) => l.id), ""];
  let offset = 0;
  for (const lane of bands) {
    const mine = steps
      .filter((n) => laneOf.get(n.id) === lane)
      .sort((a, b) => along(a.id) - along(b.id));
    if (lane === "" && mine.length === 0) continue;
    const columns: number[] = [];
    const column = new Map<string, number>();
    for (const n of mine) {
      let k = columns.findIndex((until) => until + LANE.gap <= along(n.id));
      if (k < 0) k = columns.push(0) - 1;
      columns[k] = along(n.id) + length(n.id);
      column.set(n.id, k);
    }
    const slot = Math.max(0, ...mine.map((n) => breadth(n.id)));
    // A lane's title is drawn at its top left: above its steps in a column,
    // above them too in a row — across the flow there, not along it.
    const crossLead = lane && across ? LANE.header : 0;
    // Along the flow, every band leaves the room, so a step in no lane stays
    // level with the steps beside it.
    const alongLead = !across && lanes.length ? LANE.header : 0;
    const width =
      crossLead +
      LANE.pad * 2 +
      Math.max(1, columns.length) * slot +
      Math.max(0, columns.length - 1) * LANE.gap;
    for (const n of mine) {
      const k = column.get(n.id)!;
      const crossAt = crossLead + LANE.pad + k * (slot + LANE.gap) + (slot - breadth(n.id)) / 2;
      const alongAt = alongLead + LANE.pad + (along(n.id) - start);
      // A lane's steps are placed inside it, as React Flow places a child.
      const base = lane ? 0 : offset;
      out[n.id] = across
        ? { x: alongAt, y: base + crossAt }
        : { x: base + crossAt, y: alongAt };
    }
    if (lane) {
      const full = alongLead + LANE.pad * 2 + (end - start);
      out[lane] = across
        ? { x: 0, y: offset, w: full, h: width }
        : { x: offset, y: 0, w: width, h: full };
    }
    offset += width;
  }
  return { positions: out };
}
