import type { DiagramKind } from "./types";
import { keepPreamble } from "./preamble";
import {
  common,
  FAMILIES,
  indentOf,
  matchUp,
  read,
  readChain,
  reindent,
  split,
  squeeze,
  unquote,
  type Family,
  type Item,
  type Ref,
} from "./statements";

/**
 * An edit on the canvas, made in the file as the person wrote it.
 *
 * Thirteen families have a writer that turns the whole drawing into text. It
 * says everything the drawing holds, but in its own words: its order, its
 * quotes, a line for each node where the file had `a[One] --> b[Two]`. So the
 * writer is asked twice, for the drawing as it was read and as it is now.
 * What differs between the two is the edit, and only that goes into the file.
 *
 * It is for the ordinary edits: a label, a node or a line more or less, a
 * class, a style. For anything it is not sure of it answers null — a node
 * that changes group, names Mermaid counts out, a statement it cannot place —
 * and the file is written whole, by the writer and keepSource.ts.
 */
export function editSource(
  previous: string,
  /** What the writer makes of the drawing `previous` was read into. */
  base: string,
  /** What it makes of the drawing now. */
  next: string,
  kind: DiagramKind,
): string | null {
  const family = FAMILIES[kind];
  const o = family && split(previous, family);
  const b = family && split(base, family);
  const n = family && split(next, family);
  if (!o || !b || !n) return null;
  // The header as it was, but for a direction chosen since.
  const head =
    b.head === n.head ? o.head : (split(keepPreamble(previous, next), family)?.head ?? n.head);
  // Nothing changed: the header may hold statements too, `graph TD; a --> b`.
  if (head === o.head && b.lines.join("\n") === n.lines.join("\n")) {
    return previous.replace(/\r\n?/g, "\n");
  }
  if (b.lines.join("\n") === n.lines.join("\n")) return `${head}\n${o.lines.join("\n")}`;
  // `graph TD; a --> b`: statements on the header's own line.
  if (family.semicolons && /;\s*\S/.test(o.head)) return null;
  try {
    const lines = new Edit(o.lines, b.lines, n.lines, family, kind).run();
    return `${head}\n${lines.join("\n")}`;
  } catch (err) {
    if (err instanceof Unsure) return null;
    throw err;
  }
}

/** Whether a family is written this way; the others are edited line by line already. */
export const canEdit = (kind: DiagramKind): boolean => kind in FAMILIES;

class Unsure extends Error {}
function unsure(why: string): never {
  throw new Unsure(why);
}

/** Where a new line goes: beside a statement of the old file. */
interface Anchor {
  item: Item | null;
  side: "before" | "after";
  indent: string;
}

const isId = (key: string | undefined) => key?.startsWith("#") ?? false;
const isLink = (key: string | undefined) => key?.startsWith(">") ?? false;
const path = (it: Item): string => {
  const names: string[] = [];
  for (let s: Item["scope"] | null = it.scope; s?.parent; s = s.parent) names.unshift(s.name);
  return names.join("/");
};
/** What it says, without the `;` a line may end in; `#59;` is a character. */
const textOf = (it: Item) =>
  it.text
    .join("\n")
    .trim()
    .replace(/(?<!#\w+)\s*;$/, "");
const STYLE = /^(classDef|class|cssClass|style|linkStyle)\s/;
/** `class a,b hot`, `cssClass "a,b" hot`; not a class diagram's `class A`. */
const LISTED =
  /^(class|cssClass)\s+((?:"[^"]*"|[^\s"])+(?:\s*,\s*(?:"[^"]*"|[^\s"])+)*)\s+(\S+)$/;

