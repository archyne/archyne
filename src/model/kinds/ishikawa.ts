/**
 * Fishbone diagrams: Mermaid's `ishikawa-beta`, an effect and its causes.
 *
 *     ishikawa-beta
 *       Late deliveries
 *         People
 *           Untrained drivers
 *         Process
 *           No route planning
 *
 * The first line is the effect, the head of the fish; the lines under it
 * are categories, and under those, causes — as deep as they are indented,
 * reckoned as Mermaid reckons it: from the first category's indent.
 *
 * Loaded on its own chunk the first time one is opened, and laid out from
 * its tree every time (see `render/ishikawa.ts`), so nothing is stored and
 * the canvas ids are lines: `ik3` is the node written on line 3. Every node
 * carries the file it came from, and what the canvas changes is written
 * into its lines — the rest, comments and indentation, kept as written.
 */
import type { AnyNode, FlowEdge } from "../types";
import { fishbone, type IkLine, type IkTree } from "../../render/ishikawa";
import { textMetrics } from "../../textMetrics";

export interface IkDoc {
  code: string;
}

type Line =
  { kind: "node"; indent: string; text: string; raw: string } | { kind: "other"; raw: string };

const HEADER = /^\s*ishikawa(-beta)?\b/i;

export function readIk(code: string): Line[] {
  let header = false;
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): Line => {
      if (!header && HEADER.test(raw)) {
        header = true;
        return { kind: "other", raw };
      }
      if (!header || !raw.trim() || /^\s*%%/.test(raw)) return { kind: "other", raw };
      return { kind: "node", indent: /^\s*/.exec(raw)![0], text: raw.trim(), raw };
    });
}

const writeIk = (lines: Line[]) => lines.map((l) => l.raw).join("\n") + "\n";

export interface IkNode {
  line: number;
  text: string;
  /** 0 the effect, 1 a category, 2 and on its causes. */
  depth: number;
  parent: number | null;
  children: IkNode[];
}

/** The tree, built as Mermaid's `IshikawaDB.addNode` builds it. */
export function ikTree(lines: Line[]): IkNode | null {
  let root: IkNode | null = null;
  let base: number | undefined;
  const stack: Array<{ level: number; node: IkNode }> = [];
  lines.forEach((l, line) => {
    if (l.kind !== "node") return;
    if (!root) {
      root = { line, text: l.text, depth: 0, parent: null, children: [] };
      stack.push({ level: 0, node: root });
      return;
    }
    base ??= l.indent.length;
    const level = Math.max(1, l.indent.length - base + 1);
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    const parent = stack[stack.length - 1].node;
    const node: IkNode = {
      line,
      text: l.text,
      depth: stack.length,
      parent: parent.line,
      children: [],
    };
    parent.children.push(node);
    stack.push({ level, node });
  });
  return root;
}

const all = (root: IkNode | null): IkNode[] => {
  const out: IkNode[] = [];
  const walk = (n: IkNode) => {
    out.push(n);
    n.children.forEach(walk);
  };
  if (root) walk(root);
  return out;
};

export const ikId = (line: number) => `ik${line}`;

/** The nodes, laid out, and the spine and bones behind them. */
export function parseIshikawa(code: string): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const lines = readIk(code);
  const root = ikTree(lines);
  const doc: IkDoc = { code };
  if (!root) return { nodes: [], edges: [] };
  const toTree = (n: IkNode): IkTree => ({
    id: ikId(n.line),
    text: n.text,
    children: n.children.map(toTree),
  });
  const { boxes, lines: strokes } = fishbone(toTree(root), textMetrics());
  const nodes: AnyNode[] = [];
  // The spine, bones and ticks: one picture behind the rest, as big as all of it.
  const extent = [...boxes.values()].reduce(
    (e, b) => ({
      x1: Math.min(e.x1, b.x),
      y1: Math.min(e.y1, b.y),
      x2: Math.max(e.x2, b.x + b.w),
      y2: Math.max(e.y2, b.y + b.h),
    }),
    { x1: Math.min(...strokes.map((s) => Math.min(s.x1, s.x2))), y1: 0, x2: 0, y2: 0 },
  );
  nodes.push({
    id: "ik-bones",
    type: "ikbones",
    position: { x: extent.x1, y: extent.y1 },
    width: extent.x2 - extent.x1,
    height: extent.y2 - extent.y1,
    style: { width: extent.x2 - extent.x1, height: extent.y2 - extent.y1 },
    draggable: false,
    selectable: false,
    deletable: false,
    focusable: false,
    data: { label: "", strokes: strokes satisfies IkLine[], doc },
  } as AnyNode);
  for (const n of all(root)) {
    const b = boxes.get(ikId(n.line))!;
    nodes.push({
      id: ikId(n.line),
      type: "iknode",
      position: { x: b.x, y: b.y },
      width: b.w,
      height: b.h,
      style: { width: b.w, height: b.h },
      draggable: false,
      ...(n.depth === 0 ? { deletable: false } : {}),
      data: { label: n.text, role: b.role, depth: n.depth, line: n.line, doc },
    } as AnyNode);
  }
  return { nodes, edges: [] };
}

/** Where each node goes, and how big it is, for `placeNodes`. */
export function layoutIshikawa(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const n of nodes) {
    out[n.id] = { ...n.position, w: Number(n.width ?? 0), h: Number(n.height ?? 0) };
  }
  return out;
}

/* ---------- writing ---------- */

/** A node's text as a line holds it: one line, never empty. */
const clean = (text: string) => text.replace(/[\r\n]+/g, " ").trim();

