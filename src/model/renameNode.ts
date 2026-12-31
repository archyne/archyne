import { parseDiagram, type ParsedDiagram } from "./diagram";
import { className } from "./kinds/cls";
import { erName } from "./kinds/er";
import type { NameProblem } from "./names";
import {
  FAMILIES,
  read,
  SEQ_ARROW,
  split,
  unquote,
  type Family,
  type Scope,
} from "./statements";
import type { DiagramKind } from "./types";
import { waypointKeys } from "./waypoints";

/**
 * The name a node goes by in its file changed, wherever the file says it: an
 * entity's, a class's, a participant's, an actor's or a use case's.
 *
 * The name is what the relationships, groups, classes and styles go by, so it
 * is changed in the text, name by name, and the rest of the file stays as it
 * was written. Writing the diagram again from the canvas would do for the
 * names, and lose the order and the comments that were about the old one.
 *
 * The file is then read back, and what it draws must be what it drew, but for
 * the name. A statement misread here is refused instead of being left behind
 * as a second node.
 */
export type Renamed = { code: string } | { problem: NameProblem };

interface Names {
  family: Family;
  /** A statement with `from` changed for `to`, which is spelled `now` where it stands alone. */
  statement(text: string, from: string, to: string, now: string): string;
  /** The braces inside which the words are not names of nodes. */
  body?: RegExp;
  /** The ways of spelling a name, the first that reads back being the one. */
  spelled: Array<(name: string) => string>;
}

/** `class A,B hot`, `style A fill:#f00`. */
const LISTED = /^(\s*(?:class|style)\s+)([^\s,]+(?:\s*,\s*[^\s,]+)*)(\s[\s\S]*)$/i;
const DESCRIBED = /^\s*acc(?:Title|Descr)\s*[:{]/;

/* ---------- entities ---------- */

const NAME = String.raw`("[^"]*"|[^\s"\x60:~[({<>|},]+)`;
const FIRST = new RegExp(String.raw`^(\s*)${NAME}`);
/** `A ||--o{ B : has`, `A:::hot one to many B : has`: what is round the names. */
const RELATION = new RegExp(
  String.raw`^(\s*)${NAME}((?::::[^\s|}]+)?(?:[^":]*?(?:--|\.\.|\.-|-\.)[^":]*?|\s[^":]*\bto\b[^":]*?\s)\s*)${NAME}((?::::[^\s:]+)?\s*:[\s\S]*)$`,
);
const NOT_ENTITIES =
  /^\s*(?:(?:end|\})\s*$|(?:subgraph|classDef)\s|direction\s+(?:TB|TD|BT|LR|RL)\b)/i;

const er: Names = {
  family: FAMILIES.er!,
  body: /^(?!\s*subgraph\s)/i,
  spelled: [erName],
  statement(text, from, to, now) {
    if (NOT_ENTITIES.test(text) || DESCRIBED.test(text)) return text;
    const one = (token: string) =>
      unquote(token) !== from ? token : token.startsWith('"') ? `"${to}"` : now;
    let m = LISTED.exec(text);
    if (m) return m[1] + m[2].replace(/[^\s,]+/g, one) + m[3];
    m = RELATION.exec(text);
    if (m) return m[1] + one(m[2]) + m[3] + one(m[4]) + m[5];
    return text.replace(FIRST, (_, space: string, token: string) => space + one(token));
  },
};

/* ---------- classes, actors and use cases ---------- */

/**
 * `from` changed where it stands as a word of its own, outside what `hidden`
 * finds. `A` is in `A--B` and in `A..B`, and in neither `A-1` nor `Shop.A`.
 */
function inWords(text: string, hidden: RegExp, from: string, now: string): string {
  const seen = text.replace(hidden, (m) => " ".repeat(m.length));
  const word = String.raw`[\p{L}\p{N}_]`;
  const name = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const at = new RegExp(
    `\`[^\`]*\`|(?<!${word}|${word}[-.])${name}(?!${word}|[-.]${word})`,
    "gu",
  );
  let out = "";
  let last = 0;
  for (const m of seen.matchAll(at)) {
    // Another name, in backticks, can hold this one.
    if (unquote(m[0]) !== from) continue;
    out += text.slice(last, m.index) + now;
    last = m.index + m[0].length;
  }
  return out + text.slice(last);
}

