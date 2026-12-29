/**
 * Reading the D2 language: text in, shapes and connections out.
 *
 * D2 looks like a list of shapes and is closer to a small programming
 * language: a file says a thing once and changes it further down, a class
 * gives its look to many, a variable stands for a word or a whole block, and
 * `*.style.fill: red` speaks of shapes that may not have been written yet. So
 * it is read in two steps, a parser that knows only the grammar and an
 * evaluation that follows the rules, and `fromD2.ts` sees only what is left:
 * who contains whom, what joins what, and what each one looks like.
 *
 * What it is checked against is D2's own compiler, over the samples of its
 * documentation (`fromD2.test.ts` keeps a selection with its answers).
 *
 * Nothing here is a limit of the format that a reader would not expect: a file
 * brought in with `@import` is another file, and all there is to read is one.
 */

/* ---------- grammar ---------- */

interface Segment {
  text: string;
  /** In quotes, where a keyword is a name and a star is a star. */
  quoted: boolean;
}
type Path = Segment[];

type Value =
  | { kind: "text"; text: string; raw?: boolean; lang?: string }
  | { kind: "list"; items: Value[] }
  | { kind: "spread"; name: string }
  | { kind: "import" }
  | { kind: "null" | "suspend" | "unsuspend" };

interface Arrow {
  from: boolean;
  to: boolean;
}
interface SetStatement {
  kind: "set";
  path: Path;
  value?: Value;
  body?: Statement[];
  /** `&shape: person` keeps what matches, `!&shape: person` what does not. */
  filter?: "is" | "is not";
}
interface LinkStatement {
  kind: "link";
  scope: Path;
  ends: Path[];
  arrows: Arrow[];
  /** `(a -> b)[0]` speaks of a connection there is, and makes none. */
  index?: number | "*";
  attr: Path;
  value?: Value;
  body?: Statement[];
}
type Statement =
  | SetStatement
  | LinkStatement
  /** `(a -> b)[0] -> log`: a connection from a connection. */
  | { kind: "onLink"; ends: Path[] }
  | { kind: "spread"; name: string }
  | { kind: "import" };

const ARROW = /^(?:<(?:-(?:\\\n[ \t]*)?)+>?|(?:-(?:\\\n[ \t]*)?)+>|--+)/;

class Parser {
  private at = 0;
  constructor(private s: string) {}

  private inline(): void {
    for (;;) {
      const c = this.s[this.at];
      if (c === " " || c === "\t" || c === "\r") this.at++;
      else if (c === "\\" && /^\\\r?\n/.test(this.s.slice(this.at, this.at + 3)))
        this.at = this.s.indexOf("\n", this.at) + 1;
      else return;
    }
  }

  private lineEnd(): void {
    const end = this.s.indexOf("\n", this.at);
    this.at = end < 0 ? this.s.length : end;
  }

  body(nested = false): Statement[] {
    const out: Statement[] = [];
    while (this.at < this.s.length) {
      const c = this.s[this.at];
      if (/[\s;,]/.test(c)) this.at++;
      else if (c === "}") {
        this.at++;
        if (nested) return out;
      } else if (c === "#") this.lineEnd();
      else if (this.s.startsWith('"""', this.at)) {
        const end = this.s.indexOf('"""', this.at + 3);
        this.at = end < 0 ? this.s.length : end + 3;
      } else {
        const before = this.at;
        const read = this.statement();
        if (read) out.push(read);
        // Whatever it could not make sense of, it goes on from the next line.
        if (this.at === before) this.lineEnd();
      }
    }
    return out;
  }

