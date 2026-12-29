/**
 * Reading a Structurizr workspace: one model, and the views drawn from it.
 *
 * A `.dsl` file does not say what is in a picture. It describes a system —
 * people, software systems, their containers and components, what uses what,
 * where each is deployed — and then asks for views: "the containers of this
 * one, and whatever they talk to". So most of this file is not the grammar,
 * which is lines and braces, but the rules by which a view comes to hold what
 * it holds: the relationships a system is given by those of its parts, the
 * neighbours `include *` brings, the instances that stand for a container in
 * a deployment. They are checked against Structurizr's own library over its
 * own samples (`fromStructurizr.test.ts` keeps some, with its answers).
 *
 * One file is all there is to read: `!include`, `!script` and `!plugin` name
 * others, and are counted rather than followed.
 */

/* ---------- lines and braces ---------- */

interface Line {
  words: string[];
  /** The block that follows it; undefined when there is none. */
  body?: Line[];
}

/** The lines of a file as a tree, its constants put in where they are used. */
function readLines(source: string): Line[] {
  const text = source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    // A block comment starts a line of its own.
    .replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*$/gm, "")
    // A line goes on after a `\`, except when it is a comment.
    .replace(/^(?![ \t]*(?:\/\/|#))(?:.*\\\n)+.*/gm, (lines) =>
      lines.replace(/\\\n[ \t]*/g, ""),
    );
  const constants = new Map<string, string>();
  const fill = (word: string) =>
    word.replace(/\$\{([^}]+)\}/g, (whole, name: string) => constants.get(name) ?? whole);

  const top: Line[] = [];
  const stack: Line[][] = [top];
  let at = 0;
  while (at < text.length) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    let line = text.slice(at, end).trim();
    at = end + 1;
    // A text block goes on until its marks are closed.
    if ((line.match(/"""/g) ?? []).length % 2 === 1) {
      const close = text.indexOf('"""', at);
      const stop = close < 0 ? text.length : text.indexOf("\n", close);
      const rest = text.slice(at, stop < 0 ? text.length : stop);
      const inner = rest.split("\n");
      const by = Math.min(
        ...inner.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length),
      );
      line = `${line}${inner
        .map((l) => l.slice(by))
        .join("\n")
        .replace(/\n(?=""")/, "")}`;
      at = stop < 0 ? text.length : stop + 1;
    }
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;

    const words = wordsIn(line).map((w) => ({ ...w, text: fill(w.text) }));
    if (words.length === 1 && words[0].text === "}" && !words[0].quoted) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const opens = words[words.length - 1].text === "{" && !words[words.length - 1].quoted;
    const said = (opens ? words.slice(0, -1) : words).map((w) => w.text);
    if (/^!(const|constant|var)$/i.test(said[0] ?? "")) {
      constants.set(said[1] ?? "", said[2] ?? "");
      continue;
    }
    const read: Line = { words: said, ...(opens ? { body: [] } : {}) };
    stack[stack.length - 1].push(read);
    if (opens) stack.push(read.body!);
  }
  return top;
}

