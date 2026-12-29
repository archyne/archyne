/**
 * Mindmaps: Mermaid's `mindmap`, as a tree on the canvas.
 *
 * Loaded on its own chunk, the first time a mindmap is opened (`diagram.ts`):
 * a session that never draws one never downloads this.
 *
 * Three facts about the format decide how it is handled here.
 *
 *   - **The structure is the indentation.** There are no edges in the text;
 *     a node is the child of the nearest less-indented line above it. On the
 *     canvas the parent-child links are edges, and connecting A to B makes B
 *     A's child — the one thing a connection can mean in a tree.
 *   - **Mermaid gives nodes no stable identity.** A bare line's "id" is its
 *     text, and two "Backend"s under different parents share it. So the
 *     canvas ids here are positions in the tree (`mm`, `mm.0`, `mm.0.2`):
 *     renaming a node, the commonest edit, leaves every id as it was. And a
 *     mindmap is laid out from its structure every time rather than from
 *     stored positions — which is also what Mermaid does with it, and what
 *     every mindmap tool does.
 *   - **Mermaid strips a markdown string's backticks without saying so**
 *     (`labelType` is never set on a mindmap node). Which nodes were written
 *     as markdown strings is read off the source, whose node lines come in
 *     the same depth-first order as the parsed tree.
 */
import { labelRuns } from "../markdownLabel";
import { branchAt, BRANCHES, colourAt, laidColours } from "../partColours";
import { lineSize } from "../../render/runText";
import type { AnyNode, FlowEdge, MindmapNode, MindmapShape } from "../types";
import { unplaceholder } from "./shared";
import { textMetrics } from "../../textMetrics";
import { mindmapFont } from "../../render/mindmap";

/** The root's id; every other id is its parent's plus `.index`. */
export const ROOT_ID = "mm";

/** Mermaid's node type numbers (`mindmapDb.nodeType`). */
const TYPE_SHAPE: Record<number, MindmapShape> = {
  0: "default",
  1: "rounded",
  2: "rect",
  3: "circle",
  4: "cloud",
  5: "bang",
  6: "hexagon",
};

const BRACKETS: Record<Exclude<MindmapShape, "default">, [string, string]> = {
  rect: ["[", "]"],
  rounded: ["(", ")"],
  circle: ["((", "))"],
  cloud: [")", "("],
  bang: ["))", "(("],
  hexagon: ["{{", "}}"],
};

interface RawNode {
  nodeId?: string;
  descr?: string;
  type?: number;
  class?: string;
  icon?: string;
  children?: RawNode[];
}

/**
 * Which node lines of the source were written as markdown strings, in
 * depth-first order. A node line is any line under the header that is not
 * blank, a comment, an `::icon(…)` or a `:::class` line.
 */
function markdownFlags(code: string): boolean[] {
  const flags: boolean[] = [];
  let seenHeader = false;
  for (const line of code.replace(/\r\n?/g, "\n").split("\n")) {
    const t = line.trim();
    if (!seenHeader) {
      if (/^mindmap\b/.test(t)) seenHeader = true;
      continue;
    }
    if (!t || t.startsWith("%%") || t.startsWith("::icon(") || t.startsWith(":::")) continue;
    flags.push(/"`[\s\S]*`"/.test(t));
  }
  return flags;
}

