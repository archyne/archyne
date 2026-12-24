/**
 * Block diagrams: Mermaid's `block-beta`, as the grid it describes.
 *
 * Loaded on its own chunk the first time one is opened, like the mindmap,
 * and laid out from its grid every time — each block in its group's
 * columns, as wide as it spans, groups holding grids of their own — so
 * nothing is stored. A block is drawn as a flowchart shape (the fourteen
 * shapes are the same, under other names), a group as a frame, a link as a
 * connection: the canvas, the router and the renderer draw them as they
 * draw a flowchart's. Their ids are the diagram's own: `api`, the group
 * `data`; a group with no id is `grp7` by its line, a link `e12`.
 *
 * Like the git graph, a block diagram is not written from its nodes — a
 * line holds several blocks, and spaces and block arrows are not nodes.
 * Every node and link carries the file it came from (`BlockDoc`), and what
 * the canvas changes — a label, a block or link deleted, a link drawn — is
 * written into those lines by `model/block.ts`, the rest kept as written.
 * The rest — shape, width, place, ids — is an edit of the lines, then read
 * back.
 */
import {
  addEdge,
  addGroup,
  addItem,
  freshId,
  insertAfter,
  moveToken,
  readBlock,
  renameBlock,
  withColumns,
  removeGroup,
  removeLine,
  removeToken,
  tree,
  columnCount,
  withEdge,
  withGroup,
  withToken,
  writeBlock,
  type BlockLine,
  type BlockShape,
  type Group,
} from "../block";
import type {
  AnyNode,
  ClassDefs,
  FlowEdge,
  FlowEdgeData,
  GroupNode,
  Shape,
  ShapeNode,
} from "../types";
import { measureNode } from "../../measureNode";

/** What every node and link of a block diagram carries: the file it came from. */
export interface BlockDoc {
  code: string;
}

/** A block, group or link's place in the file. */
export type BlockRef =
  | { kind: "block"; line: number; token: number; id: string }
  | { kind: "raw"; line: number; token: number }
  | { kind: "group"; open: number; id: string | null; raw: string }
  | { kind: "edge"; line: number; raw: string };

/** Mermaid's block shapes, as the flowchart shapes that draw them. */
export const AS_SHAPE: Record<BlockShape, Shape> = {
  rect: "square",
  round: "round",
  stadium: "stadium",
  subroutine: "subroutine",
  cylinder: "cylinder",
  circle: "circle",
  double: "doublecircle",
  asym: "odd",
  diamond: "diamond",
  hexagon: "hexagon",
  parallelogram: "lean_right",
  parallelogramAlt: "lean_left",
  trapezoid: "trapezoid",
  trapezoidAlt: "inv_trapezoid",
};

export const BL = {
  gap: 16,
  pad: 12,
  /** A group's label strip. */
  header: 26,
  blockH: 52,
  minW: 96,
} as const;

/** A link's line drawn as a flowchart draws the same arrow. */
function edgeLook(arrow: string): Pick<FlowEdgeData, "stroke" | "arrow"> {
  return {
    stroke: arrow.includes("=") ? "thick" : arrow.includes(".") ? "dotted" : "normal",
    arrow: arrow.includes(">") ? "arrow_point" : "arrow_open",
  };
}

/** `style a fill:#f9f,color:#000`, `classDef hot fill:#f00` and `class a,b hot`. */
function readStyles(lines: BlockLine[]) {
  const styles = new Map<string, string[]>();
  const classes = new Map<string, string[]>();
  const classDefs: ClassDefs = {};
  const split = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  for (const l of lines) {
    if (l.kind !== "other") continue;
    const style = /^\s*style\s+([\w-]+)\s+(.+?);?\s*$/.exec(l.raw);
    if (style) styles.set(style[1], split(style[2]));
    const def = /^\s*classDef\s+([\w-]+)\s+(.+?);?\s*$/.exec(l.raw);
    if (def) classDefs[def[1]] = split(def[2]);
    const cls = /^\s*class\s+([\w,\s-]+?)\s+([\w-]+)\s*;?\s*$/.exec(l.raw);
    if (cls) {
      for (const id of split(cls[1])) classes.set(id, [...(classes.get(id) ?? []), cls[2]]);
    }
  }
  return { styles, classes, classDefs };
}