function wordsIn(line: string): Array<{ text: string; quoted: boolean }> {
  const out: Array<{ text: string; quoted: boolean }> = [];
  const word = /"""([\s\S]*?)"""|"((?:\\[\s\S]|[^"\\])*)"?|(\S+)/g;
  for (const [, block, quoted, bare] of line.matchAll(word)) {
    if (bare !== undefined) out.push({ text: bare, quoted: false });
    else
      out.push({
        text: (block ?? quoted).replace(/\\n/g, "\n").replace(/\\(["\\])/g, "$1"),
        quoted: true,
      });
  }
  return out;
}

/* ---------- the model ---------- */

export type StKind =
  | "person"
  | "system"
  | "container"
  | "component"
  | "custom"
  | "node"
  | "infrastructure"
  | "instance";

export interface StElement {
  kind: StKind;
  name: string;
  descr: string;
  techn: string;
  tags: string[];
  url: string;
  /** What the file calls it; "" when it gives it no name to be used by. */
  identifier: string;
  parent: StElement | null;
  /** The groups it was written in, outermost first. */
  groups: string[];
  /** Deployment: which environment, and what this is an instance of. */
  environment?: string;
  of?: StElement;
  /** Deployment: the groups that keep one copy of a system from another. */
  apart?: string[];
  /** Deployment: how many there are of a node ("4", "1..N"). */
  count?: string;
}

export interface StRelation {
  from: StElement;
  to: StElement;
  descr: string;
  techn: string;
  tags: string[];
  /** Implied: the one said of their parts that this follows from. */
  because?: StRelation;
}

export type StViewKind =
  "landscape" | "context" | "container" | "component" | "dynamic" | "deployment" | "custom";

export interface StView {
  kind: StViewKind;
  key: string;
  title: string;
  scope: StElement | null;
  environment?: string;
  elements: StElement[];
  relations: StRelation[];
  /** Dynamic: the steps, in order, each a relationship said in its own words. */
  steps: Array<StRelation & { order: string; reply: boolean }>;
}

export interface StWorkspace {
  name: string;
  views: StView[];
  elements: StElement[];
  relations: StRelation[];
  /** Files, scripts and plugins named and not followed. */
  missing: number;
  /** The shape the file's styles give an element, by the last tag that has one. */
  shapeOf(e: StElement): string;
}

const KINDS: Record<string, StKind> = {
  person: "person",
  softwaresystem: "system",
  container: "container",
  component: "component",
  element: "custom",
  deploymentnode: "node",
  infrastructurenode: "infrastructure",
  softwaresysteminstance: "instance",
  containerinstance: "instance",
  instanceof: "instance",
};
const TAGS: Record<StKind, string> = {
  person: "Person",
  system: "Software System",
  container: "Container",
  component: "Component",
  custom: "Element",
  node: "Deployment Node",
  infrastructure: "Infrastructure Node",
  instance: "",
};
const ARROW = /^(->|--.+->)$/;

const list = (text: string | undefined): string[] =>
  (text ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
const deployed = (e: StElement): boolean => e.environment !== undefined;
const ancestors = (e: StElement): StElement[] => {
  const out: StElement[] = [];
  for (let at = e.parent; at; at = at.parent) out.push(at);
  return out;
};
const related = (a: StElement, b: StElement): boolean =>
  a === b || ancestors(a).includes(b) || ancestors(b).includes(a);

/** What a keyword of the file's own (an archetype) stands for. */
interface Archetype {
  base: string;
  descr: string;
  techn: string;
  tags: string[];
}

/** Where a statement stands, and so what `->` starts from and names mean. */
interface Place {
  parent: StElement | null;
  /** What `this` is. */
  self: StElement | null;
  groups: string[];
  environment?: string;
  /** The identifiers it is inside, for `!identifiers hierarchical`. */
  path: string[];
  /** The relationship taken away here, whose words its replacements keep. */
  instead?: StRelation;
}

class Model {
  elements: StElement[] = [];
  relations: StRelation[] = [];
  missing = 0;
  private byName = new Map<string, StElement>();
  private relationsByName = new Map<string, StRelation>();
  private groupsByName = new Map<string, string[]>();
  private apartByName = new Map<string, string>();
  private archetypes = new Map<string, Archetype>();
  private hierarchical = false;
  private implied = true;

  constructor(lines: Line[]) {
    this.block(lines, { parent: null, self: null, groups: [], path: [] });
  }

  /* names */

  private key(name: string, path: string[]): string {
    return (this.hierarchical ? [...path, name] : [name]).join(".").toLowerCase();
  }
  private lookup<T>(
    map: Map<string, T>,
    name: string,
    path: string[],
    fits: (found: T) => boolean = () => true,
  ): T | undefined {
    for (let n = path.length; n >= 0; n--) {
      const found = map.get([...path.slice(0, n), name].join(".").toLowerCase());
      if (found && fits(found)) return found;
    }
    return undefined;
  }
  find(name: string, place?: Place): StElement | undefined {
    if (/^this$/i.test(name)) return place?.self ?? undefined;
    return this.lookup(this.byName, name, place?.path ?? []);
  }
  relation(name: string): StRelation | undefined {
    return this.relationsByName.get(name.toLowerCase());
  }
  /** The elements written in the group of that name, however deep. */
  inGroup(name: string, place?: Place): StElement[] | undefined {
    const groups = this.lookup(this.groupsByName, name, place?.path ?? []);
    return groups && this.elements.filter((e) => groups.every((g, i) => e.groups[i] === g));
  }

  /* statements */

  private archetype(word: string): Archetype {
    const own = this.archetypes.get(word);
    if (!own) return { base: word, descr: "", techn: "", tags: [] };
    if (own.base === word) return own;
    const under = this.archetype(own.base);
    return {
      base: under.base,
      descr: own.descr || under.descr,
      techn: own.techn || under.techn,
      tags: [...under.tags, ...own.tags],
    };
  }

  private block(lines: Line[], place: Place): void {
    for (const line of lines) this.statement(line, place);
  }

  private statement(line: Line, place: Place): void {
    let words = line.words;
    let name = "";
    if (words[1] === "=") [name, words] = [words[0], words.slice(2)];
    if (words.length === 0) return;
    const body = line.body ?? [];

    const arrow = ARROW.test(words[0]) ? 0 : ARROW.test(words[1] ?? "") ? 1 : -1;
    if (arrow >= 0) {
      const from = arrow === 0 ? "this" : words[0];
      this.relate(name, from, words[arrow], words.slice(arrow + 1), body, place);
      return;
    }
    if (words[0] === "-/>" || words[1] === "-/>") {
      const [from, to] = words[0] === "-/>" ? ["this", words[1]] : [words[0], words[2]];
      const [a, b] = [this.ends(from, place), this.ends(to, place)];
      const gone = (r: StRelation) => a.includes(r.from) && b.includes(r.to);
      const instead = this.relations.find(gone);
      this.relations = this.relations.filter((r) => !gone(r));
      this.block(body, { ...place, ...(instead ? { instead } : {}) });
      return;
    }

    const word = words[0].toLowerCase();
    switch (word) {
      case "!identifiers":
        this.hierarchical = /^hierarchical$/i.test(words[1] ?? "");
        return;
      case "!impliedrelationships":
        this.implied = !/^false$/i.test(words[1] ?? "");
        return;
      case "!include":
      case "!script":
      case "!plugin":
      case "!components":
        this.missing++;
        return;
      case "!element":
      case "!extend":
      case "!ref": {
        const found = this.find(words[1] ?? "", place);
        if (found) this.block(body, this.inside(found, place));
        const environment = this.environments.get((words[1] ?? "").toLowerCase());
        if (!found && environment !== undefined)
          this.block(body, {
            ...{ parent: null, self: null, groups: [], environment },
            path: words[1].split("."),
          });
        return;
      }
      case "!elements":
        for (const e of this.matching(words.slice(1).join(" "), place))
          this.block(body, { ...this.inside(e, place), path: place.path });
        return;
      case "archetypes":
        for (const a of body) this.defineArchetype(a);
        return;
      case "properties":
      case "perspectives":
        return;
      case "group":
      case "enterprise": {
        const groups = [...place.groups, words[1] ?? ""];
        if (name) this.groupsByName.set(this.key(name, place.path), groups);
        this.block(body, { ...place, groups });
        return;
      }
      case "deploymentenvironment": {
        const path = name ? [...place.path, name] : place.path;
        const environment = words[1] ?? "";
        if (name) this.environments.set(this.key(name, place.path), environment);
        this.block(body, { parent: null, self: null, groups: [], environment, path });
        return;
      }
      case "deploymentgroup":
        if (name) this.apartByName.set(this.key(name, place.path), words[1] ?? name);
        return;
      case "description":
        if (place.self) place.self.descr = words[1] ?? "";
        return;
      case "technology":
        if (place.self) place.self.techn = words[1] ?? "";
        return;
      case "url":
        if (place.self) place.self.url = words[1] ?? "";
        return;
      case "tag":
      case "tags":
        if (place.self) place.self.tags.push(...words.slice(1).flatMap(list));
        return;
      case "instances":
        if (place.self) place.self.count = words[1];
        return;
    }
    const kind = this.archetype(word);
    if (kind.base === "group") {
      this.statement(
        { words: [...(name ? [name, "="] : []), "group", ...words.slice(1)], body },
        place,
      );
      return;
    }
    if (KINDS[kind.base]) this.element(name, kind, words.slice(1), body, place);
  }
  private environments = new Map<string, string>();
  /** An environment by what the file calls it, or by its own name. */
  environment(name: string): string {
    return this.environments.get(name.toLowerCase()) ?? name;
  }

  private inside(e: StElement, place: Place): Place {
    return {
      parent: e,
      self: e,
      groups: [],
      path: e.identifier ? e.identifier.split(".") : place.path,
      ...(e.environment === undefined ? {} : { environment: e.environment }),
    };
  }

  private defineArchetype(line: Line): void {
    const [name, base] =
      line.words[1] === "="
        ? [line.words[0].toLowerCase(), (line.words[2] ?? "").toLowerCase()]
        : [line.words[0].toLowerCase(), line.words[0].toLowerCase()];
    const said = (word: string) =>
      (line.body ?? []).find((l) => l.words[0].toLowerCase() === word)?.words[1] ?? "";
    // `https = -> { … }` is used as `--https->`.
    const key = ARROW.test(base) && name !== base ? `--${name}->` : name;
    this.archetypes.set(key, {
      ...{ base, descr: said("description"), techn: said("technology") },
      tags: (line.body ?? [])
        .filter((l) => /^tags?$/i.test(l.words[0]))
        .flatMap((l) => l.words.slice(1).flatMap(list)),
    });
  }

  private element(
    name: string,
    type: Archetype,
    args: string[],
    body: Line[],
    place: Place,
  ): void {
    const kind = KINDS[type.base];
    const identifier = name ? (this.hierarchical ? [...place.path, name].join(".") : name) : "";
    const e: StElement = {
      ...{ kind, name: args[0] ?? "", descr: type.descr, techn: type.techn },
      ...{ tags: ["Element", TAGS[kind], ...type.tags].filter(Boolean), url: "" },
      ...{ identifier, parent: place.parent, groups: [...place.groups] },
      ...(place.environment === undefined ? {} : { environment: place.environment }),
    };
    if (kind === "instance") {
      // A node may go by the name of what runs on it.
      const of = this.lookup(this.byName, args[0] ?? "", place.path, (o) => !deployed(o));
      if (!of) return;
      const apart = list(args[1]).map((g) => this.lookup(this.apartByName, g, place.path));
      const grouped = apart.length > 0 && apart.every((g) => g !== undefined);
      Object.assign(e, {
        ...{ of, name: of.name, descr: of.descr, techn: of.techn, url: of.url },
        apart: grouped ? apart : ["Default"],
        tags: [...of.tags, ...list(grouped ? args[2] : args[1])],
      });
    } else {
      // What comes after the name, by kind; an empty string is not said.
      const [second, third, fourth, fifth] = args.slice(1);
      if (second) e.descr = second;
      if (kind === "person" || kind === "system") e.tags.push(...list(third));
      else if (kind === "custom") {
        // `element name [metadata] [description] [tags]`
        [e.techn, e.descr] = [second ?? "", third ?? ""];
        e.tags.push(...list(fourth));
      } else {
        if (third) e.techn = third;
        e.tags.push(...list(fourth));
        if (kind === "node" && fifth) e.count = fifth;
      }
    }
    this.elements.push(e);
    if (name) this.byName.set(this.key(name, place.path), e);
    if (kind === "instance") this.connectInstance(e);
    const here = this.inside(e, place);
    this.block(body, { ...here, path: name ? [...place.path, name] : place.path });
  }

  /** An instance is joined to the others as what it is an instance of is. */
  private connectInstance(e: StElement): void {
    const near = this.elements.filter(
      (o) =>
        o.of &&
        o !== e &&
        o.environment === e.environment &&
        o.apart!.some((g) => e.apart!.includes(g)),
    );
    for (const r of [...this.relations])
      for (const o of [...near, e]) {
        if (r.from === e.of && r.to === o.of && !related(e, o))
          this.relations.push({ ...r, from: e, to: o });
        else if (r.from === o.of && r.to === e.of && !related(e, o) && o !== e)
          this.relations.push({ ...r, from: o, to: e });
      }
  }

  /** What an end names: in a deployment, a container stands for its instances. */
  private ends(name: string, place: Place): StElement[] {
    const found = this.find(name, place);
    if (!found) return [];
    if (place.environment === undefined || deployed(found) || found.kind === "custom")
      return [found];
    return this.elements.filter((e) => e.of === found && e.environment === place.environment);
  }

  private relate(
    name: string,
    source: string,
    arrow: string,
    args: string[],
    body: Line[],
    place: Place,
  ): void {
    const plain = this.archetype("->");
    const type = arrow === "->" ? plain : this.archetype(arrow.toLowerCase());
    const [to, descr, techn, tags] = args;
    const said = (word: string) =>
      body.find((l) => l.words[0].toLowerCase() === word)?.words[1] ?? "";
    for (const from of this.ends(source, place))
      for (const target of this.ends(to ?? "", place)) {
        const relation: StRelation = {
          ...{ from, to: target },
          descr:
            descr ??
            (said("description") || type.descr || plain.descr || place.instead?.descr || ""),
          techn:
            techn ??
            (said("technology") || type.techn || plain.techn || place.instead?.techn || ""),
          tags: [
            "Relationship",
            ...type.tags,
            ...list(tags),
            ...body
              .filter((l) => /^tags?$/i.test(l.words[0]))
              .flatMap((l) => l.words.slice(1).flatMap(list)),
          ],
        };
        const same = this.relations.some(
          (r) => r.from === from && r.to === target && r.descr === relation.descr,
        );
        if (same) continue;
        this.relations.push(relation);
        if (name) this.relationsByName.set(name.toLowerCase(), relation);
        if (this.implied) this.imply(relation);
      }
  }

  /** What uses a part of a system uses the system, unless that is said already. */
  private imply(r: StRelation): void {
    if (deployed(r.from) || deployed(r.to)) return;
    for (const from of [r.from, ...ancestors(r.from)])
      for (const to of [r.to, ...ancestors(r.to)]) {
        if (related(from, to)) continue;
        if (this.relations.some((o) => o.from === from && o.to === to)) continue;
        this.relations.push({ ...r, from, to, because: r });
      }
  }

  /* expressions */

  /** The elements an expression speaks of: `element.tag==Database && …`. */
  matching(expression: string, place?: Place): StElement[] {
    const text = expression.trim();
    if (text.includes("||"))
      return [...new Set(text.split("||").flatMap((t) => this.matching(t, place)))];
    if (text.includes("&&")) {
      const [first, ...rest] = text.split("&&").map((t) => this.matching(t, place));
      return first.filter((e) => rest.every((r) => r.includes(e)));
    }
    if (!text) return [];
    if (text === "*") return this.elements;
    const near = /^(->)?\s*(.+?)\s*(->)?$/.exec(text)!;
    if (near[1] || near[3]) {
      const of = this.matching(near[2], place);
      const found = new Set(of);
      for (const r of this.relations) {
        if (near[1] && of.includes(r.to)) found.add(r.from);
        if (near[3] && of.includes(r.from)) found.add(r.to);
      }
      return [...found];
    }
    const test = /^element(?:\.(\w+|properties\[.*?\]))?\s*(==|!=)\s*(.*)$/i.exec(text);
    if (test) {
      const [, what = "", op, raw] = test;
      const value = raw.trim();
      if (!what) return this.matching(value, place);
      const has = (e: StElement): boolean => {
        switch (what.toLowerCase()) {
          case "tag":
            return list(value).every((t) => e.tags.includes(t));
          case "type":
            return (
              (e.of ? `${TAGS[e.of.kind]}Instance` : TAGS[e.kind]).replace(/\s/g, "") ===
              value.replace(/\s/g, "")
            );
          case "parent":
            return !!e.parent && e.parent === this.find(value, place);
          case "technology":
            return e.techn === value;
          case "name":
            return e.name === value;
          case "group":
            return e.groups[e.groups.length - 1] === value || e.groups.join("/") === value;
          case "environment":
            return e.environment === value;
          default:
            return false;
        }
      };
      return this.elements.filter((e) => has(e) === (op === "=="));
    }
    const found = this.find(text, place);
    return found ? [found] : (this.inGroup(text, place) ?? []);
  }

  /** The relationships one speaks of, or null when it speaks of elements. */
  matchingRelations(expression: string): StRelation[] | null {
    const text = expression.trim().replace(/^relationship\s*==\s*/i, "");
    const tagged = /^relationship\.tag\s*(==|!=)\s*(.*)$/i.exec(text);
    if (tagged) {
      const has = (r: StRelation) => list(tagged[2]).every((t) => r.tags.includes(t));
      return this.relations.filter((r) => has(r) === (tagged[1] === "=="));
    }
    if (text === "*" && text !== expression.trim()) return this.relations;
    const pair = /^(\S.*?)\s*->\s*(\S.*)$/.exec(text);
    if (pair && !text.endsWith("->")) {
      const [from, to] = [new Set(this.matching(pair[1])), new Set(this.matching(pair[2]))];
      return this.relations.filter((r) => from.has(r.from) && to.has(r.to));
    }
    const named = this.relation(text);
    return named ? this.relations.filter((r) => r === named || r.because === named) : null;
  }
}

/* ---------- the views ---------- */

const VIEWS: Record<string, StViewKind> = {
  systemlandscape: "landscape",
  systemcontext: "context",
  container: "container",
  component: "component",
  dynamic: "dynamic",
  deployment: "deployment",
  custom: "custom",
};
const TITLES: Record<StViewKind, string> = {
  landscape: "System Landscape",
  context: "System Context",
  container: "Containers",
  component: "Components",
  dynamic: "Dynamic",
  deployment: "Deployment",
  custom: "Custom",
};

/** Whether a view of this kind can show an element of that one. */
function shows(view: StView, e: StElement): boolean {
  if (e.kind === "custom") return true;
  if (view.kind === "custom") return false;
  if (view.kind === "deployment") return deployed(e) && e.environment === view.environment;
  if (deployed(e)) return false;
  if (view.scope && (e === view.scope || ancestors(view.scope).includes(e)))
    return view.kind === "context";
  if (e.kind === "container")
    return view.kind === "container" || view.kind === "component" || view.kind === "dynamic";
  if (e.kind === "component") return view.kind === "component" || view.kind === "dynamic";
  return true;
}

function drawView(model: Model, view: StView, body: Line[]): void {
  const chosen = new Set<StElement>();
  const without = new Set<StRelation>();
  const add = (e: StElement) => {
    if (!shows(view, e) || chosen.has(e)) return;
    if (view.kind !== "deployment") {
      // A system and one of its containers are never in the same picture.
      if (![...chosen].some((c) => related(c, e))) chosen.add(e);
      return;
    }
    // A node comes with what runs on it, and with what it is on; one that
    // holds nothing for this view does not come at all.
    const place = (o: StElement): boolean => {
      if (o.of) {
        // Of a single system, its own containers; of the others, the whole.
        const foreign =
          o.of.kind === "container" && view.scope !== null && o.of.parent !== view.scope;
        const twice = [...chosen].some((c) => c.of && c.of !== o.of && related(c.of, o.of!));
        if (foreign || twice || o.of === view.scope) return false;
      } else if (o.kind === "node") {
        const inside = model.elements.filter((i) => i.parent === o);
        // Systems first, then containers, then the nodes further in.
        const rank = (i: StElement) => (i.of ? (i.of.kind === "system" ? 0 : 1) : 2);
        const held = inside.sort((i, j) => rank(i) - rank(j)).filter(place);
        if (held.length === 0) return false;
      }
      chosen.add(o);
      return true;
    };
    if (place(e)) for (const o of ancestors(e)) chosen.add(o);
  };
  const neighbours = (e: StElement, kinds: StKind[]) => {
    for (const r of model.relations) {
      if (r.from === e && kinds.includes(r.to.kind)) add(r.to);
      if (r.to === e && kinds.includes(r.from.kind)) add(r.from);
    }
  };
  /** `include *`: what a view of its kind is expected to show. */
  const usual = () => {
    const { scope, kind } = view;
    const of = (k: StKind) => model.elements.filter((e) => e.kind === k && !deployed(e));
    if (kind === "landscape")
      for (const e of [...of("custom"), ...of("person"), ...of("system")]) add(e);
    else if (kind === "context" && scope) {
      add(scope);
      neighbours(scope, ["custom", "person", "system"]);
    } else if (kind === "container" && scope) {
      const own = of("container").filter((c) => c.parent === scope);
      own.forEach(add);
      for (const c of own) neighbours(c, ["custom", "person", "system"]);
    } else if (kind === "component" && scope) {
      const own = of("component").filter((c) => c.parent === scope);
      own.forEach(add);
      for (const c of own) neighbours(c, ["custom", "person", "container", "system"]);
    } else if (kind === "deployment")
      for (const e of model.elements)
        if (e.environment === view.environment && !e.parent) add(e);
    if (kind === "custom") of("custom").forEach(add);
  };

  for (const line of body) {
    const word = line.words[0]?.toLowerCase();
    if (word === "title") view.title = line.words[1] ?? view.title;
    if (word !== "include" && word !== "exclude") continue;
    const rest = line.words.slice(1);
    // `include a -> b` in three words is one expression; else each word is.
    const each = rest.some((w) => w === "->" || /^(==|!=|&&|\|\|)$/.test(w))
      ? [rest.join(" ")]
      : rest;
    for (const said of [...each, ...(line.body ?? []).flatMap((l) => l.words)]) {
      if (word === "include" && /^\*\??$/.test(said)) {
        usual();
        continue;
      }
      const links = model.matchingRelations(said);
      if (word === "include") {
        if (links)
          for (const r of links) {
            [r.from, r.to].forEach(add);
            without.delete(r);
          }
        else model.matching(said).forEach(add);
      } else if (links) for (const r of links) without.add(r);
      else if (said === "*") chosen.clear();
      else for (const e of model.matching(said)) chosen.delete(e);
    }
  }
  // What a removed node held goes with it.
  view.elements = model.elements.filter(
    (e) => chosen.has(e) && (view.kind !== "deployment" || !e.parent || chosen.has(e.parent)),
  );
  view.relations = model.relations.filter(
    (r) => chosen.has(r.from) && chosen.has(r.to) && !without.has(r),
  );
}

/** A dynamic view: relationships in an order, each with words of its own. */
function drawSteps(model: Model, view: StView, body: Line[]): void {
  let order = 0;
  const seen = new Set<StElement>();
  const visit = (lines: Line[]) => {
    for (const line of lines) {
      let words = line.words;
      if (words.length === 0) {
        // Braces on their own: what happens at the same time as the rest.
        const from = order;
        visit(line.body ?? []);
        order = Math.max(order, from);
        continue;
      }
      if (/^title$/i.test(words[0])) view.title = words[1] ?? view.title;
      const given = /^(\d+):$/.exec(words[0]);
      if (given) words = words.slice(1);
      const add = (
        r: StRelation,
        from: StElement,
        to: StElement,
        descr?: string,
        techn?: string,
      ) => {
        order++;
        view.steps.push({
          ...{ from, to, descr: descr || r.descr, techn: techn || r.techn, tags: r.tags },
          ...{ order: given?.[1] ?? String(order), reply: from !== r.from },
        });
        seen.add(from).add(to);
      };
      const named = model.relation(words[0] ?? "");
      if (named) add(named, named.from, named.to, words[1], words[2]);
      else if (words[1] && ARROW.test(words[1])) {
        const [from, to] = [model.find(words[0]), model.find(words[2] ?? "")];
        if (!from || !to) continue;
        const known =
          model.relations.find((r) => r.from === from && r.to === to) ??
          model.relations.find((r) => r.from === to && r.to === from);
        // An answer goes back along the relationship there is.
        if (known) add(known, from, to, words[3], words[4]);
      }
    }
  };
  visit(body);
  view.elements = model.elements.filter((e) => seen.has(e));
}

/** The views Structurizr makes for a file that asks for none. */
function usualViews(model: Model): Line[] {
  const all: Line[] = [{ words: ["include", "*"] }];
  const out: Line[] = [];
  const named = (e: StElement) => `\u0000${model.elements.indexOf(e)}`;
  const own = model.elements.filter((e) => !deployed(e));
  if (own.some((e) => e.kind === "person" || e.kind === "system"))
    out.push({ words: ["systemLandscape"], body: all });
  for (const s of own.filter((e) => e.kind === "system")) {
    out.push({ words: ["systemContext", named(s)], body: all });
    const containers = own.filter((e) => e.kind === "container" && e.parent === s);
    if (containers.length) out.push({ words: ["container", named(s)], body: all });
    for (const c of containers)
      if (own.some((e) => e.parent === c))
        out.push({ words: ["component", named(c)], body: all });
  }
  for (const environment of new Set(model.elements.map((e) => e.environment)))
    if (environment !== undefined)
      out.push({ words: ["deployment", "*", environment], body: all });
  return out;
}

/** Read a workspace. Throws when the file is not one. */
export function readStructurizr(source: string): StWorkspace {
  const file = readLines(source);
  const at = file.find((l) => l.words[0]?.toLowerCase() === "workspace");
  if (!at) throw new Error("no workspace in this Structurizr file");
  const top = at.body ?? [];
  const section = (name: string) =>
    top.filter((l) => l.words[0]?.toLowerCase() === name).flatMap((l) => l.body ?? []);
  // What is set for the whole workspace holds in its model.
  const model = new Model([
    ...top.filter((l) => l.words[0]?.startsWith("!")),
    ...section("model"),
  ]);
  const extended = /^extends$/i.test(at.words[1] ?? "");
  if (extended) model.missing++;

  const shapes = new Map<string, string>();
  const views: StView[] = [];
  const byKey = new Map<string, StView>();
  const find = (name: string): StElement | null =>
    name.startsWith("\u0000")
      ? model.elements[Number(name.slice(1))]
      : (model.find(name) ?? null);
  const asked = section("views");
  const own = asked.filter((l) => {
    const word = l.words[0]?.toLowerCase();
    return !!VIEWS[word] || word === "filtered";
  });

  for (const line of own.length ? own : usualViews(model)) {
    // A key can be given as a name too: `overview = systemLandscape { … }`.
    const words = line.words[1] === "=" ? line.words.slice(2) : line.words;
    const word = words[0].toLowerCase();
    if (word === "filtered") {
      const base = byKey.get((words[1] ?? "").toLowerCase());
      if (!base) continue;
      const tags = list(words[3]);
      const only = /^include$/i.test(words[2] ?? "");
      const kept = (o: { tags: string[] }) => tags.some((t) => o.tags.includes(t)) === only;
      const elements = base.elements.filter(kept);
      views.push({
        ...base,
        ...{ key: words[4] ?? "", title: base.title, elements },
        relations: base.relations.filter(
          (r) => kept(r) && elements.includes(r.from) && elements.includes(r.to),
        ),
      });
      continue;
    }
    const kind = VIEWS[word];
    const scoped = kind !== "landscape" && kind !== "custom";
    const scope = scoped ? find(words[1] ?? "") : null;
    // Something this file does not have: it is in the one it extends.
    if (scoped && !scope && words[1] !== "*") {
      model.missing++;
      continue;
    }
    const rest = words.slice(scoped ? 2 : 1);
    const environment =
      kind === "deployment" ? model.environment(rest.shift() ?? "") : undefined;
    const view: StView = {
      ...{ kind, scope, key: rest[0] ?? "", steps: [], elements: [], relations: [] },
      title: [
        kind === "custom" && rest[1] ? rest[1] : TITLES[kind],
        ...(scope ? [scope.name] : []),
        ...(environment ? [environment] : []),
      ].join(" – "),
      ...(environment === undefined ? {} : { environment }),
    };
    if (kind === "dynamic") drawSteps(model, view, line.body ?? []);
    else drawView(model, view, line.body ?? []);
    views.push(view);
    if (view.key) byKey.set(view.key.toLowerCase(), view);
  }
  for (const styles of asked.filter((l) => l.words[0]?.toLowerCase() === "styles"))
    for (const s of styles.body ?? []) {
      const shape = s.body?.find((l) => l.words[0].toLowerCase() === "shape")?.words[1];
      if (s.words[0].toLowerCase() === "element" && shape) shapes.set(s.words[1] ?? "", shape);
    }

  return {
    ...{ name: extended ? "" : (at.words[1] ?? ""), views },
    ...{ elements: model.elements, relations: model.relations, missing: model.missing },
    shapeOf: (e) =>
      [...e.tags].reverse().flatMap((t) => shapes.get(t)?.toLowerCase() ?? [])[0] ?? "",
  };
}