  private statement(): Statement | null {
    if (this.s.startsWith("...", this.at)) {
      this.at += 3;
      const name = this.variable();
      if (name !== null) return { kind: "spread", name };
      this.lineEnd();
      return { kind: "import" };
    }
    let filter: SetStatement["filter"];
    if (this.s.startsWith("!&", this.at)) [filter, this.at] = ["is not", this.at + 2];
    else if (this.s[this.at] === "&") [filter, this.at] = ["is", this.at + 1];

    const path = this.s[this.at] === "(" ? [] : this.path(false);
    if (this.s[this.at] === "(") {
      this.at++;
      const { ends, arrows } = this.chain([], true);
      if (this.s[this.at] === ")") this.at++;
      const index = /^\[\s*(\d+|\*)\s*\]/.exec(this.s.slice(this.at, this.at + 12));
      if (index) this.at += index[0].length;
      let attr: Path = [];
      if (this.s[this.at] === ".") {
        this.at++;
        attr = this.path(false);
      }
      if (ends.length < 2) return null;
      this.inline();
      if (index && this.arrowAt()) {
        const on = this.chain([{ text: "", quoted: true }], false).ends.slice(1);
        this.assigned();
        return { kind: "onLink", ends: on };
      }
      return {
        ...{ kind: "link", scope: path, ends, arrows, attr },
        ...(index ? { index: index[1] === "*" ? "*" : Number(index[1]) } : {}),
        ...this.assigned(),
      };
    }
    if (path.length === 0) return null;
    this.inline();
    if (this.arrowAt()) {
      const { ends, arrows } = this.chain(path, false);
      if (ends.length < 2) return null;
      return { kind: "link", scope: [], ends, arrows, attr: [], ...this.assigned() };
    }
    return { kind: "set", path, ...(filter ? { filter } : {}), ...this.assigned() };
  }

  private arrowAt(): RegExpExecArray | null {
    // A long one can go over the end of a line, after a backslash.
    return ARROW.exec(this.s.slice(this.at, this.at + 80));
  }

  private chain(first: Path, grouped: boolean): { ends: Path[]; arrows: Arrow[] } {
    this.inline();
    const ends = [first.length ? first : this.path(grouped)];
    const arrows: Arrow[] = [];
    for (;;) {
      this.inline();
      const op = this.arrowAt();
      if (!op) break;
      this.at += op[0].length;
      this.inline();
      const next = this.path(grouped);
      if (next.length === 0) break;
      arrows.push({ from: op[0].startsWith("<"), to: op[0].endsWith(">") });
      ends.push(next);
    }
    return { ends, arrows };
  }

  /** `a.b."c.d"`, up to whatever ends a key. */
  private path(grouped: boolean): Path {
    const out: Path = [];
    for (;;) {
      this.inline();
      const segment = this.segment(grouped);
      if (!segment) return out;
      out.push(segment);
      this.inline();
      if (this.s[this.at] !== ".") return out;
      this.at++;
      if (this.s[this.at] === "(") return out;
    }
  }

  private segment(grouped: boolean): Segment | null {
    const c = this.s[this.at];
    if (c === '"' || c === "'") return { text: this.quoted(c), quoted: true };
    let text = "";
    let escaped = false;
    const from = this.at;
    while (this.at < this.s.length) {
      const d = this.s[this.at];
      if (d === "\\" && this.at + 1 < this.s.length) {
        text += this.s[this.at + 1] === "n" ? "\n" : this.s[this.at + 1];
        escaped = true;
        this.at += 2;
        continue;
      }
      if (/[\n;:.{}]/.test(d) || (grouped && d === ")")) break;
      if (d === "#" && (this.at === from || /\s/.test(this.s[this.at - 1]))) break;
      if ((d === "-" || d === "<") && this.arrowAt()) break;
      text += d;
      this.at++;
    }
    text = text.trim();
    return text ? { text, quoted: escaped } : null;
  }

  private quoted(mark: string): string {
    let text = "";
    this.at++;
    while (this.at < this.s.length) {
      const c = this.s[this.at];
      if (c === "\\" && this.s[this.at + 1] === "\n") this.at += 2;
      else if (mark === '"' && c === "\\") {
        const d = this.s[this.at + 1];
        text += d === "n" ? "\n" : d === "t" ? "\t" : (d ?? "");
        this.at += 2;
      } else if (c === mark) {
        this.at++;
        if (mark !== "'" || this.s[this.at] !== "'") break;
        text += "'";
        this.at++;
      } else {
        text += c;
        this.at++;
      }
    }
    return text;
  }

