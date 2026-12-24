/**
 * What changed between two versions of a diagram, element by element.
 *
 * Semantic rather than textual: a node is the same node when it has the same
 * id, whatever line it moved to, and it has *changed* when what it says or
 * how it is drawn differs — its label, shape, colours, the group it sits in —
 * and merely *moved* when only its place on the canvas does. Reordering the
 * lines of a file, or running auto-layout, is therefore not mistaken for an
 * edit, which is what a line diff of Mermaid would report.
 *
 * A connection has no identity of its own in Mermaid (its id is the order it
 * was written in), so it is keyed the way the waypoints comment keys it: by
 * its two ends, plus which of the connections between those two ends it is.
 *
 * Pure: no DOM, no store. `history/compare.ts` turns the result into a picture.
 *
 * Not `ai/changes.ts`, which answers a narrower question — what a Generate
 * turn added, removed or renamed, in words for the conversation. This one has
 * to see a recolouring, a shape swapped, a node dragged into another group.
 */
import type { AnyNode, FlowEdge } from "../model/types";

export type Change = "added" | "removed" | "changed" | "moved" | "same";

export interface DiffGraph {
  nodes: AnyNode[];
  edges: FlowEdge[];
}

export interface GraphDiff {
  /** By node id, every node of either version. */
  nodes: Map<string, Change>;
  /** By `edgeKey`, every connection of either version. */
  edges: Map<string, Change>;
  counts: Record<Exclude<Change, "same">, number>;
}

/**
 * Fields that describe the whole diagram, copied onto each node for the
 * canvas's convenience. A change to one is a change to the diagram, not to
 * every node in it.
 */
const DIAGRAM_WIDE = new Set(["direction"]);

/** Stable JSON: object keys sorted, so two equal values print the same. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** What a node says and how it is drawn — not where. */
function content(node: AnyNode): string {
  const data = Object.fromEntries(
    Object.entries((node.data ?? {}) as Record<string, unknown>).filter(
      ([k]) => !DIAGRAM_WIDE.has(k),
    ),
  );
  return stable({ type: node.type, parent: node.parentId ?? null, data });
}

/** Where a node is and how big, to the pixel. */
function place(node: AnyNode): string {
  const size = node as { width?: number; height?: number };
  return stable({
    x: Math.round(node.position.x),
    y: Math.round(node.position.y),
    w: size.width === undefined ? null : Math.round(size.width),
    h: size.height === undefined ? null : Math.round(size.height),
  });
}

/** A connection's identity across versions: its ends, and which of theirs it is. */
export function edgeKeys(edges: FlowEdge[]): Map<string, FlowEdge> {
  const seen = new Map<string, number>();
  const out = new Map<string, FlowEdge>();
  for (const edge of edges) {
    const pair = `${edge.source}>${edge.target}`;
    const k = seen.get(pair) ?? 0;
    seen.set(pair, k + 1);
    out.set(`${pair}#${k}`, edge);
  }
  return out;
}

/** What a connection says and how it is drawn — not its route. */
function edgeContent(edge: FlowEdge): string {
  const { points: _points, ...data } = (edge.data ?? {}) as Record<string, unknown>;
  return stable({ type: edge.type, data });
}

/**
 * `layout: false` when either version was laid out by ELK rather than placed
 * by hand: two automatic layouts of nearly the same graph differ everywhere,
 * and every node would be reported as moved.
 */
export function diffGraphs(
  before: DiffGraph,
  after: DiffGraph,
  { layout = true }: { layout?: boolean } = {},
): GraphDiff {
  const counts = { added: 0, removed: 0, changed: 0, moved: 0 };
  const nodes = new Map<string, Change>();
  const was = new Map(before.nodes.map((n) => [n.id, n]));
  const now = new Map(after.nodes.map((n) => [n.id, n]));

  for (const [id, node] of now) {
    const old = was.get(id);
    let change: Change;
    if (!old) change = "added";
    else if (content(old) !== content(node)) change = "changed";
    else if (layout && place(old) !== place(node)) change = "moved";
    else change = "same";
    nodes.set(id, change);
    if (change !== "same") counts[change]++;
  }
  for (const id of was.keys()) {
    if (now.has(id)) continue;
    nodes.set(id, "removed");
    counts.removed++;
  }

  const edges = new Map<string, Change>();
  const oldEdges = edgeKeys(before.edges);
  const newEdges = edgeKeys(after.edges);
  for (const [key, edge] of newEdges) {
    const old = oldEdges.get(key);
    const change: Change = !old
      ? "added"
      : edgeContent(old) !== edgeContent(edge)
        ? "changed"
        : "same";
    edges.set(key, change);
    if (change !== "same") counts[change]++;
  }
  for (const key of oldEdges.keys()) {
    if (newEdges.has(key)) continue;
    edges.set(key, "removed");
    counts.removed++;
  }

  return { nodes, edges, counts };
}

/** Whether two versions differ at all, element by element. */
export function anyChange(diff: GraphDiff): boolean {
  return Object.values(diff.counts).some((n) => n > 0);
}

/**
 * One graph that shows both versions: the newer one as it is, with what the
 * older one had and the newer one lost put back where it used to be. Removed
 * connections come back only between nodes that are in the picture; a removed
 * node whose group survived keeps it, and one whose group is gone too keeps
 * the old group, which is itself put back.
 *
 * Removed connections get fresh ids (`removed:` + the old id), since the old
 * ids are positional and may collide with the newer version's.
 */
export function mergeForPicture(
  before: DiffGraph,
  after: DiffGraph,
  diff: GraphDiff,
): DiffGraph & { edgeIds: Map<string, string> } {
  const removed = before.nodes.filter((n) => diff.nodes.get(n.id) === "removed");
  const nodes = [...after.nodes, ...removed];
  const present = new Set(nodes.map((n) => n.id));

  const edgeIds = new Map<string, string>();
  const edges: FlowEdge[] = [];
  for (const [key, edge] of edgeKeys(after.edges)) {
    edges.push(edge);
    edgeIds.set(key, edge.id);
  }
  for (const [key, edge] of edgeKeys(before.edges)) {
    if (diff.edges.get(key) !== "removed") continue;
    if (!present.has(edge.source) || !present.has(edge.target)) continue;
    const id = `removed:${edge.id}`;
    edges.push({ ...edge, id });
    edgeIds.set(key, id);
  }
  // Every group before what it contains, at any depth — a child listed ahead
  // of its parent is placed against a parent that does not exist yet.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depth = (node: AnyNode): number => {
    let d = 0;
    for (let p = node.parentId; p && byId.has(p) && d < 64; p = byId.get(p)!.parentId) d++;
    return d;
  };
  const ordered = [...nodes].sort((a, b) => depth(a) - depth(b));
  return { nodes: ordered, edges, edgeIds };
}
