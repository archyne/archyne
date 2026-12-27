/**
 * Mermaid 13's reading of a file, in the shape Mermaid 11 and 12 gave it.
 *
 * Up to 12, `mermaidAPI.getDiagramFromText` handed back the parser's own
 * store, and every family here reads its getters. Mermaid 13 has neither: it
 * is written anew, and `prepare` answers with a plain model instead. That
 * model holds the same things — most of its parsers were written to agree
 * with the old stores — so it is put behind the same getters, one family at
 * a time, and the families read either without knowing which.
 *
 * Both are kept because `archyne-render` takes whichever Mermaid the page
 * that uses it has installed.
 *
 * Loaded only with Mermaid 13, and on its own chunk.
 */
import type { Mermaid } from "mermaid";
import type { MermaidRead } from "./fromMermaid";
import { diagramTitle, saidTitle } from "./heading";

/** A model's record; each family's fields are named where they are read. */
type Rec = Record<string, unknown>;
type Db = MermaidRead["db"];

const list = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const mapBy = (key: string, v: unknown, as: (r: Rec) => Rec = (r) => r): Map<string, Rec> =>
  new Map(list(v).map((r) => [String(r[key]), as(r)]));
/** C4 keeps every text in a box of its own. */
const boxed = (text: unknown) => ({ text: text ?? "" });

function flowchart(m: Rec): Db {
  const edges = list(m.edges).slice() as Rec[] & Rec;
  // What `linkStyle default` says is hung on the list itself.
  if (m.defaultInterpolate) edges.defaultInterpolate = m.defaultInterpolate;
  if (m.defaultStyle) edges.defaultStyle = m.defaultStyle;
  const flows = list(m.flows);
  // An agent flow has its own names for a subgraph and for a node's marks,
  // and keeps a flow's styles on the flow, not among the vertices.
  const connectors = new Set((m.connectors as string[] | undefined) ?? []);
  const vertices = mapBy("id", m.vertices, (v) =>
    connectors.has(String(v.id)) ? { ...v, isConnector: true } : v,
  );
  for (const f of flows) {
    if (list(f.styles).length) vertices.set(String(f.id), { id: f.id, styles: f.styles });
  }
  return {
    getVertices: () => vertices,
    getEdges: () => edges,
    getSubGraphs: () => (m.subgraphs ? list(m.subgraphs) : flows),
    getClasses: () => mapBy("id", m.classes),
    ...(m.globals ? { globalNodes: new Set(m.globals as string[]) } : {}),
  } as unknown as Db;
}

/**
 * States as the recursive document `parseState` walks: each inside the state
 * or region it is in, and the transitions after them all.
 */
function state(m: Rec): Db {
  const states = list(m.states);
  const regions = list(m.regions);
  // A region is `B:region1` here, and its start `B:region1_start`.
  const named = new Map<string, string>();
  for (const r of regions) {
    const id = String(r.id).replace(/:(region\d+)$/, "_$1");
    for (const end of ["", "_start", "_end"]) named.set(`${String(r.id)}${end}`, id + end);
  }
  const nameOf = (id: unknown) => named.get(String(id)) ?? String(id);

  const inside = new Map<string | undefined, Rec[]>();
  const place = (parent: unknown, stmt: Rec) => {
    const key = parent === undefined ? undefined : nameOf(parent);
    inside.set(key, [...(inside.get(key) ?? []), stmt]);
  };
  const stmts = new Map<string, Rec>();
  for (const s of states) {
    const stmt: Rec = {
      stmt: "state",
      id: nameOf(s.id),
      type: s.kind,
      ...(s.kind === "start" ? { start: true } : s.kind === "end" ? { start: false } : {}),
      description: (s.descriptions as string[])[0] ?? "",
    };
    stmts.set(String(stmt.id), stmt);
    place(s.parent, stmt);
  }
  for (const r of regions) {
    const stmt: Rec = { stmt: "state", id: nameOf(r.id), type: "divider" };
    stmts.set(String(stmt.id), stmt);
    place(r.parent, stmt);
  }
  for (const [id, stmt] of stmts) if (inside.has(id)) stmt.doc = inside.get(id);
  const doc = [
    ...(inside.get(undefined) ?? []),
    ...list(m.transitions).map((t) => ({
      stmt: "relation",
      state1: {
        ...stmts.get(nameOf(t.from)),
        stmt: "state",
        id: nameOf(t.from),
        doc: undefined,
      },
      state2: { ...stmts.get(nameOf(t.to)), stmt: "state", id: nameOf(t.to), doc: undefined },
      description: t.label,
    })),
  ];
  return {
    getRootDocV2: () => ({ doc }),
    getStates: () => mapBy("id", m.states),
    getClasses: () => mapBy("id", m.classes),
  };
}

