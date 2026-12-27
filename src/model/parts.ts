import { flowLike, isGroup } from "./types";
import type { AnyNode, ClassDefs, DiagramKind, FlowEdge, SeqItem } from "./types";
import { freeLinkId } from "./linkStyle";
import type { NodeStyle } from "./nodeStyle";

/**
 * Part of a diagram, taken out of it and put into it — or into another.
 *
 * One rule holds the two halves together: whatever taking a part removes,
 * placing it brings back. A group comes with what it holds, a branch with its
 * ideas, a column with its cards; only a connection to something left behind
 * is lost, as it has one end.
 */
export interface Part {
  kind: DiagramKind;
  /** Those outside a taken group stand where they stood on the canvas. */
  nodes: AnyNode[];
  edges: FlowEdge[];
  /** A sequence diagram's rows about these participants and no others. */
  items: SeqItem[];
  classDefs: ClassDefs;
}

/** What a part is placed into. */
export interface Whole {
  kind: DiagramKind;
  nodes: AnyNode[];
  edges: FlowEdge[];
  seqItems: SeqItem[];
  classDefs: ClassDefs;
}

const PLACEABLE = new Set<DiagramKind>([
  "flowchart",
  "swimlane",
  "agentflow",
  "state",
  "er",
  "class",
  "sequence",
  "architecture",
  "c4",
  "requirement",
  "usecase",
  "mindmap",
  "timeline",
  "kanban",
]);

/**
 * Whether a family's nodes can be placed. The others are edited a line at a
 * time, and a node of theirs says nothing without the lines round it.
 */
export const canPlace = (kind: DiagramKind): boolean => PLACEABLE.has(kind);

/** Whether a part of one family means anything in another. */
export const fits = (part: Part, kind: DiagramKind): boolean =>
  part.kind === kind || (flowLike(part.kind) && flowLike(kind));

/** These nodes, and all that is in them: what goes when they go. */
export function withContents(
  { kind, nodes, edges }: Pick<Whole, "kind" | "nodes" | "edges">,
  ids: Iterable<string>,
): Set<string> {
  const all = new Set(ids);
  for (let size = -1; size !== all.size;) {
    size = all.size;
    for (const n of nodes) {
      if (n.parentId && all.has(n.parentId)) all.add(n.id);
      if (n.type === "kbcard" && all.has(n.data.column)) all.add(n.id);
    }
    if (kind === "mindmap") for (const e of edges) if (all.has(e.source)) all.add(e.target);
  }
  return all;
}

/** Where a node stands on the canvas, whatever groups it is in. */
export function standing(node: AnyNode, byId: Map<string, AnyNode>): { x: number; y: number } {
  let { x, y } = node.position;
  for (
    let p = node.parentId && byId.get(node.parentId);
    p;
    p = p.parentId && byId.get(p.parentId)
  ) {
    x += p.position.x;
    y += p.position.y;
  }
  return { x, y };
}

/** The nodes named, out of any group that is not among them, standing where they stood. */
export function nodesOf(nodes: AnyNode[], ids: Set<string>): AnyNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes
    .filter((n) => ids.has(n.id))
    .map((n) =>
      n.parentId && !ids.has(n.parentId)
        ? ({
            ...n,
            parentId: undefined,
            extent: undefined,
            position: standing(n, byId),
          } as AnyNode)
        : n,
    );
}