  /** `${a.b}`, or null when that is not what comes next. */
  private variable(): string | null {
    const found = /^\$\{([^}\n]*)\}/.exec(this.s.slice(this.at, this.at + 300));
    if (!found) return null;
    this.at += found[0].length;
    return found[1].trim();
  }

  /** What follows a key: a value, a block, both, or neither. */
  private assigned(): { value?: Value; body?: Statement[] } {
    this.inline();
    const out: { value?: Value; body?: Statement[] } = {};
    if (this.s[this.at] === ":") {
      this.at++;
      this.inline();
      if (this.s[this.at] !== "{") {
        const value = this.value(false);
        if (value) out.value = value;
        this.inline();
      }
    }
    if (this.s[this.at] === "{") {
      this.at++;
      out.body = this.body(true);
    }
    return out;
  }

  private value(listed: boolean): Value | null {
    const c = this.s[this.at];
    if (c === "[") return this.list();
    if (c === "|") return this.block();
    if (c === "'" || c === '"') {
      const text = this.quoted(c);
      return { kind: "text", text, ...(c === "'" ? { raw: true } : {}) };
    }
    if (this.s.startsWith("...", this.at)) {
      this.at += 3;
      const name = this.variable();
      if (name !== null) return { kind: "spread", name };
    }
    let text = "";
    const from = this.at;
    while (this.at < this.s.length) {
      const d = this.s[this.at];
      if (d === "$") {
        const start = this.at;
        if (this.variable() !== null) {
          text += this.s.slice(start, this.at);
          continue;
        }
      }
      if (d === "\\" && this.at + 1 < this.s.length) {
        const next = this.s[this.at + 1];
        text += next === "n" ? "\n" : next === "\n" ? "" : next;
        this.at += 2;
        continue;
      }
      if (/[\n;{}]/.test(d) || (listed && d === "]")) break;
      if (d === "#" && this.at > from && /\s/.test(this.s[this.at - 1])) break;
      text += d;
      this.at++;
    }
    text = text.trim();
    if (text === "null" || text === "suspend" || text === "unsuspend") return { kind: text };
    if (text.startsWith("@")) return { kind: "import" };
    return text ? { kind: "text", text } : null;
  }

  private list(): Value {
    const items: Value[] = [];
    this.at++;
    while (this.at < this.s.length) {
      const c = this.s[this.at];
      if (/[\s;,]/.test(c)) this.at++;
      else if (c === "#") this.lineEnd();
      else if (c === "]") {
        this.at++;
        break;
      } else {
        const before = this.at;
        const item = this.value(true);
        if (item) items.push(item);
        if (this.at === before) this.at++;
      }
    }
    return { kind: "list", items };
  }

  /** `|md … |`, with any marks doubling the bar: `||md … ||`, `` |`go … `| ``. */
  private block(): Value {
    const open = /^\|([^\w\s]*)([\w+-]*)/.exec(this.s.slice(this.at, this.at + 60))!;
    this.at += open[0].length;
    const close = `${[...open[1]].reverse().join("")}|`;
    let end = this.s.indexOf(close, this.at);
    if (end < 0) end = this.s.length;
    const lines = this.s.slice(this.at, end).replace(/\r/g, "").split("\n");
    this.at = end + close.length;
    const indents = lines
      .slice(1)
      .flatMap((l) => (l.trim() ? [/^\s*/.exec(l)![0].length] : []));
    const by = indents.length ? Math.min(...indents) : 0;
    const text = [lines[0].trim(), ...lines.slice(1).map((l) => l.slice(by).trimEnd())]
      .join("\n")
      .replace(/^\n+|\n+$/g, "");
    return { kind: "text", text, lang: open[2] || "md" };
  }
}

/* ---------- what a file comes to ---------- */

type Setting = string | string[] | null;
type Settings = Map<string, Setting>;

