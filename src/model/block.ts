/**
 * A block diagram as the grid it is: blocks set out in columns, each so
 * many columns wide, groups holding grids of their own, spaces, and the
 * links between blocks.
 *
 *     block-beta
 *       columns 3
 *       a["Frontend"] b["API"]:2
 *       block:data["Data"]:3
 *         columns 2
 *         db[("Postgres")] cache["Redis"]
 *       end
 *       space c["Workers"]
 *       a --> b
 *       b -- "jobs" --> c
 *
 * A line may hold several items; a change rewrites the lines it touches and
 * keeps the rest as written — comments, `style` and `classDef` lines, and a
 * block arrow (`x<["Go"]>(right)`), which is carried as written and moved
 * or removed whole. Labels are always written quoted: Mermaid refuses a
 * bare label with a space in it.
 */
import type { NameProblem } from "./names";

export const SHAPES = {
  rect: ["[", "]"],
  round: ["(", ")"],
  stadium: ["([", "])"],
  subroutine: ["[[", "]]"],
  cylinder: ["[(", ")]"],
  circle: ["((", "))"],
  double: ["(((", ")))"],
  asym: [">", "]"],
  diamond: ["{", "}"],
  hexagon: ["{{", "}}"],
  parallelogram: ["[/", "/]"],
  parallelogramAlt: ["[\\", "\\]"],
  trapezoid: ["[/", "\\]"],
  trapezoidAlt: ["[\\", "/]"],
} as const;
export type BlockShape = keyof typeof SHAPES;

export type Token =
  | { kind: "block"; id: string; shape: BlockShape | null; label: string | null; width: number }
  | { kind: "space"; width: number }
  /** A block arrow, or anything else written that is carried as written. */
  | { kind: "raw"; text: string; width: number };

export type BlockLine =
  | { kind: "items"; indent: string; tokens: Token[]; raw: string }
  | {
      kind: "open";
      indent: string;
      id: string | null;
      label: string | null;
      width: number;
      raw: string;
    }
  | { kind: "close"; raw: string }
  | { kind: "columns"; indent: string; value: string; raw: string }
  | {
      kind: "edge";
      indent: string;
      from: string;
      to: string;
      arrow: string;
      label: string;
      raw: string;
    }
  | { kind: "other"; raw: string };

/* ---------- reading ---------- */

/** Openers, longest first, and the closers each may end with — and so the shape. */
const OPENERS: Array<[string, Array<[string, BlockShape]>]> = [
  ["(((", [[")))", "double"]]],
  ["((", [["))", "circle"]]],
  ["([", [["])", "stadium"]]],
  ["[[", [["]]", "subroutine"]]],
  ["[(", [[")]", "cylinder"]]],
  [
    "[/",
    [
      ["/]", "parallelogram"],
      ["\\]", "trapezoid"],
    ],
  ],
  [
    "[\\",
    [
      ["\\]", "parallelogramAlt"],
      ["/]", "trapezoidAlt"],
    ],
  ],
  ["{{", [["}}", "hexagon"]]],
  ["[", [["]", "rect"]]],
  ["(", [[")", "round"]]],
  ["{", [["}", "diamond"]]],
  [">", [["]", "asym"]]],
];