/** The label a block arrow (`go<["Go"]>(right)`) shows. */
const arrowLabel = (text: string) => /<\["?([^"\]]*)"?\]>/.exec(text)?.[1] ?? text;

interface Placed {
  w: number;
  h: number;
  nodes: AnyNode[];
}

/**
 * A grid laid out, its nodes placed relative to its own top-left: rows of
 * its columns, a child wrapping to the next row when it does not fit what
 * is left of this one; a column as wide as the widest child needs (a block
 * spanning two shares its width between them); each row as tall as its
 * tallest child.
 */
function place(
  group: Group,
  lines: BlockLine[],
  doc: BlockDoc,
  looks: ReturnType<typeof readStyles>,
  parentId: string | undefined,
  inner: { x: number; y: number },
): Placed {
  const columns = columnCount(group);
  type Item = { node?: AnyNode; inside?: Placed; span: number; w: number; h: number };
  const items: Item[] = group.children.map((c): Item => {
    if (c.kind === "group") {
      const g = c.group;
      const id = g.id ?? `grp${g.open}`;
      const raw = lines[g.open].raw;
      const node: GroupNode = {
        id,
        type: "group",
        position: { x: 0, y: 0 },
        draggable: false,
        ...(parentId ? { parentId } : {}),
        data: {
          label: g.label ?? g.id ?? "",
          subgraphId: id,
          span: g.width,
          columns: g.columns ?? "",
          ...(g.id && looks.styles.has(g.id) ? { styles: looks.styles.get(g.id) } : {}),
          blk: { kind: "group", open: g.open, id: g.id, raw } satisfies BlockRef,
          doc,
        },
      };
      const header = node.data.label ? BL.header : 0;
      const inside = place(g, lines, doc, looks, id, { x: BL.pad, y: BL.pad + header });
      return {
        node,
        inside,
        span: Math.min(columns, g.width),
        w: inside.w + BL.pad * 2,
        h: inside.h + BL.pad * 2 + header,
      };
    }
    const t = c.token;
    const span = Math.min(columns, t.width);
    if (t.kind === "space") return { span, w: BL.minW, h: BL.blockH };
    const ref = c.ref as { line: number; token: number };
    const node: ShapeNode =
      t.kind === "block"
        ? {
            id: t.id,
            type: "shape",
            position: { x: 0, y: 0 },
            draggable: false,
            ...(parentId ? { parentId } : {}),
            data: {
              label: t.label ?? t.id,
              shape: AS_SHAPE[t.shape ?? "rect"],
              span: t.width,
              direction: "TB",
              ...(looks.styles.has(t.id) ? { styles: looks.styles.get(t.id) } : {}),
              ...(looks.classes.has(t.id) ? { classes: looks.classes.get(t.id) } : {}),
              blk: { kind: "block", ...ref, id: t.id } satisfies BlockRef,
              doc,
            },
          }
        : {
            id: `raw${ref.line}_${ref.token}`,
            type: "shape",
            position: { x: 0, y: 0 },
            draggable: false,
            deletable: false,
            ...(parentId ? { parentId } : {}),
            data: {
              label: arrowLabel(t.text),
              shape: "odd",
              span: t.width,
              direction: "TB",
              blk: { kind: "raw", ...ref } satisfies BlockRef,
              doc,
            },
          };
    const natural = Math.max(BL.minW, Math.ceil(measureNode(node).width));
    return { node, span, w: natural, h: BL.blockH };
  });

  // A column as wide as the widest child needs, shared across its span.
  const colW = Math.max(
    BL.minW,
    ...items.map((it) => Math.ceil((it.w - (it.span - 1) * BL.gap) / it.span)),
  );
  const nodes: AnyNode[] = [];
  let col = 0;
  let top = 0;
  let rowH = 0;
  let widest = 0;
  for (const it of items) {
    if (col > 0 && col + it.span > columns) {
      top += rowH + BL.gap;
      col = 0;
      rowH = 0;
    }
    const x = col * (colW + BL.gap);
    const w = it.span * colW + (it.span - 1) * BL.gap;
    if (it.node) {
      const h = it.inside ? it.h : BL.blockH;
      nodes.push({
        ...it.node,
        position: { x: inner.x + x, y: inner.y + top },
        style: { width: w, height: h },
        width: w,
        height: h,
      } as AnyNode);
      if (it.inside) nodes.push(...it.inside.nodes);
    }
    rowH = Math.max(rowH, it.h);
    col += it.span;
    widest = Math.max(widest, x + w);
  }
  return {
    w: Math.max(widest, columns * colW + (columns - 1) * BL.gap),
    h: items.length ? top + rowH : BL.blockH,
    nodes,
  };
}

