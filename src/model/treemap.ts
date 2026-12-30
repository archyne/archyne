/**
 * A treemap's hierarchy, as the indented outline it is written as.
 *
 *     treemap-beta
 *     "Budget"
 *         "Rent": 1200
 *         "Food":::essentials
 *             "Groceries": 400
 *             "Eating out": 150
 *     classDef essentials fill:#4c78a8
 *
 * A line is a node: its name, quoted, and — for a leaf — its value after a
 * `:` or a `,`. How far it is indented puts it in the tree, the way Mermaid
 * reads it: under the nearest line before it indented less that is a
 * section (no value). A leaf holds nothing, so rows indented under one are
 * drawn beside it, not inside — reported here as a problem with its fix.
 *
 * Read from the text like the other charts' editors (see `model/pie.ts`):
 * comments, class definitions and every node whose line need not change are
 * kept as written. Mermaid refuses trailing spaces on a node's line, so a
 * line rewritten here never has any.
 */
import { safeColour } from "./partColours";

export interface TreemapNode {
  kind: "node";
  /** Leading whitespace as written: its length is the node's level. */
  indent: string;
  name: string;
  /** The quote it is written in, kept when the name is rewritten. */
  quote: '"' | "'";
  /** A leaf's value; null for a section, sized by what it holds. */
  value: number | null;
  /** The class after `:::`, if any. */
  cls: string | null;
  /** Spaces after the line, which Mermaid refuses. */
  trailing: boolean;
  raw: string;
}

export interface TreemapClassDef {
  kind: "classDef";
  name: string;
  style: string;
  raw: string;
}

export interface TreemapOther {
  kind: "other";
  raw: string;
}

export type TreemapLine = TreemapNode | TreemapClassDef | TreemapOther;

const NODE =
  /^([ \t]*)(?:"([^"]*)"|'([^']*)')(?:[ \t]*[:,][ \t]*([0-9_.,]+))?(?::::([A-Za-z_][A-Za-z0-9_]*))?([ \t]*)$/;
const CLASS_DEF =
  /^[ \t]*classDef[ \t]+([A-Za-z_][A-Za-z0-9_]+)(?:[ \t]+([^;\r\n]*?))?[ \t]*;?[ \t]*$/;
const HEADER = /^\s*treemap(-beta)?\b/;
/** A class name Mermaid takes in a `classDef`: two characters at least. */
export const CLASS_NAME = /^[A-Za-z_][A-Za-z0-9_]+$/;

/** A value as Mermaid reads it: commas dropped, the rest as a float. */
const number = (text: string) => parseFloat(text.replace(/,/g, ""));

export function readTreemap(code: string): TreemapLine[] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): TreemapLine => {
      const c = CLASS_DEF.exec(raw);
      if (c) return { kind: "classDef", name: c[1], style: (c[2] ?? "").trim(), raw };
      const m = NODE.exec(raw);
      if (!m) return { kind: "other", raw };
      const value = m[4] !== undefined ? number(m[4]) : null;
      return {
        kind: "node",
        indent: m[1],
        name: m[2] ?? m[3],
        quote: m[2] !== undefined ? '"' : "'",
        value: value !== null && Number.isFinite(value) ? value : null,
        cls: m[5] ?? null,
        trailing: m[6] !== "",
        raw,
      };
    });
}

