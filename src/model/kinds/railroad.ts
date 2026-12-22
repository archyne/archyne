/**
 * Railroad diagrams on the canvas: Mermaid's `railroad-beta` — and its
 * EBNF, ABNF and PEG dialects, drawn alike from the rules Mermaid reads.
 *
 *     railroad-beta
 *       digit = choice(terminal("0"), terminal("1"));
 *       number = oneOrMore(nonterminal("digit"));
 *
 * Each rule is a node: its name and its track, laid out as Mermaid lays it
 * out (`render/railroad.ts`). In `railroad-beta` a rule is renamed (and
 * every `nonterminal` naming it with it), its definition rewritten, moved
 * past the rule before or after it, added, or deleted, in its own text; a
 * dialect's rules are drawn and edited in the code. Canvas ids are the
 * rules' order: `rr2` is the third rule.
 */
import type { AnyNode, FlowEdge, RrRuleData } from "../types";
import type { FamilyEdit } from "../families";
import { RR, railroadRule, type RrExpr } from "../../render/railroad";
import { textMetrics } from "../../textMetrics";

export interface RrDoc {
  code: string;
}

export interface RrSpan {
  name: string;
  /** The rule's text, `name = …;`. */
  start: number;
  end: number;
  /** Its name, and its definition between `=` and `;`. */
  nameStart: number;
  defStart: number;
  defEnd: number;
}

/**
 * The `railroad-beta` rules, where each is written: `name = … ;`, found
 * outside strings and comments. Null for a dialect, or a file not read
 * cleanly — those are not edited here.
 */
export function rules(code: string): RrSpan[] | null {
  const head = /^\s*railroad-beta\b/m.exec(code);
  if (!head) return null;
  const out: RrSpan[] = [];
  let i = head.index + head[0].length;
  const n = code.length;
  const skip = () => {
    for (;;) {
      while (i < n && /\s/.test(code[i])) i++;
      if (
        code.startsWith("%%", i) ||
        /^(title|accTitle|accDescr)\b/.test(code.slice(i, i + 9))
      ) {
        i = code.indexOf("\n", i);
        if (i < 0) i = n;
        continue;
      }
      if (code.startsWith("/*", i)) {
        const e = code.indexOf("*/", i + 2);
        i = e < 0 ? n : e + 2;
        continue;
      }
      return;
    }
  };
  for (;;) {
    skip();
    if (i >= n) return out;
    const m = /^([A-Z_a-z][\w-]*)\s*=/.exec(code.slice(i));
    if (!m) return null;
    const start = i;
    i += m[0].length;
    const defStart = i;
    let quote = "";
    for (; i < n; i++) {
      const c = code[i];
      if (quote) {
        if (c === "\\") i++;
        else if (c === quote) quote = "";
        continue;
      }
      if (c === '"' || c === "'") quote = c;
      else if (c === ";") break;
    }
    if (i >= n) return null;
    out.push({ name: m[1], start, end: i + 1, nameStart: start, defStart, defEnd: i });
    i++;
  }
}

export const rrId = (k: number) => `rr${k}`;