/** Blocks, groups and links, read from the source and laid out. */
export function parseBlock(code: string): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: ClassDefs;
} {
  const lines = readBlock(code);
  const doc: BlockDoc = { code };
  const looks = readStyles(lines);
  const { nodes } = place(tree(lines), lines, doc, looks, undefined, { x: 0, y: 0 });
  const edges: FlowEdge[] = lines.flatMap((l, line): FlowEdge[] =>
    l.kind === "edge"
      ? [
          {
            id: `e${line}`,
            source: l.from,
            target: l.to,
            data: {
              label: l.label,
              ...edgeLook(l.arrow),
              blk: { kind: "edge", line, raw: l.raw } satisfies BlockRef,
              doc,
            },
          },
        ]
      : [],
  );
  const ids = new Set(nodes.map((n) => n.id));
  return {
    nodes,
    // A link to an id with no block is Mermaid's to refuse; not drawn here.
    edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
    classDefs: looks.classDefs,
  };
}

/** Where each node goes, and how big it is, for `placeNodes`. */
export function layoutBlock(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const n of nodes) {
    out[n.id] = { ...n.position, w: Number(n.width ?? 0), h: Number(n.height ?? 0) };
  }
  return out;
}

const refOf = (x: { data?: Record<string, unknown> }) => x.data?.blk as BlockRef | undefined;

/** Where a block with `id` is now, if anywhere. */
function findBlock(lines: BlockLine[], id: string): { line: number; token: number } | null {
  for (let line = 0; line < lines.length; line++) {
    const l = lines[line];
    if (l.kind !== "items") continue;
    const token = l.tokens.findIndex((t) => t.kind === "block" && t.id === id);
    if (token >= 0) return { line, token };
  }
  return null;
}

/**
 * The file, with what the canvas changed written into it: labels, blocks,
 * groups and links deleted (a block's links with it, a group's contents
 * with it), links drawn. Everything else as it was read. What is to go is
 * found by what it is — an id, a line's text — not where it was, since
 * each removal moves the lines after it.
 */
