import type {
  AnyNode,
  ClassDefs,
  ClassMarker,
  ClassNode,
  Direction,
  FlowEdge,
  GroupNode,
  NoteNode,
} from "../types";
import {
  classDefLines,
  classDefsOf,
  classesAndStyles,
  classLines,
  defaultStyles,
  entriesOf,
  styleLines,
  unplaceholder,
} from "./shared";

/** mermaid's numeric relation-type constants. */
const TYPE_BY_NUM: Record<number, ClassMarker> = {
  0: "aggregation",
  1: "extension",
  2: "composition",
  3: "dependency",
  4: "lollipop",
};

const LEFT_MARK: Record<ClassMarker, string> = {
  none: "",
  extension: "<|",
  composition: "*",
  aggregation: "o",
  dependency: "<",
  lollipop: "()",
};
const RIGHT_MARK: Record<ClassMarker, string> = {
  none: "",
  extension: "|>",
  composition: "*",
  aggregation: "o",
  dependency: ">",
  lollipop: "()",
};

function markerOf(v: unknown): ClassMarker {
  return typeof v === "number" ? (TYPE_BY_NUM[v] ?? "none") : "none";
}

/** A class's name as the syntax takes it: in backticks when it is not one word. */
export function className(id: string): string {
  return /^[\p{L}\p{N}_-]+$/u.test(id) ? id : `\`${id}\``;
}

/**
 * Mermaid's class grammar takes `font-size:20px` after a comma and not first,
 * for its hyphen: something without one goes before it, and where there is
 * nothing, a declaration that changes nothing.
 */
const NOTHING = "opacity:1";
const hyphened = (style: string) => /^[^:]*-/.test(style);
function styleable(styles: string[]): string[] {
  if (styles.length === 0 || !hyphened(styles[0])) return styles;
  const plain = styles.find((s) => !hyphened(s));
  return [plain ?? NOTHING, ...styles.filter((s) => s !== plain)];
}
/** …which is not the node's own, read back. */
const ownStyles = <T extends { styles?: string[] }>(data: T): T =>
  data.styles?.[0] === NOTHING && data.styles[1] && hyphened(data.styles[1])
    ? { ...data, styles: data.styles.slice(1) }
    : data;

export function parseClass(db: Record<string, (...a: unknown[]) => unknown>): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: ClassDefs;
} {
  // Not `getClasses`, which here is the diagram's own classes.
  const { styleClasses } = db as { styleClasses?: unknown };
  const classDefs = classDefsOf(styleClasses);
  const defaults = defaultStyles(styleClasses);
  const classes = entriesOf(db.getClasses?.());
  const rels = (db.getRelations?.() ?? []) as Array<Record<string, unknown>>;
  const namespaces = entriesOf(db.getNamespaces?.());
  const rawNotes = entriesOf(db.getNotes?.());

  // Namespaces become groups; member classes carry a parent field.
  const groups: AnyNode[] = namespaces.map(([name, ns]) => {
    // Mermaid labels `Shop.Orders` with its last part, unless told otherwise.
    const own = unplaceholder(String(ns.label ?? ""));
    const label = own && own !== name.split(".").at(-1) ? own : name;
    const g: GroupNode = {
      id: name,
      type: "group",
      position: { x: 0, y: 0 },
      data: { label, subgraphId: name },
      style: { width: 340, height: 240 },
    };
    return g;
  });

  const classNodes: AnyNode[] = classes.map(([name, v]) => {
    const members = ((v.members ?? []) as Array<Record<string, unknown>>).map((m) =>
      unplaceholder(`${m.visibility ?? ""}${m.id ?? ""}${m.classifier ?? ""}`),
    );
    const methods = ((v.methods ?? []) as Array<Record<string, unknown>>).map((m) => {
      const ret = String(m.returnType ?? "");
      return unplaceholder(
        `${m.visibility ?? ""}${m.id ?? ""}(${m.parameters ?? ""})${m.classifier ?? ""}${ret ? ` ${ret}` : ""}`,
      );
    });
    const generic = String(v.type ?? "");
    const parent = v.parent ? String(v.parent) : undefined;
    const node: ClassNode = {
      id: name,
      type: "class",
      position: { x: 0, y: 0 },
      ...(parent ? { parentId: parent } : {}),
      data: {
        label: unplaceholder(String(v.label ?? name)),
        members,
        methods,
        annotations: ((v.annotations ?? []) as unknown[]).map(String),
        ...ownStyles(classesAndStyles(v, classDefs, defaults)),
        ...(generic ? { generic } : {}),
        direction: "TB",
      },
    };
    return node;
  });

  // `bar ()-- A`: Mermaid keeps the interface apart from the classes, and
  // the line to it names an id nothing else has.
  const interfaces = ((db as { interfaces?: unknown }).interfaces ?? []) as Array<{
    id: string;
    label: string;
  }>;
  const lollipops: AnyNode[] = interfaces.map((it): ClassNode => ({
    id: it.id,
    type: "class",
    position: { x: 0, y: 0 },
    data: {
      label: unplaceholder(String(it.label)),
      lollipop: true,
      members: [],
      methods: [],
      annotations: [],
      direction: "TB",
    },
  }));

  const noteNodes: AnyNode[] = rawNotes.map(([nid, n], i) => {
    const node: NoteNode = {
      id: String(n.id ?? nid ?? `note${i}`),
      type: "note",
      position: { x: 0, y: 0 },
      ...(n.parent ? { parentId: String(n.parent) } : {}),
      data: {
        text: unplaceholder(String(n.text ?? "")),
        ...(n.class ? { target: String(n.class) } : {}),
        direction: "TB",
      },
    };
    return node;
  });

  const nodes: AnyNode[] = [...groups, ...classNodes, ...lollipops, ...noteNodes];

  const edges: FlowEdge[] = rels.map((r, i) => {
    const rel = (r.relation ?? {}) as Record<string, unknown>;
    const card = (v: unknown) =>
      typeof v === "string" && v !== "none" && v !== "" ? v : undefined;
    return {
      id: `e${i}_${r.id1}_${r.id2}`,
      source: String(r.id1),
      target: String(r.id2),
      data: {
        label: unplaceholder(String(r.title ?? "")),
        cls: {
          left: markerOf(rel.type1),
          right: markerOf(rel.type2),
          dotted: rel.lineType === 1,
          card1: card(r.relationTitle1),
          card2: card(r.relationTitle2),
        },
      },
    };
  });

  return { nodes, edges, classDefs };
}

