/**
 * React Flow's own value for a filled arrowhead, as the string it is.
 *
 * Importing the enum pulls `@xyflow/react` — and React with it — into anything
 * that parses a diagram, which in `archyne-render` is the difference between a
 * library and half an application. The type still comes from there, so a
 * change in React Flow is still a compile error here.
 */
const ARROW_CLOSED = "arrowclosed" as MarkerType.ArrowClosed;
import { readFormulas } from "../render/mathBox";
import type { MarkerType } from "@xyflow/react";
import type {
  AnyNode,
  ClassDefs,
  DiagramKind,
  Direction,
  FlowEdge,
  FlowEdgeData,
  SeqItem,
} from "./types";
import { diagramFont } from "./fonts";
import { inFace } from "../textMetrics";
import { getMermaid, readMermaid, withMermaid, type MermaidRead } from "./fromMermaid";
import { normalizeDirection } from "./kinds/shared";
import { parseFlowchart, serializeFlowchart } from "./kinds/flowchart";
import { parseState, serializeState } from "./kinds/state";
import { parseEr, serializeEr } from "./kinds/er";
import { parseClass, serializeClass } from "./kinds/cls";
import { parseSequence, serializeSequence } from "./kinds/sequence";
import { parseArchitecture, serializeArchitecture } from "./kinds/architecture";
import { parseC4, serializeC4 } from "./kinds/c4";
import { parseRequirement, serializeRequirement } from "./kinds/requirement";
import { positionsLine, type PositionMap } from "./positions";

/**
 * The families whose code is loaded only when one is first opened. Filled by
 * the parse, which is async and always comes first: nothing is serialized
 * that was not parsed, so by the time `serializeDiagram` — which is
 * synchronous — needs a family's writer, its module is here.
 */
import { FAMILY_OF_TYPE, familyModule, isFamily, loadFamily } from "./families";
type MindmapModule = typeof import("./kinds/mindmap");
type TimelineModule = typeof import("./kinds/timeline");
type KanbanModule = typeof import("./kinds/kanban");
type SankeyModule = typeof import("./kinds/sankey");
type GitModule = typeof import("./kinds/gitgraph");
type BlockModule = typeof import("./kinds/block");
type UsecaseModule = typeof import("./kinds/usecase");
type IshikawaModule = typeof import("./kinds/ishikawa");
type EventModelingModule = typeof import("./kinds/eventmodeling");
const lazyKinds: {
  mindmap?: MindmapModule;
  timeline?: TimelineModule;
  kanban?: KanbanModule;
  sankey?: SankeyModule;
  gitgraph?: GitModule;
  block?: BlockModule;
  usecase?: UsecaseModule;
  ishikawa?: IshikawaModule;
  eventmodeling?: EventModelingModule;
} = {};

/** The event model module, loading it if this is the first event model. */
export async function loadEventModeling(): Promise<EventModelingModule> {
  lazyKinds.eventmodeling ??= await import("./kinds/eventmodeling");
  return lazyKinds.eventmodeling;
}

/** The event model module if an event model has been opened, else null. */
export function eventModelingModule(): EventModelingModule | null {
  return lazyKinds.eventmodeling ?? null;
}

/** The fishbone module, loading it if this is the first fishbone. */
export async function loadIshikawa(): Promise<IshikawaModule> {
  lazyKinds.ishikawa ??= await import("./kinds/ishikawa");
  return lazyKinds.ishikawa;
}

/** The fishbone module if a fishbone has been opened, else null. */
export function ishikawaModule(): IshikawaModule | null {
  return lazyKinds.ishikawa ?? null;
}

/** The use case module, loading it if this is the first use case diagram. */
export async function loadUsecase(): Promise<UsecaseModule> {
  lazyKinds.usecase ??= await import("./kinds/usecase");
  return lazyKinds.usecase;
}

/** The use case module if a use case diagram has been opened, else null. */
export function usecaseModule(): UsecaseModule | null {
  return lazyKinds.usecase ?? null;
}

/** The block diagram module, loading it if this is the first block diagram. */
export async function loadBlock(): Promise<BlockModule> {
  lazyKinds.block ??= await import("./kinds/block");
  return lazyKinds.block;
}

/** The block diagram module if a block diagram has been opened, else null. */
export function blockModule(): BlockModule | null {
  return lazyKinds.block ?? null;
}