const ER_CARD: Record<string, string> = {
  zeroOrOne: "ZERO_OR_ONE",
  zeroOrMore: "ZERO_OR_MORE",
  oneOrMore: "ONE_OR_MORE",
  onlyOne: "ONLY_ONE",
  mdParent: "MD_PARENT",
};

function er(m: Rec): Db {
  return {
    getEntities: () => mapBy("name", m.entities, (e) => ({ ...e, id: e.name, label: e.name })),
    // The mark beside an entity is kept with the other one, as it always was.
    getRelationships: () =>
      list(m.relationships).map((r) => {
        const [from, to] = [r.from as Rec, r.to as Rec];
        return {
          entityA: from.name,
          entityB: to.name,
          roleA: r.label,
          relSpec: {
            cardA: ER_CARD[String(to.cardinality)],
            cardB: ER_CARD[String(from.cardinality)],
            relType: r.identifying ? "IDENTIFYING" : "NON_IDENTIFYING",
          },
        };
      }),
    getSubGraphs: () => list(m.subgraphs).map((s) => ({ ...s, id: s.name, nodes: s.members })),
    getClasses: () => mapBy("name", m.classes),
  };
}

const CLASS_END: Record<string, number> = {
  aggregation: 0,
  extension: 1,
  composition: 2,
  dependency: 3,
  lollipop: 4,
};

function cls(m: Rec): Db {
  const member = (p: Rec) => ({ ...p, id: p.name });
  const end = (e: Rec) => CLASS_END[String(e.type)] ?? "none";
  return {
    getClasses: () =>
      mapBy("id", m.classes, (c) => ({
        ...c,
        members: list(c.attributes).map(member),
        methods: list(c.methods).map(member),
      })),
    getRelations: () =>
      list(m.relations).map((r) => {
        const [a, b] = [r.start as Rec, r.end as Rec];
        return {
          id1: a.id,
          id2: b.id,
          title: r.label,
          relationTitle1: a.multiplicity ?? "none",
          relationTitle2: b.multiplicity ?? "none",
          relation: { type1: end(a), type2: end(b), lineType: r.line === "dotted" ? 1 : 0 },
        };
      }),
    getNamespaces: () => mapBy("id", m.namespaces),
    getNotes: () => mapBy("id", m.notes),
    styleClasses: mapBy("id", m.styleClasses),
    interfaces: m.interfaces,
  } as unknown as Db;
}

/** The numbers the old store gave its lines (`LINETYPE`), by the model's names. */
const SEQ_ARROW: Record<string, number> = {
  solid: 0,
  dotted: 1,
  solid_cross: 3,
  dotted_cross: 4,
  solid_open: 5,
  dotted_open: 6,
  solid_point: 24,
  dotted_point: 25,
  bidirectional_solid: 33,
  bidirectional_dotted: 34,
  solid_top: 41,
  solid_bottom: 42,
  stick_top: 43,
  stick_bottom: 44,
  solid_arrow_top_reverse: 45,
  solid_arrow_bottom_reverse: 46,
  stick_arrow_top_reverse: 47,
  stick_arrow_bottom_reverse: 48,
  solid_top_dotted: 51,
  solid_bottom_dotted: 52,
  stick_top_dotted: 53,
  stick_bottom_dotted: 54,
  solid_arrow_top_reverse_dotted: 55,
  solid_arrow_bottom_reverse_dotted: 56,
  stick_arrow_top_reverse_dotted: 57,
  stick_arrow_bottom_reverse_dotted: 58,
};
const SEQ_CENTRAL: Record<string, number> = { to: 59, from: 60, both: 61 };
const SEQ_PLACE: Record<string, number> = { left: 0, right: 1, over: 2 };
/** A block's opening line, the line between its parts, and its end. */
const SEQ_BLOCK: Record<string, [number, number, number]> = {
  loop: [10, 0, 11],
  alt: [12, 13, 14],
  opt: [15, 0, 16],
  par: [19, 20, 21],
  par_over: [32, 20, 21],
  critical: [27, 28, 29],
  break: [30, 0, 31],
};

