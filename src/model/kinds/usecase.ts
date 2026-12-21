/**
 * Use case diagrams: Mermaid's `usecase-beta`, as actors, use cases, system
 * boundaries, notes and the relationships between them.
 *
 * Loaded on its own chunk the first time one is opened. Unlike the families
 * laid out from their order, its places are free: laid out by ELK the first
 * time, dragged after that, and kept in the positions comment as a
 * flowchart's are.
 *
 * Mermaid's parser hands back, besides the model, the source each statement
 * came from (`db.getAST()`): where every actor, use case and label is
 * written. So the canvas does not write a use case diagram from its nodes —
 * the grammar has metadata, stereotypes, JSON tables and more that a node
 * does not hold — it edits the file where the thing it changed is written:
 * a label in place, a relationship's line rewritten, a deleted node's lines
 * gone, a new one added at the end (or in its boundary). Every node and link
 * carries what it needs of that map (`UcDoc`).
 *
 * The AST's places are in Mermaid's cleaned text: comments, front matter and
 * directives taken out. They are put back in the file's own by matching the
 * cleaned text's lines to the file's, in order; a file that cannot be matched
 * that way is drawn and not edited, rather than edited in the wrong place.
 */
import { measureNode } from "../../measureNode";
import type {
  AnyNode,
  Direction,
  FlowEdge,
  GroupNode,
  NoteNode,
  UcActorNode,
  UcCaseNode,
} from "../types";

type Span = [number, number];

/** What the canvas needs to know of one node's text. */
interface NodeText {
  kind: "actor" | "usecase" | "boundary" | "note";
  label: string;
  /** Where it is defined — the occurrence that gives its label and shape. */
  id?: Span;
  labelAt?: Span;
  /** The whole occurrence, `Browse(Browse the catalogue)`. */
  occ?: Span;
  /** It carries metadata or a stereotype, which a rewrite would drop. */
  extras?: boolean;
  shape?: "ellipse" | "rect";
  /** A boundary's `end`, for adding to it. */
  end?: Span;
  /** A note's target. */
  target?: string;
}

interface EdgeText {
  /** The statement it is written in. */
  stmt: Span;
  occ: Span;
  labelAt?: Span;
  source: string;
  target: string;
  sourceOcc: Span;
  targetOcc: Span;
  label: string;
  rel: "association" | "include" | "extend" | "generalization";
  arrowType: number;
}

interface Statement {
  span: Span;
  kind: string;
  /** The ids its node occurrences name, in order, with their spans. */
  nodes: Array<{ id: string; occ: Span; defines: boolean }>;
}

/** The file a use case diagram on the canvas was read from, and where things are in it. */
export interface UcDoc {
  code: string;
  /** Whether the places could be put back in the file; if not, nothing is edited. */
  ok: boolean;
  nodes: Record<string, NodeText>;
  edges: Record<string, EdgeText>;
  statements: Statement[];
  direction?: { span: Span; value: string };
  header: Span;
}

export const UC = {
  actorW: 64,
  figureH: 52,
  caseH: 56,
  rectH: 48,
  minCaseW: 120,
  pad: 20,
} as const;

/* ---------- the file, read ---------- */

/**
 * A map from places in Mermaid's cleaned text to places in the file: the
 * cleaned text's lines matched to the file's in order (a comment or front
 * matter line is skipped; Mermaid's `="` to `='` rewrite and line endings
 * are allowed for). Null when a line cannot be matched.
 */
