import type {
  AnyNode,
  ClassDefs,
  Direction,
  FlowEdge,
  GroupNode,
  StateNode,
  StateType,
} from "../types";
import { isGroup } from "../types";
import {
  classDefLines,
  classDefsOf,
  classesAndStyles,
  classLines,
  entriesOf,
  styleLines,
  unplaceholder,
} from "./shared";

interface DocState {
  stmt: "state";
  id: string;
  description?: string;
  start?: boolean;
  type?: string;
  doc?: DocStmt[];
}
interface DocRelation {
  stmt: "relation";
  state1: DocState;
  state2: DocState;
  description?: string;
}
type DocStmt = DocState | DocRelation | { stmt: string };

/** `class a, b hot` and `style a fill:#f9f`, as the document holds them. */
interface DocApplied {
  stmt: "applyClass" | "style";
  id: string;
  styleClass: string;
}

/**
 * The state db's getStates/getRelations only cover the root scope — states
 * and transitions inside composite states appear solely in the recursive
 * root document, so we walk that.
 */
export function parseState(db: Record<string, (...a: unknown[]) => unknown>): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: ClassDefs;
} {
  const root = db.getRootDocV2?.() as { doc?: DocStmt[] } | undefined;
  const classDefs = classDefsOf(db.getClasses?.());
  // The recursive document carries the states; what a `style` or a `class`
  // statement gave them lives beside it, in the map those write into.
  const styleOf = new Map<string, { classes?: string[]; styles?: string[] }>();
  const moreOf = new Map<string, string[]>();
  for (const [id, v] of entriesOf(db.getStates?.())) {
    styleOf.set(id, classesAndStyles(v, classDefs));
    const lines = ((v.descriptions ?? []) as unknown[]).map((d) => unplaceholder(String(d)));
    if (lines.length > 1) moreOf.set(id, lines.slice(1));
  }
  // That map has only the outermost states. The ones inside a composite are
  // named by the statements themselves.
  const collect = (doc: DocStmt[]) => {
    for (const stmt of doc) {
      if (stmt.stmt === "applyClass" || stmt.stmt === "style") {
        const { id: ids, styleClass } = stmt as DocApplied;
        for (const id of ids.split(",").map((s) => s.trim())) {
          const was = styleOf.get(id) ?? {};
          if (stmt.stmt === "applyClass") {
            const classes = [...new Set([...(was.classes ?? []), styleClass.trim()])];
            styleOf.set(id, { ...was, classes });
          } else if (!was.styles) {
            styleOf.set(id, { ...was, styles: styleClass.split(",").map((s) => s.trim()) });
          }
        }
      }
      for (const s of [stmt, (stmt as DocRelation).state1, (stmt as DocRelation).state2]) {
        const state = s as (DocState & { classes?: unknown[] }) | undefined;
        if (state?.stmt !== "state") continue;
        if (state.classes?.length) {
          const was = styleOf.get(state.id) ?? {};
          const classes = [
            ...new Set([...(was.classes ?? []), ...state.classes.map((c) => String(c))]),
          ];
          styleOf.set(state.id, { ...was, classes });
        }
        if (state.doc) collect(state.doc);
      }
    }
  };
  collect(root?.doc ?? []);
  const nodes: AnyNode[] = [];
  const edges: FlowEdge[] = [];
  const byId = new Map<string, AnyNode>();

  const stateTypeOf = (s: DocState): StateType => {
    if (s.start === true) return "start";
    if (s.start === false) return "end";
    if (s.type === "choice" || s.type === "fork" || s.type === "join") return s.type;
    return "normal";
  };

  const ensure = (s: DocState, parent: string | undefined, composite: boolean) => {
    const existing = byId.get(s.id);
    if (existing) {
      // A state can be referenced in a relation before its composite block
      // is declared — upgrade it to a group when the block shows up.
      if (composite && existing.type === "state") {
        const upgraded: GroupNode = {
          id: s.id,
          type: "group",
          position: { x: 0, y: 0 },
          data: {
            label:
              existing.data.label !== s.id
                ? existing.data.label
                : unplaceholder(s.description || s.id),
            subgraphId: s.id,
            ...styleOf.get(s.id),
          },
          style: { width: 320, height: 220 },
          ...(existing.parentId ? { parentId: existing.parentId } : {}),
        };
        byId.set(s.id, upgraded);
        nodes[nodes.indexOf(existing)] = upgraded;
        return;
      }
      if (parent && !existing.parentId) {
        existing.parentId = parent;
      }
      if (s.description && !isGroup(existing) && existing.data.label === s.id) {
        existing.data.label = unplaceholder(s.description);
      }
      return;
    }
    const node: AnyNode = composite
      ? ({
          id: s.id,
          type: "group",
          position: { x: 0, y: 0 },
          data: {
            label: s.type === "divider" ? "" : unplaceholder(s.description || s.id),
            subgraphId: s.id,
            ...(s.type === "divider" ? { region: true } : {}),
            ...styleOf.get(s.id),
          },
          style: { width: 320, height: 220 },
          ...(parent ? { parentId: parent } : {}),
        } as GroupNode)
      : ({
          id: s.id,
          type: "state",
          position: { x: 0, y: 0 },
          data: {
            label: unplaceholder(s.description || s.id),
            stateType: stateTypeOf(s),
            direction: "TB",
            ...styleOf.get(s.id),
            ...(moreOf.has(s.id) ? { more: moreOf.get(s.id)! } : {}),
          },
          ...(parent ? { parentId: parent } : {}),
        } as StateNode);
    byId.set(s.id, node);
    nodes.push(node);
  };

  const walk = (doc: DocStmt[], parent: string | undefined) => {
    nameRegions(doc, parent);
    for (const stmt of doc) {
      if (stmt.stmt === "state") {
        const s = stmt as DocState;
        ensure(s, parent, Boolean(s.doc?.length));
        if (s.doc?.length) walk(s.doc, s.id);
      } else if (stmt.stmt === "relation") {
        const r = stmt as DocRelation;
        ensure(r.state1, parent, false);
        ensure(r.state2, parent, false);
        edges.push({
          id: `e${edges.length}_${r.state1.id}_${r.state2.id}`,
          source: r.state1.id,
          target: r.state2.id,
          data: { label: unplaceholder(r.description ?? "") },
        });
      }
    }
  };
  walk(root?.doc ?? [], undefined);

  // Parents must precede children for React Flow.
  nodes.sort((a, b) => Number(isGroup(b)) - Number(isGroup(a)));
  return { nodes, edges, classDefs };
}