/** The git graph module, loading it if this is the first git graph. */
export async function loadGitGraph(): Promise<GitModule> {
  lazyKinds.gitgraph ??= await import("./kinds/gitgraph");
  return lazyKinds.gitgraph;
}

/** The git graph module if a git graph has been opened, else null. */
export function gitGraphModule(): GitModule | null {
  return lazyKinds.gitgraph ?? null;
}

/** The sankey module, loading it if this is the first sankey diagram. */
export async function loadSankey(): Promise<SankeyModule> {
  lazyKinds.sankey ??= await import("./kinds/sankey");
  return lazyKinds.sankey;
}

/** The sankey module if a sankey diagram has been opened, else null. */
export function sankeyModule(): SankeyModule | null {
  return lazyKinds.sankey ?? null;
}

/** The kanban module, loading it if this is the first board. */
export async function loadKanban(): Promise<KanbanModule> {
  lazyKinds.kanban ??= await import("./kinds/kanban");
  return lazyKinds.kanban;
}

/** The kanban module if a board has been opened, else null. */
export function kanbanModule(): KanbanModule | null {
  return lazyKinds.kanban ?? null;
}

/**
 * The families whose places are their structure's — a mindmap's tree, a
 * timeline's and a board's order, a sankey diagram's flows — so there is no
 * arrangement to choose and none written down.
 */
export function laidOutFromOrder(kind: DiagramKind): boolean {
  return (
    kind === "mindmap" ||
    kind === "timeline" ||
    kind === "kanban" ||
    kind === "sankey" ||
    kind === "gitgraph" ||
    kind === "block" ||
    kind === "ishikawa" ||
    kind === "eventmodeling" ||
    isFamily(kind)
  );
}

/** Whether a node stands where it is put: neither in a tree or a list, nor in a row. */
export const placedByHand = (kind: DiagramKind): boolean =>
  !laidOutFromOrder(kind) && kind !== "sequence";

/** Whether there is a drawing by hand to tidy: a swimlane's lanes are its layout's. */
export const canTidy = (kind: DiagramKind): boolean =>
  placedByHand(kind) && kind !== "swimlane";

/** The timeline module, loading it if this is the first timeline. */
export async function loadTimeline(): Promise<TimelineModule> {
  lazyKinds.timeline ??= await import("./kinds/timeline");
  return lazyKinds.timeline;
}

/** The timeline module if a timeline has been opened, else null. */
export function timelineModule(): TimelineModule | null {
  return lazyKinds.timeline ?? null;
}

/** The mindmap module, loading it if this is the first mindmap. */
export async function loadMindmap(): Promise<MindmapModule> {
  lazyKinds.mindmap ??= await import("./kinds/mindmap");
  return lazyKinds.mindmap;
}

/** The mindmap module if a mindmap has been opened, else null. */
export function mindmapModule(): MindmapModule | null {
  return lazyKinds.mindmap ?? null;
}

/**
 * The code is valid Mermaid, but of a family Archyne has no visual editor
 * for (gantt, pie, mindmap, …).
 *
 * Thrown as its own type rather than a plain `Error` so callers can tell
 * "we can't edit this" apart from "this doesn't parse" without matching on
 * message text. The app renders these read-only instead of refusing to open
 * them — Mermaid is already bundled and can draw them.
 */
/** The headers of the families edited beside Mermaid's drawing, and Mermaid's name for each. */
const FORM_HEADERS: Array<[RegExp, string]> = [
  [/^gantt\b/, "gantt"],
  [/^pie\b/, "pie"],
  [/^quadrantChart\b/, "quadrantChart"],
  [/^xychart(-beta)?\b/, "xychart"],
  [/^sankey(-beta)?\b/, "sankey"],
  [/^radar-beta\b/, "radar"],
  [/^journey\b/, "journey"],
  [/^gitGraph\b/, "gitGraph"],
  [/^packet(-beta)?\b/, "packet"],
  [/^block(-beta)?\b/, "block"],
  [/^treemap(-beta)?\b/, "treemap"],
];

/**
 * Which form-edited family a file is, by its header — the first line that
 * is not front matter, a directive, a comment or blank — or null.
 */