export function serializeBlock(nodes: AnyNode[], edges: FlowEdge[]): string {
  const doc = [...nodes, ...edges]
    .map((x) => x.data?.doc as BlockDoc | undefined)
    .find(Boolean);
  if (!doc) return "block-beta\n";
  const read = parseBlock(doc.code);
  let lines = readBlock(doc.code);

  // Labels, where they stand.
  for (const n of nodes) {
    const ref = refOf(n);
    const label = String(n.data.label ?? "").replace(/\n/g, " ");
    const was = read.nodes.find((x) => x.id === n.id);
    if (!ref || !was || label === was.data.label) continue;
    if (ref.kind === "block") lines = withToken(lines, ref, { label: label.trim() || ref.id });
    if (ref.kind === "group") lines = withGroup(lines, ref.open, { label });
  }
  for (const e of edges) {
    const ref = refOf(e);
    const was = read.edges.find((x) => x.id === e.id);
    if (ref?.kind === "edge" && was && (e.data?.label ?? "") !== was.data?.label) {
      lines = withEdge(lines, ref.line, { label: (e.data?.label ?? "").replace(/\n/g, " ") });
    }
  }

  // What is gone: links first, then blocks, then groups.
  const kept = new Set([...nodes, ...edges].map((x) => x.id));
  for (const e of read.edges) {
    if (kept.has(e.id)) continue;
    const raw = refOf(e)?.kind === "edge" ? (refOf(e) as { raw: string }).raw : "";
    const at = lines.findIndex((l) => l.kind === "edge" && l.raw === raw);
    if (at >= 0) lines = removeLine(lines, at);
  }
  for (const n of read.nodes) {
    const ref = refOf(n);
    if (kept.has(n.id) || ref?.kind !== "block") continue;
    const at = findBlock(lines, ref.id);
    if (at) lines = removeToken(lines, at);
  }
  for (const n of read.nodes) {
    const ref = refOf(n);
    if (kept.has(n.id) || ref?.kind !== "group") continue;
    const at = lines.findIndex((l) => l.kind === "open" && l.raw === ref.raw);
    if (at >= 0) lines = removeGroup(lines, at);
  }

  // Links drawn on the canvas.
  for (const e of edges) {
    if (refOf(e)) continue;
    lines = addEdge(lines, e.source, e.target);
    const label = (e.data?.label ?? "").replace(/\n/g, " ").trim();
    if (label) {
      const at = lines.findLastIndex(
        (l) => l.kind === "edge" && l.from === e.source && l.to === e.target && !l.label,
      );
      if (at >= 0) lines = withEdge(lines, at, { label });
    }
  }
  return writeBlock(lines);
}

/** The id each node and link will have once written and read back. */
export function canonicalIds(nodes: AnyNode[], edges: FlowEdge[]): Map<string, string> {
  const back = parseBlock(serializeBlock(nodes, edges));
  const ids = new Map<string, string>();
  const nodeIds = new Set(back.nodes.map((n) => n.id));
  for (const n of nodes) if (nodeIds.has(n.id)) ids.set(n.id, n.id);
  // Links by order: those kept, then those drawn, in the order written.
  const before = edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));
  const kept = before.filter((e) => refOf(e));
  const drawn = before.filter((e) => !refOf(e));
  [...kept, ...drawn].forEach((e, k) => back.edges[k] && ids.set(e.id, back.edges[k].id));
  return ids;
}

/* ---------- edits of the lines ---------- */

/** What an edit made: the file, and the node to pick after. */
export interface BlockEdit {
  code: string;
  select: string | null;
}

/** Where node `id` is, read afresh from `code`. */
function where(code: string, id: string | null): BlockRef | undefined {
  if (!id) return undefined;
  return refOf(parseBlock(code).nodes.find((n) => n.id === id) ?? {});
}

/** The grid a new item near `id` goes in: the group itself, or the group it is in. */
function gridNear(lines: BlockLine[], code: string, id: string | null): number {
  const ref = where(code, id);
  if (ref?.kind === "group") return ref.open;
  if (ref?.kind === "block" || ref?.kind === "raw") {
    const find = (g: Group): number | null => {
      for (const c of g.children) {
        if (c.kind === "token" && c.ref.line === ref.line && c.ref.token === ref.token) {
          return g.open;
        }
        if (c.kind === "group") {
          const inner = find(c.group);
          if (inner !== null) return inner;
        }
      }
      return null;
    };
    return find(tree(lines)) ?? -1;
  }
  return -1;
}

/**
 * A new block beside the block picked, just after it — at the end of the
 * group picked, or of the diagram — picked so it can be named.
 */