/**
 * The regions `--` divides a composite state into have no name in the file;
 * Mermaid makes one up, a different one each time it reads it. Named after
 * their place instead, a region keeps its position from one read to the next.
 */
function nameRegions(doc: DocStmt[], parent: string | undefined): void {
  let count = 0;
  for (const stmt of doc) {
    const s = stmt as DocState;
    if (s.stmt !== "state" || s.type !== "divider") continue;
    const was = s.id;
    s.id = `${parent ?? "root"}_region${++count}`;
    // Its start and its end are named after it.
    for (const inner of s.doc ?? []) {
      for (const end of [(inner as DocRelation).state1, (inner as DocRelation).state2]) {
        if (end?.id === `${was}_start`) end.id = `${s.id}_start`;
        if (end?.id === `${was}_end`) end.id = `${s.id}_end`;
      }
    }
  }
}

/* ---------- serialize ---------- */

export function serializeState(
  direction: Direction,
  nodes: AnyNode[],
  edges: FlowEdge[],
  classDefs: ClassDefs = {},
): string {
  const lines: string[] = ["stateDiagram-v2"];
  if (direction !== "TB" && direction !== "TD") lines.push(`  direction ${direction}`);

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const stateTypeOf = (id: string): StateType => {
    const n = byId.get(id);
    return n && n.type === "state" ? n.data.stateType : "normal";
  };
  const ref = (id: string) => {
    const t = stateTypeOf(id);
    return t === "start" || t === "end" ? "[*]" : id;
  };

  const declare = (n: AnyNode, indent: string) => {
    if (n.type !== "state") return;
    const t = n.data.stateType;
    if (t === "start" || t === "end") return;
    if (t === "choice" || t === "fork" || t === "join") {
      lines.push(`${indent}state ${n.id} <<${t}>>`);
      return;
    }
    lines.push(
      n.data.label !== n.id ? `${indent}${n.id} : ${n.data.label}` : `${indent}${n.id}`,
      ...(n.data.more ?? []).map((line) => `${indent}${n.id} : ${line}`),
    );
  };

  // An edge lives inside a composite when both endpoints share that parent.
  const scopeOf = (e: FlowEdge): string | undefined => {
    const a = byId.get(e.source);
    const b = byId.get(e.target);
    return a?.parentId && a.parentId === b?.parentId ? a.parentId : undefined;
  };

  const emitScope = (parent: string | undefined, indent: string) => {
    const inside = nodes.filter((n) => n.parentId === parent);
    const regions = inside.filter((n) => isGroup(n) && n.data.region);
    // Regions go last, one after another: whatever else is in the state is
    // written above the first, which takes it in.
    for (const n of [...inside.filter((n) => !regions.includes(n)), ...regions]) {
      if (regions.includes(n)) {
        if (n !== regions[0]) lines.push(`${indent}--`);
        emitScope(n.id, indent);
      } else if (isGroup(n)) {
        const name =
          n.data.label !== n.id && n.data.label
            ? `"${n.data.label.replace(/"/g, "'")}" as ${n.id}`
            : n.id;
        lines.push(`${indent}state ${name} {`);
        emitScope(n.id, indent + "  ");
        lines.push(`${indent}}`);
      } else {
        declare(n, indent);
      }
    }
    for (const e of edges) {
      if (scopeOf(e) !== parent) continue;
      const label = e.data?.label ? ` : ${e.data.label}` : "";
      lines.push(`${indent}${ref(e.source)} --> ${ref(e.target)}${label}`);
    }
  };
  emitScope(undefined, "  ");
  // After the states, and never indented into a composite: `style` is a
  // root-scope statement wherever the state it names happens to live.
  const states = nodes.filter(
    (n): n is StateNode | GroupNode => n.type === "state" || (isGroup(n) && !n.data.region),
  );
  lines.push(...classDefLines(classDefs), ...classLines(states), ...styleLines(states));
  return lines.join("\n") + "\n";
}