function readTokens(text: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  const width = () => {
    const m = /^:(\d+)/.exec(text.slice(i));
    if (!m) return 1;
    i += m[0].length;
    return Number(m[1]);
  };
  while (i < text.length) {
    if (text[i] === " " || text[i] === "\t") {
      i++;
      continue;
    }
    const id = /^[\w-]+/.exec(text.slice(i));
    if (!id) return null;
    const start = i;
    i += id[0].length;
    if (id[0] === "space") {
      tokens.push({ kind: "space", width: width() });
      continue;
    }
    // A block arrow: carried whole, `id<["Label"]>(direction)`.
    if (text.startsWith("<[", i)) {
      const close = text.indexOf(")", text.indexOf("]>", i));
      if (close < 0) return null;
      i = close + 1;
      const raw = text.slice(start, i);
      tokens.push({ kind: "raw", text: raw, width: width() });
      continue;
    }
    const opener = OPENERS.find(([o]) => text.startsWith(o, i));
    if (!opener) {
      tokens.push({ kind: "block", id: id[0], shape: null, label: null, width: width() });
      continue;
    }
    i += opener[0].length;
    let label: string;
    if (text[i] === '"') {
      const end = text.indexOf('"', i + 1);
      if (end < 0) return null;
      label = text.slice(i + 1, end);
      i = end + 1;
    } else {
      // Unquoted: up to the first closer.
      const ends = opener[1].map(([c]) => text.indexOf(c, i)).filter((n) => n >= 0);
      if (!ends.length) return null;
      const end = Math.min(...ends);
      label = text.slice(i, end);
      i = end;
    }
    const closer = opener[1].find(([c]) => text.startsWith(c, i));
    if (!closer) return null;
    i += closer[0].length;
    tokens.push({ kind: "block", id: id[0], shape: closer[1], label, width: width() });
  }
  return tokens;
}

const OPEN = /^(\s*)block(?::([\w-]+))?(?:\[\s*"([^"]*)"\s*\])?(?::(\d+))?\s*$/;
const EDGE =
  /^(\s*)([\w-]+)\s*(?:--\s*"([^"]*)"\s*)?(-->|---|-\.->|==>|--x|--o)\s*([\w-]+)\s*$/;
const KEYWORD = /^\s*(block-beta|block|style|classDef|class|accTitle|accDescr|title|%%)\b/;

export function readBlock(code: string): BlockLine[] {
  const raws = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  // Front matter is YAML, not blocks: kept as it is, line for line. Read as
  // blocks, its `---` became a box on the canvas, and renaming it wrote a
  // file Mermaid refuses.
  const frontMatter =
    raws[0]?.trim() === "---" ? raws.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
  return raws.map((raw, i): BlockLine => {
    if (i <= frontMatter) return { kind: "other", raw };
    const text = raw.trim();
    const indent = /^\s*/.exec(raw)![0];
    if (/^end$/.test(text)) return { kind: "close", raw };
    const open = OPEN.exec(raw);
    if (open && text !== "block-beta") {
      return {
        kind: "open",
        indent,
        id: open[2] ?? null,
        label: open[3] ?? null,
        width: open[4] ? Number(open[4]) : 1,
        raw,
      };
    }
    const columns = /^columns\s+(\d+|auto)$/.exec(text);
    if (columns) return { kind: "columns", indent, value: columns[1], raw };
    const edge = EDGE.exec(raw);
    if (edge) {
      return {
        kind: "edge",
        indent,
        from: edge[2],
        label: edge[3] ?? "",
        arrow: edge[4],
        to: edge[5],
        raw,
      };
    }
    if (!text || KEYWORD.test(raw)) return { kind: "other", raw };
    const tokens = readTokens(text);
    return tokens ? { kind: "items", indent, tokens, raw } : { kind: "other", raw };
  });
}