export function formFamilyOf(code: string): string | null {
  const lines = code.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  if (lines[0]?.trim() === "---") {
    i = lines.findIndex((l, k) => k > 0 && l.trim() === "---") + 1;
    if (i === 0) return null;
  }
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith("%%")) continue;
    return FORM_HEADERS.find(([re]) => re.test(t))?.[1] ?? null;
  }
  return null;
}

export class UnsupportedDiagramError extends Error {
  /**
   * `invalid`: the file is one of the families edited beside Mermaid's
   * drawing (gantt, pie, …) but Mermaid refused it, with this message. The
   * family is still known — so its editor stays open to fix it with — and
   * the drawing is not.
   */
  constructor(
    readonly diagramType: string,
    readonly invalid?: string,
  ) {
    super(
      `Unsupported diagram type "${diagramType}". Visual editing supports: flowchart, stateDiagram-v2, erDiagram, classDiagram, sequenceDiagram, architecture-beta, C4, requirementDiagram, mindmap, timeline, kanban, sankey-beta.`,
    );
    this.name = "UnsupportedDiagramError";
  }
}
import { edgeColors, resolvedTheme } from "../edgeTheme";
import { onCanvas } from "../render/ground";
import { markerId } from "../render/markers";
import { FLOW_DASH, FLOW_SECONDS, headScale, linkPaint, linkWeight } from "./linkStyle";

export interface ParsedDiagram {
  kind: DiagramKind;
  direction: Direction;
  /** Bare nodes at (0,0); the store assigns positions. */
  nodes: AnyNode[];
  edges: FlowEdge[];
  /** classDef definitions (flowchart and requirement). */
  classDefs: ClassDefs;
  /** Non-fatal notice, e.g. constructs the canvas cannot edit yet. */
  warning?: string;
  /** Sequence only: the ordered statement stream (messages, notes, blocks). */
  items?: SeqItem[];
  /** C4 only: which C4 statement opened the diagram (C4Context, …). */
  c4Flavor?: string;
  /** Diagram title (C4 only for now). */
  title?: string;
  /** Accessibility title/description — supported by every mermaid kind. */
  accTitle?: string;
  accDescr?: string;
}

export async function parseDiagram(code: string): Promise<ParsedDiagram> {
  await readFormulas(code);
  return withMermaid((mermaid) => parseDiagramLocked(mermaid, code));
}