export interface D2Shape {
  /** As first written; what finds it again is its lower case. */
  name: string;
  parent: D2Shape | null;
  children: Map<string, D2Shape>;
  /** Its place among all shapes and connections, in the order written. */
  order: number;
  own: Settings;
  /** What a `*` rule gave it, which gives way to its own and its class's. */
  given: Settings;
  vars: Statement[][];
  asleep?: boolean;
}

export interface D2Link {
  from: D2Shape;
  to: D2Shape;
  arrow: Arrow;
  /** The block it was written in: a frame of messages in a sequence. */
  scope: D2Shape;
  order: number;
  own: Settings;
  given: Settings;
  asleep?: boolean;
}

export interface D2Board {
  /** Where it is in the file: "" for the file itself, `layers.deploy`, … */
  name: string;
  root: D2Shape;
  links: D2Link[];
  /** Files named with `@`, which were not there to read. */
  missing: number;
  /** Connections that start or end on another connection. */
  onLinks: number;
  /** A setting by its path (`style.fill`), its own, its class's or a rule's. */
  get(of: D2Shape | D2Link, key: string): string | undefined;
}

/** The words that are never a shape's name, unless in quotes. */
const RESERVED = new Set(
  (
    "label desc description shape icon tooltip link near width height top left " +
    "direction class classes vars style source-arrowhead target-arrowhead constraint " +
    "grid-rows grid-columns grid-gap vertical-gap horizontal-gap layout layers " +
    "scenarios steps filled numbered branched annotation"
  ).split(" "),
);
/** Read before the rest, whatever their place in the file, or not here at all. */
const APART = new Set(["vars", "classes", "layers", "scenarios", "steps"]);
const BOARDS = ["layers", "scenarios", "steps"];

const keyword = (s: Segment): string | null => {
  if (s.quoted) return null;
  const word = s.text.toLowerCase().replace(/_/g, "-");
  return RESERVED.has(word) ? word : null;
};
const isGlob = (s: Segment) => !s.quoted && s.text.includes("*");
const pattern = (text: string) =>
  new RegExp(
    `^${text.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*+/g, "[\\s\\S]*")}$`,
    "i",
  );

/** What can be told of a file that runs away with itself, as `*` rules can. */
const MOST = 20000;