function placesIn(code: string, cleaned: string): ((at: number) => number) | null {
  const fileLines = code.split("\n");
  const fileStart: number[] = [];
  let k = 0;
  for (const l of fileLines) {
    fileStart.push(k);
    k += l.length + 1;
  }
  const norm = (l: string) => l.replace(/\r$/, "").replace(/="([^"]*)"/g, "='$1'");
  const cleanLines = cleaned.split("\n");
  const cleanStart: number[] = [];
  const toFile: number[] = [];
  k = 0;
  let j = 0;
  for (const line of cleanLines) {
    cleanStart.push(k);
    k += line.length + 1;
    while (j < fileLines.length && norm(fileLines[j]) !== line) j++;
    if (j >= fileLines.length) {
      if (line.trim() === "") {
        toFile.push(code.length);
        continue;
      }
      return null;
    }
    toFile.push(j++);
  }
  return (at: number) => {
    let line = 0;
    while (line + 1 < cleanStart.length && cleanStart[line + 1] <= at) line++;
    const f = toFile[line];
    return f >= fileStart.length ? code.length : fileStart[f] + (at - cleanStart[line]);
  };
}

type AstNodeOcc = {
  id: string;
  span: Span;
  idSpan: Span;
  labelSpan?: Span;
  defines?: boolean;
  metadata?: unknown[];
  stereotypeSpan?: Span;
};
type AstEdgeOcc = { id: string; span: Span; labelSpan?: Span };
type AstStatement = {
  kind: string;
  span: Span;
  nodes?: AstNodeOcc[];
  edges?: AstEdgeOcc[];
  group?: string;
  idSpan?: Span;
  titleSpan?: Span;
  endSpan?: Span;
  children?: AstStatement[];
};
type Ast = { source: string; header: { span: Span }; statements: AstStatement[] };

type UsecaseDb = {
  getAST(): Ast | undefined;
  getActors(): ReadonlyMap<
    string,
    {
      id: string;
      label: string;
      type: string;
      business: boolean;
      stereotype?: string;
      parentId?: string;
      styles: string[];
      classes: string[];
    }
  >;
  getUseCases(): ReadonlyMap<
    string,
    {
      id: string;
      label: string;
      shape: "ellipse" | "rect";
      business: boolean;
      stereotype?: string;
      parentId?: string;
      styles: string[];
      classes: string[];
    }
  >;
  getSystemBoundaries(): ReadonlyMap<
    string,
    { id: string; label: string; type: string; members: string[]; styles: string[] }
  >;
  getRelationships(): ReadonlyArray<{
    id: string;
    source: string;
    target: string;
    type: EdgeText["rel"];
    arrowType: number;
    label?: string;
  }>;
  getNotes(): ReadonlyMap<string, { id: string; target: string; label: string }>;
  getClassDefs(): ReadonlyMap<string, { id: string; styles: string[] }>;
  getDirection(): string;
};

