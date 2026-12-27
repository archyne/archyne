/**
 * What of a diagram is on screen at each step of its presentation.
 *
 * The steps are Mermaid's, said of a link: `e1@{ step: 2 }`. A link comes at its
 * step, and with it what it leads to; what it leaves from is there a step before.
 * What no step speaks of is there from the start.
 */
import { isGroup, type AnyNode, type FlowEdge } from "../model/types";

export interface Stages {
  /** How many times something is added to what is there at the start. */
  count: number;
  /** When each comes, by id: 0 is from the start. */
  nodes: Map<string, number>;
  edges: Map<string, number>;
}

/** The step of a link, when it has one Mermaid would take: 1, 2, 3… */
export function stepOf(edge: FlowEdge): number | undefined {
  const step = edge.data?.link?.meta?.step;
  return typeof step === "number" && Number.isInteger(step) && step > 0 ? step : undefined;
}

export function stagesOf(nodes: AnyNode[], edges: FlowEdge[]): Stages {
  // Numbers left out between two steps are no steps: 1, 5, 9 is three.
  const said = [...new Set(edges.flatMap((e) => stepOf(e) ?? []))].sort((a, b) => a - b);
  const at = new Map(said.map((step, i) => [step, i + 1]));
  const out: Stages = { count: said.length, nodes: new Map(), edges: new Map() };
  const first = (id: string, stage: number) =>
    out.nodes.set(id, Math.min(stage, out.nodes.get(id) ?? Infinity));
  for (const edge of edges) {
    const stage = at.get(stepOf(edge) ?? 0) ?? 0;
    out.edges.set(edge.id, stage);
    first(edge.source, Math.max(0, stage - 1));
    first(edge.target, stage);
  }
  const parent = new Map(nodes.map((n) => [n.id, n.parentId]));
  for (const node of nodes) if (!isGroup(node) && !out.nodes.has(node.id)) first(node.id, 0);
  // A frame comes with the first thing in it, and what a frame is joined by
  // brings all of it: a node of its own in there would stand on nothing.
  for (const node of nodes) {
    const stage = out.nodes.get(node.id);
    if (stage === undefined) continue;
    const seen = new Set<string>();
    for (let up = parent.get(node.id); up && !seen.has(up); up = parent.get(up)) {
      seen.add(up);
      first(up, stage);
    }
  }
  for (const node of nodes) if (!out.nodes.has(node.id)) first(node.id, 0);
  return out;
}
