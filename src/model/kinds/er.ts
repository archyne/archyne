import type {
  AnyNode,
  ClassDefs,
  Direction,
  EntityAttr,
  EntityNode,
  ErCard,
  FlowEdge,
  GroupNode,
} from "../types";
import { ER_CARDS, isGroup } from "../types";
import {
  classDefLines,
  classDefsOf,
  classesAndStyles,
  classLines,
  entriesOf,
  quote,
  styleLines,
  unplaceholder,
} from "./shared";

/**
 * Cardinality marker adjacent to the LEFT entity in the syntax. Note:
 * mermaid stores the markers swapped relative to the syntax — in
 * `A ||--o{ B`, `||` (next to A) is parsed as cardB and `o{` as cardA.
 */
const LEFT_MARK: Record<ErCard, string> = {
  ONLY_ONE: "||",
  ZERO_OR_ONE: "|o",
  ZERO_OR_MORE: "}o",
  ONE_OR_MORE: "}|",
};
const RIGHT_MARK: Record<ErCard, string> = {
  ONLY_ONE: "||",
  ZERO_OR_ONE: "o|",
  ZERO_OR_MORE: "o{",
  ONE_OR_MORE: "|{",
};

function normalizeCard(v: unknown): ErCard {
  return (ER_CARDS as readonly string[]).includes(String(v)) ? (v as ErCard) : "ONLY_ONE";
}

/** Words that begin a statement, or say how many: a name only in quotes. */
const TAKEN = /^(?:acc\w+|class|classDef|end|erDiagram|many|one|style|subgraph|to)$/i;

/** A name as the syntax takes it back: in quotes when it is not one plain word. */
export function erName(id: string): string {
  return /^(?!\d)(?:[\u0080-\uFFFF]|\w|-)+$/.test(id) && !TAKEN.test(id)
    ? id
    : `"${id.replace(/"/g, "'")}"`;
}

export function parseEr(db: Record<string, (...a: unknown[]) => unknown>): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: ClassDefs;
} {
  const classDefs = classDefsOf(db.getClasses?.());
  // `subgraph Sales … end`: groups, inner ones listed before outer.
  const subgraphs = (db.getSubGraphs?.() ?? []) as Array<Record<string, unknown>>;
  const parentOf = new Map<string, string>();
  for (const sg of subgraphs) {
    for (const child of (sg.nodes ?? []) as unknown[]) {
      parentOf.set(String(child), String(sg.id));
    }
  }
  const groups: GroupNode[] = [];
  const addGroup = (id: string) => {
    const sg = subgraphs.find((x) => String(x.id) === id);
    if (!sg || groups.some((g) => g.id === id)) return;
    if (parentOf.has(id)) addGroup(parentOf.get(id)!);
    groups.push({
      id,
      type: "group",
      position: { x: 0, y: 0 },
      data: {
        label: unplaceholder(String(sg.title || id)),
        subgraphId: id,
        ...classesAndStyles(sg, classDefs),
      },
      style: { width: 340, height: 240 },
      ...(parentOf.has(id) ? { parentId: parentOf.get(id)! } : {}),
    });
  };
  for (const sg of subgraphs) addGroup(String(sg.id));

  // A subgraph named in a relationship above its own block is listed as an
  // entity as well; it is not one.
  const entities = entriesOf(db.getEntities?.()).filter(
    ([name]) => !groups.some((g) => g.id === name),
  );
  const rels = (db.getRelationships?.() ?? []) as Array<Record<string, unknown>>;

  const nameByInternalId = new Map<string, string>();
  const tables: AnyNode[] = entities.map(([name, v]) => {
    nameByInternalId.set(String(v.id ?? name), name);
    const attributes: EntityAttr[] = (
      (v.attributes ?? []) as Array<Record<string, unknown>>
    ).map((a) => ({
      type: String(a.type ?? ""),
      name: String(a.name ?? ""),
      keys: ((a.keys ?? []) as unknown[]).map(String),
      comment: unplaceholder(String(a.comment ?? "")),
    }));
    const alias = String(v.alias ?? "");
    const node: EntityNode = {
      id: name,
      type: "entity",
      position: { x: 0, y: 0 },
      data: {
        label: unplaceholder(alias || String(v.label ?? name)),
        attributes,
        direction: "TB",
        ...classesAndStyles(v, classDefs),
      },
      ...(parentOf.has(name) ? { parentId: parentOf.get(name)! } : {}),
    };
    return node;
  });

  const edges: FlowEdge[] = rels.map((r, i) => {
    const spec = (r.relSpec ?? {}) as Record<string, unknown>;
    const source = nameByInternalId.get(String(r.entityA)) ?? String(r.entityA);
    const target = nameByInternalId.get(String(r.entityB)) ?? String(r.entityB);
    return {
      id: `e${i}_${source}_${target}`,
      source,
      target,
      data: {
        label: unplaceholder(String(r.roleA ?? "")),
        er: {
          cardA: normalizeCard(spec.cardA),
          cardB: normalizeCard(spec.cardB),
          identifying: String(spec.relType) !== "NON_IDENTIFYING",
        },
      },
    };
  });

  return { nodes: [...groups, ...tables], edges, classDefs };
}

/* ---------- serialize ---------- */

export function serializeEr(
  direction: Direction,
  nodes: AnyNode[],
  edges: FlowEdge[],
  classDefs: ClassDefs = {},
): string {
  const lines: string[] = ["erDiagram"];
  if (direction !== "TB" && direction !== "TD") lines.push(`  direction ${direction}`);

  const emitEntity = (n: EntityNode, indent: string) => {
    const name = erName(n.id);
    const head = n.data.label !== n.id ? `${name}["${n.data.label}"]` : name;
    if (n.data.attributes.length === 0) {
      lines.push(`${indent}${head}`);
      return;
    }
    lines.push(`${indent}${head} {`);
    for (const a of n.data.attributes) {
      const keys = a.keys.length ? ` ${a.keys.join(", ")}` : "";
      const comment = a.comment ? ` "${a.comment}"` : "";
      lines.push(`${indent}  ${a.type} ${a.name}${keys}${comment}`);
    }
    lines.push(`${indent}}`);
  };
  const emitScope = (parent: string | undefined, indent: string) => {
    for (const n of nodes) {
      if (n.parentId !== parent) continue;
      if (n.type === "entity") emitEntity(n, indent);
      if (!isGroup(n)) continue;
      const title = n.data.label !== n.id && n.data.label ? ` [${quote(n.data.label)}]` : "";
      lines.push(`${indent}subgraph ${erName(n.id)}${title}`);
      emitScope(n.id, indent + "  ");
      lines.push(`${indent}end`);
    }
  };
  emitScope(undefined, "  ");

  const styled = nodes.filter(
    (n): n is EntityNode | GroupNode => n.type === "entity" || isGroup(n),
  );
  lines.push(...classDefLines(classDefs), ...classLines(styled), ...styleLines(styled));

  if (edges.length > 0) lines.push("");
  for (const e of edges) {
    const er = e.data?.er;
    if (!er) continue;
    const op = `${LEFT_MARK[er.cardB]}${er.identifying ? "--" : ".."}${RIGHT_MARK[er.cardA]}`;
    lines.push(`  ${erName(e.source)} ${op} ${erName(e.target)} : "${e.data?.label ?? ""}"`);
  }
  return lines.join("\n") + "\n";
}