/** Where things are written, read from Mermaid's AST and put back in the file's places. */
function readDoc(db: UsecaseDb, code: string): UcDoc {
  const ast = db.getAST();
  const map = ast ? placesIn(code, ast.source) : null;
  const doc: UcDoc = {
    code,
    ok: Boolean(map),
    nodes: {},
    edges: {},
    statements: [],
    header: [0, 0],
  };
  if (!ast || !map) return doc;
  const at = (s: Span): Span => [map(s[0]), map(s[1])];
  doc.header = at(ast.header.span);
  const text = (s: Span) => code.slice(s[0], s[1]);
  const relationships = [...db.getRelationships()];
  let edgeAt = 0;

  const visit = (st: AstStatement) => {
    const span = at(st.span);
    doc.statements.push({
      span,
      kind: st.kind,
      nodes: (st.nodes ?? []).map((n) => ({
        id: n.id,
        occ: at(n.span),
        defines: Boolean(n.defines),
      })),
    });
    if (st.kind === "direction") {
      doc.direction = { span, value: db.getDirection() };
    }
    if (st.kind === "group" && st.group) {
      doc.nodes[st.group] = {
        kind: "boundary",
        label: st.titleSpan ? text(at(st.titleSpan)) : st.group,
        ...(st.idSpan ? { id: at(st.idSpan) } : {}),
        ...(st.titleSpan ? { labelAt: at(st.titleSpan) } : {}),
        ...(st.endSpan ? { end: at(st.endSpan) } : {}),
      };
    }
    for (const n of st.nodes ?? []) {
      // The defining occurrence wins; failing one, the first.
      const known = doc.nodes[n.id];
      if (known?.occ && !n.defines) continue;
      if (st.kind === "note" || st.kind === "style" || st.kind === "classAssign") continue;
      const idSpan = at(n.idSpan);
      const labelAt = n.labelSpan ? at(n.labelSpan) : undefined;
      const explicit = labelAt && (labelAt[0] !== idSpan[0] || labelAt[1] !== idSpan[1]);
      doc.nodes[n.id] = {
        kind: known?.kind ?? "usecase",
        label: known?.label ?? n.id,
        id: idSpan,
        ...(explicit ? { labelAt } : {}),
        occ: at(n.span),
        extras: Boolean(n.metadata?.length || n.stereotypeSpan),
      };
    }
    for (const e of st.edges ?? []) {
      const r = relationships[edgeAt++];
      const [src, tgt] = st.nodes ?? [];
      if (!r || !src || !tgt) continue;
      doc.edges[r.id] = {
        stmt: span,
        occ: at(e.span),
        ...(e.labelSpan ? { labelAt: at(e.labelSpan) } : {}),
        source: r.source,
        target: r.target,
        sourceOcc: at(src.span),
        targetOcc: at(tgt.span),
        label: r.label ?? "",
        rel: r.type,
        arrowType: r.arrowType,
      };
    }
    for (const c of st.children ?? []) visit(c);
  };
  for (const st of ast.statements) visit(st);

  for (const a of db.getActors().values()) {
    doc.nodes[a.id] = { ...doc.nodes[a.id], kind: "actor", label: a.label };
  }
  for (const u of db.getUseCases().values()) {
    doc.nodes[u.id] = { ...doc.nodes[u.id], kind: "usecase", label: u.label, shape: u.shape };
  }
  // Notes, in the order written, to the note statements in that order.
  const noteStatements = doc.statements.filter((s) => s.kind === "note");
  [...db.getNotes().values()].forEach((n, i) => {
    const st = noteStatements[i];
    doc.nodes[n.id] = {
      kind: "note",
      label: n.label,
      target: n.target,
      ...(st ? { occ: st.span } : {}),
    };
  });
  return doc;
}

