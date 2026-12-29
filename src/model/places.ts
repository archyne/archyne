import { splitHead } from "./preamble";
import { FAMILIES, read, readChain, split, squeeze, type Item } from "./statements";
import { isGroup, type AnyNode, type DiagramKind, type FlowEdge } from "./types";

/**
 * Which lines of the file each thing on the canvas is said in, for the code and
 * the canvas to point at each other. Lines are counted from 0.
 */
export interface Place {
  id: string;
  what: "node" | "edge";
  from: number;
  to: number;
  /** What it is called in its line, to tell it from what else is there. */
  name: string;
}

export interface Drawn {
  kind: DiagramKind;
  nodes: AnyNode[];
  edges: FlowEdge[];
}

const labelOf = (data: Record<string, unknown> | undefined) =>
  typeof data?.label === "string" ? squeeze(data.label) : "";

export function placesOf(code: string, { kind, nodes, edges }: Drawn): Place[] {
  const text = code.replace(/\r\n?/g, "\n");
  const out = FAMILIES[kind]
    ? fromStatements(text, kind, nodes, edges)
    : fromLines(text, nodes, edges);
  // A line of a tree, or from one commit to the next, is said by where its end is.
  const said = new Set(out.map((p) => p.id));
  const ends = new Map(out.map((p) => [p.id, p]));
  for (const { id, target } of edges) {
    const end = ends.get(target);
    if (!said.has(id) && end) out.push({ ...end, id, what: "edge", name: "" });
  }
  return out;
}

/* ---------- the families read as statements ---------- */

function fromStatements(
  code: string,
  kind: DiagramKind,
  nodes: AnyNode[],
  edges: FlowEdge[],
): Place[] {
  const family = FAMILIES[kind]!;
  const parts = split(code, family);
  if (!parts) return [];
  const all = code.split("\n");
  // The first of them is the header's own line when it goes on after a `;`.
  const base = all.length - parts.lines.length;
  const items = read(parts.lines, family).items.filter(
    (it) => it.type === "statement" && !it.keep && it.keys?.length,
  );
  const out: Place[] = [];
  const put = (what: Place["what"], id: string, it: Item, name: string, whole = true) =>
    out.push({ id, what, from: base + it.from, to: base + (whole ? it.to : it.last), name });

  const flow = kind === "flowchart" || kind === "swimlane" || kind === "agentflow";
  const named = new Map<string, Item[]>();
  const joined = new Map<string, Item[]>();
  for (const it of items) {
    if (/^(classDef|class|style|linkStyle|cssClass)\s/.test(it.text[0].trim()) && !declares(it))
      continue;
    for (const key of it.keys!) {
      if (key.startsWith("#"))
        named.set(key.slice(1), [...(named.get(key.slice(1)) ?? []), it]);
      // A sequence's messages are told apart by their words as well: once is enough.
      else if (key.startsWith(">") && !(kind === "sequence" && key !== it.keys!.at(-1)))
        joined.set(key, [...(joined.get(key) ?? []), it]);
    }
  }

  // `[*]` is a node to each state it is in, `Moving_start`, and at the top `root_start`.
  const star = new Map<string, string>();
  for (const n of nodes) {
    if (n.type !== "state" || !/^(start|end)$/.test(n.data.stateType)) continue;
    const at = /^(.*)_(?:start|end)/.exec(n.id);
    if (at && !named.has(n.id)) star.set(n.id, at[1] === "root" ? "" : at[1]);
  }
  /** The statements that join two nodes: in the block of its `[*]`, when it has one. */
  const joining = (source: string, target: string): Item[] => {
    const name = (id: string) => (star.has(id) ? "[*]" : id);
    const found = joined.get(`>${name(source)}>${name(target)}`) ?? [];
    const scope = star.get(source) ?? star.get(target);
    const inside = found.filter((s) => s.scope.name.split("#")[0] === scope);
    return inside.length ? inside : found;
  };

  const used = new Set<Item>();
  for (const node of nodes) {
    if (star.has(node.id)) {
      const link = edges.find((e) => e.source === node.id || e.target === node.id);
      const it = link && joining(link.source, link.target)[0];
      if (it) put("node", node.id, it, "[*]", false);
      continue;
    }
    const group = isGroup(node);
    const id = group && node.data.subgraphId ? node.data.subgraphId : node.id;
    const said = named.get(id);
    let it: Item | undefined;
    if (said) {
      it =
        said.find((s) => (group ? s.open === id : s.keys![0] === `#${id}` && !isMeta(s))) ??
        (flow ? said.find((s) => spelled(s, id)) : undefined) ??
        said[0];
    } else {
      // A tree's idea, a timeline's period: known by its words alone.
      const label = labelOf(node.data);
      it = items.find((s) => !used.has(s) && label !== "" && s.keys!.includes(label));
      it ??= items.find((s) => !used.has(s) && s.keys!.includes(`section ${label}`));
    }
    if (!it) continue;
    used.add(it);
    // A container is where it opens; an entity or a class is all of its block.
    put("node", node.id, it, labelOf(node.data) || id, !group && it.open !== undefined);
  }

  const nth = new Map<string, number>();
  for (const edge of edges) {
    const key = `${edge.source}>${edge.target}`;
    const at = nth.get(key) ?? 0;
    nth.set(key, at + 1);
    const said = joining(edge.source, edge.target);
    const it = said[Math.min(at, said.length - 1)];
    if (it) put("edge", edge.id, it, labelOf(edge.data), false);
  }
  return out;
}