export function parseMindmap(
  db: Record<string, (...a: unknown[]) => unknown>,
  code: string,
): { nodes: MindmapNode[]; edges: FlowEdge[] } {
  const root = db.getMindmap?.() as RawNode | null;
  const nodes: MindmapNode[] = [];
  const edges: FlowEdge[] = [];
  if (!root) return { nodes, edges };
  const markdown = markdownFlags(code);
  let order = 0;
  const own = (root.children ?? []).map((_, k) => colourAt(code, branchAt, k, BRANCHES));

  const visit = (
    raw: RawNode,
    parent: string | null,
    index: number,
    depth: number,
    branch: number,
  ) => {
    const label = unplaceholder(String(raw.descr ?? raw.nodeId ?? ""));
    const shape = TYPE_SHAPE[raw.type ?? 0] ?? "default";
    const id = parent === null ? ROOT_ID : `${parent}.${index}`;
    const explicit = raw.nodeId && raw.nodeId !== raw.descr ? String(raw.nodeId) : undefined;
    const classes = String(raw.class ?? "")
      .split(/\s+/)
      .filter(Boolean);
    nodes.push({
      id,
      type: "mindmap",
      position: { x: 0, y: 0 },
      data: {
        label,
        shape,
        depth,
        branch,
        ...(branch >= 0 ? { own: own[branch] } : {}),
        ...(depth === 1 ? { among: own.length } : {}),
        ...(markdown[order] ? { markdown: true } : {}),
        ...(raw.icon ? { icon: String(raw.icon) } : {}),
        ...(classes.length ? { classes } : {}),
        ...(explicit ? { mmId: explicit } : {}),
      },
    });
    order++;
    if (parent !== null) {
      edges.push({ id: `${parent}->${id}`, source: parent, target: id, data: { label: "" } });
    }
    (raw.children ?? []).forEach((child, i) =>
      visit(child, id, i, depth + 1, depth === 0 ? i : branch),
    );
  };
  visit(root, null, 0, 0, -1);
  return { nodes, edges };
}

/* ---------- serialize ---------- */

/** An id Mermaid accepts in front of brackets. */
/**
 * The id in front of the brackets — only when the file had one. Mermaid
 * takes `[Social]` as readily as `social[Social]`, and a file that never
 * named its nodes should not have names put into it.
 */
function writableId(node: MindmapNode): string {
  return node.data.mmId?.replace(/[^\p{L}\p{N}_-]+/gu, "_") ?? "";
}

function declaration(node: MindmapNode): string {
  const { label, markdown } = node.data;
  let shape = node.data.shape;
  // A bare line cannot hold brackets — Mermaid would read them as a shape —
  // so such a label is written in a box, the one way to keep it whole.
  if (shape === "default" && /[()[\]{}]/.test(label)) shape = "rect";
  if (shape === "default" && !markdown) return label.replace(/\n/g, " ") || " ";
  const [open, close] = BRACKETS[shape === "default" ? "rect" : shape];
  const text = label.replace(/"/g, "#quot;");
  // Quoted only when it has to be: a file written `root((Launch))` stays
  // that way, rather than every line of it changing on the first edit.
  const needsQuotes = /[()[\]{}"]|^\s|\s$/.test(label) || label.includes("\n");
  const quoted = markdown
    ? `"\`${text.replace(/`/g, "'")}\`"`
    : needsQuotes
      ? `"${text}"`
      : text;
  return `${writableId(node)}${open}${quoted}${close}`;
}

/**
 * The tree, from the edges. One root — the first node nobody points at; any
 * other parentless node is written under it, since Mermaid allows one root
 * and a node with no place in the tree would otherwise be lost. Siblings keep
 * the order of the node list, so a node added last is the last child.
 */
export function serializeMindmap(nodes: AnyNode[], edges: FlowEdge[]): string {
  const { root, children } = treeOf(nodes, edges);
  if (!root) return "mindmap\n";
  const lines = ["mindmap"];
  const seen = new Set<string>();
  const write = (node: MindmapNode, depth: number) => {
    if (seen.has(node.id)) return; // a cycle drawn by hand stops here
    seen.add(node.id);
    const indent = "  ".repeat(depth + 1);
    lines.push(indent + declaration(node));
    if (node.data.icon) lines.push(`${indent}  ::icon(${node.data.icon})`);
    if (node.data.classes?.length) lines.push(`${indent}  :::${node.data.classes.join(" ")}`);
    for (const child of children.get(node.id) ?? []) write(child, depth + 1);
  };
  write(root, 0);
  return lines.join("\n") + "\n";
}

