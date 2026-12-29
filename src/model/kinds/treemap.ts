/**
 * Treemaps on the canvas: Mermaid's `treemap-beta`, its outline laid out
 * as Mermaid lays it out — d3's squarified treemap, the same size and
 * room for each section's header — and edited in its lines
 * (`model/treemap.ts`, whose tree is built the way Mermaid builds it).
 *
 * Each section is a box with its name and total over what it holds, each
 * leaf a box as big as its value. Canvas ids are lines: `tm5` is the node
 * on line 5. A node is renamed, a leaf given another value, a node moved
 * past its sibling, added after one or inside a section, or deleted with
 * what it holds.
 */
import { hierarchy, treemap } from "d3-hierarchy";
import type { AnyNode, FlowEdge, TmBoxData } from "../types";
import type { FamilyEdit } from "../families";
import {
  addAfter,
  addInside,
  addTop,
  flatten,
  moveNode,
  nodeFill,
  readTreemap,
  removeNode,
  title,
  tree,
  withNode,
  withNodeFill,
  writeTreemap,
  type TreeNode,
} from "../treemap";
import { TM } from "../../render/treemap";
import { textMetrics } from "../../textMetrics";

export interface TmDoc {
  code: string;
}

export const tmId = (line: number) => `tm${line}`;

interface TreemapConfig {
  padding?: number;
  nodeWidth?: number;
  nodeHeight?: number;
  showValues?: boolean;
}

const FONT = '"Segoe UI", system-ui, sans-serif';