async function parseDiagramLocked(
  mermaid: Awaited<ReturnType<typeof getMermaid>>,
  code: string,
): Promise<ParsedDiagram> {
  let diagram: MermaidRead;
  try {
    diagram = await readMermaid(mermaid, code);
  } catch (err) {
    // Mermaid builds some families' content while it parses, and throws for
    // what it cannot build — a git graph's merge of a branch into itself —
    // before saying what the file is. For a family Archyne edits as a list,
    // that is a mistake to show in its editor, not a file of no known kind.
    const family = formFamilyOf(code);
    if (family) {
      throw new UnsupportedDiagramError(
        family,
        err instanceof Error ? err.message : String(err),
      );
    }
    throw err;
  }
  const { type = "", db } = diagram;
  const direction = normalizeDirection(db.getDirection?.());
  const accTitle = String(db.getAccTitle?.() ?? "");
  const accDescr = String(db.getAccDescription?.() ?? "");
  // Several families are laid out as they are read, to the width of their words.
  const face = diagramFont(code);

  let kind: DiagramKind;
  let parsed: {
    nodes: AnyNode[];
    edges: FlowEdge[];
    classDefs?: ClassDefs;
    warning?: string;
    c4Flavor?: string;
    title?: string;
    items?: SeqItem[];
  };
  if (/^(flowchart|graph)/.test(type)) {
    kind = "flowchart";
    parsed = parseFlowchart(db);
  } else if (type.startsWith("stateDiagram")) {
    kind = "state";
    parsed = parseState(db);
  } else if (type === "er" || type === "erDiagram") {
    kind = "er";
    parsed = parseEr(db);
  } else if (type === "class" || type.startsWith("classDiagram")) {
    kind = "class";
    parsed = parseClass(db);
  } else if (type === "sequence" || type.startsWith("sequenceDiagram")) {
    kind = "sequence";
    parsed = parseSequence(db);
  } else if (type === "architecture") {
    kind = "architecture";
    parsed = parseArchitecture(db);
  } else if (type === "c4") {
    kind = "c4";
    parsed = parseC4(db);
  } else if (type === "requirement" || type.startsWith("requirementDiagram")) {
    kind = "requirement";
    parsed = parseRequirement(db);
  } else if (type === "mindmap") {
    kind = "mindmap";
    const own = await loadMindmap();
    parsed = inFace(face, () => own.parseMindmap(db, code));
  } else if (type === "timeline") {
    kind = "timeline";
    const own = await loadTimeline();
    parsed = inFace(face, () => own.parseTimeline(db, code));
  } else if (type === "kanban") {
    kind = "kanban";
    const own = await loadKanban();
    parsed = inFace(face, () => own.parseKanban(db, code));
  } else if (type === "sankey") {
    kind = "sankey";
    const own = await loadSankey();
    parsed = inFace(face, () => own.parseSankey(code));
  } else if (type === "gitGraph") {
    kind = "gitgraph";
    const own = await loadGitGraph();
    parsed = inFace(face, () => own.parseGitGraph(code));
  } else if (type === "block") {
    kind = "block";
    const own = await loadBlock();
    parsed = inFace(face, () => own.parseBlock(code));
  } else if (type === "ishikawa") {
    kind = "ishikawa";
    const own = await loadIshikawa();
    parsed = inFace(face, () => own.parseIshikawa(code));
  } else if (Object.hasOwn(FAMILY_OF_TYPE, type)) {
    kind = FAMILY_OF_TYPE[type];
    const own = await loadFamily(kind);
    parsed = inFace(face, () => own.parse(code, db));
  } else if (type === "eventmodeling") {
    kind = "eventmodeling";
    const own = await loadEventModeling();
    parsed = inFace(face, () => own.parseEventModeling(code));
  } else if (type === "agentflow") {
    // The flowchart grammar under another header, its groups `flow … end`.
    kind = "agentflow";
    parsed = parseFlowchart(db, code);
  } else if (type === "swimlane") {
    // The flowchart grammar under another header; the lanes are its subgraphs.
    kind = "swimlane";
    parsed = parseFlowchart(db);
  } else if (type === "usecase") {
    kind = "usecase";
    const own = await loadUsecase();
    parsed = inFace(face, () => own.parseUsecase(db as never, code));
  } else {
    throw new UnsupportedDiagramError(type);
  }

  let nodes = parsed.nodes.map((n) =>
    n.type === "group" ? n : { ...n, data: { ...n.data, direction } },
  ) as AnyNode[];
  if (/\b(click|link)\s/i.test(code)) {
    nodes = (await import("./clicks")).withClicks(code, kind, nodes);
  }
  const edges = numberSteps(parsed.edges, parsed.c4Flavor).map((e) =>
    presentEdge(kind, e, parsed.classDefs),
  );
  return {
    kind,
    direction,
    nodes,
    edges,
    classDefs: parsed.classDefs ?? {},
    ...(parsed.warning ? { warning: parsed.warning } : {}),
    ...(parsed.items ? { items: parsed.items } : {}),
    ...(parsed.c4Flavor ? { c4Flavor: parsed.c4Flavor } : {}),
    ...(parsed.title ? { title: parsed.title } : {}),
    ...(accTitle ? { accTitle } : {}),
    ...(accDescr ? { accDescr } : {}),
  };
}

export interface SerializeDiagramOptions {
  kind: DiagramKind;
  direction: Direction;
  nodes: AnyNode[];
  edges: FlowEdge[];
  positions?: PositionMap;
  classDefs?: ClassDefs;
  c4Flavor?: string;
  title?: string;
  accTitle?: string;
  accDescr?: string;
  items?: SeqItem[];
}

/**
 * The relationships of a C4 dynamic diagram with the number each has. They are
 * steps, and Mermaid numbers them by the order they are written in; every other
 * C4 diagram has none. The same list comes back when nothing has changed.
 */
export function numberSteps(edges: FlowEdge[], flavor: string | undefined): FlowEdge[] {
  if (flavor !== "C4Dynamic") return edges;
  const numbered = edges.map((e, i) =>
    e.data?.c4 && e.data.c4.step !== i + 1
      ? { ...e, data: { ...e.data, c4: { ...e.data.c4, step: i + 1 } } }
      : e,
  );
  return numbered.some((e, i) => e !== edges[i]) ? numbered : edges;
}

