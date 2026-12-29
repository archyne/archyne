import { isGroup, type AnyNode, type FlowEdge } from "../model/types";
import { stagesOf, type Stages } from "../present/steps";

/** More than this many things one at a time is a long wait: they come together. */
const MOST = 24;

/**
 * The order a drawing is built up in: its own steps when its links have any
 * (`e1@{ step: 2 }`), else along the links from where they begin, else one
 * thing after another as the file has them.
 */
export function orderOf(nodes: AnyNode[], edges: FlowEdge[]): Stages {
  const said = stagesOf(nodes, edges);
  if (said.count > 0) return said;
  return edges.length > 0 ? alongLinks(nodes, edges) : oneByOne(nodes);
}

function alongLinks(nodes: AnyNode[], edges: FlowEdge[]): Stages {
  const at = new Map<string, number>();
  const next = new Map<string, string[]>();
  const ledTo = new Set<string>();
  for (const { source, target } of edges) {
    if (source === target) continue;
    next.set(source, [...(next.get(source) ?? []), target]);
    ledTo.add(target);
  }
  const linked = nodes.map((n) => n.id).filter((id) => next.has(id) || ledTo.has(id));
  const walk = (from: string[]) => {
    for (const id of from) at.set(id, 0);
    for (let row = from; row.length > 0;) {
      const after: string[] = [];
      for (const id of row) {
        for (const to of next.get(id) ?? []) {
          if (at.has(to)) continue;
          at.set(to, at.get(id)! + 1);
          after.push(to);
        }
      }
      row = after;
    }
  };
  walk(linked.filter((id) => !ledTo.has(id)));
  // A ring has no beginning: the first of it the file names is one.
  for (const id of linked) if (!at.has(id)) walk([id]);

  // What no link reaches comes with the frame it is in, else from the start.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const above = (node: AnyNode): string[] => {
    const out: string[] = [];
    for (let up = node.parentId; up && !out.includes(up); up = byId.get(up)?.parentId)
      out.push(up);
    return out;
  };
  const stages = new Map(at);
  for (const node of nodes) {
    if (isGroup(node) || at.has(node.id)) continue;
    const frame = above(node).find((id) => at.has(id));
    stages.set(node.id, frame === undefined ? 0 : at.get(frame)!);
  }
  // And a frame with the first thing in it.
  for (const node of nodes) {
    const stage = stages.get(node.id);
    if (stage === undefined) continue;
    for (const id of above(node)) stages.set(id, Math.min(stage, stages.get(id) ?? Infinity));
  }
  for (const node of nodes) if (!stages.has(node.id)) stages.set(node.id, 0);

  return {
    count: Math.max(0, ...stages.values()),
    nodes: stages,
    // A line back to what is there already comes when both its ends are.
    edges: new Map(
      edges.map((e) => [e.id, Math.max(stages.get(e.source) ?? 0, stages.get(e.target) ?? 0)]),
    ),
  };
}

/** Slices, cards, tasks: what a line of the file says comes at once. */
function oneByOne(nodes: AnyNode[]): Stages {
  const stages = new Map<string, number>();
  const rows: string[][] = [];
  const byLine = new Map<number, string[]>();
  for (const node of nodes) {
    stages.set(node.id, 0);
    if (isGroup(node) || node.selectable === false || HELD.test(node.type ?? "")) continue;
    const line = (node.data as { line?: unknown }).line;
    const same = typeof line === "number" && line >= 0 ? byLine.get(line) : undefined;
    if (same) {
      same.push(node.id);
      continue;
    }
    const row = [node.id];
    rows.push(row);
    if (typeof line === "number" && line >= 0) byLine.set(line, row);
  }
  const each = Math.ceil(rows.length / MOST);
  rows.forEach((row, i) => {
    for (const id of row) stages.set(id, Math.floor(i / each));
  });
  return { count: Math.max(0, ...stages.values()), nodes: stages, edges: new Map() };
}

/** What the others stand on or under: axes, columns, lanes, titles. */
const HELD = /picture$|lanes$|bones$|^(kbcolumn|tlsection|tltitle|gtbranch)$/;
