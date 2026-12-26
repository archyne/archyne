import type { AnyNode, C4Extra, C4Node, C4Shape, FlowEdge, GroupNode } from "../types";
import { C4_SHAPES } from "../types";
import { unplaceholder } from "./shared";

/** typeC4Shape.text → element statement name. */
const STMT_BY_SHAPE: Record<C4Shape, string> = {
  person: "Person",
  external_person: "Person_Ext",
  system: "System",
  external_system: "System_Ext",
  system_db: "SystemDb",
  system_queue: "SystemQueue",
  container: "Container",
  external_container: "Container_Ext",
  container_db: "ContainerDb",
  container_queue: "ContainerQueue",
  component: "Component",
  external_component: "Component_Ext",
  component_db: "ComponentDb",
  component_queue: "ComponentQueue",
  external_system_db: "SystemDb_Ext",
  external_system_queue: "SystemQueue_Ext",
  external_container_db: "ContainerDb_Ext",
  external_container_queue: "ContainerQueue_Ext",
  external_component_db: "ComponentDb_Ext",
  external_component_queue: "ComponentQueue_Ext",
};

const BOUNDARY_STMT: Record<string, string> = {
  ENTERPRISE: "Enterprise_Boundary",
  SYSTEM: "System_Boundary",
  CONTAINER: "Container_Boundary",
};

/** A deployment node's own field for which of the three it is. */
const NODE_STMT: Record<string, string> = {
  node: "Deployment_Node",
  nodeL: "Node_L",
  nodeR: "Node_R",
};

const REL_STMT: Record<string, string> = {
  rel: "Rel",
  birel: "BiRel",
  rel_u: "Rel_U",
  rel_d: "Rel_D",
  rel_l: "Rel_L",
  rel_r: "Rel_R",
  rel_b: "Rel_Back",
};

function textOf(v: unknown): string {
  return unplaceholder(String((v as { text?: unknown } | null | undefined)?.text ?? ""));
}

function extraOf(v: Record<string, unknown>): C4Extra | null {
  const extra: C4Extra = {};
  for (const key of ["sprite", "tags", "link"] as const) {
    if (typeof v[key] === "string" && v[key]) extra[key] = unplaceholder(v[key]);
  }
  return Object.keys(extra).length ? extra : null;
}

/**
 * The arguments of a statement: ids bare, the rest quoted, the empty ones at
 * the end left out, and the named ones after. One left empty in the middle
 * stays, so that what follows it keeps its place.
 */
function args(ids: string[], texts: Array<string | undefined>, extra?: C4Extra): string {
  const quoted = (v: string) => `"${v.replace(/"/g, "'")}"`;
  let end = texts.length;
  while (end > 1 && !texts[end - 1]) end--;
  return [
    ...ids,
    ...texts.slice(0, end).map((v) => quoted(v ?? "")),
    ...Object.entries(extra ?? {}).map(([k, v]) => `$${k}=${quoted(v)}`),
  ].join(", ");
}

function normShape(v: string): C4Shape {
  return (C4_SHAPES as readonly string[]).includes(v) ? (v as C4Shape) : "system";
}