interface RrDb {
  getRules(): Array<{ name: string; definition: RrExpr }>;
  getTitle?(): string;
  getDiagramTitle?(): string;
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as RrDb;
  const all = d.getRules();
  const spans = rules(code);
  const editable = Boolean(
    spans && spans.length === all.length && spans.every((s, k) => s.name === all[k].name),
  );
  const doc: RrDoc = { code };
  const metrics = textMetrics();
  const nodes: AnyNode[] = [];
  let y = RR.pad;
  const title = d.getTitle?.() || d.getDiagramTitle?.() || "";
  if (title) {
    nodes.push({
      id: "rr-title",
      type: "rrtitle",
      position: { x: RR.pad, y },
      width: 400,
      height: 24,
      style: { width: 400, height: 24 },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: { label: title, doc },
    } as AnyNode);
    y += 32;
  }
  all.forEach((rule, k) => {
    const drawing = railroadRule(rule.name, rule.definition, metrics);
    nodes.push({
      id: rrId(k),
      type: "rrrule",
      position: { x: RR.pad, y },
      width: drawing.w,
      height: drawing.h,
      style: { width: drawing.w, height: drawing.h },
      draggable: false,
      ...(editable ? {} : { deletable: false }),
      data: {
        label: rule.name,
        index: k,
        drawing,
        definition: editable ? code.slice(spans![k].defStart, spans![k].defEnd).trim() : "",
        editable,
        doc,
      } satisfies RrRuleData & { doc: RrDoc },
    } as AnyNode);
    y += drawing.h + RR.vsep;
  });
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

const NAME = /^[A-Z_a-z][\w-]*$/;

/** A rule renamed: its own name, and every `nonterminal` that names it. */
function renamed(code: string, from: string, to: string): string {
  const spans = rules(code);
  if (!spans || !NAME.test(to)) return code;
  const s = spans.find((x) => x.name === from);
  if (!s) return code;
  let out = code.slice(0, s.nameStart) + to + code.slice(s.nameStart + from.length);
  const esc = from.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
  out = out.replace(
    new RegExp(`nonterminal\\(\\s*(["'])${esc}\\1\\s*\\)`, "g"),
    `nonterminal($1${to}$1)`,
  );
  return out;
}

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as RrDoc | undefined).find(Boolean);
  if (!doc) return { code: "railroad-beta\n", drop: new Set() };
  const spans = rules(doc.code);
  if (!spans || nodes.some((n) => n.type === "rrrule" && !n.data.editable)) {
    return { code: doc.code, drop: new Set() };
  }
  const byIndex = new Map(
    nodes.flatMap((n) => (n.type === "rrrule" ? [[Number(n.data.index), n] as const] : [])),
  );
  const drop = new Set(spans.map((_, k) => k).filter((k) => !byIndex.has(k)));
  // Deletions first, from the end, so the spans before stay where they are.
  let code = doc.code;
  for (const k of [...drop].sort((a, b) => b - a)) code = removed(code, spans[k]);
  for (const [k, n] of byIndex) {
    const name = String(n.data.label).trim();
    if (name !== spans[k].name) code = renamed(code, spans[k].name, name);
  }
  return { code, drop };
}

/** A rule's text taken out, with its line if it had one to itself. */
function removed(code: string, s: RrSpan): string {
  const lineStart = code.lastIndexOf("\n", s.start - 1) + 1;
  const lineEnd = code.indexOf("\n", s.end);
  const alone =
    !code.slice(lineStart, s.start).trim() &&
    !code.slice(s.end, lineEnd < 0 ? undefined : lineEnd).trim();
  return alone
    ? code.slice(0, lineStart) + code.slice(lineEnd < 0 ? code.length : lineEnd + 1)
    : code.slice(0, s.start) + code.slice(s.end);
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const ids = new Map<string, string>();
  const { drop } = written(nodes);
  const count = nodes.filter((n) => n.type === "rrrule").length + drop.size;
  let gone = 0;
  for (let k = 0; k < count; k++) {
    if (drop.has(k)) gone++;
    else ids.set(rrId(k), rrId(k - gone));
  }
  return ids;
}

/* ---------- edits ---------- */

const indexOf = (n: AnyNode | null) =>
  n?.type === "rrrule" && n.data.editable ? Number(n.data.index) : null;

/** A rule's definition rewritten, between its `=` and `;`. */
export function withDefinition(code: string, k: number, text: string): FamilyEdit | null {
  const s = rules(code)?.[k];
  if (!s) return null;
  const def = text.replace(/;\s*$/, "").trim();
  if (!def) return null;
  return {
    code: code.slice(0, s.defStart) + ` ${def}` + code.slice(s.defEnd),
    select: rrId(k),
  };
}

export function add(code: string, picked: AnyNode | null, _what: string): FamilyEdit | null {
  const spans = rules(code);
  if (!spans) return null;
  const taken = new Set(spans.map((s) => s.name));
  let name = "rule";
  for (let i = 2; taken.has(name); i++) name = `rule${i}`;
  const k = indexOf(picked);
  const after = k === null ? spans.at(-1) : spans[k];
  const text = `${name} = terminal("text");`;
  if (!after) return { code: code.replace(/\n?$/, "\n") + `  ${text}\n`, select: rrId(0) };
  const lineStart = code.lastIndexOf("\n", after.start - 1) + 1;
  const indent = /^[ \t]*/.exec(code.slice(lineStart))![0];
  const at = code.indexOf("\n", after.end);
  const pos = at < 0 ? code.length : at;
  return {
    code: code.slice(0, pos) + `\n${indent}${text}` + code.slice(pos),
    select: rrId((k ?? spans.length - 1) + 1),
  };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const k = indexOf(picked);
  const spans = rules(code);
  if (k === null || !spans) return null;
  const j = k + delta;
  if (!spans[j]) return null;
  const [a, b] = j < k ? [spans[j], spans[k]] : [spans[k], spans[j]];
  const out =
    code.slice(0, a.start) +
    code.slice(b.start, b.end) +
    code.slice(a.end, b.start) +
    code.slice(a.start, a.end) +
    code.slice(b.end);
  return { code: out, select: rrId(j) };
}