export function serializeDiagram({
  kind,
  direction,
  nodes,
  edges,
  positions,
  classDefs,
  c4Flavor,
  title,
  accTitle,
  accDescr,
  items,
}: SerializeDiagramOptions): string {
  let out: string;
  switch (kind) {
    case "flowchart":
      out = serializeFlowchart(direction, nodes, edges, classDefs);
      break;
    case "state":
      out = serializeState(direction, nodes, edges, classDefs);
      break;
    case "er":
      out = serializeEr(direction, nodes, edges, classDefs);
      break;
    case "class":
      out = serializeClass(direction, nodes, edges, classDefs);
      break;
    case "sequence":
      out = serializeSequence(nodes, edges, items);
      break;
    case "architecture":
      out = serializeArchitecture(nodes, edges);
      break;
    case "c4":
      out = serializeC4(nodes, edges, c4Flavor, title);
      break;
    case "requirement":
      out = serializeRequirement(direction, nodes, edges, classDefs);
      break;
    case "mindmap": {
      const mindmap = mindmapModule();
      if (!mindmap) throw new Error("A mindmap was serialized before one was parsed");
      out = mindmap.serializeMindmap(nodes, edges);
      break;
    }
    case "timeline": {
      const timeline = timelineModule();
      if (!timeline) throw new Error("A timeline was serialized before one was parsed");
      out = timeline.serializeTimeline(nodes, title, direction);
      break;
    }
    case "kanban": {
      const kanban = kanbanModule();
      if (!kanban) throw new Error("A board was serialized before one was parsed");
      out = kanban.serializeKanban(nodes);
      break;
    }
    case "ishikawa": {
      const ishikawa = ishikawaModule();
      if (!ishikawa) throw new Error("A fishbone was serialized before one was parsed");
      out = ishikawa.serializeIshikawa(nodes);
      break;
    }
    default: {
      const family = familyModule(kind);
      if (!family) throw new Error(`A ${kind} was serialized before one was parsed`);
      out = family.serialize(nodes, edges);
      break;
    }
    case "eventmodeling": {
      const em = eventModelingModule();
      if (!em) throw new Error("An event model was serialized before one was parsed");
      out = em.serializeEventModeling(nodes, edges);
      break;
    }
    case "agentflow":
      // A flowchart, written under its own header, its groups `flow`.
      out = serializeFlowchart(direction, nodes, edges, classDefs)
        .replace(/^flowchart (\w+)/, "agentflow $1")
        .replace(/^(\s*)subgraph\b/gm, "$1flow");
      break;
    case "swimlane":
      // A flowchart, written under its own header — the direction on it.
      out = serializeFlowchart(direction, nodes, edges, classDefs).replace(
        /^flowchart (\w+)/,
        (_, d: string) => (d === "TB" || d === "TD" ? "swimlane-beta" : `swimlane-beta ${d}`),
      );
      break;
    case "usecase": {
      const usecase = usecaseModule();
      if (!usecase) throw new Error("A use case diagram was serialized before one was parsed");
      // Without its last newline, as the other writers give theirs: the
      // positions comment goes on the next line, not after a blank one that a
      // drag, rewriting the comment alone, would then take away.
      out = usecase.serializeUsecase(nodes, edges, direction).replace(/\n+$/, "");
      break;
    }
    case "block": {
      const block = blockModule();
      if (!block) throw new Error("A block diagram was serialized before one was parsed");
      out = block.serializeBlock(nodes, edges);
      break;
    }
    case "gitgraph": {
      const git = gitGraphModule();
      if (!git) throw new Error("A git graph was serialized before one was parsed");
      out = git.serializeGitGraph(nodes, direction);
      break;
    }
    case "sankey": {
      const sankey = sankeyModule();
      if (!sankey) throw new Error("A sankey diagram was serialized before one was parsed");
      out = sankey.serializeSankey(nodes, edges);
      break;
    }
  }
  // The families written into their own text keep what it said, the acc
  // lines included; they are written afresh below, so the old ones go.
  if (kind === "gitgraph" || kind === "block" || kind === "usecase" || isFamily(kind)) {
    out = out.replace(/^[ \t]*acc(Title|Descr)[ \t]*:.*\n?/gm, "");
  }
  // acc statements are valid right after the header in every kind.
  const accLines = [
    ...(accTitle ? [`  accTitle: ${accTitle.replace(/\n/g, " ")}`] : []),
    // More than one line needs the braces, which a `}` would close.
    ...(accDescr
      ? accDescr.includes("\n")
        ? [
            "  accDescr {",
            ...accDescr
              .replace(/}/g, ")")
              .split("\n")
              .map((l) => `    ${l.trim()}`),
            "  }",
          ]
        : [`  accDescr: ${accDescr}`]
      : []),
  ];
  if (accLines.length > 0) {
    const lines = out.split("\n");
    lines.splice(1, 0, ...accLines);
    out = lines.join("\n");
  }
  // A mindmap, a timeline, a board and a sankey diagram are laid out from
  // their structure every time, so there is no arrangement of their own to keep.
  if (!laidOutFromOrder(kind) && positions && Object.keys(positions).length > 0) {
    out += `\n${positionsLine(positions)}\n`;
  }
  return out;
}