export function writeBlock(lines: BlockLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

/* ---------- the tree ---------- */

/** Where an item is: a token on a line, or a group by its opening line. */
export type Ref = { line: number; token: number } | { line: number; token?: undefined };

export type Child =
  | { kind: "token"; ref: { line: number; token: number }; token: Token }
  | { kind: "group"; ref: { line: number }; group: Group };

export interface Group {
  /** The opening line, or -1 for the diagram itself. */
  open: number;
  close: number;
  id: string | null;
  label: string | null;
  width: number;
  /** `columns` as written in it, or null when it has none. */
  columns: string | null;
  children: Child[];
}

/** The diagram as nested grids, each child where it is written. */
export function tree(lines: BlockLine[]): Group {
  const root: Group = {
    open: -1,
    close: lines.length,
    id: null,
    label: null,
    width: 1,
    columns: null,
    children: [],
  };
  const stack: Group[] = [root];
  lines.forEach((l, line) => {
    const here = stack[stack.length - 1];
    if (l.kind === "open") {
      const group: Group = {
        open: line,
        close: lines.length,
        id: l.id,
        label: l.label,
        width: l.width,
        columns: null,
        children: [],
      };
      here.children.push({ kind: "group", ref: { line }, group });
      stack.push(group);
    } else if (l.kind === "close" && stack.length > 1) {
      here.close = line;
      stack.pop();
    } else if (l.kind === "columns") {
      here.columns ??= l.value;
    } else if (l.kind === "items") {
      l.tokens.forEach((token, t) =>
        here.children.push({ kind: "token", ref: { line, token: t }, token }),
      );
    }
  });
  return root;
}

/** Every block id, groups' included, in the order written. */
export function blockIds(lines: BlockLine[]): string[] {
  const ids: string[] = [];
  for (const l of lines) {
    if (l.kind === "open" && l.id) ids.push(l.id);
    if (l.kind === "items") for (const t of l.tokens) if (t.kind === "block") ids.push(t.id);
  }
  return ids;
}

/** The group a ref names, or the diagram for -1. */
export function groupAt(lines: BlockLine[], open: number): Group | null {
  const find = (g: Group): Group | null => {
    if (g.open === open) return g;
    for (const c of g.children) {
      if (c.kind === "group") {
        const found = find(c.group);
        if (found) return found;
      }
    }
    return null;
  };
  return find(tree(lines));
}

/* ---------- writing ---------- */

function quoted(label: string): string {
  return `"${label.replace(/\n/g, " ").replace(/"/g, "”")}"`;
}

function tokenText(t: Token): string {
  const w = t.width > 1 ? `:${t.width}` : "";
  if (t.kind === "space") return `space${w}`;
  if (t.kind === "raw") return t.text + w;
  if (t.shape === null || t.label === null) return t.id + w;
  const [o, c] = SHAPES[t.shape];
  return `${t.id}${o}${quoted(t.label)}${c}${w}`;
}

function itemsLine(indent: string, tokens: Token[]): BlockLine {
  return { kind: "items", indent, tokens, raw: `${indent}${tokens.map(tokenText).join(" ")}` };
}

function openLine(
  indent: string,
  id: string | null,
  label: string | null,
  width: number,
): BlockLine {
  const name = id ? `:${id}` : "";
  const text = label !== null && id ? `[${quoted(label)}]` : "";
  const w = width > 1 ? `:${width}` : "";
  return { kind: "open", indent, id, label, width, raw: `${indent}block${name}${text}${w}` };
}

function edgeText(e: Extract<BlockLine, { kind: "edge" }>): string {
  const label = e.label.trim() ? `-- ${quoted(e.label.trim())} ` : "";
  return `${e.indent}${e.from} ${label}${e.arrow} ${e.to}`;
}

/** The indentation for lines inside a group (or at the top level). */
function innerIndent(lines: BlockLine[], group: Group): string {
  const child = group.children[0];
  if (child) return /^\s*/.exec(lines[child.ref.line].raw)![0];
  if (group.open >= 0) return /^\s*/.exec(lines[group.open].raw)![0] + "  ";
  return "  ";
}

/** A block changed — label, shape, width — its line rewritten. */
export function withToken(
  lines: BlockLine[],
  ref: { line: number; token: number },
  patch: Partial<{ label: string; shape: BlockShape; width: number }>,
): BlockLine[] {
  const l = lines[ref.line];
  if (l?.kind !== "items") return lines;
  const tokens = l.tokens.map((t, i) => {
    if (i !== ref.token) return t;
    const width = Math.max(1, Math.round(patch.width ?? t.width));
    if (t.kind !== "block") return { ...t, width };
    const shape = patch.shape ?? t.shape ?? "rect";
    const label = patch.label ?? t.label ?? t.id;
    return { ...t, width, shape, label };
  });
  return lines.map((x, i) => (i === ref.line ? itemsLine(l.indent, tokens) : x));
}

/** A group changed — its label, width or columns. */
export function withGroup(
  lines: BlockLine[],
  open: number,
  patch: Partial<{ label: string; width: number; columns: string }>,
): BlockLine[] {
  let next = lines;
  const l = lines[open];
  if (l?.kind === "open" && (patch.label !== undefined || patch.width !== undefined)) {
    const label = patch.label !== undefined ? patch.label.trim() || null : l.label;
    const width = Math.max(1, Math.round(patch.width ?? l.width));
    next = next.map((x, i) => (i === open ? openLine(l.indent, l.id, label, width) : x));
  }
  if (patch.columns !== undefined) next = withColumns(next, open, patch.columns);
  return next;
}

/** A grid's `columns`, set where written or added first thing in it; empty removes it. */
export function withColumns(lines: BlockLine[], open: number, value: string): BlockLine[] {
  const group = groupAt(lines, open);
  if (!group) return lines;
  const v = value.trim();
  const end = group.close;
  let depth = 0;
  let at = -1;
  for (let i = open + 1; i < end; i++) {
    const l = lines[i];
    if (l.kind === "open") depth++;
    else if (l.kind === "close") depth--;
    else if (l.kind === "columns" && depth === 0) {
      at = i;
      break;
    }
  }
  if (at >= 0) {
    if (!v) return lines.filter((_, i) => i !== at);
    const l = lines[at] as Extract<BlockLine, { kind: "columns" }>;
    return lines.map((x, i) =>
      i === at ? { ...l, value: v, raw: `${l.indent}columns ${v}` } : x,
    );
  }
  if (!v) return lines;
  const indent = innerIndent(lines, group);
  const where =
    open >= 0 ? open + 1 : lines.findIndex((l) => /^\s*block(-beta)?\s*$/.test(l.raw)) + 1;
  const line: BlockLine = { kind: "columns", indent, value: v, raw: `${indent}columns ${v}` };
  return [...lines.slice(0, where), line, ...lines.slice(where)];
}

/** A new item at the end of a grid: on its last line of items, else a line of its own. */
export function addItem(lines: BlockLine[], open: number, token: Token): BlockLine[] {
  const group = groupAt(lines, open);
  if (!group) return lines;
  const lastLine = [...group.children]
    .reverse()
    .find((c): c is Extract<Child, { kind: "token" }> => c.kind === "token")?.ref.line;
  const lastChild = group.children.at(-1);
  // Appended to the last line of items, if nothing (a group) comes after it.
  if (lastLine !== undefined && lastChild?.kind === "token") {
    const l = lines[lastLine] as Extract<BlockLine, { kind: "items" }>;
    return lines.map((x, i) =>
      i === lastLine ? itemsLine(l.indent, [...l.tokens, token]) : x,
    );
  }
  const indent = innerIndent(lines, group);
  const line = itemsLine(indent, [token]);
  // Before the group's `end`, or after the diagram's last item or group.
  let at: number;
  if (open >= 0) at = group.close;
  else {
    const last = group.children.at(-1);
    at =
      last === undefined
        ? Math.max(
            lines.findIndex((l) => l.kind === "columns"),
            lines.findIndex((l) => /^\s*block(-beta)?\s*$/.test(l.raw)),
          ) + 1
        : last.kind === "group"
          ? last.group.close + 1
          : last.ref.line + 1;
  }
  return [...lines.slice(0, at), line, ...lines.slice(at)];
}

/** A new item just after the one at `ref`, on its line: beside it in the grid. */
export function insertAfter(
  lines: BlockLine[],
  ref: { line: number; token: number },
  token: Token,
): BlockLine[] {
  const l = lines[ref.line];
  if (l?.kind !== "items") return lines;
  const tokens = [...l.tokens.slice(0, ref.token + 1), token, ...l.tokens.slice(ref.token + 1)];
  return lines.map((x, i) => (i === ref.line ? itemsLine(l.indent, tokens) : x));
}

/** A new group at the end of a grid, holding one block. */
export function addGroup(
  lines: BlockLine[],
  open: number,
  id: string,
  label: string,
  inner: Token,
): BlockLine[] {
  const group = groupAt(lines, open);
  if (!group) return lines;
  const indent = innerIndent(lines, group);
  const block: BlockLine[] = [
    openLine(indent, id, label, 1),
    itemsLine(indent + "  ", [inner]),
    { kind: "close", raw: `${indent}end` },
  ];
  const last = group.children.at(-1);
  const at =
    open >= 0
      ? group.close
      : last === undefined
        ? lines.length
        : last.kind === "group"
          ? last.group.close + 1
          : last.ref.line + 1;
  return [...lines.slice(0, at), ...block, ...lines.slice(at)];
}

/** Edges and styles that name `id`, gone with it. */
function dropReferences(lines: BlockLine[], ids: Set<string>): BlockLine[] {
  return lines.filter((l) => {
    if (l.kind === "edge") return !ids.has(l.from) && !ids.has(l.to);
    if (l.kind === "other") {
      const m = /^\s*(style|class)\s+([\w-]+)/.exec(l.raw);
      return !(m && ids.has(m[2]));
    }
    return true;
  });
}

export function removeToken(
  lines: BlockLine[],
  ref: { line: number; token: number },
): BlockLine[] {
  const l = lines[ref.line];
  if (l?.kind !== "items") return lines;
  const gone = l.tokens[ref.token];
  const tokens = l.tokens.filter((_, i) => i !== ref.token);
  const next =
    tokens.length === 0
      ? lines.filter((_, i) => i !== ref.line)
      : lines.map((x, i) => (i === ref.line ? itemsLine(l.indent, tokens) : x));
  return gone?.kind === "block" ? dropReferences(next, new Set([gone.id])) : next;
}

/** A group, and everything in it, and every link to anything in it. */
export function removeGroup(lines: BlockLine[], open: number): BlockLine[] {
  const group = groupAt(lines, open);
  if (!group || open < 0) return lines;
  const inside = lines.slice(open, group.close + 1);
  const ids = new Set(blockIds(inside));
  return dropReferences(
    lines.filter((_, i) => i < open || i > group.close),
    ids,
  );
}

/**
 * An item swapped with its neighbour in the same grid (-1 before, +1 after).
 * Two items on lines of items trade places, on one line or across two; an
 * item and a group do not, and null says so.
 */
export function moveToken(
  lines: BlockLine[],
  ref: { line: number; token: number },
  delta: -1 | 1,
): BlockLine[] | null {
  const container = containerOf(lines, ref);
  if (!container) return null;
  const at = container.children.findIndex(
    (c) => c.kind === "token" && c.ref.line === ref.line && c.ref.token === ref.token,
  );
  const other = container.children[at + delta];
  if (!other || other.kind !== "token") return null;
  const a = lines[ref.line] as Extract<BlockLine, { kind: "items" }>;
  const b = lines[other.ref.line] as Extract<BlockLine, { kind: "items" }>;
  if (ref.line === other.ref.line) {
    const tokens = [...a.tokens];
    [tokens[ref.token], tokens[other.ref.token]] = [tokens[other.ref.token], tokens[ref.token]];
    return lines.map((x, i) => (i === ref.line ? itemsLine(a.indent, tokens) : x));
  }
  const ta = [...a.tokens];
  const tb = [...b.tokens];
  [ta[ref.token], tb[other.ref.token]] = [tb[other.ref.token], ta[ref.token]];
  return lines.map((x, i) =>
    i === ref.line
      ? itemsLine(a.indent, ta)
      : i === other.ref.line
        ? itemsLine(b.indent, tb)
        : x,
  );
}

/** The grid an item is directly in. */
export function containerOf(lines: BlockLine[], ref: Ref): Group | null {
  const find = (g: Group): Group | null => {
    for (const c of g.children) {
      const token = "token" in c.ref ? c.ref.token : undefined;
      if (c.ref.line === ref.line && (ref.token === undefined || token === ref.token)) {
        return g;
      }
      if (c.kind === "group") {
        const found = find(c.group);
        if (found) return found;
      }
    }
    return null;
  };
  return find(tree(lines));
}

/** An id as a block can have it. */
export const blockId = (typed: string) => typed.trim().replace(/[^\w-]/g, "_");

/** Why a block cannot have an id: another has it, or it is a word of the syntax. */
export function idProblem(lines: BlockLine[], id: string): NameProblem | null {
  if (/^(?:block|class|classDef|columns|end|space|style)$/.test(id)) return "refused";
  return blockIds(lines).includes(id) ? "taken" : null;
}

/** A block renamed — its id — in its own line, every link and style naming it. */
export function renameBlock(lines: BlockLine[], from: string, to: string): BlockLine[] {
  const id = blockId(to);
  if (!id || id === from || blockIds(lines).includes(id)) return lines;
  return lines.map((l) => {
    if (l.kind === "items" && l.tokens.some((t) => t.kind === "block" && t.id === from)) {
      return itemsLine(
        l.indent,
        l.tokens.map((t) => (t.kind === "block" && t.id === from ? { ...t, id } : t)),
      );
    }
    if (l.kind === "open" && l.id === from) return openLine(l.indent, id, l.label, l.width);
    if (l.kind === "edge" && (l.from === from || l.to === from)) {
      const e = { ...l, from: l.from === from ? id : l.from, to: l.to === from ? id : l.to };
      return { ...e, raw: edgeText(e) };
    }
    if (l.kind === "other") {
      const m = /^(\s*(?:style|class)\s+)([\w-]+)(.*)$/.exec(l.raw);
      if (m && m[2] === from) return { kind: "other", raw: `${m[1]}${id}${m[3]}` };
    }
    return l;
  });
}

/* ---------- links ---------- */

export function edges(lines: BlockLine[]) {
  return lines.flatMap((l, index) => (l.kind === "edge" ? [{ index, edge: l }] : []));
}

export function withEdge(
  lines: BlockLine[],
  index: number,
  patch: Partial<{ from: string; to: string; label: string }>,
): BlockLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "edge") return l;
    const e = { ...l, ...patch };
    return { ...e, raw: edgeText(e) };
  });
}