/* ---------- serialize ---------- */

export function serializeClass(
  direction: Direction,
  nodes: AnyNode[],
  edges: FlowEdge[],
  classDefs: ClassDefs = {},
): string {
  const lines: string[] = ["classDiagram"];
  if (direction !== "TB" && direction !== "TD") lines.push(`  direction ${direction}`);

  const emitClass = (n: ClassNode, indent: string) => {
    const gen = n.data.generic ? `~${n.data.generic}~` : "";
    const name = `class ${className(n.id)}${gen}`;
    const head = n.data.label !== n.id ? `${name}["${n.data.label}"]` : name;
    const ann = n.data.annotations ?? [];
    if (ann.length === 0 && n.data.members.length === 0 && n.data.methods.length === 0) {
      lines.push(`${indent}${head}`);
      return;
    }
    lines.push(`${indent}${head} {`);
    for (const a of ann) lines.push(`${indent}  <<${a}>>`);
    for (const m of n.data.members) lines.push(`${indent}  ${m}`);
    for (const m of n.data.methods) lines.push(`${indent}  ${m}`);
    lines.push(`${indent}}`);
  };

  const emitNote = (n: NoteNode, indent: string) => {
    const text = n.data.text.replace(/"/g, "'").replace(/\n/g, " ");
    const target = n.data.target ? ` for ${className(n.data.target)}` : "";
    lines.push(`${indent}note${target} "${text}"`);
  };
  // An interface is named by its line, and is declared only once that is gone.
  const linked = new Set(edges.flatMap((e) => [e.source, e.target]));
  const named = (n: AnyNode) => n.type === "class" && n.data.lollipop && linked.has(n.id);

  // Namespaces first, with their member classes inside.
  for (const g of nodes) {
    if (g.type !== "group") continue;
    const inside = nodes.filter((n) => n.parentId === g.id && !named(n));
    // An empty one is a syntax error, and the file would not open again. Nor
    // is `Shop` written for `Shop.Orders`: Mermaid makes it itself.
    if (!inside.length) continue;
    const label = g.data.label !== g.id && g.data.label ? `["${g.data.label}"]` : "";
    lines.push(`  namespace ${g.id}${label} {`);
    for (const n of inside) if (n.type === "class") emitClass(n, "    ");
    for (const n of inside) if (n.type === "note") emitNote(n, "    ");
    lines.push("  }");
  }
  for (const n of nodes) {
    if (n.type === "class" && !n.parentId && !named(n)) emitClass(n, "  ");
  }
  for (const n of nodes) if (n.type === "note" && !n.parentId) emitNote(n, "  ");

  // In the order they were just written, which is the order they come back in.
  const all = nodes.filter((n): n is ClassNode => n.type === "class");
  const classes = [...all.filter((n) => n.parentId), ...all.filter((n) => !n.parentId)];
  // The definitions below the assignments: Mermaid gives a class's colours to
  // the classes that have it by then.
  lines.push(
    ...classLines(classes, (ids, name) => `  cssClass "${ids.join(",")}" ${name}`),
    ...classDefLines(
      Object.fromEntries(Object.entries(classDefs).map(([k, v]) => [k, styleable(v)])),
    ),
    ...styleLines(
      classes.map(({ id, data }) => ({ id, data: { styles: styleable(data.styles ?? []) } })),
    ),
  );

  if (edges.length > 0) lines.push("");
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ref = (id: string) => {
    const n = byId.get(id);
    return className(n?.type === "class" && n.data.lollipop ? n.data.label : id);
  };
  for (const e of edges) {
    const c = e.data?.cls;
    if (!c) continue;
    const line = c.dotted ? ".." : "--";
    const op = `${LEFT_MARK[c.left]}${line}${RIGHT_MARK[c.right]}`;
    const card1 = c.card1 ? `"${c.card1}" ` : "";
    const card2 = c.card2 ? `"${c.card2}" ` : "";
    const label = e.data?.label ? ` : ${e.data.label}` : "";
    lines.push(`  ${ref(e.source)} ${card1}${op} ${card2}${ref(e.target)}${label}`);
  }
  return lines.join("\n") + "\n";
}
