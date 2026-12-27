import { flowLike, type AnyNode, type DiagramKind, type NodeLink } from "./types";
import { isSafeHref } from "../render/nodeLink";
import { FAMILIES, read, split, unquote, type Item } from "./statements";

/**
 * The address a node opens — Mermaid's `click a href "https://…" "tip" _blank`.
 *
 * It is read from the file's own text and not from Mermaid's answer: Mermaid
 * hands back an address it has rewritten (`https://x.com` with a slash after
 * it, `about:blank` for one it will not open), and writing that into the file
 * would change what the person wrote. For the same reason only the line of a
 * node whose link was edited is ever touched.
 *
 * A `click` can also name a function (`click a call open()`). There is no
 * function to call in a drawing, so those lines are kept as they are.
 */

const TARGET = String.raw`(_self|_blank|_parent|_top)`;
const QUOTED = String.raw`"([^"]*)"`;
const REST = String.raw`${QUOTED}(?:\s+${QUOTED})?(?:\s+${TARGET})?\s*;?\s*$`;
/** `click a "u"`, `click a href "u"`; in a class diagram, `link a "u"` too. */
const CLICK = new RegExp(String.raw`^click\s+(\x60[^\x60]*\x60|\S+)\s+(href\s+)?${REST}`, "i");
const LINK = new RegExp(String.raw`^(link)\s+(\x60[^\x60]*\x60|\S+)\s+${REST}`);

/** Whether a file has any: what decides if this module is needed at all. */
export const HAS_CLICK = /\b(click|link)\s/i;

type Form = "click" | "href" | "link";

interface Click {
  item: Item;
  /** The nodes it names, without their quotes. */
  ids: string[];
  form: Form;
  link: NodeLink;
}

/** The families whose nodes can open something, as Mermaid draws them. */
export const takesLinks = (kind: DiagramKind): boolean =>
  flowLike(kind) || kind === "class" || kind === "state";

/** Whether a node can: a subgraph's `click` is read by Mermaid and does nothing. */
export const canLink = (node: AnyNode): boolean =>
  node.type === "shape" ||
  (node.type === "state" && node.data.stateType === "normal") ||
  (node.type === "class" && !node.data.lollipop);