/** The largest size, from 16 down, at which a leaf's name fits across it; 0 if none does. */
function fitted(name: string, w: number, h: number): number {
  const metrics = textMetrics();
  for (let size = 16; size >= 8; size--) {
    const width = metrics.measure(name, { family: FONT, size }).width;
    if (width <= w - 4 && size * 1.7 <= h - 4) return size;
  }
  return 0;
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const config = ((db as { getConfig?(): TreemapConfig }).getConfig?.() ?? {}) as TreemapConfig;
  const doc: TmDoc = { code };
  const lines = readTreemap(code);
  const roots = tree(lines);
  const heading = title(lines);
  const top = heading ? TM.title : 0;
  const width = config.nodeWidth ? config.nodeWidth * TM.inner : TM.width;
  const height = config.nodeHeight ? config.nodeHeight * TM.inner : TM.height;
  type Item = { node?: TreeNode; children: Item[] };
  const toItem = (n: TreeNode): Item => ({ node: n, children: n.children.map(toItem) });
  const root = hierarchy<Item>({ children: roots.map(toItem) }, (d) => d.children)
    .sum((d) => (d.node && !d.children.length ? (d.node.node.value ?? 0) : 0))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const holds = (d: { children?: unknown[] }) => Boolean(d.children && d.children.length);
  const laid = treemap<Item>()
    .size([width, height])
    .paddingTop((d) => (holds(d) ? TM.header + TM.inner : 0))
    .paddingInner(config.padding ?? 10)
    .paddingLeft((d) => (holds(d) ? TM.inner : 0))
    .paddingRight((d) => (holds(d) ? TM.inner : 0))
    .paddingBottom((d) => (holds(d) ? TM.inner : 0))
    .round(true)(root);
  // A colour for each section, in the order Mermaid's ordinal scale meets
  // them: sections first, as they come in the tree, the outermost first.
  const colours = new Map<string, number>();
  const colourOf = (name: string) => {
    if (!colours.has(name)) colours.set(name, colours.size - 1);
    return colours.get(name)!;
  };
  colourOf("");
  for (const d of laid.descendants()) if (holds(d)) colourOf(d.data.node?.node.name ?? "");
  const nodes: AnyNode[] = [];
  if (heading) {
    nodes.push({
      id: "tm-title",
      type: "tmtitle",
      position: { x: 0, y: 0 },
      width,
      height: top,
      style: { width, height: top },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: { label: heading, doc },
    } as AnyNode);
  }
  const showValues = config.showValues !== false;
  // Sections first, outermost first, so what they hold is drawn over them.
  const order = [...laid.descendants()]
    .filter((d) => d.data.node)
    .sort((a, b) => Number(holds(b)) - Number(holds(a)) || a.depth - b.depth);
  for (const d of order) {
    const n = d.data.node!;
    const section = holds(d) || n.node.value === null;
    const w = d.x1 - d.x0;
    const h = d.y1 - d.y0;
    const parentName = d.parent?.data.node?.node.name ?? "";
    nodes.push({
      id: tmId(n.index),
      type: section ? "tmsection" : "tmleaf",
      position: { x: d.x0, y: d.y0 + top },
      width: w,
      height: h,
      style: { width: w, height: h },
      draggable: false,
      data: {
        label: n.node.name,
        line: n.index,
        value: n.node.value,
        total: d.value ?? 0,
        colour: section ? colourOf(n.node.name) : colourOf(parentName),
        size: section ? 12 : fitted(n.node.name, w, h),
        showValues,
        cls: n.node.cls ?? "",
        own: nodeFill(lines, n.node.cls),
        doc,
      } satisfies TmBoxData & { doc: TmDoc },
    } as AnyNode);
  }
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as TmDoc | undefined).find(Boolean);
  if (!doc) return { code: "treemap-beta\n", drop: new Set() };
  let lines = readTreemap(doc.code);
  const byLine = new Map(
    nodes.flatMap((n) =>
      n.type === "tmsection" || n.type === "tmleaf" ? [[Number(n.data.line), n] as const] : [],
    ),
  );
  const drop = new Set<number>();
  for (const t of flatten(tree(lines))) {
    const n = byLine.get(t.index);
    const name =
      n &&
      String(n.data.label)
        .replace(/[\r\n]+/g, " ")
        .trim();
    if (name && name !== t.node.name) lines = withNode(lines, t.index, { name });
    const own = (n?.data as TmBoxData | undefined)?.own;
    if (n && own !== nodeFill(lines, t.node.cls)) {
      const filled = withNodeFill(lines, t.index, own);
      lines = filled.lines;
      if (filled.gone !== undefined) drop.add(filled.gone);
    }
  }
  // A node gone takes what it holds: those lines go whatever is left of them.
  const walk = (t: TreeNode, gone: boolean) => {
    const out = gone || !byLine.has(t.index);
    if (out) drop.add(t.index);
    t.children.forEach((c) => walk(c, out));
  };
  tree(lines).forEach((t) => walk(t, false));
  return { code: writeTreemap(lines.filter((_, i) => !drop.has(i))), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as TmDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readTreemap(doc.code).forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(tmId(i), tmId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

const lineOf = (n: AnyNode | null) =>
  n?.type === "tmsection" || n?.type === "tmleaf" ? Number(n.data.line) : null;

/** A name not yet used, from `base`. */
function fresh(code: string, base: string): string {
  const taken = new Set(flatten(tree(readTreemap(code))).map((t) => t.node.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const lines = readTreemap(code);
  const at = lineOf(picked);
  if (what === "section") {
    const r = addTop(lines, fresh(code, "New section"), fresh(code, "New item"));
    return { code: writeTreemap(r.lines), select: tmId(r.at) };
  }
  if (at === null) {
    const r = addTop(lines, fresh(code, "New item"));
    // A top-level node is a section until something goes in it; give it a value.
    const next = withNode(r.lines, r.at, { value: 10 });
    return { code: writeTreemap(next), select: tmId(r.at) };
  }
  // The palette's item goes in the section picked; Enter, beside the node picked.
  const r =
    what === "item" && picked?.type === "tmsection"
      ? addInside(lines, at, fresh(code, "New item"))
      : addAfter(lines, at, fresh(code, "New item"));
  return { code: writeTreemap(r.lines), select: tmId(r.at) };
}

/** Tab: a node inside the one picked — a leaf picked becomes a section holding it. */
export function inside(code: string, picked: AnyNode): FamilyEdit | null {
  const at = lineOf(picked);
  if (at === null) return null;
  const r = addInside(readTreemap(code), at, fresh(code, "New item"));
  return { code: writeTreemap(r.lines), select: tmId(r.at) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const at = lineOf(picked);
  if (at === null) return null;
  const r = moveNode(readTreemap(code), at, delta);
  return r ? { code: writeTreemap(r.lines), select: tmId(r.at) } : null;
}

/** A leaf's value, rewritten. */
export function withValue(code: string, line: number, value: number): FamilyEdit {
  return {
    code: writeTreemap(withNode(readTreemap(code), line, { value })),
    select: tmId(line),
  };
}

export function remove(code: string, line: number): string {
  return writeTreemap(removeNode(readTreemap(code), line));
}