function sequence(m: Rec, config: Rec): Db {
  const messages: Rec[] = [];
  const visit = (statements: unknown) => {
    for (const s of list(statements)) {
      const { wrap } = s;
      if (s.kind === "message") {
        messages.push({
          type: SEQ_ARROW[String(s.arrow)] ?? -1,
          from: s.from,
          to: s.to,
          message: s.text,
          wrap,
          ...(s.central ? { centralConnection: SEQ_CENTRAL[String(s.central)] } : {}),
        });
        // `->>+` and `-->>-` were always a statement of their own as well.
        if (s.activation === "activate") messages.push({ type: 17, from: s.to });
        if (s.activation === "deactivate") messages.push({ type: 18, from: s.from });
      } else if (s.kind === "note") {
        const [a, b] = s.participants as [string, string?];
        const placement = SEQ_PLACE[String(s.placement)];
        messages.push({ type: 2, from: a, to: b ?? a, message: s.text, placement, wrap });
      } else if (s.kind === "activation") {
        messages.push({ type: s.active ? 17 : 18, from: s.participant });
      } else if (s.kind === "autonumber") {
        messages.push({ type: 26, message: s });
      } else if (s.kind === "rect") {
        messages.push({ type: 22, message: s.color });
        visit(s.statements);
        messages.push({ type: 23 });
      } else if (s.kind === "fragment") {
        const [open, between, end] = SEQ_BLOCK[String(s.fragment)] ?? [-1, -1, -1];
        list(s.sections).forEach((section, i) => {
          messages.push({ type: i ? between : open, message: section.label });
          visit(section.statements);
        });
        messages.push({ type: end });
      } else {
        messages.push({ type: -1 });
      }
    }
  };
  visit(m.statements);
  const made = (key: string) =>
    new Map(list(m.participants).flatMap((p) => (p[key] ? [[String(p.id), p]] : [])));
  return {
    getActors: () =>
      mapBy("id", m.participants, (p) => ({ ...p, type: p.kind, description: p.label })),
    getMessages: () => messages,
    getBoxes: () =>
      list(m.boxes).map((b) => ({
        name: b.label,
        fill: b.color ?? "transparent",
        actorKeys: b.participants,
      })),
    getCreatedActors: () => made("createAst"),
    getDestroyedActors: () => made("destroyAst"),
    autoWrap: () => Boolean((config.sequence as Rec | undefined)?.wrap ?? config.wrap),
  };
}

function architecture(m: Rec): Db {
  return {
    getGroups: () => m.groups,
    getServices: () => m.services,
    getJunctions: () => m.junctions,
    getEdges: () => m.edges,
  };
}

function c4(m: Rec): Db {
  const boundaries = list(m.boundaries);
  const parentBoundary = (r: Rec) => boundaries[Number(r.parent)]?.alias ?? "global";
  const texts = (r: Rec) => ({
    label: boxed(r.label),
    techn: boxed(r.techn),
    descr: boxed(r.descr),
  });
  return {
    getC4ShapeArray: () =>
      list(m.elements).map((e) => ({
        ...e,
        ...texts(e),
        typeC4Shape: boxed(e.kind),
        parentBoundary: parentBoundary(e),
      })),
    getBoundaries: () =>
      boundaries.map((b) => ({
        ...b,
        ...texts(b),
        type: boxed(b.type),
        nodeType: b.nodeKind,
        parentBoundary: parentBoundary(b),
      })),
    getRels: () => list(m.relations).map((r) => ({ ...r, ...texts(r), type: r.kind })),
    getC4Type: () => m.c4Type,
    getTitle: () => m.title,
  };
}

