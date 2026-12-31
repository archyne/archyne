import type { DiagramKind } from "./types";
import { splitHead } from "./preamble";

/**
 * A Mermaid file as statements: enough of each to find it again in another
 * version of the same file, and no more. Mermaid's own parser says what a
 * diagram is; this says which lines said it, for the two modules that write
 * into a file the person wrote — editSource.ts and keepSource.ts.
 */

/** One statement, as far as finding it again in another file goes. */
interface Reading {
  /**
   * What to recognise it by, best first: `>a>b` for an edge, `#a` for a node.
   * A statement and its rewritten self share at least one of these.
   */
  keys?: string[];
  /**
   * Set on a statement the model does not hold, to the keys of what it is
   * about: it is dropped with them, and written after them.
   */
  keep?: string[];
  /** With `keep`: it means something only in the block it is in. */
  local?: boolean;
  /** Opens a block, whose name this is; `""` when it has none yet. */
  open?: string;
  close?: boolean;
  /** `--` in a state: the block goes on under another name. */
  next?: boolean;
}

type Reader = (statement: string) => Reading;

export interface Family {
  read: Reader;
  /** Statements are written in the order they are read. */
  ordered?: boolean;
  /** What else starts a comment, besides `%%`. */
  comment?: RegExp;
  /** A statement that runs over several lines, and what ends it. */
  spans?: Array<{ from: RegExp; to: RegExp }>;
  /** Quotes and `@{ … }` may run over several lines. */
  multiline?: boolean;
  /** `;` ends a statement. */
  semicolons?: boolean;
}

/** A block of statements: a subgraph, a composite state, a class's body. */
export interface Scope {
  name: string;
  parent: Scope | null;
  /** The statement it starts at, and the one it ends at. */
  opener: Item | null;
  closer: Item | null;
  /** The statement that opened the block it is part of; for all but a region, `opener`. */
  block: Item | null;
}

export interface Item extends Reading {
  type: "blank" | "comment" | "statement";
  text: string[];
  /** Its first and last line; for one that opens a block, the block's last. */
  from: number;
  to: number;
  /** The last line of the statement itself, blocks included. */
  last: number;
  scope: Scope;
}