/** The part these nodes make, or nothing when there are none. */
export function takePart(from: Whole, ids: Iterable<string>): Part | null {
  const all = withContents(from, ids);
  // One region of a composite state is not a thing on its own.
  for (const n of from.nodes) {
    if (isGroup(n) && n.data.region && !(n.parentId && all.has(n.parentId))) all.delete(n.id);
  }
  const nodes = nodesOf(from.nodes, all);
  if (nodes.length === 0) return null;
  const edges = from.edges.filter((e) => all.has(e.source) && all.has(e.target));
  const links = new Set(edges.map((e) => e.id));
  const named = new Set([
    ...nodes.flatMap((n) => (n.data.classes as string[] | undefined) ?? []),
    ...edges.flatMap((e) => e.data?.link?.classes ?? []),
  ]);
  return structuredClone({
    kind: from.kind,
    nodes,
    edges,
    items: from.seqItems.filter((it) =>
      it.kind === "message"
        ? links.has(it.edgeId)
        : it.kind === "note" && all.has(it.a) && (!it.b || all.has(it.b)),
    ),
    classDefs: Object.fromEntries(
      Object.entries(from.classDefs).filter(([name]) => named.has(name)),
    ),
  });
}

/**
 * A sequence diagram's rows without these participants. A note over one that
 * is gone would bring it back: Mermaid makes a participant of any name.
 */
export function rowsWithout(items: SeqItem[], gone: Set<string>): SeqItem[] {
  return items.flatMap((it): SeqItem[] => {
    if (it.kind === "active") return gone.has(it.actor) ? [] : [it];
    if (it.kind !== "note") return [it];
    const { b, ...note } = it;
    const over = [it.a, ...(b ? [b] : [])].filter((id) => !gone.has(id));
    if (!over.length) return [];
    return over.length === (b ? 2 : 1) ? [it] : [{ ...note, a: over[0] }];
  });
}

const STEP = 36;

/**
 * The diagram with the part in it, selected.
 *
 * Each node keeps its id where that is free — so that what was cut comes back
 * as it was — and the part its place, a step aside for each copy already there.
 */