/** Nodes and links, read from Mermaid's model of the file. */
export function parseUsecase(
  db: UsecaseDb,
  code: string,
): { nodes: AnyNode[]; edges: FlowEdge[]; classDefs: Record<string, string[]> } {
  const doc = readDoc(db, code);
  const direction = "TB" as Direction;
  const nodes: AnyNode[] = [];
  const parentOf = new Map<string, string>();
  for (const b of db.getSystemBoundaries().values()) {
    for (const m of b.members) parentOf.set(m, b.id);
    nodes.push({
      id: b.id,
      type: "group",
      position: { x: 0, y: 0 },
      data: {
        label: b.label,
        subgraphId: b.id,
        ...(b.styles.length ? { styles: b.styles } : {}),
        uc: b.id,
        doc,
      },
    } satisfies GroupNode);
  }
  const parent = (id: string, own?: string) => {
    const p = own ?? parentOf.get(id);
    return p ? { parentId: p } : {};
  };
  for (const a of db.getActors().values()) {
    nodes.push({
      id: a.id,
      type: "ucactor",
      position: { x: 0, y: 0 },
      ...parent(a.id, a.parentId),
      data: {
        label: a.label,
        actorType: (["normal", "hollow", "awesome", "icon"].includes(a.type)
          ? a.type
          : "normal") as UcActorNode["data"]["actorType"],
        ...(a.business ? { business: true } : {}),
        ...(a.stereotype ? { stereotype: a.stereotype } : {}),
        ...(a.styles.length ? { styles: a.styles } : {}),
        ...(a.classes.length ? { classes: a.classes } : {}),
        direction,
        uc: a.id,
        doc,
      },
    } satisfies UcActorNode);
  }
  for (const u of db.getUseCases().values()) {
    nodes.push({
      id: u.id,
      type: "uccase",
      position: { x: 0, y: 0 },
      ...parent(u.id, u.parentId),
      data: {
        label: u.label,
        shape: u.shape,
        ...(u.business ? { business: true } : {}),
        ...(u.stereotype ? { stereotype: u.stereotype } : {}),
        ...(u.styles.length ? { styles: u.styles } : {}),
        ...(u.classes.length ? { classes: u.classes } : {}),
        direction,
        uc: u.id,
        doc,
      },
    } satisfies UcCaseNode);
  }
  const edges: FlowEdge[] = [];
  for (const n of db.getNotes().values()) {
    nodes.push({
      id: n.id,
      type: "note",
      position: { x: 0, y: 0 },
      data: { text: n.label, target: n.target, direction, uc: n.id, doc },
    } satisfies NoteNode);
    edges.push({
      id: `${n.id}-edge`,
      source: n.id,
      target: n.target,
      selectable: false,
      deletable: false,
      data: { label: "", uc: { rel: "note", arrowType: 2 } },
    });
  }
  for (const r of db.getRelationships()) {
    edges.push({
      id: r.id,
      source: r.source,
      target: r.target,
      data: {
        label: r.type === "association" ? (r.label ?? "") : "",
        uc: { rel: r.type, arrowType: r.arrowType },
        doc,
      },
    });
  }
  // Parents before their children, as React Flow wants them; actors and use
  // cases as big as their names need, as the export measures them.
  const groups = nodes.filter((n) => n.type === "group");
  const rest = nodes
    .filter((n) => n.type !== "group")
    .map((n) => {
      if (n.type !== "ucactor" && n.type !== "uccase") return n;
      const { width, height } = measureNode(n);
      return { ...n, width, height, style: { width, height } } as AnyNode;
    });
  const classDefs: Record<string, string[]> = {};
  for (const c of db.getClassDefs().values()) classDefs[c.id] = c.styles;
  return { nodes: [...groups, ...rest], edges, classDefs };
}

/* ---------- the file, written ---------- */

/** A label as Mermaid reads it back: bare when it can be, quoted when not. */
function labelText(label: string, quoted: boolean): string {
  const l = label.replace(/[\r\n]+/g, " ").trim();
  if (quoted) return l.replace(/"/g, "'");
  return /^[\w .,'!?&%/+-]*$/.test(l) && l.trim() ? l : `"${l.replace(/"/g, "'")}"`;
}

/** The whole lines a span is on, newline included: what deleting it takes. */
function lines(code: string, s: Span): Span {
  const start = code.lastIndexOf("\n", s[0] - 1) + 1;
  const nl = code.indexOf("\n", s[1]);
  return [start, nl < 0 ? code.length : nl + 1];
}

const indentOf = (code: string, at: number) => {
  const start = code.lastIndexOf("\n", at - 1) + 1;
  return /^[ \t]*/.exec(code.slice(start))![0];
};

const ARROWS: Record<number, string> = {
  0: "-->",
  1: "<--",
  2: "--",
  3: "--o",
  4: "--x",
  5: "o--",
  6: "x--",
};

/** A relationship written out, between two occurrences as written. */
function relText(
  src: string,
  tgt: string,
  rel: EdgeText["rel"],
  arrowType: number,
  label: string,
): string {
  if (rel === "include" || rel === "extend") return `${src} ..>:${rel} ${tgt}`;
  if (rel === "generalization") return `${src} --|> ${tgt}`;
  const arrow = ARROWS[arrowType] ?? "-->";
  if (!label) return `${src} ${arrow} ${tgt}`;
  // A label sits in the shaft: `--`, label, then the head.
  const q = `"${label.replace(/[\r\n]+/g, " ").replace(/"/g, "'")}"`;
  if (arrowType === 1) return `${src} <-- ${q} -- ${tgt}`;
  if (arrowType === 5 || arrowType === 6) return `${src} ${arrow.slice(0, 1)}-- ${q} -- ${tgt}`;
  const head =
    arrowType === 2 ? "--" : arrowType === 3 ? "--o" : arrowType === 4 ? "--x" : "-->";
  return `${src} -- ${q} ${head} ${tgt}`;
}

