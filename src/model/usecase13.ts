/**
 * A use case diagram as Mermaid 13 reads it, in the shape of the store it
 * had before (see mermaid13.ts): the model, and where each thing is written,
 * which `kinds/usecase.ts` edits the file by.
 *
 * Mermaid 13 places everything in the file itself rather than in a cleaned
 * copy of it, so the "source" the places are in is the file.
 */
import type { MermaidRead } from "./fromMermaid";

type Rec = Record<string, unknown>;
type Span = [number, number];
interface Range {
  start: number;
  end: number;
}
interface AstNode {
  type: string;
  range: Range;
  name?: string;
  nameRange?: Range;
  labelRange?: Range;
  endRange?: Range;
  target?: string;
  targetRange?: Range;
  declares?: boolean;
  refs?: string[];
  children?: AstNode[];
}
interface Placed {
  kind: string;
  range: Range;
  children?: Placed[];
}
interface Occurrence {
  id: string;
  span: Span;
  idSpan: Span;
  labelSpan?: Span;
  defines?: boolean;
  metadata?: unknown[];
}
interface Statement {
  kind: string;
  span: Span;
  nodes?: Occurrence[];
  edges?: Array<{ id: string; span: Span; labelSpan?: Span }>;
  group?: string;
  idSpan?: Span;
  titleSpan?: Span;
  endSpan?: Span;
  children?: Statement[];
}

const ARROWS = [
  "point",
  "reversedPoint",
  "line",
  "circle",
  "cross",
  "reversedCircle",
  "reversedCross",
];

const KIND: Record<string, string> = {
  Element: "node",
  Json: "json",
  Metadata: "metadata",
  Relation: "edge",
  Note: "note",
  Style: "style",
  Class: "classAssign",
  ClassDef: "classDef",
  Direction: "direction",
  Boundary: "group",
};

const span = (r: Range): Span => [r.start, r.end];

function statementsOf(children: AstNode[], placed: Placed[], code: string): Statement[] {
  const occurrence = (n: AstNode): Occurrence => {
    const id = n.nameRange ?? n.range;
    // What is written besides the name and the label: `@{ … }`, `<<…>>`.
    const beside =
      code.slice(id.end, n.labelRange?.start ?? n.range.end) +
      (n.labelRange ? code.slice(n.labelRange.end, n.range.end) : "");
    return {
      id: String(n.name),
      span: span(n.range),
      idSpan: span(id),
      ...(n.labelRange ? { labelSpan: span(n.labelRange) } : {}),
      ...(n.declares ? { defines: true } : {}),
      ...(/@\{|<</.test(beside) ? { metadata: [true] } : {}),
    };
  };
  const out: Statement[] = [];
  let last: Placed | undefined;
  for (const n of children) {
    const kind = KIND[n.type];
    if (!kind) continue;
    const own = placed.find(
      (p) => p.range.start <= n.range.start && n.range.end <= p.range.end,
    );
    if (n.type === "Element" || n.type === "Json") {
      // `actor A, B` is one statement, and an element of its own for each.
      if (own && own === last) out[out.length - 1].nodes!.push(occurrence(n));
      else out.push({ kind, span: span(own?.range ?? n.range), nodes: [occurrence(n)] });
      last = own;
      continue;
    }
    last = undefined;
    const st: Statement = { kind, span: span(n.range) };
    if (n.type === "Relation") {
      st.nodes = (n.children ?? []).map(occurrence);
      st.edges = [
        {
          id: "",
          span: span(n.range),
          ...(n.labelRange ? { labelSpan: span(n.labelRange) } : {}),
        },
      ];
    } else if (n.type === "Note") {
      const at = span(n.targetRange ?? n.range);
      st.nodes = [{ id: String(n.target), span: at, idSpan: at }];
    } else if (n.type === "Boundary") {
      const id = n.nameRange!;
      const title = /^\s*\[([^\]\n]*)\]/.exec(code.slice(id.end, n.range.end));
      st.group = n.name;
      st.idSpan = span(id);
      if (title) {
        const from = id.end + title[0].length - 1 - title[1].length;
        st.titleSpan = [from, from + title[1].length];
      }
      if (n.endRange) st.endSpan = span(n.endRange);
      st.children = statementsOf(n.children ?? [], own?.children ?? [], code);
    } else if (n.refs?.length) {
      st.nodes = n.refs.map((id) => ({
        id,
        span: span(n.range),
        idSpan: span(n.range),
      }));
    }
    out.push(st);
  }
  return out;
}

export function usecaseStore(
  model: Rec,
  ast: unknown,
  statements: unknown,
  code: string,
): MermaidRead["db"] {
  const byId = (v: unknown) => new Map((v as Rec[]).map((r) => [String(r.id), r]));
  const children = (ast as AstNode).children ?? [];
  const header = children.find((n) => n.type === "Header")?.range ?? { start: 0, end: 0 };
  return {
    getAST: () => ({
      source: code,
      header: { span: span(header) },
      statements: statementsOf(children, statements as Placed[], code),
    }),
    getActors: () => byId(model.actors),
    getUseCases: () => byId(model.useCases),
    getSystemBoundaries: () => byId(model.boundaries),
    getRelationships: () =>
      (model.relationships as Rec[]).map((r) => ({
        ...r,
        arrowType: Math.max(0, ARROWS.indexOf(String(r.arrowType))),
      })),
    getNotes: () => byId(model.notes),
    getClassDefs: () => byId(model.classDefs),
  };
}