/** The file with the colours given to its branches, each where it stands now. */
export function withColours(
  code: string,
  nodes: AnyNode[],
  _before: string,
  edges: FlowEdge[],
): string {
  const { root, children } = treeOf(nodes, edges);
  const first = (root && children.get(root.id)) ?? [];
  const among = nodes.map((n) => (n as MindmapNode).data.among).find(Boolean) ?? 0;
  return laidColours(
    code,
    branchAt,
    // An idea from deeper in the tree starts a branch, with no colour of its own yet.
    first.map((n) => (n.data.depth === 1 ? n.data.own : undefined)),
    among,
    BRANCHES,
  );
}

function treeOf(nodes: AnyNode[], edges: FlowEdge[]) {
  const minds = nodes.filter((n): n is MindmapNode => n.type === "mindmap");
  const parentOf = new Map<string, string>();
  for (const e of edges) if (!parentOf.has(e.target)) parentOf.set(e.target, e.source);
  const ids = new Set(minds.map((n) => n.id));
  const roots = minds.filter((n) => !parentOf.has(n.id) || !ids.has(parentOf.get(n.id)!));
  const root: MindmapNode | undefined = roots[0];
  for (const stray of roots.slice(1)) parentOf.set(stray.id, root.id);

  const children = new Map<string, MindmapNode[]>();
  for (const n of minds) {
    const p = parentOf.get(n.id);
    if (p && n.id !== root.id) children.set(p, [...(children.get(p) ?? []), n]);
  }
  return { root, children };
}

/* ---------- layout ---------- */

/** Type size by depth; one definition, shared with both drawings. */
export const fontFor = mindmapFont;

/** The box a node needs for its label, by shape. */
export function measureMindmap(node: MindmapNode): { w: number; h: number } {
  const font = fontFor(node.data.depth);
  const metrics = textMetrics();
  let w = 0;
  let h = 0;
  for (const line of labelRuns(node.data.label, node.data.markdown)) {
    const size = lineSize(line, font, metrics);
    w = Math.max(w, size.width);
    h += size.height;
  }
  const icon = node.data.icon ? 22 : 0;
  w += icon;
  const pad: Record<MindmapShape, [number, number]> = {
    default: [8, 6],
    rect: [16, 10],
    rounded: [18, 10],
    circle: [14, 14],
    cloud: [30, 20],
    bang: [34, 24],
    hexagon: [28, 10],
  };
  const [px, py] = pad[node.data.shape];
  let width = Math.ceil(w + px * 2);
  let height = Math.ceil(h + py * 2);
  if (node.data.shape === "circle") width = height = Math.max(width, height);
  return { w: Math.max(width, 40), h: Math.max(height, 28) };
}

const H_GAP = 56;
const V_GAP = 14;

/**
 * Where every node goes: the root in the middle, its branches split between
 * the two sides so neither is much taller than the other, and each branch a
 * tidy tree growing away from the root — children stacked, centred on their
 * parent. Returned as a positions map with sizes, top-left corners, as the
 * store's other layouts return theirs.
 */
