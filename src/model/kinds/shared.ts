import type { ClassDefs, Direction } from "../types";

export function quote(label: string): string {
  return `"${label.replace(/"/g, "#quot;")}"`;
}

/**
 * A label as it was written, from the text Mermaid's parser hands back.
 *
 * Mermaid hides an entity in a label behind a placeholder while it parses —
 * `#quot;` becomes `ﬂ°quot¶ß`, `#34;` becomes `ﬂ°°34¶ß` — and turns it back
 * only when it renders. The parser's text is the placeholder, so a quoted
 * word in a node read `ﬂ°quot¶ßLogin failedﬂ°quot¶ß` on the canvas. Put
 * back, it is the `#quot;` that `quote` writes and the canvas draws as `"`.
 */
export function unplaceholder(text: string): string {
  return text.replace(/ﬂ°°(\d+)¶ß/g, "#$1;").replace(/ﬂ°(\w+)¶ß/g, "#$1;");
}

export function normalizeDirection(dir: unknown): Direction {
  const d = typeof dir === "string" ? dir.toUpperCase() : "TB";
  return d === "TB" || d === "TD" || d === "LR" || d === "RL" || d === "BT"
    ? (d as Direction)
    : "TB";
}

export function entriesOf(collection: unknown): Array<[string, Record<string, unknown>]> {
  if (collection instanceof Map) {
    return [...collection.entries()] as Array<[string, Record<string, unknown>]>;
  }
  if (collection && typeof collection === "object") {
    return Object.entries(collection as Record<string, Record<string, unknown>>);
  }
  return [];
}

/**
 * The inline styles a node carries, as a list, or nothing.
 *
 * Mermaid spells the field differently per family — `styles` in a state and
 * a class, `cssStyles` in an entity — and it is the same `style <id> …`
 * statement in every one of them, so it is read here rather than three times.
 */
export function stylesOf(v: Record<string, unknown>): { styles?: string[] } {
  const raw = (v.styles ?? v.cssStyles) as unknown;
  const list = Array.isArray(raw) ? raw.map(String).filter(Boolean) : [];
  return list.length ? { styles: list } : {};
}

/**
 * The `classDef`s a file has, without `default`: that one is on every node
 * of its own accord, and its line is kept as text (see keepSource.ts).
 */
export function classDefsOf(raw: unknown): ClassDefs {
  const defs: ClassDefs = {};
  for (const [name, def] of entriesOf(raw)) {
    if (name !== "default") defs[name] = ((def.styles ?? []) as unknown[]).map(String);
  }
  return defs;
}

/** What `classDef default` declares, which some families copy onto every node. */
export function defaultStyles(raw: unknown): string[] {
  const def = entriesOf(raw).find(([name]) => name === "default")?.[1];
  return ((def?.styles ?? []) as unknown[]).map(String);
}

/**
 * The classes and the inline styles of a node, told apart.
 *
 * An entity and a class come with their classes as one string (`default hot`)
 * and, in some families, with the declarations of those classes already mixed
 * into the node's own — which, written back as a `style` line, would outlive
 * the class they came from.
 */
export function classesAndStyles(
  v: Record<string, unknown>,
  classDefs: ClassDefs,
  defaults: string[] = [],
): { classes?: string[]; styles?: string[] } {
  const raw = v.classes ?? v.cssClasses;
  const names = (Array.isArray(raw) ? raw.map(String) : String(raw ?? "").split(/\s+/)).filter(
    (c) => c && c !== "default" && (c !== "clickable" || c in classDefs),
  );
  // One declaration to an entry: the families disagree on whether
  // `fill:#f96,color:red` is one or two.
  const apart = (all: string[]) => all.flatMap((s) => s.split(",")).map((s) => s.trim());
  const left = apart(stylesOf(v).styles ?? []);
  for (const decl of apart([...names.flatMap((c) => classDefs[c] ?? []), ...defaults])) {
    const at = left.indexOf(decl);
    if (at >= 0) left.splice(at, 1);
  }
  const classes = [...new Set(names)];
  return {
    ...(classes.length ? { classes } : {}),
    ...(left.length ? { styles: left } : {}),
  };
}

/** `classDef hot fill:#f96` — one line per class that says anything. */
export function classDefLines(classDefs: ClassDefs): string[] {
  return Object.entries(classDefs)
    .filter(([, styles]) => styles.length > 0)
    .map(([name, styles]) => `  classDef ${name} ${styles.join(",")}`);
}

/** `class a,b hot` — one line per class, naming everything that has it. */
export function classLines(
  nodes: Array<{ id: string; data: { classes?: string[] } }>,
  write = (ids: string[], name: string) => `  class ${ids.join(",")} ${name}`,
): string[] {
  const byClass = new Map<string, string[]>();
  for (const n of nodes) {
    for (const c of n.data.classes ?? []) byClass.set(c, [...(byClass.get(c) ?? []), n.id]);
  }
  return [...byClass].map(([name, ids]) => write(ids, name));
}

/** `style a fill:#f9f,stroke:#333` — one line per node that has any. */
export function styleLines(
  nodes: Array<{ id: string; data: { styles?: string[] } }>,
  indent = "  ",
): string[] {
  return nodes
    .filter((n) => (n.data.styles?.length ?? 0) > 0)
    .map((n) => `${indent}style ${n.id} ${n.data.styles!.join(",")}`);
}