function requirement(m: Rec): Db {
  return {
    getRequirements: () => mapBy("name", m.requirements, (r) => ({ ...r, type: r.kind })),
    getElements: () => mapBy("name", m.elements),
    getRelationships: () => list(m.relations).map((r) => ({ ...r, type: r.kind })),
    getClasses: () => mapBy("name", m.classes),
  };
}

const MINDMAP_SHAPE = ["default", "rounded", "rect", "circle", "cloud", "bang", "hexagon"];

function mindmap(m: Rec): Db {
  const flat = list(m.nodes);
  const node = (n: Rec): Rec => ({
    nodeId: n.id,
    descr: n.label,
    type: Math.max(0, MINDMAP_SHAPE.indexOf(String(n.shape))),
    class: ((n.classes as string[] | undefined) ?? []).join(" "),
    ...(n.icon ? { icon: (n.icon as Rec).text } : {}),
    children: ((n.children as number[] | undefined) ?? []).map((i) => node(flat[i])),
  });
  return { getMindmap: () => (flat.length ? node(flat[0]) : null) };
}

function timeline(m: Rec): Db {
  const sections = list(m.sections).map((s) => s.text);
  return {
    getCommonDb: () => ({ getDiagramTitle: () => m.title ?? "" }),
    getSections: () => sections,
    getTasks: () =>
      list(m.periods).map((p) => ({
        task: p.text,
        section: p.section === undefined ? "" : sections[Number(p.section)],
        events: list(p.events).map((e) => e.text),
      })),
  };
}

function kanban(m: Rec): Db {
  return {
    getData: () => ({ nodes: list(m.items).map((i) => ({ ...i, isGroup: i.isColumn })) }),
  };
}

function venn(m: Rec, config: Rec): Db {
  return {
    getSubsetData: () => m.subsets,
    getTextData: () => m.textNodes,
    getStyleData: () => list(m.styles).map((s) => ({ ...s, styles: s.properties })),
    getConfig: () => config.venn ?? {},
  };
}

function wardley(m: Rec): Db {
  const evolution = m.evolution as Rec | undefined;
  return {
    getWardleyData: () => ({
      ...m,
      annotations: list(m.annotations).map((a) => ({
        ...a,
        coordinates: [{ x: a.x, y: a.y }],
      })),
      axes: evolution
        ? { stages: evolution.stages, stageBoundaries: evolution.boundaries }
        : {},
    }),
  };
}

function pie(m: Rec, config: Rec): Db {
  return {
    getSections: () => new Map(list(m.sections).map((s) => [s.label, s.value])),
    getShowData: () => m.showData,
    getConfig: () => config.pie ?? {},
  };
}

function railroad(m: Rec): Db {
  return { getRules: () => m.rules };
}

function treeview(m: Rec): Db {
  return { getRoot: () => ({ name: "/", children: m.roots }) };
}

function cynefin(m: Rec, config: Rec): Db {
  return {
    getDomains: () => mapBy("name", m.domains),
    getTransitions: () => m.transitions,
    getConfig: () => config.cynefin ?? {},
  };
}

function journey(m: Rec): Db {
  return {
    getTasks: () => list(m.tasks).map((t) => ({ ...t, task: t.name })),
    getActors: () => m.actors,
  };
}

function packet(m: Rec, config: Rec): Db {
  const fields = list(m.fields);
  const own = (config.packet ?? {}) as Rec;
  // The numbers over a row need room of their own, which 12 had put in here.
  const paddingY = Number(own.paddingY ?? 15) + (own.showBits === false ? 0 : 10);
  return {
    getPacket: () =>
      (m.rows as Rec[][]).map((row) =>
        row.map((p) => ({ start: p.start, end: p.end, label: fields[Number(p.field)].label })),
      ),
    getConfig: () => ({ ...own, paddingY }),
  };
}