export function addEdge(lines: BlockLine[], from: string, to: string): BlockLine[] {
  const found = edges(lines);
  const indent = found[0]?.edge.indent ?? "  ";
  const e = { kind: "edge" as const, indent, from, to, arrow: "-->", label: "", raw: "" };
  const line = { ...e, raw: edgeText(e) };
  // After the last link, else before the styles at the end, else at the end.
  const after = found.at(-1)?.index;
  if (after !== undefined)
    return [...lines.slice(0, after + 1), line, ...lines.slice(after + 1)];
  const style = lines.findIndex(
    (l) => l.kind === "other" && /^\s*(style|classDef|class)\b/.test(l.raw),
  );
  const at = style >= 0 ? style : lines.length;
  return [...lines.slice(0, at), line, ...lines.slice(at)];
}

export function removeLine(lines: BlockLine[], index: number): BlockLine[] {
  return lines.filter((_, i) => i !== index);
}

/** An id like `label`, unused. */
export function freshId(lines: BlockLine[], label: string): string {
  const used = new Set(blockIds(lines));
  const base =
    label
      .normalize("NFKD")
      .replace(/[^\w]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase()
      .replace(/^(\d)/, "b$1")
      .slice(0, 16) || "block";
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}${n}`;
  return id;
}

/** How many columns a grid lays out: its `columns`, else every child's width in a row. */
export function columnCount(group: Group): number {
  const n = Number(group.columns);
  if (Number.isInteger(n) && n > 0) return n;
  return Math.max(
    1,
    group.children.reduce(
      (sum, c) => sum + (c.kind === "group" ? c.group.width : c.token.width),
      0,
    ),
  );
}