export function writeTreemap(lines: TreemapLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

/** A value written as plainly as it can be: no exponent, no thousands commas. */
function valueText(v: number): string {
  const s = String(v);
  if (!/e/i.test(s)) return s;
  return v.toFixed(20).replace(/\.?0+$/, "");
}

function nodeLine(n: Omit<TreemapNode, "kind" | "raw" | "trailing">): TreemapNode {
  const name = n.name.replace(/[\r\n]+/g, " ");
  // A name is quoted in what it does not hold; holding both, its double
  // quotes become curly ones — Mermaid has no escape.
  const other = n.quote === '"' ? "'" : '"';
  let quote: '"' | "'" = n.quote;
  let safe = name;
  if (name.includes(n.quote)) {
    if (!name.includes(other)) quote = other;
    else [quote, safe] = ['"', name.replace(/"/g, "”")];
  }
  const value = n.value !== null ? `: ${valueText(n.value)}` : "";
  const cls = n.cls ? `:::${n.cls}` : "";
  return {
    kind: "node",
    ...n,
    name: safe,
    quote,
    trailing: false,
    raw: `${n.indent}${quote}${safe}${quote}${value}${cls}`,
  };
}

/** A node in the tree, by the line it is on. */
export interface TreeNode {
  index: number;
  node: TreemapNode;
  depth: number;
  parent: number | null;
  children: TreeNode[];
  /** A leaf's value, or the sum of what a section holds. */
  total: number;
}

/**
 * The tree, built the way Mermaid builds it (`buildHierarchy`): each node
 * goes under the nearest section before it with a shorter indent.
 */
export function tree(lines: TreemapLine[]): TreeNode[] {
  const roots: TreeNode[] = [];
  const stack: Array<{ level: number; node: TreeNode }> = [];
  lines.forEach((l, index) => {
    if (l.kind !== "node") return;
    const level = l.indent.length;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const parent = stack[stack.length - 1]?.node ?? null;
    const node: TreeNode = {
      index,
      node: l,
      depth: stack.length,
      parent: parent?.index ?? null,
      children: [],
      total: 0,
    };
    (parent ? parent.children : roots).push(node);
    if (l.value === null) stack.push({ level, node });
  });
  const sum = (n: TreeNode): number =>
    (n.total = n.node.value ?? n.children.reduce((s, c) => s + sum(c), 0));
  roots.forEach(sum);
  return roots;
}

/** Every node, in the order written, as a flat list of the tree. */
export function flatten(roots: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: TreeNode) => {
    out.push(n);
    n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}

function find(lines: TreemapLine[], index: number): TreeNode | null {
  return flatten(tree(lines)).find((n) => n.index === index) ?? null;
}

/** The siblings of the node on line `index`, itself among them. */
function siblings(lines: TreemapLine[], index: number): TreeNode[] {
  const roots = tree(lines);
  const all = flatten(roots);
  const self = all.find((n) => n.index === index);
  if (!self) return [];
  return self.parent === null ? roots : all.find((n) => n.index === self.parent)!.children;
}

/** The last line of a node and what it holds. */
function lastLine(n: TreeNode): number {
  return n.children.length ? lastLine(n.children[n.children.length - 1]) : n.index;
}

/** One step of indent, as this file writes it: four spaces if it shows none. */
export function indentUnit(lines: TreemapLine[]): string {
  for (const n of flatten(tree(lines))) {
    const c = n.children[0];
    if (c && c.node.indent.startsWith(n.node.indent) && c.node.indent !== n.node.indent) {
      return c.node.indent.slice(n.node.indent.length);
    }
  }
  return "    ";
}

/** The indent of the outline's first level. */
function topIndent(lines: TreemapLine[]): string {
  return tree(lines)[0]?.node.indent ?? "";
}

/** Lines `from`…`to` with their nodes re-indented from `was` to `now`. */
function reindent(
  lines: TreemapLine[],
  from: number,
  to: number,
  was: string,
  now: string,
  unit: string,
): TreemapLine[] {
  return lines.slice(from, to + 1).map((l) => {
    if (l.kind !== "node") return l;
    const rest = l.indent.startsWith(was) ? l.indent.slice(was.length) : unit;
    return nodeLine({ ...l, indent: now + rest });
  });
}

export function withNode(
  lines: TreemapLine[],
  index: number,
  patch: Partial<{ name: string; value: number | null; cls: string | null }>,
): TreemapLine[] {
  const l = lines[index];
  if (l?.kind !== "node") return lines;
  const next = nodeLine({ ...l, ...patch });
  if (next.raw === l.raw) return lines;
  return lines.map((x, i) => (i === index ? next : x));
}

/** What a new leaf is worth: like the one before it, or ten. */
function likeBefore(group: TreeNode[]): number {
  for (let k = group.length - 1; k >= 0; k--) {
    if (group[k].node.value !== null) return group[k].node.value!;
  }
  return 10;
}

/** A new leaf after the node on line `index` and what it holds. */
export function addAfter(
  lines: TreemapLine[],
  index: number,
  name: string,
): { lines: TreemapLine[]; at: number } {
  const self = find(lines, index);
  if (!self) return addTop(lines, name);
  const group = siblings(lines, index);
  const at = lastLine(self) + 1;
  const line = nodeLine({
    indent: self.node.indent,
    name,
    quote: self.node.quote,
    value: likeBefore(group.slice(0, group.findIndex((n) => n.index === index) + 1)),
    cls: null,
  });
  return { lines: [...lines.slice(0, at), line, ...lines.slice(at)], at };
}

/**
 * A new leaf at the end of what the node on line `index` holds. A leaf
 * becomes a section, and its value goes to the new leaf, so nothing in the
 * drawing changes size.
 */
export function addInside(
  lines: TreemapLine[],
  index: number,
  name: string,
): { lines: TreemapLine[]; at: number } {
  const self = find(lines, index);
  if (!self) return addTop(lines, name);
  const unit = indentUnit(lines);
  const value = self.node.value ?? likeBefore(self.children);
  const indent = self.children[0]?.node.indent ?? self.node.indent + unit;
  const at = lastLine(self) + 1;
  const line = nodeLine({ indent, name, quote: self.node.quote, value, cls: null });
  const next = withNode(lines, index, { value: null });
  return { lines: [...next.slice(0, at), line, ...next.slice(at)], at };
}

/** A new section at the outline's first level, after everything else, holding one leaf. */
export function addTop(
  lines: TreemapLine[],
  name: string,
  leaf?: string,
): { lines: TreemapLine[]; at: number } {
  const roots = tree(lines);
  const indent = topIndent(lines);
  const last = roots.length ? lastLine(roots[roots.length - 1]) : -1;
  const header = lines.findIndex((l) => HEADER.test(l.raw));
  const at = Math.max(last, header) + 1;
  const quote = roots[0]?.node.quote ?? '"';
  const added: TreemapLine[] = [nodeLine({ indent, name, quote, value: null, cls: null })];
  if (leaf !== undefined) {
    added.push(
      nodeLine({ indent: indent + indentUnit(lines), name: leaf, quote, value: 10, cls: null }),
    );
  }
  return { lines: [...lines.slice(0, at), ...added, ...lines.slice(at)], at };
}

/** The node on line `index` and everything it holds, gone. */
export function removeNode(lines: TreemapLine[], index: number): TreemapLine[] {
  const self = find(lines, index);
  if (!self) return lines;
  const end = lastLine(self);
  return lines.filter((_, i) => i < index || i > end);
}

/**
 * The node on line `index` moved past its neighbour, with all it holds.
 * Where it lands, or null when it is first (or last) already.
 */
export function moveNode(
  lines: TreemapLine[],
  index: number,
  delta: -1 | 1,
): { lines: TreemapLine[]; at: number } | null {
  const group = siblings(lines, index);
  const k = group.findIndex((n) => n.index === index);
  const other = group[k + delta];
  if (k < 0 || !other) return null;
  const [first, second] = delta < 0 ? [other, group[k]] : [group[k], other];
  const a = lines.slice(first.index, lastLine(first) + 1);
  const between = lines.slice(lastLine(first) + 1, second.index);
  const b = lines.slice(second.index, lastLine(second) + 1);
  const next = [
    ...lines.slice(0, first.index),
    ...b,
    ...between,
    ...a,
    ...lines.slice(lastLine(second) + 1),
  ];
  const at = delta < 0 ? first.index : first.index + b.length + between.length;
  return { lines: next, at };
}

/**
 * The node on line `index` moved inside the section before it, as its last
 * part. Null when there is none: it is first, or the one before is a leaf.
 */
export function indentNode(
  lines: TreemapLine[],
  index: number,
): { lines: TreemapLine[]; at: number } | null {
  const group = siblings(lines, index);
  const k = group.findIndex((n) => n.index === index);
  const host = group[k - 1];
  if (k < 1 || host.node.value !== null) return null;
  const self = group[k];
  const unit = indentUnit(lines);
  const now = host.children[0]?.node.indent ?? host.node.indent + unit;
  const moved = reindent(lines, index, lastLine(self), self.node.indent, now, unit);
  return {
    lines: [...lines.slice(0, index), ...moved, ...lines.slice(lastLine(self) + 1)],
    at: index,
  };
}

/**
 * The node on line `index` moved out of its section, to just after it.
 * Null at the outline's first level.
 */
export function outdentNode(
  lines: TreemapLine[],
  index: number,
): { lines: TreemapLine[]; at: number } | null {
  const self = find(lines, index);
  if (!self || self.parent === null) return null;
  const parent = find(lines, self.parent)!;
  const unit = indentUnit(lines);
  const end = lastLine(self);
  const moved = reindent(lines, index, end, self.node.indent, parent.node.indent, unit);
  const after = lastLine(parent);
  // Lifted out past whatever follows it in its section, which stays there.
  const next = [
    ...lines.slice(0, index),
    ...lines.slice(end + 1, after + 1),
    ...moved,
    ...lines.slice(after + 1),
  ];
  return { lines: next, at: after - (end - index) };
}

/** What Mermaid makes of the outline that the writer did not likely mean. */
export type TreemapProblem =
  /** Rows indented under a leaf, drawn beside it. */
  | { kind: "stranded"; index: number; leaf: number }
  /** Spaces after a node's line: Mermaid refuses the file. */
  | { kind: "trailing"; index: number };

export function problems(lines: TreemapLine[]): TreemapProblem[] {
  const out: TreemapProblem[] = [];
  let before: TreemapNode | null = null;
  let leaf = -1;
  lines.forEach((l, index) => {
    if (l.kind !== "node") return;
    if (l.trailing) out.push({ kind: "trailing", index });
    if (before && before.value !== null && l.indent.length > before.indent.length) {
      out.push({ kind: "stranded", index, leaf });
      return;
    }
    before = l;
    leaf = index;
  });
  return out;
}

/** Every node's line rewritten without the spaces after it. */
export function trimTrailing(lines: TreemapLine[]): TreemapLine[] {
  return lines.map((l) => (l.kind === "node" && l.trailing ? nodeLine(l) : l));
}

export function title(lines: TreemapLine[]): string {
  for (const l of lines) {
    const m = l.kind === "other" ? /^\s*title\s+(.*)$/.exec(l.raw) : null;
    if (m) return m[1].trim();
  }
  return "";
}

export function withTitle(lines: TreemapLine[], value: string): TreemapLine[] {
  const v = value.replace(/\n/g, " ").trim();
  const at = lines.findIndex((l) => l.kind === "other" && /^\s*title\b/.test(l.raw));
  if (at >= 0) {
    if (!v) return lines.filter((_, i) => i !== at);
    const indent = /^\s*/.exec(lines[at].raw)![0];
    return lines.map((l, i) => (i === at ? { kind: "other", raw: `${indent}title ${v}` } : l));
  }
  if (!v) return lines;
  const header = lines.findIndex((l) => HEADER.test(l.raw));
  const line: TreemapOther = { kind: "other", raw: `title ${v}` };
  return [...lines.slice(0, header + 1), line, ...lines.slice(header + 1)];
}

export function classDefs(
  lines: TreemapLine[],
): Array<{ index: number; def: TreemapClassDef }> {
  return lines.flatMap((l, index) => (l.kind === "classDef" ? [{ index, def: l }] : []));
}

function classDefLine(name: string, style: string, indent: string): TreemapClassDef {
  const s = style.replace(/[\r\n;]+/g, " ").trim();
  return {
    kind: "classDef",
    name,
    style: s,
    raw: `${indent}classDef ${name}${s ? ` ${s}` : ""}`,
  };
}

/** A class added at the end, its fill `fill`. */
export function addClassDef(lines: TreemapLine[], name: string, style: string): TreemapLine[] {
  return [...lines, classDefLine(name, style, "")];
}

/**
 * A class renamed or restyled. Renamed, the nodes in it follow; a name
 * Mermaid would refuse, or one taken, changes nothing.
 */
export function withClassDef(
  lines: TreemapLine[],
  index: number,
  patch: Partial<{ name: string; style: string }>,
): TreemapLine[] {
  const l = lines[index];
  if (l?.kind !== "classDef") return lines;
  const name = patch.name?.trim() ?? l.name;
  if (!CLASS_NAME.test(name)) return lines;
  if (name !== l.name && classDefs(lines).some(({ def }) => def.name === name)) return lines;
  const indent = /^\s*/.exec(l.raw)![0];
  return lines.map((x, i) => {
    if (i === index) return classDefLine(name, patch.style ?? l.style, indent);
    if (name !== l.name && x.kind === "node" && x.cls === l.name) {
      return nodeLine({ ...x, cls: name });
    }
    return x;
  });
}

/** A class gone, and every node's mention of it. */
export function removeClassDef(lines: TreemapLine[], index: number): TreemapLine[] {
  const l = lines[index];
  if (l?.kind !== "classDef") return lines;
  return lines.flatMap((x, i) => {
    if (i === index) return [];
    if (x.kind === "node" && x.cls === l.name) return [nodeLine({ ...x, cls: null })];
    return [x];
  });
}

/** A class name not yet taken, from `base`. */
export function freshClass(lines: TreemapLine[], base: string): string {
  const stem = base.replace(/[^A-Za-z0-9_]/g, "").replace(/^[0-9]+/, "") || "style";
  const root = stem.length < 2 ? `${stem}_` : stem;
  const taken = new Set(
    lines.map((l) => (l.kind === "classDef" ? l.name : l.kind === "node" ? l.cls : null)),
  );
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) if (!taken.has(`${root}${n}`)) return `${root}${n}`;
}

/** The `fill:` of a style, if it says one. */
export function fillOf(style: string): string | null {
  return /(?:^|,)\s*fill\s*:\s*([^,]+)/.exec(style)?.[1].trim() ?? null;
}

/** A style with its `fill:` set, or added first. */
export function withFill(style: string, fill: string): string {
  if (fillOf(style) !== null) return style.replace(/((?:^|,)\s*fill\s*:\s*)[^,]+/, `$1${fill}`);
  return style.trim() ? `fill:${fill},${style.trim()}` : `fill:${fill}`;
}

/** The `classDef` a node is drawn by: the last of its class's name. */
const defOf = (lines: TreemapLine[], cls: string | null) =>
  cls ? classDefs(lines).findLast(({ def }) => def.name === cls) : undefined;

/** The fill a node's class gives it. */
export const nodeFill = (lines: TreemapLine[], cls: string | null): string | undefined =>
  safeColour(fillOf(defOf(lines, cls)?.def.style ?? "") ?? undefined);

/**
 * The node on a line given a fill, or none: Mermaid has it by class, so its
 * own is changed, and one it shares with others left to them and another made
 * from it. `gone` is the line of a class with nothing left to say.
 */
export function withNodeFill(
  lines: TreemapLine[],
  index: number,
  fill: string | undefined,
): { lines: TreemapLine[]; gone?: number } {
  const node = lines[index];
  if (node?.kind !== "node") return { lines };
  const had = defOf(lines, node.cls);
  const alone = lines.filter((l) => l.kind === "node" && l.cls === node.cls).length === 1;
  const said = had?.def.style ?? "";
  const style = fill
    ? withFill(said, fill)
    : said.replace(/(^|,)\s*fill\s*:\s*[^,]*/, "").replace(/^\s*,\s*/, "");
  if (!style) {
    return {
      lines: withNode(lines, index, { cls: null }),
      ...(alone && had ? { gone: had.index } : {}),
    };
  }
  if (alone && had) return { lines: withClassDef(lines, had.index, { style }) };
  const name =
    alone && node.cls && CLASS_NAME.test(node.cls) ? node.cls : freshClass(lines, node.name);
  return { lines: addClassDef(withNode(lines, index, { cls: name }), name, style) };
}