/** `a:::hot`, `a["One"]:::hot`: the name and its classes. */
const MARK =
  /("[^"]*"|`[^`]*`|[^\s":,`[\](){}<>|&;]+)(?:\[(?:"[^"]*"|[^\]"])*\]+|\((?:"[^"]*"|[^)"])*\)+|\{(?:"[^"]*"|[^}"])*\}+)?:::([\w-]+(?:,[\w-]+)*)/g;

/** The items under each of their keys, in the order they come. */
function groupBy<T>(items: T[], keysOf: (item: T) => string[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    for (const key of keysOf(item)) {
      const there = out.get(key);
      if (there) there.push(item);
      else out.set(key, [item]);
    }
  }
  return out;
}

/** `a,"b c"`, apart. */
const list = (text: string) =>
  (text.match(/(?:"[^"]*"|[^,"])+/g) ?? []).map((s) => s.trim()).filter(Boolean);

class Edit {
  private readonly old: Item[];
  private readonly was: Item[];
  private readonly now: Item[];
  private readonly flow: boolean;
  /** What became of a statement of the old file: other text, or nothing. */
  private readonly changed = new Map<Item, string[] | null>();
  private readonly before = new Map<Item, string[]>();
  private readonly after = new Map<Item, string[]>();
  private readonly top: string[] = [];
  private readonly bottom: string[] = [];
  /** Keys of the lines put in, and the block each is in. */
  private readonly added: Array<{ scope: string; keys: string[] }> = [];
  /** Where each statement of the new text is in the file. */
  private readonly home = new Map<Item, Anchor>();
  /** The old statements that said what each of the writer's said. */
  private readonly sources = new Map<Item, Item[]>();
  /** The writer's statements before and after the edit, side by side. */
  private readonly pairs = new Map<Item, Item>();
  private readonly back = new Map<Item, Item>();

  constructor(
    private readonly lines: string[],
    was: string[],
    private readonly nowLines: string[],
    private readonly family: Family,
    private readonly kind: DiagramKind,
  ) {
    this.old = read(lines, family).items;
    this.was = read(was, family).items.filter((it) => it.type === "statement");
    this.now = read(nowLines, family).items.filter((it) => it.type === "statement");
    this.flow = kind === "flowchart" || kind === "swimlane" || kind === "agentflow";
  }

  run(): string[] {
    this.checkGroups();
    const listed = (it: Item) => this.isListed(it);
    const plain = (it: Item) => !it.close && !it.keep && !listed(it) && !it.next;
    const was = this.was.filter(plain);
    const now = this.now.filter(plain);
    this.align(was, now);

    const lists = this.old.filter((it) => it.type === "statement" && listed(it));
    const old = this.old.filter((it) => it.type === "statement" && plain(it));
    for (const [a, b] of matchUp(old, was, Boolean(this.family.ordered))) {
      this.sources.set(b, [...(this.sources.get(b) ?? []), a]);
    }

    if (this.flow) this.editFlow(old, was, now);
    else this.editPlain(old, was, now);
    this.direction();
    this.classes(lists);
    this.dropOrphans();
    this.cover(now);
    this.marks();
    if (this.family.ordered) this.checkOrder(now);
    if (this.kind === "sequence") this.checkLanes();
    const out = this.write();
    if (this.family.ordered && this.kind !== "sequence") this.checkDepths(out);
    return out;
  }

  private isListed(it: Item): boolean {
    return LISTED.test(textOf(it)) && (this.kind !== "class" || /^cssClass/.test(textOf(it)));
  }

  /* ---------- what the edit is ---------- */

  /**
   * A node in another group, or a group's own coming and going round nodes
   * that stay: where a name is first said decides its group, and moving that
   * is a matter of the whole file.
   */
  private checkGroups() {
    if (this.family.ordered && this.kind !== "sequence") return;
    const homes = (items: Item[]) => {
      const out = new Map<string, string>();
      for (const it of items) {
        const key = it.keys?.find(isId);
        if (key && /^[#@]/.test(it.keys![0]) && it.scope.name !== "global" && !out.has(key)) {
          out.set(key, path(it));
        }
      }
      return out;
    };
    const now = homes(this.now);
    for (const [key, at] of homes(this.was)) {
      const then = now.get(key);
      if (then !== undefined && then !== at) unsure(`${key} moved`);
    }
    const dividers = (items: Item[]) =>
      items
        .filter((it) => it.next)
        .map((it) => it.scope.name)
        .join();
    if (dividers(this.was) !== dividers(this.now)) unsure("regions");
    if (this.flow) {
      const groups = (items: Item[]) =>
        items.flatMap((it) => (it.open !== undefined ? [it.open] : []));
      const names = groups(this.was).join("\n");
      if (names !== groups(this.now).join("\n")) {
        const counted = this.old.some(
          (it) => it.open?.startsWith("subGraph") || it.open === "",
        );
        if (counted) unsure("names counted out");
      }
    }
  }

  private identity(items: Item[]): string[] {
    const tree = this.family.ordered && this.kind !== "sequence";
    // Moved into a `loop`, a message is another line: one further in.
    const depth = tree
      ? depths(items)
      : this.kind === "sequence" && items.map((it) => indentOf(it.text[0]).length);
    return items.map((it, i) => `${path(it)}|${depth ? depth[i] : ""}|${squeeze(textOf(it))}`);
  }

  private pair(a: Item, b: Item) {
    this.pairs.set(a, b);
    this.back.set(b, a);
  }

  private align(was: Item[], now: Item[]) {
    const ordered = Boolean(this.family.ordered);
    const a = this.identity(was);
    const b = this.identity(now);
    const anchors = common(a, b);
    for (const [i, j] of anchors) this.pair(was[i], now[j]);

    if (!ordered) {
      // Written elsewhere in the list, the same: only its place changed.
      const free = new Map<string, Item[]>();
      now.forEach((it, j) => {
        if (!this.back.has(it)) free.set(b[j], [...(free.get(b[j]) ?? []), it]);
      });
      was.forEach((it, i) => {
        if (this.pairs.has(it) || isLink(it.keys?.[0])) return;
        const same = free.get(a[i])?.shift();
        if (same) this.pair(it, same);
      });
      for (const it of was) {
        if (this.pairs.has(it)) continue;
        const same = now.find(
          (c) => !this.back.has(c) && c.keys?.[0] === it.keys?.[0] && path(c) === path(it),
        );
        if (same) this.pair(it, same);
      }
      for (const it of was) {
        const key = it.keys?.[1];
        if (this.pairs.has(it) || !key || isLink(it.keys![0])) continue;
        const same = now.find(
          (c) => !this.back.has(c) && c.keys?.[1] === key && path(c) === path(it),
        );
        if (same) this.pair(it, same);
      }
    }
    // Reworded: one for one between the same two neighbours.
    const sort = (it: Item) => {
      const key = it.keys?.[0] ?? "";
      return isLink(key) ? ">" : isId(key) ? "#" : "";
    };
    for (let k = 0; k <= anchors.length; k++) {
      const [i, j] = k ? anchors[k - 1] : [-1, -1];
      const [i2, j2] = anchors[k] ?? [was.length, now.length];
      const gone = was.slice(i + 1, i2).filter((it) => !this.pairs.has(it));
      const come = now.slice(j + 1, j2).filter((it) => !this.back.has(it));
      if (gone.length !== come.length) continue;
      const alike = gone.every(
        (it, m) =>
          sort(it) === sort(come[m]) &&
          path(it) === path(come[m]) &&
          (ordered || !sort(it) || (sort(it) === ">" && !this.flow)),
      );
      if (alike) gone.forEach((it, m) => this.pair(it, come[m]));
    }
  }

  private isSame(a: Item, b: Item): boolean {
    return squeeze(textOf(a)) === squeeze(textOf(b));
  }

  /* ---------- a statement for a statement ---------- */

  /** The old statements that say `it` and nothing else is in the way of. */
  private said(it: Item): Item[] {
    const key = it.keys?.[0];
    if (this.kind === "class" && it.scope.parent && !isId(key)) {
      const same = (this.sources.get(it) ?? []).filter((o) => o.scope.name === it.scope.name);
      const apart = this.members.get(`${it.scope.name}|${squeeze(textOf(it))}`);
      if (!same.length && apart) return [apart];
    }
    return (this.sources.get(it) ?? []).filter(
      (o) =>
        o.keys?.[0] === key ||
        this.family.ordered ||
        (o.scope.name === it.scope.name &&
          !/^[#>]/.test(`${o.keys?.[0]}`) &&
          !/^[#>]/.test(key!)),
    );
  }

  /** `Account : +owner`, by the class and what is said to be in it. */
  private readonly members = new Map<string, Item>();
  private classOf(o: Item): string {
    return textOf(o).split(/\s*:/, 1)[0];
  }

  private editPlain(old: Item[], was: Item[], now: Item[]) {
    if (this.kind === "class") {
      for (const o of old) {
        const m = /^([^\s:]+)\s*:(?!:)\s*(.+)$/.exec(textOf(o));
        if (m && !o.scope.parent) this.members.set(`${unquote(m[1])}|${squeeze(m[2])}`, o);
      }
    }
    const ordered = Boolean(this.family.ordered);
    const touched = new Set<Item>();
    for (const b of was) {
      const n = this.pairs.get(b);
      if (n && this.isSame(b, n)) {
        const last = this.said(b).at(-1);
        if (last) this.home.set(n, this.at(last));
        continue;
      }
      const said = this.said(b);
      const declares = isId(b.keys?.[0]);
      if (
        !said.length &&
        !(declares && (!ordered || /^(participant|actor)\b/.test(textOf(b))))
      ) {
        unsure(`nothing says ${textOf(b)}`);
      }
      said.forEach((o) => touched.add(o));
      if (n && isLink(b.keys?.[0]) && b.keys![0] !== n.keys?.[0]) {
        // An end that is no name of its own: an interface's, or a region's.
        if (/\(\)|_region\d/.test(`${textOf(b)} ${textOf(n)}`)) unsure("a link to a part");
      }
      if (!n) {
        for (const o of declares && !ordered ? (this.sources.get(b) ?? []) : said) this.drop(o);
      } else if (said.length) {
        const last = said.at(-1)!;
        for (const o of said.slice(0, -1)) this.drop(o);
        this.changed.set(last, this.adapt(last, n));
        this.home.set(n, this.at(last));
      }
    }
    if (ordered) this.checkCarried(old, was, touched);
    const come = now.filter((n) => {
      const b = this.back.get(n);
      return !b || this.apart.has(n) || (!this.isSame(b, n) && !this.home.has(n));
    });
    const lanes = come.filter((n) => /^(participant|actor)\b/.test(textOf(n)));
    if (this.kind === "sequence" && lanes.length && this.lanes(now)) {
      for (const n of come.filter((it) => !lanes.includes(it))) this.insert(n);
      return;
    }
    if (this.kind === "sequence") {
      for (const n of lanes) {
        const above = now[now.indexOf(n) - 1];
        if (above && this.home.has(above)) this.insert(n);
        else this.insertLane(n, now);
      }
    }
    this.insertAll(come.filter((n) => this.kind !== "sequence" || !lanes.includes(n)));
  }

  private readonly apart = new Set<Item>();

  /** What a changed line said besides, which the writer has a line of its own for. */
  private checkCarried(old: Item[], was: Item[], touched: Set<Item>) {
    let last: Item | null = null;
    for (const b of was) {
      const said = this.said(b);
      const n = this.pairs.get(b);
      if (said.length) last = said.at(-1)!;
      else if (!/^(participant|actor|box|end)\b/.test(textOf(b)) && last && n) {
        // `A->>+B` is a message and `activate B`: on their own once it is rewritten.
        if (!touched.has(last)) this.home.set(n, this.at(last));
        else if (this.kind === "sequence") this.apart.add(n);
        else unsure(`carried: ${textOf(b)}`);
      }
    }
    // `: another event` under the period it is part of.
    const known = new Set([...this.sources.values()].flat());
    let above: Item | null = null;
    for (const o of old) {
      if (known.has(o)) above = o;
      else if (above && touched.has(above)) {
        if (this.kind !== "timeline" || !/^:/.test(textOf(o))) unsure(`beside: ${textOf(o)}`);
        this.drop(o);
      }
    }
  }

  /** `n`'s text for the place of `o`, with what `o` said besides. */
  private adapt(o: Item, n: Item): string[] {
    const was = textOf(o);
    let text = textOf(n);
    const opens = /\{$/;
    if (o.open !== undefined && opens.test(was) && !opens.test(text)) text += " {";
    if (o.open === undefined && opens.test(text)) text = text.replace(/\s*\{$/, "");
    if (this.kind === "class" && o.open === undefined && /<<.*>>/.test(was))
      unsure("stereotype");
    // `Account : +owner`, a line about what is in a class.
    const member = this.kind === "class" && n.scope.parent && !o.scope.parent;
    if (member) return reindent([`${this.classOf(o)} : ${text}`], indentOf(o.text[0]));
    // `A:::hot --> B`: the writer says the class on a line of its own.
    for (const m of was.matchAll(/("[^"]*"|`[^`]*`|[^\s":,`]+)(:::[\w-]+(?:,[\w-]+)*)/g)) {
      const at = new RegExp(
        `(?<![\\w-])${escape(m[1])}(?![\\w-])(?:~[^~]*~)?(?:\\["[^"]*"\\])?`,
      ).exec(text);
      if (!at) unsure(`class of ${m[1]}`);
      const end = at.index + at[0].length;
      text = text.slice(0, end) + m[2] + text.slice(end);
    }
    return reindent([...text.split("\n")], indentOf(o.text[0]) || this.indent());
  }

  private drop(o: Item) {
    this.changed.set(o, null);
  }

  /** The direction, a line of its own in most families. */
  private direction() {
    const find = (items: Item[]) =>
      items.find((it) => it.keys?.[0] === "direction" && !it.scope.parent);
    const b = find(this.was);
    const n = find(this.now);
    if (b ? n && this.isSame(b, n) : !n) return;
    const o = this.old.find((it) => it.keys?.[0] === "direction" && !it.scope.parent);
    if (o) this.changed.set(o, n ? reindent([textOf(n)], indentOf(o.text[0])) : null);
    else if (n) this.top.push(this.indent() + textOf(n));
  }

  /* ---------- flowcharts: several things in one statement ---------- */

  private editFlow(old: Item[], was: Item[], now: Item[]) {
    const chains = new Map<Item, ReturnType<typeof readChain>>();
    for (const o of old) {
      if (o.open !== undefined || STYLE.test(textOf(o)) || /^connector\b/.test(textOf(o)))
        continue;
      if (/^(@|acc$)/.test(o.keys?.[0] ?? "")) continue;
      const chain = readChain(textOf(o));
      if (!chain.whole) unsure(`cannot read ${textOf(o)}`);
      chains.set(o, chain);
    }

    // The links, in the order they are drawn and counted.
    interface Link {
      item: Item;
      at: number;
      a: Ref;
      b: Ref;
    }
    const links: Link[] = [];
    for (const [item, { groups }] of chains) {
      groups.slice(1).forEach((to, at) => {
        for (const a of groups[at]) for (const b of to) links.push({ item, at, a, b });
      });
    }
    const isEdge = (it: Item) => isLink(it.keys?.[0]);
    const wasLinks = was.filter(isEdge);
    const nowLinks = now.filter(isEdge);
    if (
      links.length !== wasLinks.length ||
      links.some(({ a, b }, i) => wasLinks[i].keys![0] !== `>${a.id}>${b.id}`)
    ) {
      unsure("links in another order");
    }
    const order = wasLinks.flatMap((b) => {
      const n = this.pairs.get(b);
      return n ? [nowLinks.indexOf(n)] : [];
    });
    if (order.some((at, i) => i > 0 && at < order[i - 1])) unsure("links rearranged");

    const goneLinks = new Set<Link>();
    const newLinks = new Map<Link, string>();
    const linkIds = new Set<string>();
    wasLinks.forEach((b, i) => {
      const n = this.pairs.get(b);
      const id = /^\S+\s+([^\s"@]+)@/.exec(textOf(b));
      if (id) linkIds.add(id[1]);
      if (!n) goneLinks.add(links[i]);
      else if (!this.isSame(b, n)) {
        const [text, before] = [linkText(textOf(n)), linkText(textOf(b))];
        const name = text.slice(0, -before.length);
        const { item, at } = links[i];
        // Only given a name: `-- x -->` stays as it is spelled.
        const same = text.endsWith(before) && /^[^\s@]+@$/.test(name);
        const here =
          same &&
          textOf(item)
            .slice(...chains.get(item)!.links[at])
            .trim();
        newLinks.set(links[i], here ? name + here : text);
      }
    });

    // A link with other ends is written where it was: the links are counted.
    const instead = new Map<Link, Item>();
    const scopes = new Map<string, string>();
    for (const it of now) {
      const id = it.keys?.find(isId);
      if (id && !isEdge(it) && it.scope.name !== "global" && !scopes.has(id))
        scopes.set(id, path(it));
    }
    let j = 0;
    let waiting: Link[] = [];
    const settle = (upTo: number) => {
      for (const link of waiting) {
        const n = nowLinks[j];
        if (!n || j >= upTo) break;
        const at = path(link.item);
        const [, a, b] = n.keys![0].split(">");
        if (at && [a, b].some((id) => !`${scopes.get(`#${id}`) ?? ""}/`.startsWith(`${at}/`)))
          break;
        instead.set(link, n);
        j++;
      }
      waiting = [];
      j = upTo + 1;
    };
    wasLinks.forEach((b, i) => {
      const n = this.pairs.get(b);
      if (n) settle(nowLinks.indexOf(n));
      else waiting.push(links[i]);
    });
    settle(nowLinks.length);
    const placed = new Set(instead.values());

    // The nodes: what declares each, before and after.
    const declared = (items: Item[]) => {
      const out = new Map<string, Item>();
      for (const it of items) {
        if (isEdge(it) || STYLE.test(textOf(it)) || it.scope.name === "global") continue;
        const id = it.keys?.find(isId)?.slice(1);
        if (id !== undefined && !out.has(id) && !linkIds.has(id)) out.set(id, it);
      }
      return out;
    };
    const nodesWas = declared(was);
    const nodesNow = declared(now);
    const gone = new Set([...nodesWas.keys()].filter((id) => !nodesNow.has(id)));
    this.checkGlobals(was, now, gone);

    // New text for the brackets of the nodes that have it, by where they are.
    const replaced = new Map<Item, Array<{ from: number; to: number; text: string }>>();
    const replace = (item: Item, from: number, to: number, text: string) =>
      replaced.set(item, [...(replaced.get(item) ?? []), { from, to, text }]);
    // Looked up for every node, so found once: a file may have thousands.
    const refsById = groupBy(
      [...chains].flatMap(([item, { groups }]) => groups.flat().map((ref) => ({ item, ref }))),
      ({ ref }) => [ref.id],
    );
    const refs = (id: string) => refsById.get(id) ?? [];
    const alone = (id: string) =>
      old
        .filter((o) => o.keys?.[0] === `@${id}` || /^connector\b/.test(textOf(o)))
        .filter((o) => o.keys!.includes(`#${id}`) || o.keys![0] === `@${id}`);

    /** Its shape and label, for the ones it has: `a:::hot[x]` and `a@{ … }:::hot` are errors. */
    const say = ({ item, ref }: { item: Item; ref: Ref }, body: string) => {
      const [name, end] = [ref.from + ref.id.length, ref.to];
      const [at, over] = body.startsWith("@{")
        ? [ref.meta, ref.bracket]
        : [ref.bracket, ref.meta];
      if (over) replace(item, ...over, "");
      const to = at ?? (body.startsWith("@{") ? [end, end] : [name, name]);
      replace(item, to[0], to[1], body);
    };

    const come: Item[] = [];
    const settled = new Set<string>();
    const settingsOf = (items: Item[]) => {
      const byKey = groupBy(items, (it) => it.keys?.slice(0, 1) ?? []);
      return (decl: Item, id: string) => byKey.get(`@${id}`)?.find((it) => it !== decl);
    };
    const settingsWas = settingsOf(was);
    const settingsNow = settingsOf(now);
    for (const [id, n] of nodesNow) {
      const b = nodesWas.get(id);
      if (!b) {
        come.push(n);
        continue;
      }
      // `run["Run it"]@{ shape: task }`, which the writer says on two lines.
      const [setWas, setNow] = [settingsWas(b, id), settingsNow(n, id)];
      if (
        setWas &&
        n.open === undefined &&
        !(this.isSame(b, n) && setNow && this.isSame(setWas, setNow))
      ) {
        const own = refs(id).filter(({ ref }) => ref.meta);
        const [one] = own;
        const plainly = !/\blabel\s*:/.test(
          one ? textOf(one.item).slice(...one.ref.meta!) : "",
        );
        if (own.length === 1 && one.ref.bracket && plainly && !alone(id).length) {
          // Without its role, the brackets are what gives it its shape.
          if (!setNow || !this.isSame(b, n))
            replace(one.item, ...one.ref.bracket, textOf(n).slice(id.length));
          if (!setNow) replace(one.item, ...one.ref.meta!, "");
          else if (!this.isSame(setWas, setNow)) {
            replace(one.item, ...one.ref.meta!, textOf(setNow).slice(id.length));
          }
          settled.add(id);
          continue;
        }
      }
      if (this.isSame(b, n)) continue;
      if (n.open !== undefined) {
        const o = old.find(
          (it) => it.open === id || (it.open !== undefined && it.keys?.includes(`#${id}`)),
        );
        if (!o) unsure(`no group ${id}`);
        this.changed.set(o, reindent([textOf(n)], indentOf(o.text[0])));
        continue;
      }
      const apart = alone(id);
      const all = refs(id).filter(
        ({ item, ref }) => item.scope.name !== "global" || ref.bracket || ref.meta,
      );
      const shaped = all.filter(({ ref }) => ref.bracket);
      const long = all.filter(({ ref }) => ref.meta);
      const body = textOf(n).slice(id.length);
      if (/^connector\b/.test(textOf(n)) || /^connector\b/.test(textOf(b))) {
        if (apart.length !== 1 || !sameForm(textOf(n), textOf(b))) unsure("connector");
        this.changed.set(apart[0], reindent([textOf(n)], indentOf(apart[0].text[0])));
        continue;
      }
      const said = /\b(label|shape|img|icon)\s*:/;
      const wordy = [
        ...apart.filter((o) => said.test(textOf(o))),
        ...long.filter(({ item, ref }) => said.test(textOf(item).slice(...ref.meta!))),
      ];
      if (wordy.length) {
        // `a@{ shape: doc, label: "x" }`: said in one place from now on.
        if (setWas || setNow) unsure(`${id} said twice`);
        const [main] = shaped.length ? shaped.slice(-1) : long.slice(-1);
        if (main) say(main, body);
        for (const { item, ref } of long)
          if (ref !== main?.ref) replace(item, ...ref.meta!, "");
        apart.forEach((o) => this.drop(o));
        if (!main)
          this.changed.set(
            apart.at(-1)!,
            reindent([textOf(n)], indentOf(apart.at(-1)!.text[0])),
          );
        continue;
      }
      const at = shaped.at(-1) ?? all.find(({ item }) => path(item) === path(n));
      if (!at) come.push(n);
      else say(at, body);
    }
    // `a@{ … }` on lines of their own, a link's or a node's.
    for (const b of was) {
      if (!b.keys?.[0]?.startsWith("@") || nodesWas.get(b.keys[0].slice(1)) === b) continue;
      const n = this.pairs.get(b);
      if (n && this.isSame(b, n)) continue;
      const id = b.keys[0].slice(1);
      if (gone.has(id) || settled.has(id)) continue;
      const own = alone(id);
      if (own.length !== 1) unsure(`settings of ${id}`);
      this.changed.set(own[0], n ? reindent([textOf(n)], indentOf(own[0].text[0])) : null);
    }
    for (const id of gone) {
      alone(id).forEach((o) => this.drop(o));
      const group = old.find((it) => it.open !== undefined && it.keys?.includes(`#${id}`));
      if (group) this.drop(group);
    }

    // Into the statements.
    const scopeOf = new Map([...nodesNow].map(([id, it]) => [id, path(it)]));
    for (const [item, chain] of chains) {
      const mine = links.filter((l) => l.item === item);
      const cut = mine.some((l) => goneLinks.has(l));
      const relinked = mine.filter((l) => newLinks.has(l));
      const missing = chain.groups.flat().some((ref) => gone.has(ref.id));
      const patches = replaced.get(item) ?? [];
      if (!cut && !relinked.length && !missing && !patches.length) continue;
      const text = textOf(item);
      const slice = (from: number, to: number) => {
        let out = text.slice(from, to);
        for (const p of patches.toSorted((x, y) => y.from - x.from)) {
          if (p.from < from || p.to > to) continue;
          out = out.slice(0, p.from - from) + p.text + out.slice(p.to - from);
        }
        return out;
      };
      const single = chain.groups.every((g) => g.length === 1);
      const indent = indentOf(item.text[0]) || this.indent();
      const arrow = (l: Link) => {
        const new_ = newLinks.get(l);
        const [from, to] = chain.links[l.at];
        return new_ ? ` ${new_} ` : text.slice(from, to);
      };
      const bare = (ref: Ref) => {
        const full = slice(ref.from, ref.to);
        const inNew = mine.some((l) => instead.get(l)?.keys?.includes(`#${ref.id}`));
        const elsewhere = [...chains].some(
          ([o, c]) =>
            o !== item &&
            path(o) === scopeOf.get(ref.id) &&
            c.groups.flat().some((r) => r.id === ref.id),
        );
        // Its name and nothing else, said again elsewhere or not to be said here.
        return full === ref.id && (inNew || elsewhere || path(item) !== scopeOf.get(ref.id))
          ? []
          : [full];
      };
      const out: string[] = [];
      if (single) {
        let run = "";
        let size = 0;
        const flush = (ref?: Ref) => {
          if (size === 1 && ref) out.push(...bare(ref));
          else if (size) out.push(run);
          run = "";
          size = 0;
        };
        chain.groups.forEach(([ref], i) => {
          const link = i ? mine.find((l) => l.at === i - 1)! : null;
          if (link && !goneLinks.has(link) && size)
            run += arrow(link).replace(/^(?=\S)|(?<=\S)$/g, " ");
          else flush(chain.groups[i - 1]?.[0]);
          const other = link && instead.get(link);
          if (other) out.push(textOf(other));
          if (gone.has(ref.id)) return;
          run += slice(ref.from, ref.to);
          size++;
        });
        flush(chain.groups.at(-1)![0]);
      } else if (!cut && !missing && !relinked.length) {
        out.push(slice(0, text.length));
      } else {
        // `a & b --> c` with one of its links gone: a line for each that stays.
        const told = new Set<Ref>();
        const say = (ref: Ref) => {
          if (told.has(ref)) return ref.id;
          told.add(ref);
          return slice(ref.from, ref.to);
        };
        for (const l of mine) {
          const other = instead.get(l);
          if (other) out.push(textOf(other));
          if (goneLinks.has(l)) continue;
          out.push(`${say(l.a)} ${arrow(l).trim()} ${say(l.b)}`);
        }
        for (const ref of chain.groups.flat()) {
          if (!told.has(ref) && !gone.has(ref.id)) out.push(...bare(ref));
        }
      }
      this.changed.set(
        item,
        out.length ? reindent(out, "").map((l) => indent + l.trimStart()) : null,
      );
    }

    // Where what stays is, for what is new to go beside.
    links.forEach((l, i) => {
      const n = this.pairs.get(wasLinks[i]);
      const there = n ?? instead.get(l);
      if (there) this.home.set(there, this.at(l.item));
    });
    const opened = groupBy(
      old.filter((it) => it.open !== undefined),
      (it) => it.keys ?? [],
    );
    const isNew = new Set(come);
    for (const [id, n] of nodesNow) {
      if (isNew.has(n)) continue;
      const o =
        opened.get(`#${id}`)?.[0] ??
        refs(id).find(({ item, ref }) => ref.bracket && path(item) === path(n))?.item ??
        refs(id).find(({ item }) => path(item) === path(n))?.item;
      if (o) this.home.set(n, this.at(o));
    }

    // Everything of its own: `style`, `classDef`.
    for (const b of was) {
      if (!STYLE.test(textOf(b)) || /^linkStyle/.test(textOf(b))) continue;
      const n = this.pairs.get(b);
      const said = this.said(b);
      if (n && said.length) this.home.set(n, this.at(said.at(-1)!));
      if (n && this.isSame(b, n)) continue;
      if (!said.length) unsure(`nothing says ${textOf(b)}`);
      said.forEach((o) => this.drop(o));
      if (n) this.changed.set(said.at(-1)!, this.adapt(said.at(-1)!, n));
    }
    const rest = now.filter(
      (n) =>
        !this.back.has(n) &&
        !placed.has(n) &&
        !/^linkStyle/.test(textOf(n)) &&
        (STYLE.test(textOf(n)) ||
          isEdge(n) ||
          (n.scope.name !== "global" && !nodesNow.has(n.keys?.find(isId)?.slice(1) ?? ""))),
    );
    const extra = now.filter(
      (n) =>
        !this.back.has(n) &&
        n.keys?.[0]?.startsWith("@") &&
        // What declares a node has gone where the node is.
        nodesNow.get(n.keys[0].slice(1)) !== n &&
        !rest.includes(n) &&
        !placed.has(n) &&
        !come.includes(n),
    );
    const all = new Set([...come, ...rest, ...extra]);
    // Links go after the last one before them, so that they count the same.
    this.insertAll(now.filter((n) => all.has(n)));
    if (nowLinks.length > order.length) this.checkLinkOrder(nowLinks, links, wasLinks, placed);
    // `e1@{ … }` is about a link only below it.
    const tied = nowLinks.some((n) => all.has(n) && /^\S+\s+[^\s"@]+@/.test(textOf(n)));
    if (tied && was.some((b) => b.keys?.[0]?.startsWith("@"))) unsure("a link with a name");
    this.linkStyles(
      old,
      now,
      wasLinks,
      nowLinks,
      new Map([...instead].map(([link, n]) => [wasLinks[links.indexOf(link)], n])),
    );
  }

  private checkGlobals(was: Item[], now: Item[], gone: Set<string>) {
    const names = (items: Item[]) =>
      items.filter((it) => it.scope.name === "global").map((it) => textOf(it));
    const left = names(was).filter((id) => !gone.has(id));
    if (left.join() !== names(now).join()) unsure("global");
  }

  private checkLinkOrder(
    nowLinks: Item[],
    links: Array<{ item: Item }>,
    wasLinks: Item[],
    placed: Set<Item>,
  ) {
    const lineOf = (n: Item): number => {
      const b = this.back.get(n);
      if (b) return links[wasLinks.indexOf(b)].item.from;
      const { item, side } = this.home.get(n)!;
      if (placed.has(n)) return item!.from;
      return item
        ? (item.open === undefined ? item.last : item.to) + (side === "after" ? 0.5 : -0.5)
        : side === "after"
          ? Infinity
          : -1;
    };
    const at = nowLinks.map(lineOf);
    if (at.some((line, i) => i > 0 && line < at[i - 1])) unsure("a link in the middle");
  }

  /** `linkStyle 0,2 …` counts links: the numbers follow the links they are for. */
  private linkStyles(
    old: Item[],
    now: Item[],
    wasLinks: Item[],
    nowLinks: Item[],
    instead: Map<Item, Item>,
  ) {
    const parse = (it: Item) => /^linkStyle\s+([\d\s,]+?)\s+(\D[\s\S]*)$/.exec(textOf(it));
    /** What the writer says of each link, by number. */
    const looks = (items: Item[]) =>
      new Map(
        items.flatMap((it) => {
          const m = parse(it);
          return m ? m[1].split(",").map((i): [number, string] => [Number(i), m[2]]) : [];
        }),
      );
    const want = looks(now);
    const had = looks(this.was);
    // The links whose own looks were changed: what the file says of them goes,
    // and what the writer says now is put in its place.
    const other = new Set<number>();
    wasLinks.forEach((b, i) => {
      const n = this.pairs.get(b);
      const at = n ? nowLinks.indexOf(n) : -1;
      if (at >= 0 && had.get(i) !== want.get(at)) other.add(at);
    });
    // A link with other ends keeps its place, and its looks if it has them.
    const follow = (b: Item) => {
      const n = this.pairs.get(b) ?? instead.get(b);
      const at = n ? nowLinks.indexOf(n) : -1;
      return at < 0 || (!this.pairs.has(b) && !want.has(at)) ? [] : [at];
    };
    const told = new Map<number, string[]>();
    for (const o of old) {
      const m = parse(o);
      if (!m) continue;
      const all = m[1]
        .split(",")
        .filter((i) => wasLinks[Number(i)])
        .flatMap((i) => follow(wasLinks[Number(i)]));
      const at = all.filter((i) => !other.has(i));
      const indent = indentOf(o.text[0]);
      // Said of the changed ones alone, and they are all alike still.
      const [look, ...rest] = new Set(all.map((i) => want.get(i)));
      if (!at.length && all.length && look && !rest.length && !all.some((i) => told.has(i))) {
        for (const i of all) told.set(i, [look]);
        this.changed.set(o, [`${indent}linkStyle ${all.join(",")} ${look}`]);
        continue;
      }
      for (const i of at) told.set(i, [...(told.get(i) ?? []), m[2]]);
      if (at.join() === m[1].replace(/\s/g, "")) continue;
      this.changed.set(o, at.length ? [`${indent}linkStyle ${at.join(",")} ${m[2]}`] : null);
    }
    for (const n of now) {
      const m = parse(n);
      const at = m ? m[1].split(",").map(Number) : [];
      const fresh = at.filter((i) => !told.has(i));
      if (fresh.length) this.put(this.styleEnd(), `linkStyle ${fresh.join(",")} ${m![2]}`, []);
    }
    if ([...told.keys()].some((i) => !want.has(i))) unsure("link styles");
  }

  /* ---------- classes ---------- */

  /** `class a,b hot` and `a:::hot`, one name and one class at a time. */
  private classes(lists: Item[]) {
    const facts = (items: Item[]) => {
      const out = new Map<string, [string, string]>();
      for (const it of items) {
        const m = this.isListed(it) && LISTED.exec(textOf(it));
        if (!m) continue;
        for (const id of list(this.kind === "class" ? unquote(m[2]) : m[2])) {
          out.set(`${unquote(id)} ${m[3]}`, [id, m[3]]);
        }
      }
      return out;
    };
    const was = facts(this.was);
    const now = facts(this.now);
    const here = new Set(this.now.flatMap((it) => it.keys ?? []));
    for (const it of this.now) {
      const id = /^\S+\s+([^\s"@]+)@/.exec(textOf(it));
      if (id) here.add(`#${id[1]}`);
    }

    const texts = new Map(lists.map((o) => [o, LISTED.exec(textOf(o))!]));
    const rewrite = (o: Item, ids: string[]) => {
      const m = texts.get(o)!;
      const quoted = /^".*"$/.test(m[2]) && this.kind === "class";
      const said = quoted ? `"${ids.join(",")}"` : ids.join(",");
      const text = `${m[1]} ${said} ${m[3]}`;
      this.changed.set(o, ids.length ? [indentOf(o.text[0]) + text] : null);
      if (ids.length) texts.set(o, LISTED.exec(text)!);
      else texts.delete(o);
    };
    const members = (o: Item) => {
      const m = texts.get(o)!;
      return list(this.kind === "class" ? unquote(m[2]) : m[2]);
    };
    for (const [key, [id, name]] of was) {
      if (now.has(key)) continue;
      let found = false;
      for (const o of [...texts.keys()]) {
        const names = texts.get(o)![3].split(",");
        const ids = members(o);
        if (!names.includes(name) || !ids.some((x) => unquote(x) === unquote(id))) continue;
        if (names.length > 1 && here.has(`#${unquote(id)}`)) unsure("several classes");
        rewrite(
          o,
          ids.filter((x) => unquote(x) !== unquote(id)),
        );
        found = true;
      }
      const mark = new RegExp(
        `(?<=(?:^|[^\\w-])${escape(unquote(id))}["\`]?(?:\\[[^\\]]*\\]|\\([^)]*\\)|\\{[^}]*\\})?):::${escape(name)}(?![\\w-])`,
        "g",
      );
      for (const o of this.old) {
        if (o.type !== "statement" || this.changed.get(o) === null) continue;
        const text = this.changed.get(o) ?? o.text;
        const without = text.map((l) => l.replace(mark, ""));
        if (without.join("\n") === text.join("\n")) continue;
        this.changed.set(o, without);
        found = true;
      }
      if (!found && here.has(`#${unquote(id)}`)) unsure(`class of ${id}`);
    }
    // Names in a list that the writer never had: gone all the same.
    for (const [key, [id, name]] of now) {
      if (was.has(key)) continue;
      const o = [...texts.keys()].find((it) => texts.get(it)![3] === name && !it.scope.parent);
      if (o) rewrite(o, [...members(o), id]);
      else this.addClass(unquote(id), name);
    }
  }

  /** `:::hot` on a statement that has gone, for a node that has not. */
  private marks() {
    const lost = new Map<string, [string, string]>();
    const here = new Set(this.now.flatMap((it) => it.keys ?? []));
    const facts = new Set(
      this.now.flatMap((it) => {
        const m = this.isListed(it) && LISTED.exec(textOf(it));
        if (!m) return [];
        return list(this.kind === "class" ? unquote(m[2]) : m[2]).map(
          (id) => `${unquote(id)} ${m[3]}`,
        );
      }),
    );
    const marked = (text: string) =>
      [...text.matchAll(MARK)].flatMap((m) =>
        m[2].split(",").map((name): [string, string] => [unquote(m[1]), name]),
      );
    for (const [o, text] of this.changed) {
      const left = new Set(marked((text ?? []).join("\n")).map((f) => f.join(" ")));
      for (const f of marked(textOf(o))) {
        const key = f.join(" ");
        if (here.has(`#${f[0]}`) && facts.has(key) && !left.has(key)) lost.set(key, f);
      }
    }
    if (!lost.size) return;
    for (const it of this.old) {
      if (it.type !== "statement" || this.changed.has(it)) continue;
      for (const f of marked(textOf(it))) lost.delete(f.join(" "));
    }
    for (const [id, name] of lost.values()) this.addClass(id, name);
  }

  private addClass(id: string, name: string) {
    const said = /^[\w.-]+$/.test(id) ? id : `"${id}"`;
    const text = this.kind === "class" ? `cssClass "${id}" ${name}` : `class ${said} ${name}`;
    this.put(this.styleEnd(), text, []);
  }

  /** After the last thing said about looks, else at the end. */
  private styleEnd(): Anchor {
    const last = this.old.findLast(
      (it) =>
        it.type === "statement" &&
        !it.scope.parent &&
        (this.kind === "class" ? /^(classDef|cssClass|style)\s/ : STYLE).test(textOf(it)),
    );
    return last ? this.at(last) : { item: null, side: "after", indent: this.indent() };
  }

  /* ---------- lines that are new ---------- */

  private indent(): string {
    const first = this.old.find((it) => it.type === "statement" && !it.scope.parent);
    return first ? indentOf(first.text[0]) : "  ";
  }

  private at(item: Item): Anchor {
    return { item, side: "after", indent: indentOf(item.text[0]) || this.indent() };
  }

  private put({ item, side, indent }: Anchor, text: string, keys: string[], scope = "") {
    const lines = reindent(text.split("\n"), indent);
    if (!item) (side === "after" ? this.bottom : this.top).push(...lines);
    else {
      // Past the end of the block it opens.
      const at =
        side === "after" && item.open !== undefined ? (this.closerOf(item) ?? item) : item;
      const to = side === "after" ? this.after : this.before;
      to.set(at, [...(to.get(at) ?? []), ...lines]);
    }
    this.added.push({ scope, keys });
  }

  private closerOf(opener: Item): Item | null {
    this.closers ??= new Map(this.old.flatMap((it) => (it.close ? [[it.last, it]] : [])));
    return this.closers.get(opener.to) ?? null;
  }
  private closers: Map<number, Item> | null = null;

  private insertAll(come: Item[]) {
    for (const n of come) this.insert(n);
  }

  private insert(n: Item) {
    // Its block is new too, and written with it.
    if (this.added.some((a) => a.scope === `>${path(n)}`)) return;
    if (n.scope.block && !this.flow && !this.family.ordered && this.insertInto(n)) return;
    const place = this.placeFor(n);
    // A class whose members the file has on lines of their own, `A : +name`.
    const known = this.kind === "class" && this.back.has(n);
    let text = textOf(n).replace(known ? /\s*\{$/ : /$^/, "");
    if (n.open !== undefined && !known) {
      text = this.nowLines.slice(n.from, n.to + 1).join("\n");
      const whole = blockPath(n);
      for (const it of this.now) {
        if (path(it) !== whole && !path(it).startsWith(`${whole}/`)) continue;
        this.added.push(
          { scope: `>${path(it)}`, keys: [] },
          { scope: path(it), keys: it.keys ?? [] },
        );
      }
    }
    this.put(place, text, n.keys ?? [], path(n));
    this.home.set(n, place);
  }

  /** Into a class or an entity whose line in the file has no block. */
  private insertInto(n: Item): boolean {
    const opener = n.scope.block!;
    const b = this.back.get(opener);
    const o = b && this.said(b).at(-1);
    if (o?.open !== undefined || !n.scope.name) return false;
    if (this.kind === "class" && !textOf(n).startsWith("<<")) {
      const near = [...this.members.values()].findLast(
        (it) => unquote(this.classOf(it)) === n.scope.name,
      );
      const beside = near ?? o;
      if (!beside) return false;
      const name = /^[\w-]+$/.test(n.scope.name) ? n.scope.name : `\`${n.scope.name}\``;
      this.put(this.at(beside), `${name} : ${textOf(n)}`, []);
      return true;
    }
    if (this.kind !== "er") return false;
    const block = this.nowLines.slice(opener.from + 1, opener.to + 1);
    const mark = { scope: `>${blockPath(opener)}`, keys: [] };
    if (o) {
      const indent = indentOf(o.text[0]);
      const was = indentOf(opener.text[0]);
      this.changed.set(o, [
        ...this.adapt(o, opener).map((l, i, all) => (i === all.length - 1 ? `${l} {` : l)),
        ...block.map((l) => indent + l.slice(was.length)),
      ]);
      this.added.push(mark);
    } else {
      this.home.delete(opener);
      this.insert(opener);
    }
    return true;
  }

  private inside(n: Item): boolean {
    return this.flow || this.now.some((it) => it.scope.block === n && !it.close);
  }

  private placeFor(n: Item): Anchor {
    const scope = path(n);
    if (this.family.ordered) return this.placeInOrder(n);
    // `e1@{ … }` right below the link it names: above it, `e1` is a node.
    const named = this.flow && /^([\w-]+)@\{/.exec(textOf(n))?.[1];
    const link =
      named && this.now.find((it) => isLink(it.keys?.[0]) && textOf(it).includes(` ${named}@`));
    if (link) {
      const home = this.home.get(link);
      const below = home && this.lift(home, scope);
      if (!below) unsure(`where ${named} is`);
      return below;
    }
    const sort = (it: Item) =>
      this.styled(it) ? "style" : isLink(it.keys?.[0]) ? "link" : "node";
    const siblings = this.now.filter(
      (it) => path(it) === scope && !it.close && !it.keep && sort(it) === sort(n),
    );
    const at = siblings.indexOf(n);
    const near =
      siblings.slice(0, at).findLast((it) => this.home.has(it)) ??
      siblings.slice(at + 1).find((it) => this.home.has(it));
    if (near) {
      const home = this.home.get(near)!;
      const lifted = this.lift(home, scope);
      if (lifted) {
        return siblings.indexOf(near) < at || lifted !== home
          ? lifted
          : { ...lifted, side: "before" };
      }
    }
    if (sort(n) === "style") return this.styleEnd();
    // The end of its block, or of the diagram: before what is said of its looks.
    if (n.scope.block) {
      // The end of its region, in a state that has several: a line in another
      // one moves the state there.
      const { block, closer: end } =
        this.old.find((it) => path(it) === scope && it.scope.closer)?.scope ?? {};
      const open = this.old.find((it) => it.open !== undefined && blockPath(it) === scope);
      const o =
        block ??
        open ??
        this.old.find((it) => it.keys?.[0] === `#${n.scope.name}` && it.type === "statement");
      if (!o) unsure(`no block ${scope}`);
      const closer = end ?? (o.open === undefined ? null : this.closerOf(o));
      if (!closer) unsure(`${textOf(o)} has no block`);
      const indent = `${indentOf(o.text[0])}  `;
      const child = this.old.find(
        (it) => it.scope.block === o && it.type === "statement" && it !== closer,
      );
      return {
        item: closer,
        side: "before",
        indent: child ? indentOf(child.text[0]) : indent,
      };
    }
    const last = this.old.findLast(
      (it) =>
        it.type === "statement" &&
        !it.scope.parent &&
        !this.styled(it) &&
        !it.keep &&
        !it.close,
    );
    return last ? this.at(last) : { item: null, side: "after", indent: this.indent() };
  }

  private styled(it: Item): boolean {
    return this.kind === "class"
      ? /^(classDef|cssClass|style)\s/.test(textOf(it))
      : this.kind !== "sequence" && STYLE.test(textOf(it));
  }

  /** Out of the blocks `home` is in, to the one a line is for. */
  private lift(home: Anchor, scope: string): Anchor | null {
    let { item } = home;
    if (!item || path(item) === scope) return home;
    while (item.scope.block) {
      item = item.scope.block;
      if (path(item) === scope) return this.at(item);
    }
    return null;
  }

  /** In a list that is read from the top, right after what comes before. */
  private placeInOrder(n: Item): Anchor {
    const at = this.now.indexOf(n);
    const above = this.now[at - 1];
    const indent = this.kind === "sequence" ? null : this.treeIndent(n);
    if (!above) {
      const first = this.old.find((it) => it.type === "statement" && !it.keep);
      return {
        item: first ?? null,
        side: first ? "before" : "after",
        indent: indent ?? this.indent(),
      };
    }
    const home = this.home.get(above);
    if (!home) unsure(`nothing before ${textOf(n)}`);
    if (indent !== null) return { ...home, indent };
    // One level in from what opens a block, and one out at its end.
    const own = indentOf(n.text[0]).length - indentOf(above.text[0]).length;
    const base = home.indent;
    return {
      ...home,
      indent:
        own > 0 ? `${base}  ` : own < 0 ? base.slice(0, Math.max(0, base.length + own)) : base,
    };
  }

  private treeIndent(n: Item): string {
    const size = (it: Item) => indentOf(it.text[0]).length;
    const at = this.now.indexOf(n);
    const parent = this.now.slice(0, at).findLast((it) => size(it) < size(n));
    for (const it of this.now.slice(parent ? this.now.indexOf(parent) + 1 : 0)) {
      if (parent && size(it) <= size(parent)) break;
      const home = this.home.get(it);
      if (size(it) === size(n) && it !== n && home) return home.indent;
    }
    const home = parent && this.home.get(parent);
    return home ? `${home.indent}  ` : this.indent();
  }

  /* ---------- is it all there ---------- */

  /** What the file says of something that is no longer in it. */
  private dropOrphans() {
    const here = new Set(this.now.flatMap((it) => it.keys ?? []));
    for (const it of this.old) {
      if (!it.keep || it.keys?.[0] === "direction") continue;
      if (this.kind === "architecture" && /^align\s/.test(textOf(it))) {
        const left = it.keep.filter((key) => here.has(key));
        if (left.length === it.keep.length) continue;
        const start = textOf(it).split(/\s+/, 2).join(" ");
        const text = `${indentOf(it.text[0])}${start} ${left.map((key) => key.slice(1)).join(" ")}`;
        this.changed.set(it, left.length > 1 ? [text] : null);
      } else if (!it.keep.every((key) => here.has(key))) this.drop(it);
    }
    // A block goes with what opened it; a comment in it stays.
    for (const it of this.old) {
      if (it.open === undefined || this.changed.get(it) !== null) continue;
      const closer = this.closerOf(it);
      if (closer) this.drop(closer);
      for (const inner of this.old) {
        if (inner.scope.block !== it) continue;
        if (inner.type === "statement" && (inner.keep || inner.next)) this.drop(inner);
        else if (inner.type === "comment") {
          this.changed.set(inner, reindent(inner.text, indentOf(it.text[0])));
        }
      }
    }
  }

  /** Every name the drawing holds is still said in its block, or is now. */
  private cover(now: Item[]) {
    const said = new Set<string>();
    const add = (scope: string, keys: string[]) => {
      for (const key of keys) {
        said.add(`${scope}|${key}`);
        // A message names both its ends.
        if (this.kind !== "sequence" || !isLink(key)) continue;
        for (const id of key.slice(1).split(":", 1)[0].split(">")) said.add(`${scope}|#${id}`);
      }
    };
    for (const it of this.old) {
      if (it.type !== "statement" || it.close || it.keep) continue;
      const text = this.changed.get(it);
      if (text === null) continue;
      if (it.scope.name === "global") {
        // Said there, and in no group.
        add("", it.keys ?? []);
        continue;
      }
      if (text === undefined || it.open !== undefined) add(path(it), it.keys ?? []);
      else if (this.flow)
        for (const l of text) add(path(it), this.family.read(l.trim()).keys ?? []);
      else add(path(it), this.family.read(text.join("\n").trim()).keys ?? []);
    }
    for (const { scope, keys } of this.added) add(scope, keys);
    const missing = now.filter((n) => {
      const key = n.keys?.[0];
      return isId(key) && n.scope.name !== "global" && !said.has(`${path(n)}|${key}`);
    });
    if (!missing.length) return;
    // A block that was there and cannot be found is not one to write again.
    if (missing.some((n) => n.open !== undefined && this.back.has(n) && this.inside(n)))
      unsure("a block");
    if (this.kind === "sequence") {
      if (!this.lanes(now)) missing.forEach((n) => this.insertLane(n, now));
      // A tree's names are its words, and each has a line.
    } else if (!this.family.ordered) {
      for (const n of missing) {
        this.home.delete(n);
        this.insert(n);
      }
    }
  }

  /** One more participant, after the one it stands to the right of. */
  private insertLane(n: Item, now: Item[]) {
    const lane = /^(participant|actor)\b/;
    if (!lane.test(textOf(n))) unsure("a lane is made on the way");
    const above = now
      .slice(0, now.indexOf(n))
      .findLast((it) => lane.test(textOf(it)) && this.home.has(it));
    const first = this.old.find((it) => it.type === "statement" && !it.keep);
    if (!above && !first) unsure("nowhere for a lane");
    const place: Anchor = above
      ? this.home.get(above)!
      : { item: first!, side: "before", indent: this.indent() };
    this.put(place, textOf(n), n.keys!);
    this.home.set(n, place);
  }

  /** Whether participants are declared at the top, all of them, by this edit. */
  private declaredHere = false;

  /**
   * Participants nobody declares are in the order they are first named. Once
   * one needs a line of its own they all do, or it would come first.
   */
  private lanes(now: Item[]): boolean {
    if (this.declaredHere) return true;
    const lane = /^(create\s+)?(participant|actor)\b/;
    if (this.old.some((it) => it.type === "statement" && lane.test(textOf(it)))) return false;
    if (now.some((it) => /^(create|box)\b/.test(textOf(it)))) return false;
    const first = this.old.findIndex(
      (it) => it.type === "statement" && !it.keep && !/^acc(Title|Descr)\b/.test(textOf(it)),
    );
    if (first < 0) return false;
    let at = first;
    while (at > 0 && this.old[at - 1].type === "comment") at--;
    this.declaredHere = true;
    for (const n of now) {
      if (!lane.test(textOf(n))) continue;
      this.put(
        { item: this.old[at], side: "before", indent: this.indent() },
        textOf(n),
        n.keys!,
      );
    }
    return true;
  }

  /** What the file has in another order than the writer: a new line can be on the wrong side. */
  private checkOrder(now: Item[]) {
    let last = -1;
    for (const n of now) {
      const home = this.home.get(n);
      if (!home?.item || /^(participant|actor|box|end)\b/.test(textOf(n))) continue;
      const b = this.back.get(n);
      const own = b && this.said(b).at(-1) === home.item;
      const at = own ? home.item.from : home.item.last + (home.side === "after" ? 0.5 : -0.5);
      if (at < last) unsure("another order");
      last = at;
    }
  }

  private checkLanes() {
    const order = (texts: string[]) => {
      const out: string[] = [];
      let box = "";
      for (const text of texts) {
        if (/^box\b/.test(text)) box = "in a box: ";
        else if (/^end\b/.test(text)) box = "";
        const [key] = this.family.read(text).keys ?? [];
        const names = isId(key)
          ? [key.slice(1)]
          : isLink(key)
            ? key.slice(1).split(":", 1)[0].split(">")
            : [];
        const note = /^note\s+(?:over|left of|right of)\s+([^:]+)/i.exec(text);
        if (note) names.push(...note[1].split(","));
        for (const name of names.map((it) => it.trim())) {
          if (!out.includes(name) && !out.includes(`in a box: ${name}`)) out.push(box + name);
        }
      }
      return out.join("\n");
    };
    const now = order(this.now.map(textOf));
    const texts = () =>
      this.write()
        .map((l) => l.trim())
        .filter((l) => l && !/^(%%|#)/.test(l));
    if (order(texts()) === now) return;
    if (this.declaredHere || !this.lanes(this.now) || order(texts()) !== now) unsure("lanes");
  }

  /** A tree is its indentation: read it back and see that it is the same. */
  private checkDepths(out: string[]) {
    const items = read(out, this.family).items.filter((it) => it.type === "statement");
    const level = (list_: Item[]) =>
      depths(list_.filter((it) => !/^(:|acc(Title|Descr)\b)/.test(textOf(it)))).join();
    if (this.kind === "timeline") return;
    if (level(items) !== level(this.now)) unsure("another tree");
  }

  /* ---------- the file ---------- */

  private write(): string[] {
    const out: string[] = [];
    const byLine = new Map<number, Item[]>();
    for (const it of this.old) byLine.set(it.from, [...(byLine.get(it.from) ?? []), it]);
    const push = (lines: string[] | undefined) => lines && out.push(...lines);
    push(this.top);
    let end = this.lines.length;
    // The end of the diagram is before Archyne's own lines, and the blank above them.
    while (end > 0) {
      const line = this.lines[end - 1].trim();
      if (line && !/^%%\s*(archyne|graph):/.test(line)) break;
      end--;
    }
    for (let i = 0; i < this.lines.length;) {
      if (i === end) push(this.bottom);
      const items = byLine.get(i);
      if (!items) {
        out.push(this.lines[i++]);
        continue;
      }
      const last = Math.max(...items.map((it) => it.last));
      const same = items.every((it) => !this.changed.has(it));
      const apart = items.some(
        (it, k) =>
          (k > 0 && this.before.has(it)) || (k < items.length - 1 && this.after.has(it)),
      );
      if (same && !apart) {
        push(this.before.get(items[0]));
        out.push(...this.lines.slice(i, last + 1));
        push(this.after.get(items.at(-1)!));
      } else {
        const indent = indentOf(this.lines[i]);
        for (const it of items) {
          push(this.before.get(it));
          const text = this.changed.get(it);
          if (text) out.push(...text);
          else if (text === undefined) {
            out.push(
              ...(items.length > 1 && it.type === "statement"
                ? reindent(it.text, indent)
                : it.text),
            );
          } else if (
            !out.at(-1)?.trim() &&
            !(this.lines[last + 1] ?? "").trim() &&
            out.length
          ) {
            // Nothing between two blank lines: one will do.
            out.pop();
          }
          push(this.after.get(it));
        }
      }
      i = last + 1;
    }
    if (end === this.lines.length) push(this.bottom);
    return out;
  }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const blockPath = (opener: Item): string =>
  path(opener) ? `${path(opener)}/${opener.open}` : `${opener.open}`;

/** The link in `a e1@-->|"x"| b`, without its ends. */
function linkText(edge: string): string {
  const { links } = readChain(edge);
  return edge.slice(...links[0]).trim();
}

/** Both `a@{ … }`, or both `connector a[…]`. */
const sameForm = (a: string, b: string) =>
  /^connector\b/.test(a) === /^connector\b/.test(b) &&
  /^[^\s[({]+@\{/.test(a) === /^[^\s[({]+@\{/.test(b);

/** How deep each line of a tree is, counted in lines above it and not in spaces. */
function depths(items: Item[]): number[] {
  const open: number[] = [];
  return items.map((it) => {
    const size = indentOf(it.text[0]).length;
    while (open.length && open.at(-1)! >= size) open.pop();
    open.push(size);
    return open.length;
  });
}