const cls: Names = {
  family: FAMILIES.class!,
  body: /^\s*class\s/,
  spelled: [className, (name) => `\`${name}\``],
  statement(text, from, to, now) {
    if (DESCRIBED.test(text) || /^\s*(?:classDef|namespace|direction|title)\s/.test(text)) {
      return text;
    }
    const css = /^(\s*cssClass\s+")([^"]*)("[\s\S]*)$/.exec(text);
    if (css) {
      return css[1] + css[2].replace(/[^\s,]+/g, (id) => (id === from ? to : id)) + css[3];
    }
    // One name, after the word that says what is done with it.
    const m =
      /^(\s*(?:(?:class|style|click|link|callback|note\s+for)\s+|<<[^>]*>>\s*))(`[^`]*`|[^\s~:"[({`]+)([\s\S]*)$/.exec(
        text,
      );
    if (m) return m[1] + (unquote(m[2]) === from ? now : m[2]) + m[3];
    // Up to the colon: after it are a relationship's words, or a member.
    return inWords(text, /"[^"]*"|~[^~\s]*~|:::\S+|:[\s\S]*$/g, from, now);
  },
};

const usecase: Names = {
  family: { read: () => ({}), multiline: true },
  spelled: [(name) => name],
  statement(text, from, _to, now) {
    if (DESCRIBED.test(text) || /^\s*(?:classDef|systemBoundary|direction)\s/.test(text)) {
      return text;
    }
    const m = LISTED.exec(text);
    if (m) return m[1] + m[2].replace(/[^\s,]+/g, (id) => (id === from ? now : id)) + m[3];
    return inWords(
      text,
      /"[^"]*"|'[^']*'|\([^)]*\)|\[[^\]]*\]|@\{[\s\S]*?\}|<<[^>]*>>|:::\S+|:(?:include|extend)\b/g,
      from,
      now,
    );
  },
};

/* ---------- participants, whose names can be more than a word ---------- */