/** The last line of a node and everything under it. */
const lastLine = (n: IkNode): number =>
  n.children.length ? lastLine(n.children[n.children.length - 1]) : n.line;

/**
 * The file, with what the canvas changed: texts renamed in their lines,
 * nodes deleted with everything under them. The rest as it was.
 */
export function serializeIshikawa(nodes: AnyNode[]): string {
  return written(nodes).code;
}

/**
 * The file written, and which of the lines read are still in it: a node
 * deleted takes everything under it, which may still be on the canvas.
 */
function written(nodes: AnyNode[]): { code: string; kept: number[] } {
  const doc = nodes.map((n) => n.data.doc as IkDoc | undefined).find(Boolean);
  if (!doc) return { code: "ishikawa-beta\n", kept: [] };
  let lines = readIk(doc.code);
  const byLine = new Map(
    nodes.filter((n) => n.type === "iknode").map((n) => [Number(n.data.line), n]),
  );
  lines = lines.map((l, i) => {
    const n = byLine.get(i);
    if (l.kind !== "node" || !n) return l;
    const text = clean(String(n.data.label ?? ""));
    return text && text !== l.text ? { ...l, text, raw: `${l.indent}${text}` } : l;
  });
  const root = ikTree(lines);
  const drop = new Set<number>();
  for (const n of all(root)) {
    if (n.depth > 0 && !byLine.has(n.line)) {
      for (let i = n.line; i <= lastLine(n); i++) drop.add(i);
    }
  }
  return {
    code: writeIk(lines.filter((_, i) => !drop.has(i))),
    kept: lines.flatMap((l, i) => (l.kind === "node" && !drop.has(i) ? [i] : [])),
  };
}

/** The id each node will have once written and read back: by order. */
export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const { code, kept } = written(nodes);
  // The lines kept, in order, are the nodes read back, in order.
  const back = parseIshikawa(code)
    .nodes.filter((n) => n.type === "iknode")
    .sort((a, b) => Number(a.data.line) - Number(b.data.line));
  const ids = new Map<string, string>();
  kept.forEach((line, k) => back[k] && ids.set(ikId(line), back[k].id));
  return ids;
}

/* ---------- edits of the lines ---------- */

export interface IkEdit {
  code: string;
  line: number;
}

function find(lines: Line[], line: number): IkNode | null {
  return all(ikTree(lines)).find((n) => n.line === line) ?? null;
}

/** One step of indent under `n`: its children's, else two spaces more than it. */
function childIndent(lines: Line[], n: IkNode): string {
  const first = n.children[0];
  if (first) return (lines[first.line] as Extract<Line, { kind: "node" }>).indent;
  return (lines[n.line] as Extract<Line, { kind: "node" }>).indent + "  ";
}

function insertAt(lines: Line[], at: number, indent: string, text: string): Line[] {
  const raw = `${indent}${clean(text)}`;
  return [
    ...lines.slice(0, at),
    { kind: "node", indent, text: clean(text), raw },
    ...lines.slice(at),
  ];
}

/** A cause under the node on `line`, after its last. */
export function addInside(code: string, line: number, text: string): IkEdit | null {
  const lines = readIk(code);
  const n = find(lines, line);
  if (!n) return null;
  const at = lastLine(n) + 1;
  return { code: writeIk(insertAt(lines, at, childIndent(lines, n), text)), line: at };
}

/** A node after the one on `line` and all under it, beside it — for the effect, a first category. */
export function addAfter(code: string, line: number, text: string): IkEdit | null {
  const lines = readIk(code);
  const n = find(lines, line);
  if (!n) return null;
  if (n.depth === 0) return addInside(code, line, text);
  const at = lastLine(n) + 1;
  const indent = (lines[n.line] as Extract<Line, { kind: "node" }>).indent;
  return { code: writeIk(insertAt(lines, at, indent, text)), line: at };
}

/** A file with no effect yet given one. */
export function withEffect(code: string, text: string): IkEdit {
  const lines = readIk(code);
  const root = ikTree(lines);
  if (root) {
    const l = lines[root.line] as Extract<Line, { kind: "node" }>;
    const next = lines.map((x, i) =>
      i === root.line ? { ...l, text: clean(text), raw: `${l.indent}${clean(text)}` } : x,
    );
    return { code: writeIk(next), line: root.line };
  }
  const header = lines.findIndex((l) => HEADER.test(l.raw));
  return { code: writeIk(insertAt(lines, header + 1, "  ", text)), line: header + 1 };
}

/** The node on `line`, with all under it, past its sibling before (-1) or after (+1). */
export function moveNode(code: string, line: number, delta: -1 | 1): IkEdit | null {
  const lines = readIk(code);
  const n = find(lines, line);
  if (!n || n.parent === null) return null;
  const siblings = find(lines, n.parent)!.children;
  const k = siblings.findIndex((s) => s.line === n.line);
  const other = siblings[k + delta];
  if (!other) return null;
  const [first, second] = delta < 0 ? [other, n] : [n, other];
  const a = lines.slice(first.line, lastLine(first) + 1);
  const between = lines.slice(lastLine(first) + 1, second.line);
  const b = lines.slice(second.line, lastLine(second) + 1);
  const next = [
    ...lines.slice(0, first.line),
    ...b,
    ...between,
    ...a,
    ...lines.slice(lastLine(second) + 1),
  ];
  const at = delta < 0 ? first.line : first.line + b.length + between.length;
  return { code: writeIk(next), line: at };
}