function radar(m: Rec): Db {
  return {
    getAxes: () => m.axes,
    getCurves: () =>
      list(m.curves).map((c) => ({ ...c, entries: list(c.entries).map((e) => e.value) })),
    getOptions: () => m.options,
  };
}

const FAMILIES: Record<string, (model: Rec, config: Rec) => Db> = {
  flowchart,
  "flowchart-v2": flowchart,
  "flowchart-elk": flowchart,
  graph: flowchart,
  swimlane: flowchart,
  agentflow: flowchart,
  state,
  stateDiagram: state,
  "stateDiagram-v2": state,
  er,
  erDiagram: er,
  class: cls,
  classDiagram: cls,
  sequence,
  architecture,
  c4,
  requirement,
  requirementDiagram: requirement,
  mindmap,
  timeline,
  kanban,
  venn,
  wardley,
  pie,
  railroad,
  railroadEbnf: railroad,
  railroadAbnf: railroad,
  railroadPeg: railroad,
  treeview,
  treeView: treeview,
  cynefin,
  journey,
  packet,
  radar,
  treemap: (_model, config) => ({ getConfig: () => config.treemap ?? {} }),
};

/**
 * The entities a file writes Mermaid's way, `#quot;` and `#59;`, as it wrote
 * them. Mermaid 13 reads them as `&quot;` and `&#59;`, which the canvas would
 * write back; one the file itself writes so is left as it is.
 */
function asWritten<T>(model: T, code: string): T {
  const said = new Set(Array.from(code.matchAll(/(?<!&)#(\w+);/g), (m) => m[1]));
  if (!said.size) return model;
  const text = (s: string) =>
    s.replace(/&#?(\w+);/g, (all, name: string) => (said.has(name) ? `#${name};` : all));
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, walk(x)]));
    if (v && typeof v === "object")
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [text(k), walk(x)]));
    return v;
  };
  return walk(model) as T;
}

/** What a `MermaidError` says without the line it quotes. */
const shortOf = (err: unknown): string =>
  String((err as { shortMessage?: unknown } | null)?.shortMessage ?? err);

// The families read at more length, each kept once it is loaded (see `reader`).
let gantt13: typeof import("./gantt13") | undefined;
let quadrant13: typeof import("./quadrant13") | undefined;
let xychart13: typeof import("./xychart13") | undefined;
let usecase13: typeof import("./usecase13") | undefined;

export async function readWithMermaid13(mermaid: Mermaid, code: string): Promise<MermaidRead> {
  const read = await mermaid.prepare(code).catch((err: unknown) => {
    // Flows that go round are a mistake to it; the canvas draws them.
    if (/^Sankey diagrams cannot have circular links/.test(shortOf(err))) return null;
    throw err;
  });
  if (!read) return { type: "sankey", db: {} };
  const type = read.diagramType;
  let model = asWritten(read.parse.model as Rec, code);
  // A title in the front matter goes over the drawing, not in it (heading.ts).
  if (model.title && diagramTitle(code) && !saidTitle(code)) model = { ...model, title: "" };
  const config = read.config as unknown as Rec;
  const common: Db = {
    getDirection: () => model.direction,
    getAccTitle: () => model.accTitle,
    getAccDescription: () => model.accDescr,
    getDiagramTitle: () => model.title ?? "",
  };
  let own: Db = {};
  if (type === "gantt") {
    gantt13 ??= await import("./gantt13");
    own = gantt13.ganttStore(model as never);
  } else if (type === "quadrantChart" || type === "quadrant") {
    quadrant13 ??= await import("./quadrant13");
    own = quadrant13.quadrantStore(model as never, config);
  } else if (type === "xychart") {
    xychart13 ??= await import("./xychart13");
    own = xychart13.xychartStore(model as never, config);
  } else if (type === "usecase") {
    usecase13 ??= await import("./usecase13");
    own = usecase13.usecaseStore(model, read.parse.ast, read.parse.statements, code);
  } else if (Object.hasOwn(FAMILIES, type)) {
    own = FAMILIES[type](model, config);
  }
  return { type, model, db: { ...common, ...own } };
}
