/**
 * Tree views on the canvas: Mermaid's `treeView-beta`, a folder tree.
 *
 *     treeView-beta
 *       src/
 *         main.ts ## where it starts
 *         lib/ :::highlight
 *           util.ts
 *
 * A line is a node, as deep as it is indented; a name ending in `/` is a
 * folder. After it: a `:::class`, an `icon(…)`, a `## description`.
 * Drawn from the tree Mermaid builds (its `getRoot`) and edited in the
 * lines it was read from; canvas ids are lines: `tv3` is the node on line
 * 3. A file drawn with box-drawing characters (`├──`) is drawn and not
 * edited — Mermaid turns those into indents before it reads them.
 */
import type { AnyNode, FlowEdge, TvNodeData } from "../types";
import type { FamilyEdit } from "../families";
import { treeView, type TvIn } from "../../render/treeview";
import { textMetrics } from "../../textMetrics";

export interface TvDoc {
  code: string;
}

interface Line {
  line: number;
  indent: string;
  name: string;
  dir: boolean;
  cls: string;
  icon: string | null;
  desc: string;
}

const HEADER = /^\s*treeView-beta\b/;
const META = /^\s*(title|accTitle|accDescr)\b/;
const BOX = /[─━│┃└┗├┣]/;

/** A node's line taken apart: its indent, name, folder or not, and what follows. */
function readLine(raw: string, line: number): Line | null {
  const indent = /^[ \t]*/.exec(raw)![0];
  let rest = raw.slice(indent.length).replace(/\s+$/, "");
  if (!rest || rest.startsWith("%%")) return null;
  let desc = "";
  // A description runs to the end of the line, from the first ` ##` after the name.
  const quote = /^["']/.exec(rest)?.[0];
  const from = quote ? rest.indexOf(quote, 1) + 1 : 0;
  const hash = rest.slice(from).search(/[ \t]+##/);
  if (hash >= 0) {
    desc = rest
      .slice(from + hash)
      .replace(/^[ \t]+##/, "")
      .trim();
    rest = rest.slice(0, from + hash);
  }
  let cls = "";
  let icon: string | null = null;
  for (;;) {
    const c = /[ \t]+:::[ \t]*([A-Za-z_][\w-]*)$/.exec(rest);
    if (c) {
      cls ||= c[1];
      rest = rest.slice(0, c.index);
      continue;
    }
    const i = /[ \t]+icon\(([\w-]*(?::[\w-]+)?)\)$/.exec(rest);
    if (i) {
      icon = i[1];
      rest = rest.slice(0, i.index);
      continue;
    }
    break;
  }
  const quoted = /^"([^"]*)"$|^'([^']*)'$/.exec(rest.trim());
  const name = quoted ? (quoted[1] ?? quoted[2]) : rest.trim();
  const dir = name.endsWith("/");
  return { line, indent, name: dir ? name.slice(0, -1) : name, dir, cls, icon, desc };
}

export function readTv(code: string): { raw: string[]; nodes: Line[]; ok: boolean } {
  const raw = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  let header = false;
  let ok = true;
  const nodes: Line[] = [];
  raw.forEach((text, i) => {
    if (!header) {
      header = HEADER.test(text);
      return;
    }
    if (!text.trim() || META.test(text) || /^\s*%%/.test(text)) return;
    if (BOX.test(text)) ok = false;
    const l = readLine(text, i);
    if (l) nodes.push(l);
  });
  return { raw, nodes, ok };
}

export interface TvTree {
  line: Line;
  depth: number;
  children: TvTree[];
}

/** The tree, built as Mermaid's `addNode` builds it: by indent, under the nearest less indented. */
export function tvTree(nodes: Line[]): TvTree[] {
  const roots: TvTree[] = [];
  const stack: Array<{ level: number; node: TvTree }> = [];
  for (const l of nodes) {
    const level = l.indent.length;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const node: TvTree = { line: l, depth: stack.length + 1, children: [] };
    (stack.length ? stack[stack.length - 1].node.children : roots).push(node);
    stack.push({ level, node });
  }
  return roots;
}

const all = (roots: TvTree[]): TvTree[] => {
  const out: TvTree[] = [];
  const walk = (n: TvTree) => {
    out.push(n);
    n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
};

export const tvId = (line: number) => `tv${line}`;

interface MermaidNode {
  name: string;
  icon?: string;
  description?: string;
  cssClass?: string;
  children: MermaidNode[];
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const root = (db as { getRoot(): MermaidNode }).getRoot();
  const doc: TvDoc = { code };
  const read = readTv(code);
  const mine = all(tvTree(read.nodes));
  // Mermaid's nodes, depth first, are the lines in order — when they agree.
  const theirs: MermaidNode[] = [];
  const walk = (n: MermaidNode) => {
    theirs.push(n);
    n.children.forEach(walk);
  };
  root.children.forEach(walk);
  const editable =
    read.ok &&
    mine.length === theirs.length &&
    mine.every((m, k) => m.line.name === theirs[k].name);
  let k = 0;
  const toIn = (n: MermaidNode, depth: number): TvIn => {
    const id = depth === 0 ? "tv-root" : editable ? tvId(mine[k].line.line) : `tvn${k}`;
    if (depth > 0) k++;
    return {
      id,
      name: n.name,
      depth,
      icon: Boolean(n.icon && n.icon !== "none"),
      ...(n.description ? { desc: n.description } : {}),
      highlight: Boolean(n.cssClass?.split(/\s+/).includes("highlight")),
      children: n.children.map((c) => toIn(c, depth + 1)),
    };
  };
  const tree = toIn(root, 0);
  const { rows, picture } = treeView(tree, textMetrics());
  const ins = new Map<string, TvIn>();
  const index = (n: TvIn) => {
    ins.set(n.id, n);
    n.children.forEach(index);
  };
  index(tree);
  const nodes: AnyNode[] = [
    {
      id: "tv-picture",
      type: "tvtree",
      position: { x: 0, y: 0 },
      width: picture.w,
      height: picture.h,
      style: { width: picture.w, height: picture.h },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: { label: "", picture, doc },
    } as AnyNode,
  ];
  rows.forEach((r) => {
    const n = ins.get(r.id)!;
    const m =
      editable && r.id !== "tv-root" ? mine.find((x) => tvId(x.line.line) === r.id) : null;
    nodes.push({
      id: r.id,
      type: "tvnode",
      position: { x: r.x, y: r.y },
      width: r.w,
      height: r.h,
      style: { width: r.w, height: r.h },
      draggable: false,
      ...(m ? {} : { selectable: r.id !== "tv-root", deletable: false }),
      data: {
        label: n.name,
        line: m?.line.line ?? -1,
        dir: r.id === "tv-root" || (m?.line.dir ?? n.children.length > 0),
        icon: n.icon,
        desc: n.desc ?? "",
        cls: m?.line.cls ?? "",
        editable: Boolean(m),
        doc,
      } satisfies TvNodeData & { doc: TvDoc },
    } as AnyNode);
  });
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

/** A name as a line holds it: bare where that reads back the same, else quoted. */
function nameText(name: string, dir: boolean): string {
  const clean = name.replace(/[\r\n]+/g, " ").trim() || "node";
  const full = dir ? `${clean}/` : clean;
  const bare =
    !/^["']/.test(full) && !/[ \t](:::|icon\(|##)/.test(full) && !/[─━│┃└┗├┣]/.test(full);
  return bare ? full : `"${full.replace(/"/g, "'")}"`;
}

function lineText(l: Line): string {
  return (
    l.indent +
    nameText(l.name, l.dir) +
    (l.cls ? ` :::${l.cls}` : "") +
    (l.icon !== null ? ` icon(${l.icon})` : "") +
    (l.desc ? ` ## ${l.desc}` : "")
  );
}

const write = (raw: string[]) => raw.join("\n") + "\n";

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as TvDoc | undefined).find(Boolean);
  if (!doc) return { code: "treeView-beta\n", drop: new Set() };
  const read = readTv(doc.code);
  if (
    !read.ok ||
    nodes.some((n) => n.type === "tvnode" && n.id !== "tv-root" && !n.data.editable)
  ) {
    return { code: doc.code, drop: new Set() };
  }
  const raw = [...read.raw];
  const byLine = new Map(
    nodes.flatMap((n) =>
      n.type === "tvnode" && n.data.editable ? [[Number(n.data.line), n] as const] : [],
    ),
  );
  for (const l of read.nodes) {
    const n = byLine.get(l.line);
    const name =
      n &&
      String(n.data.label)
        .replace(/[\r\n]+/g, " ")
        .trim();
    if (name && name !== l.name) raw[l.line] = lineText({ ...l, name });
  }
  const drop = new Set<number>();
  const walk = (t: TvTree, gone: boolean) => {
    const out = gone || !byLine.has(t.line.line);
    if (out) drop.add(t.line.line);
    t.children.forEach((c) => walk(c, out));
  };
  tvTree(read.nodes).forEach((t) => walk(t, false));
  return { code: write(raw.filter((_, i) => !drop.has(i))), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as TvDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readTv(doc.code).raw.forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(tvId(i), tvId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

function find(code: string, line: number) {
  const read = readTv(code);
  const t = all(tvTree(read.nodes)).find((x) => x.line.line === line) ?? null;
  return { read, t };
}

const lastLine = (t: TvTree): number =>
  t.children.length ? lastLine(t.children[t.children.length - 1]) : t.line.line;

/** One step of indent: the file's own, else two spaces. */
function unit(read: ReturnType<typeof readTv>): string {
  const levels = [...new Set(read.nodes.map((n) => n.indent.length))].sort((a, b) => a - b);
  const step = levels.length > 1 ? levels[1] - levels[0] : 2;
  const tab = read.nodes.some((n) => n.indent.includes("\t"));
  return tab ? "\t" : " ".repeat(step);
}

function insert(read: ReturnType<typeof readTv>, at: number, l: Omit<Line, "line">): string {
  const raw = [...read.raw];
  raw.splice(at, 0, lineText({ ...l, line: at }));
  return write(raw);
}

const lineOf = (n: AnyNode | null) =>
  n?.type === "tvnode" && n.data.editable ? Number(n.data.line) : null;

const blank = { cls: "", icon: null, desc: "" };

/** Tab: a file inside the node picked, after what it holds — the node a folder if it was not. */
export function inside(code: string, picked: AnyNode): FamilyEdit | null {
  const line = lineOf(picked);
  if (line === null) return null;
  const { read, t } = find(code, line);
  if (!t) return null;
  const at = lastLine(t) + 1;
  const indent = t.children[0]?.line.indent ?? t.line.indent + unit(read);
  let code2 = insert(read, at, { indent, name: "new-file", dir: false, ...blank });
  if (!t.line.dir) {
    const raw = readTv(code2).raw;
    raw[t.line.line] = lineText({ ...t.line, dir: true });
    code2 = write(raw);
  }
  return { code: code2, select: tvId(at) };
}

export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const line = lineOf(picked);
  const read = readTv(code);
  const folder = what === "folder";
  const name = folder ? "new-folder" : "new-file";
  if (line === null) {
    const roots = tvTree(read.nodes);
    const last = roots.at(-1);
    const at = last ? lastLine(last) + 1 : read.raw.length;
    const indent = last?.line.indent ?? "  ";
    return {
      code: insert(read, at, { indent, name, dir: folder, ...blank }),
      select: tvId(at),
    };
  }
  const { t } = find(code, line);
  if (!t) return null;
  const at = lastLine(t) + 1;
  return {
    code: insert(read, at, { indent: t.line.indent, name, dir: folder, ...blank }),
    select: tvId(at),
  };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const line = lineOf(picked);
  if (line === null) return null;
  const read = readTv(code);
  const roots = tvTree(read.nodes);
  const parentOf = (list: TvTree[]): TvTree[] | null => {
    if (list.some((t) => t.line.line === line)) return list;
    for (const t of list) {
      const found = parentOf(t.children);
      if (found) return found;
    }
    return null;
  };
  const siblings = parentOf(roots);
  if (!siblings) return null;
  const k = siblings.findIndex((t) => t.line.line === line);
  const other = siblings[k + delta];
  if (!other) return null;
  const [first, second] = delta < 0 ? [other, siblings[k]] : [siblings[k], other];
  const raw = read.raw;
  const a = raw.slice(first.line.line, lastLine(first) + 1);
  const between = raw.slice(lastLine(first) + 1, second.line.line);
  const b = raw.slice(second.line.line, lastLine(second) + 1);
  const next = [
    ...raw.slice(0, first.line.line),
    ...b,
    ...between,
    ...a,
    ...raw.slice(lastLine(second) + 1),
  ];
  const at = delta < 0 ? first.line.line : first.line.line + b.length + between.length;
  return { code: write(next), select: tvId(at) };
}

/** A node's folder-ness, description or class, rewritten in its line. */
export function withNode(
  code: string,
  line: number,
  patch: Partial<Pick<Line, "dir" | "desc" | "cls" | "name">>,
): FamilyEdit | null {
  const read = readTv(code);
  const l = read.nodes.find((n) => n.line === line);
  if (!l) return null;
  const raw = [...read.raw];
  raw[line] = lineText({ ...l, ...patch });
  return { code: write(raw), select: tvId(line) };
}