/* ---------- visual presentation of edges ---------- */

// Plain marker ids: React Flow wraps string markers in url(#…) itself.
const ER_MARKER: Record<string, string> = {
  ONLY_ONE: "er-one",
  ZERO_OR_ONE: "er-zero-one",
  ZERO_OR_MORE: "er-zero-more",
  ONE_OR_MORE: "er-one-more",
};

const CLS_MARKER: Record<string, string | undefined> = {
  none: undefined,
  extension: "cls-extension",
  composition: "cls-composition",
  aggregation: "cls-aggregation",
  dependency: "cls-dependency",
  lollipop: "uc-circle",
};

const SEQ_MARKER: Record<string, string | undefined> = {
  ">>": "seq-arrow",
  ">": "seq-open",
  x: "seq-cross",
  ")": "seq-open",
};

/** Compute label/style/markers for an edge from its semantic data. */
export function presentEdge(kind: DiagramKind, e: FlowEdge, classDefs?: ClassDefs): FlowEdge {
  // The families in model/families.ts give their edges as they are drawn.
  if (isFamily(kind)) return e;
  const d: FlowEdgeData = e.data ?? { label: "" };
  const pal = edgeColors();
  // Colors are explicit (not CSS vars): captured exports can't resolve
  // custom properties on SVG elements.
  const base: FlowEdge = {
    ...e,
    // `routed` draws the smooth-step path unchanged until a corner is put in
    // it, and it is the default so that the handles for putting the first
    // corner in are there to begin with. Sequence messages override this
    // below: the overlay owns their geometry.
    type: "routed",
    label: d.label || undefined,
    // Both markers are cleared here rather than left to each branch to
    // remember. Presenting spreads the edge it is handed, so whatever the
    // last pass drew is still on it, and a branch that adds a marker only
    // when it wants one has no way to take one off: unticking "arrowheads at
    // both ends" left the second head exactly where it was. Every branch
    // below sets `markerEnd`, and the ones that want a head at the start set
    // `markerStart` — so starting from nothing is enough.
    markerStart: undefined,
    markerEnd: undefined,
    labelStyle: undefined,
  };

  // A mindmap's links are the tree itself: no heads, no labels, drawn as
  // curves by their own edge type in the colour of their branch.
  // Not selectable or deletable either: a link in a tree is changed by
  // moving the branch, and deleting one alone would orphan a branch.
  // A sankey flow is a band, drawn by its own edge type from where the
  // layout put it; its value is in the inspector, not on a label.
  // A git graph's links are its history: not picked, not deleted — a
  // commit is — and drawn by their own type between commits' centres.
  // A use case diagram's relationships, as Mermaid draws each: an
  // association with the head its arrow names, an include or extend dashed
  // with an open head and its keyword, a generalization's hollow triangle,
  // and a note's dotted line.
  if (kind === "usecase" && d.uc) {
    const stroke = { stroke: pal.stroke, strokeWidth: 1.5 };
    const closed = { type: ARROW_CLOSED, width: 18, height: 18, color: pal.stroke };
    switch (d.uc.rel) {
      case "note":
        return {
          ...base,
          label: undefined,
          selectable: false,
          deletable: false,
          style: { ...stroke, strokeDasharray: "3 3" },
        };
      case "include":
      case "extend":
        return {
          ...base,
          label: `«${d.uc.rel}»`,
          style: { ...stroke, strokeDasharray: "6 4" },
          markerEnd: "seq-open",
        };
      case "generalization":
        return { ...base, style: stroke, markerEnd: "cls-extension" };
      default: {
        const head = (n: number) =>
          n === 0 || n === 1
            ? closed
            : n === 3 || n === 5
              ? "uc-circle"
              : n === 4 || n === 6
                ? "seq-cross"
                : undefined;
        const t = d.uc.arrowType;
        return {
          ...base,
          style: stroke,
          ...(t === 1 || t === 5 || t === 6
            ? { markerStart: head(t) }
            : { markerEnd: head(t) }),
        };
      }
    }
  }

  if (kind === "eventmodeling") {
    // Its line is worked out from the frames (render/eventmodeling.ts); a
    // relation drawn from the order is not written, so not picked or deleted.
    const written = d.em?.explicit !== false;
    return {
      ...base,
      type: "emrel",
      label: undefined,
      sourceHandle: "s",
      targetHandle: "t",
      ...(written ? {} : { selectable: false, focusable: false, deletable: false }),
    };
  }

  if (kind === "gitgraph") {
    return {
      ...base,
      type: "gtlink",
      label: undefined,
      selectable: false,
      focusable: false,
      deletable: false,
      sourceHandle: "c",
      targetHandle: "c",
    };
  }

  if (kind === "sankey") {
    // Leaving the right of a bar, arriving at the left of another: the
    // handles are named, so a flow names them too or is not drawn at all.
    return { ...base, type: "skflow", label: undefined, sourceHandle: "R", targetHandle: "L" };
  }

  if (kind === "mindmap") {
    return {
      ...base,
      type: "mindmap",
      label: undefined,
      selectable: false,
      focusable: false,
      deletable: false,
    };
  }

  if (kind === "architecture" && d.arch) {
    return {
      ...base,
      style: { stroke: pal.stroke, strokeWidth: 1.5 },
      markerStart: d.arch.lhsInto ? "seq-arrow" : undefined,
      markerEnd: d.arch.rhsInto ? "seq-arrow" : undefined,
    };
  }
  if (kind === "c4" && d.c4) {
    return {
      ...base,
      label:
        [d.c4.step ? `${d.c4.step}:` : "", d.label ?? "", d.c4.techn ? `[${d.c4.techn}]` : ""]
          .filter(Boolean)
          .join(" ") || undefined,
      style: { stroke: pal.stroke, strokeWidth: 1.5, strokeDasharray: "6 4" },
      markerEnd: { type: ARROW_CLOSED, width: 18, height: 18, color: pal.stroke },
      ...(d.c4.relType === "birel"
        ? {
            markerStart: {
              type: ARROW_CLOSED,
              width: 18,
              height: 18,
              color: pal.stroke,
            },
          }
        : {}),
    };
  }
  if (kind === "requirement" && d.req) {
    // The relationship *is* the label: SysML writes it in guillemets on the
    // line, and mermaid's syntax has no room for any other text there.
    const contains = d.req.rel === "contains";
    return {
      ...base,
      label: `«${d.req.rel}»`,
      style: {
        stroke: pal.stroke,
        strokeWidth: 1.5,
        // Containment is a solid line with a crosshair at the container;
        // every other relationship is a dashed dependency with an open head.
        ...(contains ? {} : { strokeDasharray: "6 4" }),
      },
      ...(contains ? { markerStart: "req-contains" } : { markerEnd: "seq-open" }),
    };
  }
  if (kind === "sequence" && d.seq) {
    const op = d.seq.op;
    const head = op.endsWith(">>")
      ? ">>"
      : op.endsWith(")")
        ? ")"
        : op.endsWith("x")
          ? "x"
          : ">";
    return {
      ...base,
      type: "message",
      label: undefined, // the message edge draws its own label
      style: {
        stroke: pal.stroke,
        strokeWidth: 1.5,
        ...(op.startsWith("--") ? { strokeDasharray: "6 4" } : {}),
      },
      markerEnd: SEQ_MARKER[head],
    };
  }

  if (kind === "er" && d.er) {
    return {
      ...base,
      style: {
        stroke: pal.stroke,
        strokeWidth: 1.5,
        ...(d.er.identifying ? {} : { strokeDasharray: "6 4" }),
      },
      // In `A |x--y| B` syntax the marker next to A is cardB, next to B is cardA.
      markerStart: ER_MARKER[d.er.cardB],
      markerEnd: ER_MARKER[d.er.cardA],
    };
  }
  if (kind === "class" && d.cls) {
    return {
      ...base,
      style: {
        stroke: pal.stroke,
        strokeWidth: 1.5,
        ...(d.cls.dotted ? { strokeDasharray: "6 4" } : {}),
      },
      markerStart: CLS_MARKER[d.cls.left],
      markerEnd: CLS_MARKER[d.cls.right],
    };
  }
  if (kind === "state") {
    return {
      ...base,
      style: { stroke: pal.stroke, strokeWidth: 1.5 },
      markerEnd: { type: ARROW_CLOSED, width: 18, height: 18, color: pal.stroke },
    };
  }
  // flowchart
  // `a ~~~ b` is not drawn, only laid out by. Here it is a faint row of dots,
  // so that it can be picked and changed; an export leaves it out.
  if (d.stroke === "invisible") {
    return {
      ...base,
      style: { stroke: pal.stroke, strokeWidth: 1.5, strokeDasharray: "1 6", opacity: 0.5 },
    };
  }
  const paint = linkPaint(d, classDefs);
  const weight = paint.width ?? linkWeight(d);
  const scale = headScale(weight);
  const dash = paint.flow
    ? FLOW_DASH
    : (paint.dash ?? (d.stroke === "dotted" ? "6 4" : undefined));
  const flowMarker =
    d.arrow === "arrow_open"
      ? undefined
      : d.arrow === "arrow_circle" || d.arrow === "arrow_cross"
        ? markerId(d.arrow === "arrow_circle" ? "flow-circle" : "seq-cross", {
            colour: paint.stroke,
            scale,
          })
        : {
            type: ARROW_CLOSED,
            width: 18 * scale,
            height: 18 * scale,
            color: paint.stroke ?? pal.stroke,
          };
  // A label's colour is chosen for the page it was written for, as a node's is.
  const { color } = onCanvas({ color: paint.color }, resolvedTheme() === "dark", true);
  return {
    ...base,
    ...(color ? { labelStyle: { color } } : {}),
    style: {
      stroke: paint.stroke ?? pal.stroke,
      strokeWidth: weight,
      ...(dash ? { strokeDasharray: dash } : {}),
      ...(paint.opacity ? { opacity: paint.opacity } : {}),
      ...(paint.flow
        ? {
            strokeLinecap: "round" as const,
            animation: `link-flow ${FLOW_SECONDS[paint.flow]}s linear infinite`,
          }
        : {}),
    },
    markerEnd: flowMarker,
    ...(d.both ? { markerStart: flowMarker } : {}),
  };
}