export function addBlockNear(code: string, id: string | null, label: string): BlockEdit {
  const lines = readBlock(code);
  const block = freshId(lines, label);
  const token = { kind: "block" as const, id: block, shape: "rect" as const, label, width: 1 };
  const ref = where(code, id);
  const next =
    ref?.kind === "block" || ref?.kind === "raw"
      ? insertAfter(lines, ref, token)
      : addItem(lines, gridNear(lines, code, id), token);
  return { code: writeBlock(next), select: block };
}

/** A space in the grid near `id`. */
export function addSpaceNear(code: string, id: string | null): BlockEdit {
  const lines = readBlock(code);
  const next = addItem(lines, gridNear(lines, code, id), { kind: "space", width: 1 });
  return { code: writeBlock(next), select: id };
}

/** A new group, holding one block, in the grid near `id`. */
export function addGroupNear(
  code: string,
  id: string | null,
  label: string,
  blockLabel: string,
): BlockEdit {
  const lines = readBlock(code);
  const group = freshId(lines, label);
  const inner = freshId([...lines, ...readBlock(`  ${group}`)], blockLabel);
  const next = addGroup(lines, gridNear(lines, code, id), group, label, {
    kind: "block",
    id: inner,
    shape: "rect",
    label: blockLabel,
    width: 1,
  });
  return { code: writeBlock(next), select: group };
}

/** A block or group's id changed, in every link and style naming it. */
export function renameId(code: string, from: string, to: string): BlockEdit {
  const lines = readBlock(code);
  const next = renameBlock(lines, from, to);
  if (next === lines) return { code, select: from };
  const now = to.trim().replace(/[^\w-]/g, "_");
  return { code: writeBlock(next), select: now };
}

/** A block's shape or width, or a group's width, columns or label. */
export function setItem(
  code: string,
  id: string,
  patch: Partial<{ shape: BlockShape; width: number; columns: string; label: string }>,
): BlockEdit {
  let lines = readBlock(code);
  const ref = where(code, id);
  if (ref?.kind === "block" || ref?.kind === "raw") {
    lines = withToken(lines, ref, patch);
  } else if (ref?.kind === "group") {
    if (patch.columns !== undefined) lines = withColumns(lines, ref.open, patch.columns);
    if (patch.width !== undefined || patch.label !== undefined) {
      lines = withGroup(lines, ref.open, { width: patch.width, label: patch.label });
    }
  }
  return { code: writeBlock(lines), select: id };
}

/** A block (or block arrow) swapped with its neighbour in its grid; null when it cannot be. */
export function moveItem(code: string, id: string, delta: -1 | 1): BlockEdit | null {
  const ref = where(code, id);
  if (ref?.kind !== "block" && ref?.kind !== "raw") return null;
  const next = moveToken(readBlock(code), ref, delta);
  if (!next) return null;
  const moved = writeBlock(next);
  // A block keeps its id; an arrow's id is its place, found again by its text.
  if (ref.kind === "block") return { code: moved, select: id };
  return { code: moved, select: null };
}

/** The grid's columns, or the diagram's (`id` null). */
export function columnsOf(code: string, id: string | null): number {
  const lines = readBlock(code);
  const ref = where(code, id);
  const root = tree(lines);
  if (ref?.kind !== "group") return columnCount(root);
  const find = (g: Group): Group | null => {
    for (const c of g.children) {
      if (c.kind !== "group") continue;
      if (c.group.open === ref.open) return c.group;
      const inner = find(c.group);
      if (inner) return inner;
    }
    return null;
  };
  const g = find(root);
  return g ? columnCount(g) : columnCount(root);
}

/** The diagram's own `columns`, as written ("" for none). */
export function rootColumns(code: string): string {
  return tree(readBlock(code)).columns ?? "";
}

/** The diagram's `columns` set ("" to remove it). */
export function setRootColumns(code: string, value: string): BlockEdit {
  return { code: writeBlock(withColumns(readBlock(code), -1, value)), select: null };
}