export function layoutMindmap(
  nodes: MindmapNode[],
  edges: FlowEdge[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target) || hasParent.has(e.target)) continue;
    hasParent.add(e.target);
    kids.set(e.source, [...(kids.get(e.source) ?? []), e.target]);
  }
  const root = nodes.find((n) => !hasParent.has(n.id));
  if (!root) return out;
  const size = new Map(nodes.map((n) => [n.id, measureMindmap(n)]));

  // Height of a subtree, laid out as a column of its children.
  const span = new Map<string, number>();
  const measure = (id: string, guard = new Set<string>()): number => {
    if (guard.has(id)) return 0;
    guard.add(id);
    const own = size.get(id)!.h;
    const children = kids.get(id) ?? [];
    const sum =
      children.reduce((s, c) => s + measure(c, guard), 0) +
      V_GAP * Math.max(0, children.length - 1);
    const h = Math.max(own, sum);
    span.set(id, h);
    return h;
  };
  measure(root.id);

  // Split the first level so the two sides are about as tall as each other:
  // each branch, in written order, goes to whichever side is shorter so far,
  // right first on a tie — so two branches take a side each, and a long one
  // is answered by several short ones opposite it.
  const first = kids.get(root.id) ?? [];
  const right: string[] = [];
  const left: string[] = [];
  let rightHeight = 0;
  let leftHeight = 0;
  for (const c of first) {
    if (rightHeight <= leftHeight) {
      right.push(c);
      rightHeight += span.get(c)! + V_GAP;
    } else {
      left.push(c);
      leftHeight += span.get(c)! + V_GAP;
    }
  }

  const rs = size.get(root.id)!;
  out[root.id] = { x: -rs.w / 2, y: -rs.h / 2, w: rs.w, h: rs.h };

  const place = (
    ids: string[],
    parentEdge: number,
    centreY: number,
    dir: 1 | -1,
    guard: Set<string>,
  ) => {
    const height =
      ids.reduce((s, c) => s + span.get(c)!, 0) + V_GAP * Math.max(0, ids.length - 1);
    let y = centreY - height / 2;
    for (const id of ids) {
      if (guard.has(id)) continue;
      guard.add(id);
      const s = size.get(id)!;
      const mid = y + span.get(id)! / 2;
      const x = dir === 1 ? parentEdge + H_GAP : parentEdge - H_GAP - s.w;
      out[id] = { x, y: mid - s.h / 2, w: s.w, h: s.h };
      place(kids.get(id) ?? [], dir === 1 ? x + s.w : x, mid, dir, guard);
      y += span.get(id)! + V_GAP;
    }
  };
  const guard = new Set([root.id]);
  place(right, rs.w / 2, 0, 1, guard);
  place(left, -rs.w / 2, 0, -1, guard);

  // Anything the tree did not reach (a node with a cycle for a parent) goes
  // under the drawing rather than nowhere.
  let spare = Math.max(0, ...Object.values(out).map((p) => p.y + p.h)) + 40;
  for (const n of nodes) {
    if (out[n.id]) continue;
    const s = size.get(n.id)!;
    out[n.id] = { x: -s.w / 2, y: spare, w: s.w, h: s.h };
    spare += s.h + V_GAP;
  }
  return out;
}

/** The side of the root a node sits on, from where the layout put it. */
export function sideOf(position: { x: number }, rootX: number): "left" | "right" {
  return position.x < rootX ? "left" : "right";
}

/* ---------- the tree, for the store ---------- */

/** Who each node's parent is: the first edge into it. */
export function parentMap(edges: FlowEdge[]): Map<string, string> {
  const parent = new Map<string, string>();
  for (const e of edges) if (!parent.has(e.target)) parent.set(e.target, e.source);
  return parent;
}

/** A node and everything under it. */
export function subtree(id: string, edges: FlowEdge[]): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of edges) {
      if (out.has(e.source) && !out.has(e.target)) {
        out.add(e.target);
        grew = true;
      }
    }
  }
  return out;
}

/**
 * The id each node will have once the code written from these nodes and
 * edges is read back — so a selection can follow its node through the
 * re-parse a structural edit causes. Same walk as `serializeMindmap`.
 */
export function canonicalIds(nodes: AnyNode[], edges: FlowEdge[]): Map<string, string> {
  const minds = nodes.filter((n) => n.type === "mindmap");
  const parent = parentMap(edges);
  const known = new Set(minds.map((n) => n.id));
  const roots = minds.filter((n) => !parent.has(n.id) || !known.has(parent.get(n.id)!));
  const out = new Map<string, string>();
  if (!roots[0]) return out;
  for (const stray of roots.slice(1)) parent.set(stray.id, roots[0].id);
  const children = new Map<string, string[]>();
  for (const n of minds) {
    const p = parent.get(n.id);
    if (p && n.id !== roots[0].id) children.set(p, [...(children.get(p) ?? []), n.id]);
  }
  const walk = (id: string, as: string) => {
    if (out.has(id)) return;
    out.set(id, as);
    (children.get(id) ?? []).forEach((c, i) => walk(c, `${as}.${i}`));
  };
  walk(roots[0].id, ROOT_ID);
  return out;
}