export function placePart(part: Part, into: Whole, edgeId: (i: number) => string): Whole {
  const { kind } = into;
  const { nodes, edges, items, classDefs } = structuredClone(part);

  const taken = new Set(into.nodes.map((n) => n.id));
  const idOf = new Map<string, string>();
  for (const { id } of nodes) {
    let free = id;
    for (let i = 2; taken.has(free); i++) free = `${id}_${i}`;
    taken.add(free);
    idOf.set(id, free);
  }

  const there = new Map(into.nodes.map((n) => [n.id, n]));
  const filled = new Set(
    into.nodes.map((n) => {
      const { x, y } = standing(n, there);
      return `${Math.round(x)},${Math.round(y)}`;
    }),
  );
  const tops = nodes.filter((n) => !n.parentId);
  const upright = kind === "sequence" ? 0 : 1;
  let step = 0;
  while (
    tops.some(({ position: { x, y } }) =>
      filled.has(`${Math.round(x + step)},${Math.round(y + step * upright)}`),
    )
  ) {
    step += STEP;
  }

  // A box round participants is told by its number: another's is another's.
  const boxes = into.nodes.flatMap((n) =>
    n.type === "participant" && n.data.box ? [n.data.box] : [],
  );
  const nextBox = 1 + Math.max(-1, ...boxes.map((b) => b.index));
  const column = into.nodes.find((n) => n.type === "kbcolumn")?.id;
  const moved = new Map<object, object>();

  const placed = nodes.map((n) => {
    const id = idOf.get(n.id)!;
    const node = { ...n, id, selected: true } as AnyNode;
    if (n.parentId) node.parentId = idOf.get(n.parentId);
    else node.position = { x: n.position.x + step, y: n.position.y + step * upright };
    // A requirement's name is its id: the copy is saved as `speed_2`, so it
    // has to be shown as that too, not as the `speed` it came from.
    if (node.type === "requirement") node.data.label = id;
    // A copy is there to be put somewhere.
    const style = node.data.style as NodeStyle | undefined;
    if (style?.locked) node.data.style = { ...style, locked: undefined };
    if (isGroup(node) && node.data.subgraphId) node.data.subgraphId = id;
    if (node.type === "kbcard") {
      const home = node.data.column;
      node.data.column =
        idOf.get(home) ?? (there.get(home)?.type === "kbcolumn" ? home : (column ?? home));
    }
    if (node.type === "tlperiod" && node.data.section) {
      const home = node.data.section;
      node.data.section = idOf.get(home) ?? (there.has(home) ? home : null);
    }
    if (node.type === "note" && node.data.target) {
      const about = node.data.target;
      node.data.target = idOf.get(about) ?? (there.has(about) ? about : undefined);
    }
    if (node.type === "participant") {
      // Made and unmade by a message at a place in the rows it no longer has.
      delete node.data.created;
      delete node.data.destroyed;
      const box = node.data.box;
      if (box) {
        const same = boxes.find((b) => b.index === box.index && b.name === box.name);
        if (!moved.has(box)) moved.set(box, same ?? { ...box, index: box.index + nextBox });
        node.data.box = moved.get(box) as typeof box;
      }
    }
    return node;
  });

  const loose = new Set(placed.filter((n) => !n.parentId).map((n) => n.id));
  const edgeOf = new Map<string, string>();
  const links: FlowEdge[] = [];
  edges.forEach((e, i) => {
    const edge = {
      ...e,
      id: edgeId(i),
      selected: false,
      source: idOf.get(e.source)!,
      target: idOf.get(e.target)!,
    };
    edgeOf.set(e.id, edge.id);
    if (edge.data) {
      // A link's name is its own: two of them would be one to Mermaid.
      if (edge.data.link?.id) {
        edge.data.link.id = freeLinkId([...into.nodes, ...placed], [...into.edges, ...links]);
      }
      edge.data.points = edge.data.points?.map((p) => ({ x: p.x + step, y: p.y + step }));
      if (!edge.data.points) delete edge.data.points;
      // `a{group}:R` is the edge of the group `a` is in; out of one, it is `a`'s.
      if (edge.data.arch) {
        if (loose.has(edge.source)) edge.data.arch.lhsGroup = false;
        if (loose.has(edge.target)) edge.data.arch.rhsGroup = false;
      }
    }
    links.push(edge);
  });

  if (kind === "mindmap") links.push(...hung(part, placed, idOf, into, edgeId, links.length));

  return {
    kind,
    nodes: [
      ...into.nodes.map((n) => (n.selected ? ({ ...n, selected: false } as AnyNode) : n)),
      ...placed,
    ],
    edges: [...into.edges.map((e) => (e.selected ? { ...e, selected: false } : e)), ...links],
    seqItems: [
      ...into.seqItems,
      ...items.map((it): SeqItem => {
        if (it.kind === "message") return { ...it, edgeId: edgeOf.get(it.edgeId)! };
        if (it.kind !== "note") return it;
        return { ...it, a: idOf.get(it.a)!, ...(it.b ? { b: idOf.get(it.b)! } : {}) };
      }),
    ],
    classDefs: { ...classDefs, ...into.classDefs },
  };
}

/**
 * What a branch hangs from: the idea picked, or beside itself when that is
 * the one just copied, or the root when none is.
 */
function hung(
  part: Part,
  placed: AnyNode[],
  idOf: Map<string, string>,
  into: Whole,
  edgeId: (i: number) => string,
  from: number,
): FlowEdge[] {
  const parentOf = new Map(into.edges.map((e) => [e.target, e.source]));
  const inPart = new Set(part.edges.map((e) => e.target));
  const picked = into.nodes.filter((n) => n.selected);
  const root = into.nodes.find((n) => n.type === "mindmap" && !parentOf.has(n.id))?.id;
  if (!root) return [];
  const tops = placed.filter(
    (n) => !inPart.has([...idOf].find(([, now]) => now === n.id)?.[0] ?? ""),
  );
  // Told by its words: an idea's id is its place, which a cut gives to another.
  const one = picked.length === 1 ? picked[0] : null;
  const itself = one && tops.some((n) => n.data.label === one.data.label);
  const parent = (itself ? parentOf.get(one.id) : one?.id) ?? root;
  return tops.map((n, i) => ({
    id: edgeId(from + i),
    source: parent,
    target: n.id,
    data: { label: "" },
  })) as FlowEdge[];
}