const DIRECTION = /^direction\s+(TB|TD|BT|LR|RL)\b/i;
export const unquote = (s: string) => s.trim().replace(/^(["'`])([\s\S]*)\1$/, "$2");
export const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();
const ids = (s: string) =>
  s
    .split(",")
    .map((id) => `#${unquote(id)}`)
    .filter((id) => id !== "#");

/* ---------- flowchart, swimlane, agentflow ---------- */

const NODE_ID = /^(?:[^\s[\](){}<>|;&@:,~=-]|-(?![->.])|=(?!=)|:(?!::))+/;
const CLOSERS: Record<string, string> = { "[": "]", "(": ")", "{": "}", ">": "]" };
const LINK = /^\s*(?:([^\s"@]+)@)?\s*(?:~~~+|[xo<]?(--|==|-\.))/;
const LINK_END: Record<string, RegExp> = {
  "--": /^\s*[xo<]?--+[-xo>]\s*/,
  "==": /^\s*[xo<]?==+[=xo>]\s*/,
  "-.": /^\s*[xo<]?-?\.+-[xo>]?\s*/,
};

/** Past the bracket or brace that `text[at]` opens, minding quotes. */
function pastBracket(text: string, at: number): number {
  const stack = [CLOSERS[text[at]]];
  for (let i = at + 1; i < text.length; i++) {
    if (text[i] === '"') {
      const end = text.indexOf('"', i + 1);
      if (end < 0) return text.length;
      i = end;
    } else if (text[i] === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return i + 1;
    } else if (text[i] !== ">" && CLOSERS[text[i]]) {
      stack.push(CLOSERS[text[i]]);
    }
  }
  return text.length;
}

/** One end of a link as the file has it: `a[One]:::hot`. */
export interface Ref {
  id: string;
  from: number;
  /** Its brackets, its `@{ … }` and its classes: where each starts and ends. */
  bracket?: [number, number];
  meta?: [number, number];
  classes: Array<{ name: string; from: number; to: number }>;
  to: number;
}
/** `a[One] & b -->|x| c --> d`: its ends, and the links between them. */
export interface Chain {
  groups: Ref[][];
  links: Array<[number, number]>;
  /** Read to the end; false when something in it is not understood. */
  whole: boolean;
}

export function readChain(text: string): Chain {
  const chain: Chain = { groups: [], links: [], whole: false };
  let at = 0;
  const skip = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(text.slice(at));
    if (m) at += m[0].length;
    return m;
  };
  for (;;) {
    const group: Ref[] = [];
    do {
      skip(/^\s+/);
      const from = at;
      const id = skip(NODE_ID)?.[0];
      if (!id) return chain;
      const ref: Ref = { id, from, classes: [], to: at };
      for (;;) {
        const start = at;
        if (!ref.meta && text.startsWith("@{", at)) {
          at = pastBracket(text, at + 1);
          ref.meta = [start, at];
        } else if (!ref.bracket && !ref.meta && CLOSERS[text[at]]) {
          at = pastBracket(text, at);
          ref.bracket = [start, at];
        } else {
          const m = skip(/^:::([^\s&;@]+)/);
          if (!m) break;
          ref.classes.push({ name: m[1], from: start, to: at });
        }
      }
      ref.to = at;
      group.push(ref);
    } while (skip(/^\s*&/));
    chain.groups.push(group);

    const start = at;
    const link = LINK.exec(text.slice(at));
    if (!link) break;
    if (link[1]) at += text.slice(at).indexOf("@") + 1;
    if (!skip(/^\s*~~~+/)) {
      const end = LINK_END[link[2]];
      if (!skip(end)) {
        // `-- some text -->`: on to where the same line ends.
        skip(/^\s*[xo<]?(--|==|-\.)/);
        while (at < text.length && !end.test(text.slice(at))) {
          at = text[at] === '"' ? text.indexOf('"', at + 1) + 1 || text.length : at + 1;
        }
        skip(end);
      }
    }
    skip(/^\s*\|(?:\s*"[^"]*"\s*|[^|]*)\|/);
    chain.links.push([start, at]);
  }
  chain.whole = !text.slice(at).trim();
  return chain;
}

/** The links of a chain in the order Mermaid makes them, and its nodes, as keys. */
function chainKeys({ groups }: Chain): string[] {
  const edges = groups
    .slice(1)
    .flatMap((to, i) => groups[i].flatMap((a) => to.map((b) => `>${a.id}>${b.id}`)));
  return [...edges, ...new Set(groups.flat().map((ref) => `#${ref.id}`))];
}

const readFlow: Reader = (s) => {
  let m: RegExpExecArray | null;
  if ((m = /^(?:subgraph|flow)\b\s*([\s\S]*)$/.exec(s))) {
    // `subgraph one [Title]`, `subgraph one`; a title with no id has the
    // name Mermaid gives it, which is a count — see `read`.
    const id =
      /^([^\s["]+)\s*(?:\[|@\{|$)/.exec(m[1])?.[1] ??
      /^"`?([^\s"]+?)`?"$/.exec(m[1])?.[1] ??
      "";
    return { open: id, keys: id ? [`#${id}`] : [] };
  }
  if (/^global\b/.test(s)) return { open: "global" };
  if (/^end\b\s*$/.test(s)) return { close: true };
  if (DIRECTION.test(s)) return { keep: [], local: true };
  if ((m = /^click\s+(\S+)/.exec(s))) return { keep: ids(m[1]) };
  if (/^(linkStyle|classDef)\s+(\S+,)?default\b/.test(s)) return { keep: [] };
  if (/^(linkStyle|class|classDef|style)\s/.test(s)) {
    return { keys: [squeeze(s), s.split(/\s+/, 2).join(" ")] };
  }
  if ((m = /^connector\s+([^\s["@]+)/.exec(s))) return { keys: [`#${m[1]}`] };
  if ((m = /^([^\s@"]+)@\{/.exec(s)) && pastBracket(s, m[0].length - 1) >= s.trimEnd().length) {
    return { keys: [`@${m[1]}`, `#${m[1]}`] };
  }
  return { keys: chainKeys(readChain(s)) };
};

/* ---------- the other families ---------- */

const readState: Reader = (s) => {
  let m: RegExpExecArray | null;
  if (s === "}") return { close: true };
  if (s === "--") return { next: true };
  if (DIRECTION.test(s)) return { keep: [], local: true, keys: ["direction"] };
  if ((m = /^note\s+(?:left|right)\s+of\s+([^\s:]+)/i.exec(s))) {
    return { keep: ids(m[1]), local: true };
  }
  if ((m = /^click\s+(\S+)/i.exec(s))) return { keep: ids(m[1]) };
  if (/^(scale\s+\d+\s+width|hide empty description|classDef\s+default)\b/i.test(s)) {
    return { keep: [] };
  }
  if (/^(classDef|class|style)\s/i.test(s)) {
    return { keys: [squeeze(s), s.split(/\s+/, 2).join(" ")] };
  }
  if ((m = /^state\s+(?:"[^"]*"\s+as\s+)?([^\s{<["]+)/i.exec(s))) {
    return { keys: [`#${m[1]}`], ...(s.endsWith("{") ? { open: m[1] } : {}) };
  }
  const end = (t: string) => t.trim().replace(/:::.*$/, "");
  if ((m = /^(.+?)\s*-->\s*([^\s:]+(?::::[^\s:]+)?)/.exec(s))) {
    const [a, b] = [end(m[1]), end(m[2])];
    return { keys: [`>${a}>${b}`, ...[a, b].filter((x) => x !== "[*]").map((x) => `#${x}`)] };
  }
  m = /^([^\s:{]+)/.exec(s);
  return { keys: m ? [`#${m[1]}`] : [] };
};

/** `a ||--o{ b : has`, `A "1" <|-- "*" B`: two names around something drawn. */
const relation = (a: string, b: string): Reading => ({
  keys: [`>${unquote(a)}>${unquote(b)}`, `#${unquote(a)}`, `#${unquote(b)}`],
});
const NAME = String.raw`("[^"]*"|\x60[^\x60]*\x60|[^\s"\x60:~[({<>|]+)`;
const ER_LINK = new RegExp(
  String.raw`^${NAME}(?::::[^\s|}]+)?(?:\s*(?:\S.*?)?(?:--|\.\.|\.-|-\.).*?|\s.*\bto\b.*?\s)\s*${NAME}(?::::[^\s:]+)?\s*:`,
);

const readEr: Reader = (s) => {
  let m: RegExpExecArray | null;
  if (s === "}" || /^end\s*$/i.test(s)) return { close: true };
  if (DIRECTION.test(s)) return { keep: [], local: true, keys: ["direction"] };
  if ((m = /^subgraph\s+("[^"]*"|[^\s[]+)/i.exec(s))) {
    return { open: unquote(m[1]), keys: [`#${unquote(m[1])}`] };
  }
  if (/^classDef\s+(\S+,)?default\b/i.test(s)) return { keep: [] };
  if (/^(classDef|class|style)\s/i.test(s)) {
    return { keys: [squeeze(s), s.split(/\s+/, 2).join(" ")] };
  }
  if ((m = ER_LINK.exec(s))) return relation(m[1], m[2]);
  // An attribute's name, or an entity's.
  m = new RegExp(`^${NAME}`).exec(s);
  const id = m ? unquote(m[1]) : "";
  if (s.endsWith("{")) return { open: id, keys: [`#${id}`] };
  if (m && /^\s*(?:\[.*\])?\s*(?::::\S+)?$/.test(s.slice(m[0].length)))
    return { keys: [`#${id}`] };
  return { keys: [squeeze(s), ...(id ? [`#${id}`] : [])] };
};

const CLASS_LINK = new RegExp(
  String.raw`^${NAME}(?:~[^~]*~)?(?::::\S+)?\s*(?:"[^"]*")?\s*(?:<\||\(\)|[<*]|o(?=--|\.\.))?(?:--|\.\.)(?:\|>|\(\)|[>*]|o(?=[\s"]))?\s*(?:"[^"]*")?\s*${NAME}`,
);

const readClass: Reader = (s) => {
  let m: RegExpExecArray | null;
  if (s === "}") return { close: true };
  if (DIRECTION.test(s)) return { keep: [], local: true, keys: ["direction"] };
  if ((m = /^(?:click|link|callback)\s+(`[^`]*`|[^\s~]+)/.exec(s))) return { keep: ids(m[1]) };
  if (/^classDef\s+(\S+,)?default\b/.test(s)) return { keep: [] };
  if (/^(classDef|cssClass|style)\s/.test(s)) {
    return { keys: [squeeze(s), s.split(/\s+/, 2).join(" ")] };
  }
  if ((m = /^namespace\s+([^\s{["]+)/.exec(s))) return { open: m[1], keys: [`#${m[1]}`] };
  if (/^note\b/.test(s)) return { keys: [squeeze(s)] };
  if ((m = new RegExp(`^class\\s+${NAME}`).exec(s))) {
    const id = unquote(m[1]);
    return { keys: [`#${id}`], ...(s.endsWith("{") ? { open: id } : {}) };
  }
  if ((m = CLASS_LINK.exec(s))) return relation(m[1], m[2]);
  m = new RegExp(`^${NAME}`).exec(s);
  return { keys: [squeeze(s), ...(m ? [`#${unquote(m[1])}`] : [])] };
};

const readC4: Reader = (s) => {
  if (s === "}") return { close: true };
  if (DIRECTION.test(s)) return { keep: [] };
  const m = /^(\w+)\s*\(\s*([^,)]*)(?:,\s*([^,)]*))?(?:,\s*([^,)]*))?/.exec(s);
  if (!m) return { keys: [s.split(/\s+/, 1)[0]] };
  const [a, b] = [unquote(m[2] ?? ""), unquote(m[3] ?? "")];
  if (m[1] === "UpdateLayoutConfig") return { keep: [] };
  if (m[1] === "UpdateElementStyle") return { keep: [`#${a}`] };
  if (m[1] === "UpdateRelStyle") return { keep: [`>${a}>${b}`] };
  if (m[1] === "RelIndex") return { keys: [`>${b}>${unquote(m[4] ?? "")}`] };
  if (/Rel/.test(m[1])) return { keys: [`>${a}>${b}`] };
  return { keys: [`#${a}`], ...(s.endsWith("{") ? { open: a } : {}) };
};

const readArchitecture: Reader = (s) => {
  let m: RegExpExecArray | null;
  if (/^title\b/.test(s)) return { keep: [] };
  if ((m = /^align\s+(?:row|column)\s+(.*)$/.exec(s))) {
    return {
      keep: m[1]
        .trim()
        .split(/\s+/)
        .map((id) => `#${id}`),
    };
  }
  if ((m = /^(?:group|service|junction)\s+([\w-]+)/.exec(s))) return { keys: [`#${m[1]}`] };
  m = /^([\w-]+)(?:\{group\})?\s*:\s*[LRTB]\b.*\b[LRTB]\s*:\s*([\w-]+)/.exec(s);
  return m ? relation(m[1], m[2]) : {};
};

const readRequirement: Reader = (s) => {
  let m: RegExpExecArray | null;
  if (s === "}") return { close: true };
  if (DIRECTION.test(s)) return { keep: [], local: true, keys: ["direction"] };
  if (/^title\s/i.test(s) || /^classDef\s+(\S+,)?default\b/i.test(s)) return { keep: [] };
  if (/^(classDef|class|style)\s/i.test(s)) {
    return { keys: [squeeze(s), s.split(/\s+/, 2).join(" ")] };
  }
  if ((m = /^\w+\s+("[^"]*"|[^\s:{]+)(?::::[^\s{]+)?\s*\{$/.exec(s))) {
    return { open: unquote(m[1]), keys: [`#${unquote(m[1])}`] };
  }
  if ((m = /^("[^"]*"|\S+)\s*<-\s*\w+\s*-\s*("[^"]*"|\S+)$/.exec(s)))
    return relation(m[2], m[1]);
  if ((m = /^("[^"]*"|\S+)\s*-\s*\w+\s*->\s*("[^"]*"|\S+)$/.exec(s)))
    return relation(m[1], m[2]);
  // A field: `risk: high`.
  return { keys: [s.split(":", 1)[0].trim().toLowerCase()] };
};

export const SEQ_ARROW =
  /^(.+?)\s*(?:\(\)\s*)?(<<--?>>|--?>>?|--?x|--?\)|--?\|[\\/]|--?\\\\|--?\/\/|\/\|--?|\\\|--?|\/\/--?|\\\\--?)\s*(?:\(\)\s*)?[+-]?\s*([^:]+?)\s*:\s*(.*)$/;

const readSequence: Reader = (s) => {
  let m: RegExpExecArray | null;
  if (/^title[\s:]/i.test(s)) return { keep: [] };
  if ((m = /^(?:links?|properties|details)\s+([^:]+):/i.exec(s))) return { keep: ids(m[1]) };
  if ((m = /^(?:create\s+)?(?:participant|actor)\s+(.+?)\s*(?:@\{.*|\sas\s.*)?$/i.exec(s))) {
    return { keys: [`#${m[1]}`] };
  }
  if (
    /^(note|loop|alt|else|opt|par|par_over|and|rect|critical|option|break|box|end)\b/i.test(s)
  ) {
    return { keys: [squeeze(s).toLowerCase(), s.split(/\s/, 1)[0].toLowerCase()] };
  }
  if (/^(activate|deactivate|destroy|autonumber)\b/i.test(s)) return { keys: [squeeze(s)] };
  if ((m = SEQ_ARROW.exec(s))) {
    return { keys: [`>${m[1]}>${m[3]}:${m[4]}`, `>${m[1]}>${m[3]}`] };
  }
  return { keys: [squeeze(s)] };
};

/** `root((Launch))`, `todo[To do]@{ … }`, `Bare words`: by its id, or its words. */
const readTree: Reader = (s) => {
  const m = /^([^([{)>]*)(?:[([{)]+)"?`?([\s\S]*?)`?"?[)\]}(]+(?:@\{[\s\S]*)?$/.exec(s);
  if (!m) return { keys: [squeeze(s)] };
  return { keys: [...(m[2].trim() ? [squeeze(m[2])] : []), ...ids(m[1])] };
};

const readTimeline: Reader = (s) => {
  if (/^title\s/.test(s)) return { keys: ["title"] };
  if (/^section\s/.test(s)) return { keys: [squeeze(s)] };
  return { keys: [squeeze(s), squeeze(s.split(/\s:(?=\s)/, 1)[0])] };
};

const flow: Family = { read: readFlow, multiline: true, semicolons: true };
export const FAMILIES: Partial<Record<DiagramKind, Family>> = {
  flowchart: flow,
  swimlane: flow,
  agentflow: flow,
  state: {
    read: readState,
    comment: /^#/,
    spans: [{ from: /^note\s+(left|right)\s+of\s+[^\s:]+\s*$/i, to: /^end note\b/i }],
  },
  er: { read: readEr, multiline: true },
  class: { read: readClass, multiline: true },
  sequence: { read: readSequence, ordered: true, comment: /^#/ },
  architecture: { read: readArchitecture },
  c4: { read: readC4 },
  requirement: { read: readRequirement, comment: /^[#%]/ },
  mindmap: { read: readTree, ordered: true, multiline: true },
  timeline: { read: readTimeline, ordered: true },
  kanban: { read: readTree, ordered: true, multiline: true },
};

/* ---------- reading a file into statements ---------- */

/** Archyne's own lines, which each have a writer. */
const OWN = /^%%\s*(archyne|graph):/;
/** Mermaid takes a line with nothing after its `%%` for something else. */
export const COMMENT = /^%%./;

/** Whether every quote and `@{` opened in `text` is closed in it. */
function balanced(text: string): boolean {
  let braces = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      const end = text.indexOf('"', i + 1);
      if (end < 0) return false;
      i = end;
    } else if (braces ? text[i] === "{" : text.startsWith("@{", i)) {
      braces++;
      if (text[i] === "@") i++;
    } else if (braces && text[i] === "}") braces--;
  }
  return braces === 0;
}

/** `a --> b; click a href "x"`, apart: `;` in quotes or brackets is text. */
function splitStatements(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') i = text.indexOf('"', i + 1) >>> 0;
    else if (text[i] === ";") {
      out.push(text.slice(from, i));
      from = i + 1;
    } else if (text[i] !== ">" && CLOSERS[text[i]]) i = pastBracket(text, i) - 1;
  }
  out.push(text.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The most lines one statement may run over before it is taken to be one line. */
const LONGEST = 200;

export function read(
  lines: string[],
  family: Family,
): { items: Item[]; blocks: Map<string, Scope> } {
  const items: Item[] = [];
  const blocks = new Map<string, Scope>();
  let scope: Scope = { name: "", parent: null, opener: null, closer: null, block: null };
  let closed = 0;
  const push = (
    type: Item["type"],
    text: string[],
    from: number,
    to: number,
    reading: Reading = {},
  ): Item => {
    const item: Item = { type, text, from, to, last: to, scope, ...reading };
    items.push(item);
    return item;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (OWN.test(line)) continue;
    if (!line) {
      push("blank", [""], i, i);
      continue;
    }
    if (COMMENT.test(line) || family.comment?.test(line)) {
      // A directive may run on: `%%{init: {` … `}}%%`.
      let to = i;
      if (line.startsWith("%%{")) {
        to = Math.max(
          i,
          lines.findIndex((l, k) => k >= i && l.includes("}%%")),
        );
      }
      push("comment", lines.slice(i, to + 1), i, to);
      i = to;
      continue;
    }

    // The lines the statement runs over.
    const from = i;
    const taken = [lines[i]];
    const span = family.spans?.find((s) => s.from.test(line));
    const ended = (last: string): boolean => {
      if (span) return span.to.test(last);
      if (/^accDescr\s*\{/.test(line)) return last.includes("}");
      return !family.multiline || balanced(taken.join("\n"));
    };
    if (!ended(span ? "" : line)) {
      // A comment in the middle of it is one Mermaid takes out first: it goes above.
      const inside: string[] = [];
      let k = i + 1;
      for (; k < lines.length && k - i < LONGEST; k++) {
        const t = lines[k].trim();
        if (COMMENT.test(t)) {
          if (!OWN.test(t)) inside.push(lines[k]);
          continue;
        }
        taken.push(lines[k]);
        if (ended(t)) break;
      }
      if (k < lines.length && k - i < LONGEST) {
        if (inside.length) push("comment", inside, from, k);
        i = k;
      } else taken.length = 1;
    }
    const whole = taken.join("\n").trim();
    if (/^acc(Title|Descr)\b/.test(whole)) {
      push("statement", taken, from, i, { keys: ["acc"] });
      continue;
    }

    const parts = family.semicolons ? splitStatements(whole) : [whole.replace(/;$/, "").trim()];
    for (const part of parts) {
      const reading = family.read(part);
      if (reading.close && scope.parent) {
        const { block } = scope;
        if (block && !scope.name) {
          // `subgraph Some title`: Mermaid names it by how many were closed before.
          scope.name = `subGraph${closed}`;
          block.keys = [`#${scope.name}`];
        }
        if (scope.name !== "global") closed++;
        const inner = scope;
        blocks.set(inner.name, inner);
        scope = scope.parent;
        inner.closer = push("statement", taken, from, i, { close: true });
        if (block) block.to = i;
        continue;
      }
      if (reading.next && scope.parent) {
        const [name, n] = scope.name.split("#");
        const { parent, block } = scope;
        const divider = push("statement", taken, from, i, { next: true });
        scope.closer = divider;
        blocks.set(scope.name, scope);
        const next = `${name}#${Number(n ?? 0) + 1}`;
        scope = { name: next, parent, opener: divider, closer: null, block };
        continue;
      }
      // At the top of the file the direction is in the model, and written —
      // unless it is the ordinary one, whose line is then only kept.
      if (reading.keys?.[0] === "direction" && !scope.parent && !/\s(TB|TD)\b/i.test(part)) {
        delete reading.keep;
      }
      const item = push("statement", parts.length > 1 ? [part] : taken, from, i, reading);
      if (reading.open !== undefined) {
        scope = { name: reading.open, parent: scope, opener: item, closer: null, block: item };
      }
    }
  }
  return { items, blocks };
}

/* ---------- the two files, side by side ---------- */

/** Pairs what is the same in both lists and in the same order: the longest run of it. */
export function common(a: string[], b: string[]): Array<[number, number]> {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++;
  }
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < head; i++) pairs.push([i, i]);
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  // One edit leaves next to nothing here; a file replaced whole is not worth it.
  if (n && m && n * m <= 4e6) {
    const row = m + 1;
    const best = new Uint32Array((n + 1) * row);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        best[i * row + j] =
          a[head + i] === b[head + j]
            ? best[(i + 1) * row + j + 1] + 1
            : Math.max(best[(i + 1) * row + j], best[i * row + j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[head + i] === b[head + j]) pairs.push([head + i++, head + j++]);
      else if (best[(i + 1) * row + j] >= best[i * row + j + 1]) i++;
      else j++;
    }
  }
  for (let i = tail; i > 0; i--) pairs.push([a.length - i, b.length - i]);
  return pairs;
}

/** Which statement of the new file each one of the old file became. */
export function matchUp(old: Item[], now: Item[], ordered: boolean): Map<Item, Item> {
  const match = new Map<Item, Item>();
  const taken = new Set<Item>();
  const pair = (a: Item, b: Item) => {
    match.set(a, b);
    taken.add(b);
  };
  const a = old.filter((it) => it.type === "statement" && !it.keep && it.keys?.length);
  const b = now.filter((it) => it.type === "statement" && it.keys?.length);
  if (ordered) {
    const first = (it: Item) => it.keys![0];
    for (const [i, j] of common(a.map(first), b.map(first))) pair(a[i], b[j]);
  }

  const byKey = new Map<string, Item[]>();
  for (const it of b) {
    for (const key of it.keys!) byKey.set(key, [...(byKey.get(key) ?? []), it]);
  }
  const most = Math.max(0, ...a.map((it) => it.keys!.length));
  for (let level = 0; level < most; level++) {
    for (const it of a) {
      const key = it.keys![level];
      if (key === undefined || match.has(it)) continue;
      const free = (byKey.get(key) ?? []).filter((c) => !taken.has(c));
      const found = free.find((c) => c.scope.name === it.scope.name) ?? free[0];
      if (found) pair(it, found);
    }
  }
  if (ordered) {
    // Reworded: whatever stands between the same two neighbours in both.
    let after = -1;
    for (let i = 0; i < a.length; i++) {
      const known = match.get(a[i]);
      if (known) after = b.indexOf(known);
      else if (b[after + 1] && !taken.has(b[after + 1])) pair(a[i], b[++after]);
    }
  }
  // Said twice, written once.
  for (const it of a) {
    if (match.has(it)) continue;
    const same = it.keys!.flatMap((key) => byKey.get(key) ?? [])[0];
    if (same) match.set(it, same);
  }
  return match;
}

export const indentOf = (line: string) => /^\s*/.exec(line)![0];

/** The same lines, moved so that the first is indented by `indent`. */
export function reindent(text: string[], indent: string): string[] {
  const was = indentOf(text[0]);
  return text.map((line, i) => {
    if (!line.trim()) return "";
    return i === 0 || line.startsWith(was) ? indent + line.slice(was.length) : line;
  });
}

/** The lines below the header, and the text up to and including it. */
export function split(code: string, family: Family): { head: string; lines: string[] } | null {
  const text = code.replace(/\r\n?/g, "\n");
  const head = splitHead(text);
  if (!head) return null;
  const upTo = head.preamble.length + head.header.length;
  const lines = text.slice(upTo + 1).split("\n");
  // `graph TD; a --> b; %% …`: the first line can hold more than the header.
  const more = family.semicolons ? head.header.indexOf(";") : -1;
  if (more >= 0) lines.unshift(head.header.slice(more + 1));
  return { head: text.slice(0, upTo), lines };
}