/** Default data for an edge drawn on the canvas, per diagram kind. */
export function defaultEdgeData(kind: DiagramKind): FlowEdgeData {
  switch (kind) {
    case "flowchart":
      return { label: "", stroke: "normal", arrow: "arrow_point" };
    case "state":
      return { label: "" };
    case "er":
      return { label: "", er: { cardA: "ZERO_OR_MORE", cardB: "ONLY_ONE", identifying: true } };
    case "class":
      return { label: "", cls: { left: "none", right: "dependency", dotted: false } };
    case "sequence":
      return { label: "message", seq: { op: "->>" } };
    case "architecture":
      return {
        label: "",
        arch: {
          lhsDir: "R",
          rhsDir: "L",
          lhsInto: false,
          rhsInto: true,
          lhsGroup: false,
          rhsGroup: false,
        },
      };
    case "c4":
      return { label: "Uses", c4: { relType: "rel", techn: "" } };
    case "requirement":
      return { label: "", req: { rel: "satisfies" } };
    case "mindmap":
    case "timeline":
    case "kanban":
      return { label: "" };
    case "gitgraph":
      return { label: "" };
    case "block":
      return { label: "", stroke: "normal", arrow: "arrow_point" };
    case "usecase":
      return { label: "", uc: { rel: "association", arrowType: 0 } };
    case "swimlane":
    case "agentflow":
      return { label: "", stroke: "normal", arrow: "arrow_point" };
    case "ishikawa":
      return { label: "" };
    case "eventmodeling":
      return { label: "", em: { explicit: true } };
    default:
      return { label: "" };
    case "sankey":
      return { label: "", sk: { value: "10" } };
  }
}