const ARROW = new RegExp(SEQ_ARROW.source, "d");
const sequence: Names = {
  family: FAMILIES.sequence!,
  spelled: [(name) => name],
  statement(text, from, _to, now) {
    if (DESCRIBED.test(text) || /^\s*title[\s:]/i.test(text)) return text;
    const one = (name: string) => (name.trim() === from ? name.replace(from, () => now) : name);
    const m =
      /^(\s*(?:create\s+)?(?:participant|actor)\s+)(.+?)(\s*(?:@\{[\s\S]*|\sas\s[\s\S]*)?)$/i.exec(
        text,
      ) ??
      /^(\s*note\s+(?:(?:left|right)\s+of|over)\s+)([^:]+)(:[\s\S]*)$/i.exec(text) ??
      /^(\s*(?:links?|properties|details)\s+)([^:>]+)(:[\s\S]*)$/i.exec(text) ??
      /^(\s*(?:activate|deactivate|destroy)\s+)(.+?)(\s*)$/i.exec(text);
    if (m) return m[1] + m[2].split(",").map(one).join(",") + m[3];
    if (
      /^\s*(?:loop|alt|else|opt|par|par_over|and|rect|critical|option|break|box)\b/i.test(text)
    ) {
      return text;
    }
    const line = text.trimStart();
    const spans = ARROW.exec(line)?.indices;
    if (!spans) return text;
    const [[a, b], [c, d]] = [spans[1]!, spans[3]!];
    return (
      text.slice(0, text.length - line.length) +
      line.slice(0, a) +
      one(line.slice(a, b)) +
      line.slice(b, c) +
      one(line.slice(c, d)) +
      line.slice(d)
    );
  },
};

const NAMES: Partial<Record<DiagramKind, Names>> = { er, class: cls, usecase, sequence };

/* ---------- the file ---------- */

/** Inside braces that hold no names: an entity's attributes, a class's members. */
function inBody(scope: Scope | null, body: RegExp | undefined): boolean {
  for (let s = scope; body && s?.opener; s = s.parent) {
    if (body.test(s.opener.text[0])) return true;
  }
  return false;
}

/** The names in `%% graph:positions` and the like, by which a layout is kept. */
function inLayout(line: string, from: string, to: string, links: Map<string, string>): string {
  const m = /^(\s*%%\s*graph:(positions|nodes|waypoints|edges)\s+)(\{.*\})\s*$/.exec(line);
  if (!m) return line;
  const ofLinks = m[2] === "waypoints" || m[2] === "edges";
  try {
    const kept = Object.entries(JSON.parse(m[3]) as Record<string, unknown>).map(([key, v]) => [
      ofLinks ? (links.get(key) ?? key) : key === from ? to : key,
      v,
    ]);
    return m[1] + JSON.stringify(Object.fromEntries(kept));
  } catch {
    return line;
  }
}

/** What a file draws, in words that can be compared. */
function drawn(p: ParsedDiagram, from: string, to: string): string {
  const name = (id: unknown) => (id === from ? to : id);
  const at = new Map(p.edges.map((e, i) => [e.id, i]));
  return JSON.stringify([
    p.direction,
    p.title,
    p.accTitle,
    p.accDescr,
    p.classDefs,
    p.nodes.map((n) => {
      const data: Record<string, unknown> = { ...n.data };
      // With no alias, a node is labelled by its name; `A["A"]` stays an "A".
      if (name(n.id) === to && data.label === n.id) data.label = from;
      // A use case diagram's nodes carry the file they were read from.
      delete data.doc;
      return [
        name(n.id),
        n.type,
        name(n.parentId),
        { ...data, uc: name(data.uc), target: name(data.target) },
      ];
    }),
    p.edges.map((e) => [name(e.source), name(e.target), { ...e.data, doc: undefined }]),
    p.items?.map((it) =>
      it.kind === "message"
        ? at.get(it.edgeId)
        : it.kind === "note"
          ? { ...it, a: name(it.a), b: name(it.b) }
          : it.kind === "active"
            ? { ...it, actor: name(it.actor) }
            : it,
    ),
  ]);
}

export async function renameNode(code: string, from: string, to: string): Promise<Renamed> {
  const before = await parseDiagram(code);
  if (before.nodes.some((n) => n.id === to)) return { problem: "taken" };
  const names = NAMES[before.kind];
  const parts = names && split(code, names.family);
  if (!parts || /["`\n]/.test(to)) return { problem: "refused" };

  const { items } = read(parts.lines, names.family);
  const name = (id: string) => (id === from ? to : id);
  const old = waypointKeys(before.edges);
  const now = waypointKeys(
    before.edges.map((e) => ({ ...e, source: name(e.source), target: name(e.target) })),
  );
  const links = new Map([...old].map(([id, key]) => [key, now.get(id)!]));

  for (const spelling of new Set(names.spelled.map((spell) => spell(to)))) {
    const lines = [...parts.lines];
    for (const it of items) {
      if (it.type !== "statement" || inBody(it.scope, names.body)) continue;
      const text = lines.slice(it.from, it.last + 1).join("\n");
      const next = names.statement(text, from, to, spelling).split("\n");
      next.forEach((line, i) => (lines[it.from + i] = line));
    }
    // The first line may go on after the diagram's own word.
    const head = parts.head.replace(
      /(\b(?:erDiagram|classDiagram(?:-v2)?|sequenceDiagram|usecase-beta)[^\S\n]+)(\S[^\n]*)$/,
      (_, own: string, rest: string) => own + names.statement(rest, from, to, spelling),
    );
    const next = [head, ...lines.map((l) => inLayout(l, from, to, links))].join("\n");
    try {
      const after = await parseDiagram(next);
      if (drawn(after, from, to) === drawn(before, from, to)) return { code: next };
    } catch {
      // Not a name Mermaid takes, or not in every place this one is written.
    }
  }
  return { problem: "refused" };
}