/** A class diagram's `class A`, not a flowchart's `class a,b hot`. */
const declares = (it: Item) => it.keys![0].startsWith("#");
/** `a@{ … }` by itself: said of a node, or of a link by its name. */
const isMeta = (it: Item) => it.keys![0].startsWith("@");
/** Whether a node of a chain has its words there: `a --> b[Two]`. */
const spelled = (it: Item, id: string) =>
  readChain(it.text.join("\n"))
    .groups.flat()
    .some((ref) => ref.id === id && (ref.bracket || ref.meta));

/* ---------- the families whose nodes know their line ---------- */

function fromLines(code: string, nodes: AnyNode[], edges: FlowEdge[]): Place[] {
  const lines = code.split("\n");
  const head = splitHead(code);
  const start = head ? (head.preamble + head.header).split("\n").length - 1 : 0;
  const out: Place[] = [];
  const add = (what: Place["what"], id: string, line: number, name: string) => {
    if (line >= 0 && line < lines.length) out.push({ id, what, from: line, to: line, name });
  };
  /** The first line from the header on that has these words, `from` a line. */
  const find = (words: string, from = start): number =>
    words ? lines.findIndex((l, i) => i >= from && !/^\s*%%/.test(l) && has(l, words)) : -1;

  for (const node of nodes) {
    const data = node.data as Record<string, unknown>;
    const ref = data.ref as { line?: unknown } | undefined;
    const line = typeof data.line === "number" ? data.line : ref?.line;
    const name = labelOf(data);
    if (typeof line === "number" && line >= 0) add("node", node.id, line, name);
    else add("node", node.id, find(name) >= 0 ? find(name) : find(node.id), name);
  }
  const label = new Map(nodes.map((n) => [n.id, labelOf(n.data as Record<string, unknown>)]));
  let after = start;
  for (const edge of edges) {
    const own = (edge.data as Record<string, unknown> | undefined)?.line;
    if (typeof own === "number") {
      add("edge", edge.id, own, labelOf(edge.data));
      continue;
    }
    // Both ends in one line, going down the file from the last one found.
    const ends = [edge.source, edge.target].map((id) => [id, label.get(id) ?? ""]);
    const both = (from: number) =>
      lines.findIndex(
        (l, i) =>
          i > from &&
          !/^\s*%%/.test(l) &&
          ends.every((names) => names.some((n) => n && has(l, n))),
      );
    const at = both(after) >= 0 ? both(after) : both(start);
    if (at < 0) continue;
    after = at;
    add("edge", edge.id, at, labelOf(edge.data));
  }
  return out;
}

const WORD = /[\p{L}\p{N}_]/u;
/** Whether a line has these words, and not as part of longer ones. */
function has(line: string, words: string): boolean {
  for (let at = line.indexOf(words); at >= 0; at = line.indexOf(words, at + 1)) {
    const [before, next] = [line[at - 1], line[at + words.length]];
    if (
      !(before && WORD.test(before) && WORD.test(words[0])) &&
      !(next && WORD.test(next) && WORD.test(words.at(-1)!))
    )
      return true;
  }
  return false;
}

/* ---------- from the code to the canvas ---------- */

/**
 * What the caret is on: the node whose name it is in, else the link of the
 * line, else the first node there. `column` is in the line, from 0.
 */
export function placeAt(
  code: string,
  places: Place[],
  line: number,
  column: number,
): Place | null {
  const text = code.split(/\r\n?|\n/)[line] ?? "";
  if (/^\s*%%/.test(text) || !text.trim()) return null;
  const here = places.filter((p) => line >= p.from && line <= p.to);
  // The names of nodes said elsewhere count too: `b` in `a --> b`.
  let best: { place: Place; length: number } | null = null;
  for (const p of places) {
    if (p.what !== "node") continue;
    for (const name of new Set([p.id, p.name])) {
      if (!name || (best && best.length >= name.length)) continue;
      for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
        if (column < at || column > at + name.length) continue;
        if (!has(text.slice(Math.max(0, at - 1), at + name.length + 1), name)) continue;
        // By its words only on its own line: another may say the same.
        if (name === p.id || here.includes(p)) best = { place: p, length: name.length };
      }
    }
  }
  if (best) return best.place;
  const link = here.find((p) => p.what === "edge");
  if (link) return link;
  // The innermost: a class rather than the namespace round it.
  return here.sort((a, b) => a.to - a.from - (b.to - b.from))[0] ?? null;
}