const docOf = (xs: Array<{ data?: Record<string, unknown> }>) =>
  xs.map((x) => x.data?.doc as UcDoc | undefined).find(Boolean);

/**
 * The file, with what the canvas changed written where it is written, and
 * new nodes and links added. Positions and the other `%% graph:` comments
 * are left for the caller, which writes them afresh.
 */
export function serializeUsecase(
  nodes: AnyNode[],
  edges: FlowEdge[],
  direction?: Direction,
): string {
  const doc = docOf(nodes) ?? docOf(edges);
  if (!doc) return "usecase-beta\n";
  const code = doc.code;
  if (!doc.ok) return code;
  const edits: Array<{ span: Span; text: string; drop?: boolean }> = [];
  const keptNodes = new Map(nodes.map((n) => [n.id, n]));
  const keptEdges = new Map(edges.map((e) => [e.id, e]));
  const label = (n: AnyNode) =>
    String((n.type === "note" ? n.data.text : n.data.label) ?? "").replace(/[\r\n]+/g, " ");

  // What is gone: whole statements, keeping any node another one defined.
  const goneNodes = new Set(Object.keys(doc.nodes).filter((id) => !keptNodes.has(id)));
  const goneEdges = new Set(Object.keys(doc.edges).filter((id) => !keptEdges.has(id)));
  const dropStatement = (s: Statement) => {
    // A node defined here, and kept, is written alone in its place.
    const keep = s.nodes.filter((n) => n.defines && !goneNodes.has(n.id) && s.kind === "edge");
    const span = lines(code, s.span);
    const indent = indentOf(code, s.span[0]);
    edits.push({
      span,
      text: keep.map((n) => `${indent}${code.slice(n.occ[0], n.occ[1])}\n`).join(""),
      drop: true,
    });
  };
  for (const s of doc.statements) {
    if (s.kind === "group") continue;
    const named = s.nodes.map((n) => n.id);
    if (named.some((id) => goneNodes.has(id))) {
      if (s.kind === "node" && named.length > 1 && named.some((id) => !goneNodes.has(id))) {
        // `actor A, B` with A gone: B stays on the line.
        for (const n of s.nodes.filter((x) => goneNodes.has(x.id))) {
          const after = code.slice(n.occ[1]).match(/^\s*,\s*/)?.[0];
          const before = code.slice(0, n.occ[0]).match(/,\s*$/)?.[0];
          edits.push({
            span: after
              ? [n.occ[0], n.occ[1] + after.length]
              : [n.occ[0] - (before?.length ?? 0), n.occ[1]],
            text: "",
            drop: true,
          });
        }
      } else {
        dropStatement(s);
      }
    }
  }
  for (const [id, e] of Object.entries(doc.edges)) {
    if (!goneEdges.has(id) || goneNodes.has(e.source) || goneNodes.has(e.target)) continue;
    const s = doc.statements.find((x) => x.span[0] === e.stmt[0] && x.span[1] === e.stmt[1]);
    if (s) dropStatement(s);
  }
  for (const id of goneNodes) {
    const n = doc.nodes[id];
    if (n.kind === "boundary" && n.id && n.end) {
      const s = doc.statements.find(
        (x) => x.kind === "group" && x.span[0] <= n.id![0] && x.span[1] >= n.end![1],
      );
      if (s) edits.push({ span: lines(code, s.span), text: "", drop: true });
    }
    if (n.kind === "note" && n.occ)
      edits.push({ span: lines(code, n.occ), text: "", drop: true });
  }

  // What changed, where it is written.
  for (const n of nodes) {
    const t = doc.nodes[n.id];
    if (!t) continue;
    const now = label(n);
    if (t.kind === "note") {
      if (now !== t.label && t.occ && t.target) {
        edits.push({ span: t.occ, text: `note for ${t.target} "${now.replace(/"/g, "'")}"` });
      }
      continue;
    }
    if (t.kind === "boundary") {
      if (now === t.label) continue;
      if (t.labelAt) edits.push({ span: t.labelAt, text: now.replace(/[\]\n]/g, " ") });
      else if (t.id)
        edits.push({ span: [t.id[1], t.id[1]], text: `[${now.replace(/[\]\n]/g, " ")}]` });
      continue;
    }
    const shape = n.type === "uccase" ? n.data.shape : undefined;
    const reshaped = t.kind === "usecase" && shape && t.shape && shape !== t.shape;
    if (reshaped && t.occ && t.id && !t.extras) {
      // `Buy(Check out)` ↔ `Buy[Check out]`: the occurrence rewritten.
      const [open, close] = shape === "rect" ? ["[", "]"] : ["(", ")"];
      edits.push({
        span: t.occ,
        text: `${code.slice(t.id[0], t.id[1])}${open}${labelText(now, false)}${close}`,
      });
      continue;
    }
    if (now === t.label || !t.id) continue;
    if (t.labelAt) {
      const quoted = code[t.labelAt[0] - 1] === '"' || code[t.labelAt[0] - 1] === "'";
      edits.push({ span: t.labelAt, text: labelText(now, quoted) });
    } else {
      const [open, close] =
        t.kind === "usecase" && t.shape === "rect" ? ["[", "]"] : ["(", ")"];
      edits.push({ span: [t.id[1], t.id[1]], text: `${open}${labelText(now, false)}${close}` });
    }
  }
  for (const e of edges) {
    const t = doc.edges[e.id];
    const uc = e.data?.uc;
    if (!t || !uc || uc.rel === "note") continue;
    const now =
      uc.rel === "association" ? (e.data?.label ?? "").replace(/[\r\n]+/g, " ").trim() : "";
    const was = t.rel === "association" ? t.label : "";
    if (now === was && uc.rel === t.rel && uc.arrowType === t.arrowType) continue;
    edits.push({
      span: t.occ,
      text: relText(
        code.slice(t.sourceOcc[0], t.sourceOcc[1]),
        code.slice(t.targetOcc[0], t.targetOcc[1]),
        uc.rel,
        uc.arrowType,
        now,
      ),
    });
  }

  // The direction, where it is written or after the header.
  const dir = direction === "TD" ? "TB" : direction;
  if (dir && dir !== (doc.direction?.value ?? "TB")) {
    if (doc.direction) edits.push({ span: doc.direction.span, text: `direction ${dir}` });
    else edits.push({ span: [doc.header[1], doc.header[1]], text: `\n  direction ${dir}` });
  }

  // What is new: nodes in their boundary or at the end, then links.
  const indent = "  ";
  const added: string[] = [];
  const defOf = (n: AnyNode): string | null =>
    n.type === "ucactor"
      ? `actor ${n.id}(${labelText(label(n), false)})`
      : n.type === "uccase"
        ? `${n.id}${n.data.shape === "rect" ? "[" : "("}${labelText(label(n), false)}${n.data.shape === "rect" ? "]" : ")"}`
        : null;
  // A boundary drawn on the canvas, holding what was added in it.
  for (const g of nodes) {
    if (doc.nodes[g.id] || g.type !== "group") continue;
    const inside = nodes
      .filter((n) => n.parentId === g.id && !doc.nodes[n.id])
      .map(defOf)
      .filter((x): x is string => Boolean(x));
    const title = label(g)
      .replace(/[\]\n]/g, " ")
      .trim();
    added.push(
      `${indent}systemBoundary ${g.id}${title && title !== g.id ? `[${title}]` : ""}`,
      ...inside.map((x) => `${indent}${indent}${x}`),
      `${indent}end`,
    );
  }
  for (const n of nodes) {
    if (doc.nodes[n.id]) continue;
    if (n.parentId && !doc.nodes[n.parentId]) continue;
    const text = defOf(n);
    if (!text) continue;
    const box = n.parentId ? doc.nodes[n.parentId] : undefined;
    if (box?.end) {
      const at = code.lastIndexOf("\n", box.end[0] - 1) + 1;
      edits.push({ span: [at, at], text: `${indentOf(code, box.end[0])}${indent}${text}\n` });
    } else {
      added.push(`${indent}${text}`);
    }
  }
  for (const e of edges) {
    const uc = e.data?.uc;
    if (doc.edges[e.id] || !uc || uc.rel === "note") continue;
    if (!keptNodes.has(e.source) || !keptNodes.has(e.target)) continue;
    added.push(
      `${indent}${relText(e.source, e.target, uc.rel, uc.arrowType, uc.rel === "association" ? (e.data?.label ?? "") : "")}`,
    );
  }
  // After everything: past the last line, which may itself be going.
  if (added.length) {
    const lead = code.endsWith("\n") ? "" : "\n";
    edits.push({ span: [code.length, code.length], text: `${lead}${added.join("\n")}\n` });
  }

  // Applied from the end, so no edit moves another's place; an edit inside
  // something deleted goes with it.
  // A deletion inside a larger one, or an edit inside any, goes with it.
  const drops = edits.filter((e) => e.drop);
  // An insertion goes with a deletion only from strictly inside it: one at
  // its edge — the line after it — is not in it.
  const within = (e: { span: Span }, d: { span: Span }) =>
    e.span[0] === e.span[1]
      ? d.span[0] < e.span[0] && e.span[0] < d.span[1]
      : d.span[0] <= e.span[0] && e.span[1] <= d.span[1] && d.span[0] < d.span[1];
  const live = edits.filter(
    (e, i) =>
      !drops.some(
        (d) =>
          d !== e &&
          within(e, d) &&
          // Two deletions of the same lines: the first stands.
          (d.span[1] - d.span[0] > e.span[1] - e.span[0] || edits.indexOf(d) < i),
      ),
  );
  live.sort((a, b) => b.span[0] - a.span[0] || b.span[1] - a.span[1]);
  let out = code;
  let floor = Infinity;
  for (const e of live) {
    if (e.span[1] > floor) continue;
    out = out.slice(0, e.span[0]) + e.text + out.slice(e.span[1]);
    floor = e.span[0];
  }
  // The positions and the like are written afresh by the caller.
  out = out.replace(/^[ \t]*%%\s*graph:\w+.*\n?/gm, "");
  return out.endsWith("\n") ? out : `${out}\n`;
}

/* ---------- what Mermaid allows ---------- */

type Rel = "association" | "include" | "extend" | "generalization";

/**
 * The relationships Mermaid takes between two nodes: an association between
 * any actors and use cases; an include or extend only between use cases; a
 * generalization only between two of the same. A boundary or a note is
 * never an end — empty.
 */
export function relationsBetween(
  source: AnyNode | undefined,
  target: AnyNode | undefined,
): Rel[] {
  const kind = (n: AnyNode | undefined) =>
    n?.type === "ucactor" ? "actor" : n?.type === "uccase" ? "usecase" : null;
  const a = kind(source);
  const b = kind(target);
  if (!a || !b) return [];
  return [
    "association",
    ...(a === "usecase" && b === "usecase" ? (["include", "extend"] as const) : []),
    ...(a === b ? (["generalization"] as const) : []),
  ];
}