export function parseC4(db: Record<string, (...a: unknown[]) => unknown>): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  c4Flavor: string;
  title: string;
} {
  const shapes = (db.getC4ShapeArray?.() ?? []) as Array<Record<string, unknown>>;
  const boundaries = (db.getBoundaries?.() ?? []) as Array<Record<string, unknown>>;
  const rels = (db.getRels?.() ?? []) as Array<Record<string, unknown>>;
  const c4Flavor = String(db.getC4Type?.() ?? "C4Context");
  const title = String(db.getTitle?.() ?? "");

  const parentOf = (v: unknown): string | undefined => {
    const p = String(v ?? "");
    return p && p !== "global" ? p : undefined;
  };

  const nodes: AnyNode[] = [];
  const emitBoundary = (alias: string) => {
    if (alias === "global" || nodes.some((n) => n.id === alias)) return;
    const raw = boundaries.find((b) => String(b.alias) === alias);
    if (!raw) return;
    const parent = parentOf(raw.parentBoundary);
    if (parent) emitBoundary(parent);
    const extra = extraOf(raw);
    const nodeType = raw.nodeType ? String(raw.nodeType) : undefined;
    const type = textOf(raw.type);
    const c4 = {
      ...extra,
      ...(nodeType ? { nodeType } : {}),
      ...(nodeType && type && type !== "node" ? { techn: type } : {}),
      ...(nodeType && textOf(raw.descr) ? { descr: textOf(raw.descr) } : {}),
    };
    const g: GroupNode = {
      id: alias,
      type: "group",
      position: { x: 0, y: 0 },
      data: {
        label: textOf(raw.label),
        subgraphId: alias,
        boundaryType: type || "SYSTEM",
        ...(Object.keys(c4).length ? { c4 } : {}),
      },
      style: { width: 340, height: 240 },
      ...(parent ? { parentId: parent } : {}),
    };
    nodes.push(g);
  };
  for (const b of boundaries) emitBoundary(String(b.alias));

  for (const s of shapes) {
    const parent = parentOf(s.parentBoundary);
    const extra = extraOf(s);
    const techn = textOf(s.techn);
    const node: C4Node = {
      id: String(s.alias),
      type: "c4",
      position: { x: 0, y: 0 },
      data: {
        label: textOf(s.label),
        c4Shape: normShape(textOf(s.typeC4Shape)),
        descr: textOf(s.descr),
        ...(techn ? { techn } : {}),
        ...(extra ? { extra } : {}),
        direction: "TB",
      },
      ...(parent ? { parentId: parent } : {}),
    };
    nodes.push(node);
  }

  const edges: FlowEdge[] = rels.map((r, i) => ({
    id: `e${i}_${r.from}_${r.to}`,
    source: String(r.from),
    target: String(r.to),
    data: {
      label: textOf(r.label),
      c4: {
        relType: String(r.type ?? "rel"),
        techn: textOf(r.techn),
        ...(textOf(r.descr) ? { descr: textOf(r.descr) } : {}),
        ...(extraOf(r) ? { extra: extraOf(r)! } : {}),
      },
    },
  }));

  return { nodes, edges, c4Flavor, title };
}

/* ---------- serialize ---------- */

export function serializeC4(
  nodes: AnyNode[],
  edges: FlowEdge[],
  c4Flavor = "C4Context",
  title = "",
): string {
  const lines: string[] = [c4Flavor];
  if (title) lines.push(`  title ${title}`);

  const emitElement = (n: AnyNode, indent: string) => {
    if (n.type !== "c4") return;
    const stmt = STMT_BY_SHAPE[n.data.c4Shape];
    const { label, descr, techn, extra } = n.data;
    // A container and a component say what they are built with before what
    // they do; a person and a system only the latter.
    const built = /^(Container|Component)/.test(stmt);
    const texts = built ? [label, techn, descr] : [label, descr];
    lines.push(`${indent}${stmt}(${args([n.id], texts, extra)})`);
  };

  // A boundary with nothing in it is a syntax error, and the file would not
  // open again: it is written once something is.
  const filled = (id: string): boolean =>
    nodes.some((n) => n.parentId === id && (n.type !== "group" || filled(n.id)));
  const written = new Set(
    nodes.filter((n) => n.type !== "group" || filled(n.id)).map((n) => n.id),
  );

  const emitScope = (parent: string | undefined, indent: string) => {
    for (const n of nodes) {
      if (n.parentId !== parent || !written.has(n.id)) continue;
      if (n.type === "group") {
        const { boundaryType: type, c4, label } = n.data;
        const { nodeType, techn, descr, ...extra } = c4 ?? {};
        const node = nodeType && NODE_STMT[nodeType];
        // A type with a statement of its own is not said again; any other
        // is `Boundary`'s third argument.
        const stmt = node || BOUNDARY_STMT[type ?? "SYSTEM"] || "Boundary";
        const texts = node ? [label, techn, descr] : [label, stmt === "Boundary" ? type : ""];
        lines.push(`${indent}${stmt}(${args([n.id], texts, extra)}) {`);
        emitScope(n.id, indent + "  ");
        lines.push(`${indent}}`);
      } else {
        emitElement(n, indent);
      }
    }
  };
  emitScope(undefined, "  ");

  if (edges.length > 0) lines.push("");
  for (const e of edges) {
    if (!written.has(e.source) || !written.has(e.target)) continue;
    const c = e.data?.c4;
    const stmt = REL_STMT[c?.relType ?? "rel"] ?? "Rel";
    const texts = [e.data?.label ?? "", c?.techn, c?.descr];
    lines.push(`  ${stmt}(${args([e.source, e.target], texts, c?.extra)})`);
  }
  return lines.join("\n") + "\n";
}