function clickOf(item: Item, kind: DiagramKind): Click | null {
  if (item.type !== "statement" || !item.keep) return null;
  const text = item.text.join("\n").trim();
  let m = CLICK.exec(text);
  let form: Form = m?.[2] ? "href" : "click";
  if (!m && kind === "class" && (m = LINK.exec(text))) {
    form = "link";
    m = [m[0], m[2], "", ...m.slice(3)] as unknown as RegExpExecArray;
  }
  if (!m) return null;
  const [, names, , href, tip, target] = m;
  return {
    item,
    ids: (flowLike(kind) ? names.split(",") : [names])
      // `List~T~`: the class is `List`.
      .map((id) => unquote(id).replace(/~.*~$/, kind === "class" ? "" : "$&"))
      .filter(Boolean),
    form,
    link: tidy(
      { href, tip: tip?.replace(/#quot;/g, '"'), target: target as NodeLink["target"] },
      kind,
    )!,
  };
}

/** A link as the file can say it, or nothing for one with no address. */
function tidy(link: NodeLink | undefined, kind: DiagramKind): NodeLink | undefined {
  const href = link?.href
    .trim()
    .replace(/"/g, "%22")
    .replace(/\s/g, "%20")
    // `#name;` is how Mermaid spells a character, in an address as well.
    .replace(/#(\w+);/g, "#$1%3B");
  if (!link || !href) return undefined;
  const tip = link.tip?.replace(/\s*\n\s*/g, " ").trim();
  return {
    href,
    ...(tip ? { tip } : {}),
    // A state's `click` has no place for a target.
    ...(link.target && kind !== "state" ? { target: link.target } : {}),
  };
}

const same = (a: NodeLink | undefined, b: NodeLink | undefined) =>
  a?.href === b?.href && a?.tip === b?.tip && a?.target === b?.target;

function statement(id: string, link: NodeLink, was: Form, kind: DiagramKind): string {
  const { href, tip, target } = link;
  const name = kind === "class" && !/^[\w-]+$/.test(id) ? `\`${id}\`` : id;
  // Mermaid reads `link \`a b\`` and forgets it; a state takes its tip in one
  // of the two spellings only.
  let form = was === "link" && name !== id ? "href" : was;
  if (kind === "state") form = tip ? "click" : "href";
  return [
    form === "link" ? "link" : "click",
    name,
    ...(form === "href" ? ["href"] : []),
    `"${href}"`,
    ...(tip ? [`"${tip.replace(/"/g, "#quot;")}"`] : []),
    ...(target ? [target] : []),
  ].join(" ");
}

interface File {
  head: string;
  lines: string[];
  items: Item[];
  clicks: Click[];
}

function open(code: string, kind: DiagramKind): File | null {
  const family = FAMILIES[kind];
  const parts = family && takesLinks(kind) ? split(code, family) : null;
  if (!family || !parts) return null;
  let { head } = parts;
  // `graph TD; a --> b`: `split` gives the rest of that line as a line too.
  const body = code.replace(/\r\n?/g, "\n").slice(head.length + 1);
  if (parts.lines.join("\n") === body) head += "\n";
  else head = head.slice(0, head.length - parts.lines[0].length);
  const { items } = read(parts.lines, family);
  const clicks = items.flatMap((item) => clickOf(item, kind) ?? []);
  return { head, lines: parts.lines, items, clicks };
}

/** What each node opens, by its id: the last `click` on it, as Mermaid takes them. */
export function readClicks(code: string, kind: DiagramKind): Map<string, NodeLink> {
  const out = new Map<string, NodeLink>();
  for (const { ids, link } of open(code, kind)?.clicks ?? []) {
    for (const id of ids) out.set(id, link);
  }
  return out;
}

/** The nodes, each with the link the file gives it. */
export function withClicks(code: string, kind: DiagramKind, nodes: AnyNode[]): AnyNode[] {
  const links = readClicks(code, kind);
  if (links.size === 0) return nodes;
  return nodes.map((n) => {
    const link = canLink(n) ? links.get(n.id) : undefined;
    return link ? ({ ...n, data: { ...n.data, link } } as AnyNode) : n;
  });
}

/**
 * The file, saying of each node the link it has now.
 *
 * A link that changed is written in the line that had it, in the spelling
 * that line used; a new one goes after the others. The rest of the file is
 * returned as it was, to the character.
 */
export function writeClicks(code: string, kind: DiagramKind, nodes: AnyNode[]): string {
  if (!takesLinks(kind)) return code;
  if (!HAS_CLICK.test(code) && !nodes.some((n) => n.data.link)) return code;
  const file = open(code, kind);
  if (!file) return code;
  const { head, lines, items, clicks } = file;

  const had = new Map<string, NodeLink>();
  for (const { ids, link } of clicks) for (const id of ids) had.set(id, link);
  const want = new Map<string, NodeLink | undefined>();
  for (const n of nodes) {
    if (!canLink(n)) continue;
    const link = tidy(n.data.link as NodeLink | undefined, kind);
    if (!same(link, had.get(n.id))) want.set(n.id, link);
  }
  if (want.size === 0) return code;

  // What each `click` becomes: no line, itself, or one for each of its nodes.
  const instead = new Map<Item, string[]>();
  const written = new Set<string>();
  for (const { item, ids, form } of [...clicks].reverse()) {
    const changed = ids.filter((id) => want.has(id));
    if (!changed.length) continue;
    const rest = ids.filter((id) => !want.has(id));
    const now = changed.flatMap((id) => {
      const link = want.get(id);
      // An earlier `click` on the same node, which this one overrode.
      if (!link || written.has(id)) return [];
      written.add(id);
      return [statement(id, link, form, kind)];
    });
    if (rest.length) {
      const text = item.text.join("\n").trim().replace(/;$/, "");
      // The other nodes of `click a,b "…"` keep the line, as it is written.
      now.unshift(text.replace(/^(\S+\s+)\S+/, (_m, verb: string) => verb + rest.join(",")));
    }
    instead.set(item, now);
  }

  // Each line, and what is written in its place.
  const out: string[][] = lines.map((line) => [line]);
  const byLine = new Map<number, Item[]>();
  for (const item of items) {
    if (item.type !== "statement") continue;
    byLine.set(item.from, [...(byLine.get(item.from) ?? []), item]);
  }
  for (const [from, here] of byLine) {
    if (!here.some((item) => instead.has(item))) continue;
    const indent = /^\s*/.exec(lines[from])![0];
    // `a --> b; click a "…"`: the statements beside it keep their line.
    const now = here.flatMap((item) => instead.get(item) ?? [item.text.join("\n").trim()]);
    const apart = here.length === 1 ? now : now.length ? [now.join("; ")] : [];
    for (let i = from; i <= here[0].last; i++) out[i] = [];
    out[from] = apart.map((text) => indent + text);
  }

  const fresh = [...want].filter(([id, link]) => link && !written.has(id));
  if (fresh.length) {
    const top = items.filter((i) => i.type === "statement" && !i.scope.parent);
    const beside = clicks.filter((c) => !c.item.scope.parent).at(-1);
    const after =
      beside?.item ?? top.reduce<Item | null>((x, y) => (x && x.to > y.to ? x : y), null);
    const indent = after ? /^\s*/.exec(lines[after.from])![0] : "  ";
    const more = fresh.map(
      ([id, link]) => indent + statement(id, link!, beside?.form ?? "href", kind),
    );
    if (after) out[after.to].push(...more);
    else out.unshift(more);
  }
  return head + out.flat().join("\n");
}

/** A link of another tool's shape, for an imported node: what can be opened, or nothing. */
export function importedLink(
  href: unknown,
  tip?: string,
  target?: string,
): { link?: NodeLink } {
  if (typeof href !== "string" || !isSafeHref(href)) return {};
  const where = /^_(self|blank|parent|top)$/.test(target ?? "")
    ? (target as NodeLink["target"])
    : undefined;
  const link = tidy({ href, tip, target: where }, "flowchart");
  return link ? { link } : {};
}