function evaluate(name: string, bodies: Statement[][], inherited: Statement[][]): D2Board {
  let clock = 0;
  let missing = 0;
  let onLinks = 0;
  let links: D2Link[] = [];
  const shape = (called: string, parent: D2Shape | null): D2Shape => ({
    ...{ name: called, parent, children: new Map(), order: clock++ },
    ...{ own: new Map(), given: new Map(), vars: [] },
  });
  const root = shape("", null);
  const classes = new Map<string, Settings>();

  /* variables */

  const lookup = (body: Statement[], path: string[]): SetStatement | null => {
    for (const s of [...body].reverse()) {
      if (s.kind !== "set" || s.path.length > path.length) continue;
      if (!s.path.every((p, i) => p.text.toLowerCase() === path[i].toLowerCase())) continue;
      const rest = path.slice(s.path.length);
      const found = rest.length ? lookup(s.body ?? [], rest) : s;
      if (found) return found;
    }
    return null;
  };
  const variable = (called: string, from: D2Shape | null): SetStatement | null => {
    const path = called.split(".").map((p) => p.trim().replace(/^["']|["']$/g, ""));
    for (let at = from; at; at = at.parent)
      for (const vars of [...at.vars].reverse()) {
        const found = lookup(vars, path);
        if (found) return found;
      }
    return null;
  };
  const words = (text: string, from: D2Shape, depth = 0): string =>
    text.replace(/\$\{([^}\n]*)\}/g, (whole, called: string) => {
      const value = variable(called, from)?.value;
      if (value?.kind !== "text" || depth > 8) return value ? "" : whole;
      return value.raw ? value.text : words(value.text, from, depth + 1);
    });
  const settle = (value: Value | undefined, from: D2Shape): Setting | undefined => {
    if (!value) return undefined;
    if (value.kind === "null") return null;
    if (value.kind === "text")
      return value.raw || value.lang ? value.text : words(value.text, from);
    if (value.kind !== "list") return undefined;
    return value.items.flatMap((item): string[] => {
      const of = item.kind === "spread" ? variable(item.name, from)?.value : item;
      const got = settle(of, from);
      return got === undefined || got === null ? [] : Array.isArray(got) ? got : [got];
    });
  };

  /* settings */

  /** `style.fill: red`, `style: { fill: red }` and all between. */
  const assign = (
    to: Settings,
    key: string,
    s: SetStatement | LinkStatement,
    from: D2Shape,
  ) => {
    const got = settle(s.value, from);
    if (got === null)
      for (const known of [...to.keys()]) if (known.startsWith(`${key}.`)) to.delete(known);
    if (got !== undefined) to.set(key, got);
    if (s.value?.kind === "text" && s.value.lang) to.set(`${key}.lang`, s.value.lang);
    for (const inner of s.body ?? []) assignIn(to, key, inner, from);
  };
  const assignIn = (to: Settings, under: string, s: Statement, from: D2Shape) => {
    if (s.kind === "import") missing++;
    if (s.kind === "spread")
      for (const t of variable(s.name, from)?.body ?? []) assignIn(to, under, t, from);
    if (s.kind !== "set" || s.filter) return;
    const path = s.path.map((p) => keyword(p) ?? p.text.toLowerCase());
    assign(to, [under, ...path].filter(Boolean).join("."), s, from);
  };

  const setting = (of: D2Shape | D2Link, key: string): Setting | undefined => {
    if (of.own.has(key)) return of.own.get(key);
    if (key !== "class")
      for (const called of classNames(of).reverse()) {
        const got = classes.get(called.toLowerCase())?.get(key);
        if (got !== undefined) return got;
      }
    return of.given.get(key);
  };
  const classNames = (of: D2Shape | D2Link): string[] => {
    const got = setting(of, "class");
    return Array.isArray(got) ? [...got] : got ? [got] : [];
  };
  const get = (of: D2Shape | D2Link, key: string): string | undefined => {
    const got = setting(of, key);
    return typeof got === "string" ? got : Array.isArray(got) ? got.join("; ") : undefined;
  };

  /* shapes */

  const child = (of: D2Shape, called: string): D2Shape => {
    const key = called.toLowerCase();
    let found = of.children.get(key);
    if (!found) {
      if (clock > MOST) throw new Error("this D2 file makes more shapes than can be drawn");
      found = shape(called, of);
      of.children.set(key, found);
    }
    return found;
  };
  const within = (s: D2Shape, box: D2Shape): boolean => {
    for (let at: D2Shape | null = s; at; at = at.parent) if (at === box) return true;
    return false;
  };
  const remove = (s: D2Shape) => {
    s.parent?.children.delete(s.name.toLowerCase());
    links = links.filter((l) => !within(l.from, s) && !within(l.to, s));
  };
  const below = (s: D2Shape): D2Shape[] =>
    [...s.children.values()].flatMap((c) => [c, ...below(c)]);

  /** Follow a path, making what is missing; stops at the first keyword. */
  const walk = (from: D2Shape, path: Path, make = true): { at: D2Shape | null; rest: Path } => {
    let at: D2Shape | null = from;
    for (let i = 0; i < path.length && at; i++) {
      const s = path[i];
      if (!s.quoted && s.text === "_") at = at.parent ?? at;
      else if (keyword(s)) return { at, rest: path.slice(i) };
      else at = make ? child(at, s.text) : (at.children.get(s.text.toLowerCase()) ?? null);
    }
    return { at, rest: [] };
  };
  /** Everything there is that a path with stars in it speaks of. */
  const expand = (from: D2Shape, path: Path): { found: D2Shape[]; rest: Path } => {
    let found = [from];
    for (let i = 0; i < path.length; i++) {
      const s = path[i];
      if (!s.quoted && s.text === "_") found = found.map((f) => f.parent ?? f);
      else if (keyword(s)) return { found, rest: path.slice(i) };
      else if (isGlob(s) && /^\*{2,}$/.test(s.text)) {
        // `**.api` is any api, this level's included.
        const last = i === path.length - 1 || !!keyword(path[i + 1]);
        found = found.flatMap((f) => (last ? below(f) : [f, ...below(f)]));
      } else if (isGlob(s)) {
        const like = pattern(s.text);
        found = found.flatMap((f) => [...f.children.values()].filter((c) => like.test(c.name)));
      } else
        found = found.flatMap((f) => {
          const c = f.children.get(s.text.toLowerCase());
          return c ? [c] : [];
        });
    }
    return { found: [...new Set(found)], rest: [] };
  };

  /* rules: what is said with a star, kept until everything else is known */

  const rules: Array<{ in: D2Shape; s: SetStatement | LinkStatement }> = [];
  const known = new Map<Statement, Set<D2Shape>>();
  const rule = (box: D2Shape, s: SetStatement | LinkStatement) => {
    const seen = known.get(s) ?? new Set();
    if (seen.has(box)) return;
    known.set(s, seen.add(box));
    rules.push({ in: box, s });
  };
  const depth = (s: D2Shape): number => (s.parent ? depth(s.parent) + 1 : 0);
  const idOf = (s: D2Shape): string =>
    s.parent?.parent ? `${idOf(s.parent)}.${s.name}` : s.name;

  const passes = (of: D2Shape | D2Link, body: Statement[] | undefined, from: D2Shape) =>
    (body ?? []).every((f) => {
      if (f.kind !== "set" || !f.filter) return true;
      const key = f.path.map((p) => p.text.toLowerCase().replace(/_/g, "-"));
      const wanted = settle(f.value, from);
      const list = Array.isArray(wanted) ? wanted : [wanted ?? ""];
      let has: string[];
      if ("from" in of && (key[0] === "src" || key[0] === "dst")) {
        const end = key[0] === "src" ? of.from : of.to;
        has = key.length > 1 ? told(end, key.slice(1).join(".")) : [idOf(end)];
      } else has = told(of, key.join("."));
      const ok = list.some((w) => has.some((h) => pattern(w).test(h)));
      return f.filter === "is" ? ok : !ok;
    });
  const told = (of: D2Shape | D2Link, key: string): string[] => {
    if (key === "class") return classNames(of);
    if (!("from" in of)) {
      if (key === "connected") return [String(links.some((l) => l.from === of || l.to === of))];
      if (key === "level") return [String(depth(of) - 1)];
      if (key === "leaf") return [String(of.children.size === 0)];
      if (key === "label") return [get(of, "label") ?? of.name];
      if (key === "shape") return [(get(of, "shape") ?? "rectangle").replace(/_/g, "-")];
    }
    const got = get(of, key);
    return got === undefined ? [] : [got];
  };

  /* statements */

  /** Variables and classes, which hold for the block whatever their place. */
  const gather = (body: Statement[], box: D2Shape) => {
    for (const s of body) {
      if (s.kind !== "set" || s.filter) continue;
      const word = keyword(s.path[0]);
      if (word === "vars") {
        const inner = s.path.slice(1);
        box.vars.push(inner.length ? [{ ...s, path: inner }] : (s.body ?? []));
      }
      if (word !== "classes") continue;
      const each = s.path.length > 1 ? [{ ...s, path: s.path.slice(1) }] : (s.body ?? []);
      for (const c of each) {
        if (c.kind !== "set") continue;
        const key = c.path[0].text.toLowerCase();
        const settings: Settings = classes.get(key) ?? new Map();
        classes.set(key, settings);
        const inner = c.path.slice(1).map((p) => keyword(p) ?? p.text.toLowerCase());
        assign(settings, inner.join(".") || "label", c, box);
        // `{ style.fill: red }` is said of the class itself, not of its label.
        if (!inner.length)
          for (const [k, v] of [...settings])
            if (k.startsWith("label.") && k !== "label.lang" && k !== "label.near") {
              settings.delete(k);
              settings.set(k.slice("label.".length), v);
            }
      }
    }
  };

  const run = (body: Statement[], box: D2Shape, byRule: boolean) => {
    gather(body, box);
    for (const s of body) {
      if (s.kind === "import") missing++;
      else if (s.kind === "onLink") {
        for (const end of s.ends) walk(box, end);
        onLinks++;
      } else if (s.kind === "spread") run(variable(s.name, box)?.body ?? [], box, byRule);
      else if (s.kind === "set") {
        if (s.filter || APART.has(keyword(s.path[0]) ?? "")) continue;
        if (s.path.some(isGlob)) rule(box, s);
        else {
          const { at, rest } = walk(box, s.path);
          say(at!, rest, s, byRule);
        }
      } else if (s.index !== undefined) {
        if ([s.scope, ...s.ends].some((p) => p.some(isGlob)) || s.index === "*") rule(box, s);
        else amend(box, s, byRule);
      } else if (s.ends.some((p) => p.some(isGlob))) rule(box, s);
      else {
        const inside = walk(box, s.scope).at!;
        s.arrows.forEach((arrow, i) => {
          const from = walk(inside, s.ends[i]).at!;
          join(from, walk(inside, s.ends[i + 1]).at!, arrow, s, inside, byRule);
        });
      }
    }
  };

  /** What a statement says of a shape: a setting of it, its label, its block. */
  const say = (at: D2Shape, rest: Path, s: SetStatement, byRule: boolean) => {
    const to = byRule ? at.given : at.own;
    if (rest.length) {
      const key = rest.map((p) => keyword(p) ?? p.text.toLowerCase()).join(".");
      assign(to, key, s, at);
      // A grid's map names its cells, which need not be written anywhere else.
      if (rest[0].text.toLowerCase() === "layout") {
        const map = to.get("layout.map");
        if (typeof map === "string")
          for (const [, quoted, bare] of map.matchAll(/"([^"\n]*)"|(\S+)/g))
            if (!/^[.\d]+$/.test(bare ?? "")) child(at, quoted ?? bare);
      }
      return;
    }
    if (s.value?.kind === "null") return remove(at);
    if (s.value?.kind === "suspend") at.asleep = true;
    else if (s.value?.kind === "unsuspend") at.asleep = false;
    else if (s.value?.kind === "import") missing++;
    else if (s.value) assign(to, "label", { ...s, body: undefined }, at);
    if (s.body) run(s.body, at, byRule);
  };

  const join = (
    ...[from, to, arrow, s, scope, byRule]: [
      D2Shape,
      D2Shape,
      Arrow,
      LinkStatement,
      D2Shape,
      boolean,
    ]
  ) => {
    if (clock > MOST) throw new Error("this D2 file makes more connections than can be drawn");
    const link: D2Link = {
      ...{ from, to, arrow, scope, order: clock++, own: new Map(), given: new Map() },
    };
    if (!passes(link, s.body, scope)) return;
    detail(link, s, byRule);
    links.push(link);
  };
  const detail = (link: D2Link, s: LinkStatement, byRule: boolean) => {
    const to = byRule ? link.given : link.own;
    const key = s.attr.map((p) => keyword(p) ?? p.text.toLowerCase()).join(".");
    if (key) return assign(to, key, s, link.scope);
    if (s.value?.kind === "suspend") link.asleep = true;
    else if (s.value?.kind === "unsuspend") link.asleep = false;
    else assign(to, "label", { ...s, body: undefined }, link.scope);
    for (const inner of s.body ?? []) assignIn(to, "", inner, link.scope);
  };
  /** `(a -> b)[0].style.stroke: red`: something said of a connection there is. */
  const amend = (box: D2Shape, s: LinkStatement, byRule: boolean) => {
    const scopes = expand(box, s.scope).found;
    for (const inside of scopes) {
      const [from, to] = s.ends.map((p) => new Set(expand(inside, p).found));
      const same = links.filter(
        (l) =>
          from.has(l.from) &&
          to.has(l.to) &&
          l.arrow.from === s.arrows[0].from &&
          l.arrow.to === s.arrows[0].to,
      );
      const chosen = s.index === "*" ? same : same.slice(Number(s.index), Number(s.index) + 1);
      for (const link of chosen) {
        if (!passes(link, s.body, inside)) continue;
        if (s.value?.kind === "null" && !s.attr.length) links = links.filter((l) => l !== link);
        else detail(link, s, byRule);
      }
    }
  };

  for (const body of inherited) gather(body, root);
  // All the variables first: a later board says anew what an earlier one uses.
  for (const body of bodies.slice(1)) gather(body, root);
  for (const body of bodies) run(body, root, false);

  // A rule can make shapes that another rule speaks of, so they go round
  // until nothing new comes of it.
  const made = new Map<Statement, Set<string>>();
  for (let round = 0; round < 6; round++) {
    const before = `${clock}:${rules.length}`;
    for (let i = 0; i < rules.length; i++) {
      const { in: box, s } = rules[i];
      if (s.kind === "set") {
        const { found, rest } = expand(box, s.path);
        for (const at of found) if (passes(at, s.body, box)) say(at, rest, s, true);
        continue;
      }
      if (s.index !== undefined) {
        amend(box, s, true);
        continue;
      }
      const done = made.get(s) ?? new Set();
      made.set(s, done);
      const inside = walk(box, s.scope).at!;
      const end = (path: Path): D2Shape[] => {
        if (!path.some(isGlob)) return [walk(inside, path).at!];
        const deep = path.some((p) => isGlob(p) && p.text.includes("**"));
        return expand(inside, path).found.filter((f) => !deep || f.children.size === 0);
      };
      s.arrows.forEach((arrow, n) => {
        const [froms, tos] = [end(s.ends[n]), end(s.ends[n + 1])];
        for (const from of froms)
          for (const to of tos) {
            const pair = `${n}:${from.order}:${to.order}`;
            if (from === to || done.has(pair)) continue;
            done.add(pair);
            join(from, to, arrow, s, inside, false);
          }
      });
    }
    if (`${clock}:${rules.length}` === before) break;
  }

  // Asleep is out of the drawing, unless a connection that is not needs it.
  const kept = links.filter((l) => !l.asleep);
  const needed = new Set<D2Shape>();
  for (const l of kept)
    if (l.asleep === false)
      for (const end of [l.from, l.to])
        for (let at: D2Shape | null = end; at; at = at.parent) needed.add(at);
  links = kept;
  for (const s of below(root)) if (s.asleep && !needed.has(s)) remove(s);

  return { name, root, links, missing, onLinks, get };
}

/** Every board of a file: the file itself, then its layers, scenarios and steps. */
export function readD2(source: string): D2Board[] {
  const file = new Parser(source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")).body();
  const out: D2Board[] = [];
  const visit = (name: string, bodies: Statement[][], inherited: Statement[][]) => {
    out.push(evaluate(name, bodies, inherited));
    const own = bodies[bodies.length - 1];
    for (const kind of BOARDS) {
      const boards = own.flatMap((s): SetStatement[] => {
        if (s.kind !== "set" || keyword(s.path[0]) !== kind) return [];
        if (s.path.length > 1) return [{ ...s, path: s.path.slice(1) }];
        return (s.body ?? []).filter((b): b is SetStatement => b.kind === "set");
      });
      let before = bodies;
      for (const b of boards) {
        const at = [name, kind, b.path[0].text].filter(Boolean).join(".");
        const body = b.body ?? [];
        // A layer starts afresh; a scenario changes the drawing it is of, and
        // a step the step before it.
        if (kind === "layers") visit(at, [body], [...inherited, ...bodies]);
        else visit(at, [...before, body], inherited);
        if (kind === "steps") before = [...before, body];
      }
    }
  };
  visit("", [file], []);
  return out;
}

/** What a shape or a connection says, in the case its style asks for. */
export function d2Label(board: D2Board, of: D2Shape | D2Link): string {
  const text = board.get(of, "label") ?? ("from" in of ? "" : of.name);
  switch (board.get(of, "style.text-transform")) {
    case "uppercase":
      return text.toUpperCase();
    case "lowercase":
      return text.toLowerCase();
    case "capitalize":
      return text.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    default:
      return text;
  }
}
