import type { Node, Edge } from "@xyflow/react";
import type { EdgeStyle } from "./edgeStyle";
import type { NodeStyle } from "./nodeStyle";
import type { XyBack, XyScale } from "../render/xychart";

/** Diagram families the editor supports on the shared canvas. */
export type DiagramKind =
  | "flowchart"
  | "state"
  | "er"
  | "class"
  | "sequence"
  | "architecture"
  | "c4"
  | "requirement"
  | "mindmap"
  | "timeline"
  | "kanban"
  | "sankey"
  | "gitgraph"
  | "block"
  | "usecase"
  | "swimlane"
  | "ishikawa"
  | "eventmodeling"
  | "agentflow"
  | "gantt"
  | "wardley"
  | "quadrant"
  | "packet"
  | "treemap"
  | "treeview"
  | "venn"
  | "cynefin"
  | "railroad"
  | "pie"
  | "xychart"
  | "radar"
  | "journey";

/** Mermaid direction. */
export type Direction = "TD" | "TB" | "LR" | "RL" | "BT";

/**
 * Flowchart node shapes, named exactly as mermaid's flowchart parser names
 * vertex types so import/export round-trips without a mapping table.
 */
export const SHAPES = [
  "square",
  "round",
  "stadium",
  "subroutine",
  "cylinder",
  "circle",
  "doublecircle",
  "diamond",
  "hexagon",
  "odd",
  "trapezoid",
  "inv_trapezoid",
  "lean_right",
  "lean_left",
] as const;

/**
 * The shapes with no brackets, only `@{ shape: … }`, by Mermaid's short name;
 * its other names for them are in `shapeNames.ts`. Ordered as they are offered.
 */
export const MORE_SHAPES = [
  ...["doc", "docs", "lin-doc", "tag-doc", "notch-rect", "flag"],
  ...["lin-rect", "div-rect", "st-rect", "tag-rect", "win-pane", "sl-rect"],
  ...["bow-rect", "delay", "curv-trap", "notch-pent", "tri", "flip-tri"],
  ...["h-cyl", "lin-cyl", "datastore", "bucket", "folder", "console", "browser"],
  ...["person", "cloud", "bang", "text", "brace", "brace-r", "braces"],
  ...["sm-circ", "fr-circ", "f-circ", "cross-circ", "fork", "hourglass", "bolt"],
] as const;

export type NamedShape = (typeof MORE_SHAPES)[number];
export type Shape = (typeof SHAPES)[number] | NamedShape;

/** `invisible` is `a ~~~ b`: a link that only pulls two nodes together. */
export type EdgeStroke = "normal" | "dotted" | "thick" | "invisible";
export type ArrowType = "arrow_point" | "arrow_open" | "arrow_circle" | "arrow_cross";

/** State diagram node roles. */
export type StateType = "normal" | "start" | "end" | "choice" | "fork" | "join";

/** ER entity attribute, matching mermaid's parsed shape. */
export interface EntityAttr {
  type: string;
  name: string;
  keys: string[];
  comment: string;
}

/** ER relationship cardinalities, named as mermaid names them. */
export const ER_CARDS = ["ONLY_ONE", "ZERO_OR_ONE", "ZERO_OR_MORE", "ONE_OR_MORE"] as const;
export type ErCard = (typeof ER_CARDS)[number];
export const ER_CARD_LABELS: Record<ErCard, string> = {
  ONLY_ONE: "exactly 1",
  ZERO_OR_ONE: "0 or 1",
  ZERO_OR_MORE: "0..N",
  ONE_OR_MORE: "1..N",
};

/** Class relation end markers. */
export const CLASS_MARKERS = [
  "none",
  "extension",
  "composition",
  "aggregation",
  "dependency",
] as const;
/** `lollipop` is `bar ()-- A`, read from a file and not offered to choose. */
export type ClassMarker = (typeof CLASS_MARKERS)[number] | "lollipop";

/* ---------- node data ---------- */

/**
 * How big a picture on a node is drawn, in pixels, when nobody has said.
 *
 * A real number rather than "whatever the file says", because the file often
 * says nothing and the two renderers disagree about what that means: the
 * canvas fits the picture into the shape, while mermaid falls back to the
 * SVG's own intrinsic size — which for an icon set is around 16px.
 */
export const IMG_SIZE = 60;

/**
 * The type size a node label is drawn at when nobody has chosen one, in
 * pixels.
 *
 * Kept in step with `.shape-label` in the stylesheet by hand, there being no
 * import between the two. The inspector needs the number to know when a size
 * has stopped being a choice: back at the default, the `font-size`
 * declaration comes out of the file rather than being written down.
 */
export const LABEL_SIZE = 12;

/** What a node opens when it is clicked: see model/clicks.ts. */
export interface NodeLink {
  href: string;
  /** Said while the pointer is over the node. */
  tip?: string;
  /** Where it opens; unsaid, a flowchart's in the same tab, a class's in a new one. */
  target?: "_self" | "_blank" | "_parent" | "_top";
}

export interface ShapeNodeData extends Record<string, unknown> {
  label: string;
  /**
   * The label is a Mermaid markdown string — written ``"`…`"`` — whose
   * `**bold**`, `_italic_` and line breaks are drawn rather than shown.
   */
  markdown?: boolean;
  shape: Shape;
  direction: Direction;
  /** classDef names assigned via `class a,b name` or `a:::name`. */
  classes?: string[];
  /** Inline styles from a `style <id> ...` statement, e.g. "fill:#f9f". */
  styles?: string[];
  /**
   * A picture drawn on the node, as a URL — mermaid's image shape:
   *
   *   A@{ img: "https://…/aws.svg", label: "AWS", pos: "t", w: 60, h: 60 }
   *
   * The one form of icon that survives leaving Archyne. Every other kind is
   * a *name* that the tool doing the drawing must already have a pack for,
   * and the official Mermaid Live Editor registers none — so `logos:aws`
   * renders there as a "?" box while this renders as the logo.
   */
  img?: string;
  /** Which side of the picture the label sits on. Mermaid's default is "b". */
  imgPos?: "t" | "b";
  /** The size mermaid draws the picture at, in pixels. Default IMG_SIZE. */
  imgWidth?: number;
  imgHeight?: number;
  link?: NodeLink;
  /**
   * Mermaid's `constraint: "on"`, which fixes the aspect ratio.
   *
   * Read on import, but not consulted when drawing or when writing an `img`
   * node back out: the canvas fits every picture with `object-fit: contain`,
   * so aspect ratio is always kept here, and the serializer says so. See
   * `pictureDecl` in `kinds/flowchart.ts` for why leaving it off is not an
   * option.
   */
  imgConstrained?: boolean;
  /**
   * Mermaid's `icon:` form: the node is an icon by its name in a set, drawn as
   * `render/iconNode.ts` lays it out. Read, drawn and changed, but the palette
   * makes an `img` instead: a name needs a pack the reader may not have.
   */
  icon?: string;
  /**
   * The name an `@{ shape: … }` gave the shape, when it is not the model's
   * (`database`), or one the canvas has no drawing of (`bpmn-start`, drawn as
   * a box). Written back as it was while the shape stays the one it names.
   */
  extShape?: string;
  /** The outline Mermaid puts behind an `icon:` picture (`form: "circle"`). */
  iconForm?: string;
  /**
   * What an `@{ … }` said that nothing here draws (`step`, an agent flow's
   * `model`), written back as it was.
   */
  meta?: Record<string, unknown>;
  /**
   * Agent flows: what the file calls the shape (`shape: task`), which says
   * what a step does and not only how it looks. Gone once another is chosen.
   */
  role?: { name: string; shape: Shape };
  /** Agent flows: declared with `connector`. */
  connector?: boolean;
  /** Agent flows: named inside a `global … end` block. */
  global?: boolean;
}

/** classDef name → style declarations ("fill:#f9f", "stroke:#333", …). */
export type ClassDefs = Record<string, string[]>;

export interface StateNodeData extends Record<string, unknown> {
  label: string;
  /**
   * Inline styles from a `style <id> ...` statement, e.g. "fill:#f9f".
   *
   * The same field, spelled the same way, as a flowchart shape's: mermaid
   * takes `style` in this family too, and a colour chosen here is a colour
   * every reader of the file draws with. Only the ones the diagram itself
   * can carry — `architecture-beta` has no `style` statement at all, which
   * is why a service has no such field to offer.
   */
  styles?: string[];
  /** classDef names: `a:::hot`, `class a hot`. */
  classes?: string[];
  /** `a : one` then `a : two`: the lines after the first. */
  more?: string[];
  link?: NodeLink;
  stateType: StateType;
  direction: Direction;
}

export interface EntityNodeData extends Record<string, unknown> {
  label: string;
  /**
   * Inline styles from a `style <id> ...` statement, e.g. "fill:#f9f".
   *
   * The same field, spelled the same way, as a flowchart shape's: mermaid
   * takes `style` in this family too, and a colour chosen here is a colour
   * every reader of the file draws with. Only the ones the diagram itself
   * can carry — `architecture-beta` has no `style` statement at all, which
   * is why a service has no such field to offer.
   */
  styles?: string[];
  /** classDef names: `a:::hot`, `class a hot`. */
  classes?: string[];
  attributes: EntityAttr[];
  direction: Direction;
}

export interface ClassNodeData extends Record<string, unknown> {
  label: string;
  /**
   * Inline styles from a `style <id> ...` statement, e.g. "fill:#f9f".
   *
   * The same field, spelled the same way, as a flowchart shape's: mermaid
   * takes `style` in this family too, and a colour chosen here is a colour
   * every reader of the file draws with. Only the ones the diagram itself
   * can carry — `architecture-beta` has no `style` statement at all, which
   * is why a service has no such field to offer.
   */
  styles?: string[];
  /** classDef names: `class A:::hot`, `cssClass "A" hot`. */
  classes?: string[];
  members: string[];
  methods: string[];
  /** <<interface>>, <<abstract>>, … */
  annotations: string[];
  link?: NodeLink;
  /**
   * The interface at the end of a lollipop (`bar ()-- A`). It is named only
   * there: the file declares no class of that name.
   */
  lollipop?: boolean;
  /** Generic parameter, e.g. "T" for List~T~. */
  generic?: string;
  direction: Direction;
}

/** Sequence-diagram message operators, as written in the syntax. */
export const SEQ_OPS = ["->>", "-->>", "->", "-->", "-x", "--x", "-)", "--)"] as const;
export type SeqOp = (typeof SEQ_OPS)[number];
export const SEQ_OP_LABELS: Record<SeqOp, string> = {
  "->>": "Solid arrow",
  "-->>": "Dotted arrow",
  "->": "Solid open",
  "-->": "Dotted open",
  "-x": "Solid cross",
  "--x": "Dotted cross",
  "-)": "Async",
  "--)": "Dotted async",
};

/** One row of a sequence diagram, in order. Messages reference edges. */
export type SeqItem =
  | { kind: "message"; edgeId: string }
  | {
      kind: "note";
      placement: "left" | "right" | "over";
      a: string;
      b?: string;
      text: string;
      /** `wrap:` or `nowrap:` in front of the text. */
      wrap?: boolean;
    }
  | { kind: "block"; op: string; label: string }
  | { kind: "divider"; op: string; label: string }
  | { kind: "end" }
  | { kind: "active"; on: boolean; actor: string }
  /** `args` is what follows the keyword: `10 5` (start, step) or `off`. */
  | { kind: "autonumber"; args?: string };

/** Free-floating note (class diagrams), optionally attached to a class. */
export interface NoteNodeData extends Record<string, unknown> {
  text: string;
  target?: string;
  direction: Direction;
}

export interface ParticipantNodeData extends Record<string, unknown> {
  label: string;
  ptype: "participant" | "actor";
  /** `participant A@{ "type": "database" }`: a symbol the canvas has no drawing of. */
  symbol?: string;
  /** `as wrap:A long name`. */
  wrap?: boolean;
  /** Written `create participant A`, just before the message that makes it. */
  created?: boolean;
  /** Written `destroy A`, just before its last message. */
  destroyed?: boolean;
  /** The `box … end` it is declared in; one object, shared by its members. */
  box?: SeqBox;
  direction: Direction;
}

/** A coloured box around some participants. */
export interface SeqBox {
  /** Position among the file's boxes: two may share a name. */
  index: number;
  name: string;
  /** `transparent` when the file gave no colour. */
  fill: string;
}

export interface GroupNodeData extends Record<string, unknown> {
  label: string;
  /**
   * The label is a Mermaid markdown string — written ``"`…`"`` — whose
   * `**bold**`, `_italic_` and line breaks are drawn rather than shown.
   */
  markdown?: boolean;
  /** Original mermaid subgraph / composite-state id, kept for export. */
  subgraphId: string;
  /** Group icon (architecture diagrams), e.g. "cloud" or "logos:aws-vpc". */
  icon?: string;
  /** C4 boundary type: ENTERPRISE, SYSTEM, CONTAINER. */
  boundaryType?: string;
  /** C4: what else a boundary or a deployment node says. */
  c4?: C4Extra & { techn?: string; descr?: string; nodeType?: string };
  /** classDef names assigned to the group. */
  classes?: string[];
  /** What an `@{ … }` on the group said; see `ShapeNodeData.meta`. */
  meta?: Record<string, unknown>;
  /**
   * State diagrams: one of the regions `--` divides a composite state into.
   * It has no name of its own in the file.
   */
  region?: boolean;
  /** How the container is drawn: dashed by default, solid, or a hairline. */
  style?: NodeStyle;
  /**
   * Its colours, as a flowchart's `style` statement gives them to a subgraph:
   * `fill:#dae8fc`, `stroke:#6c8ebf`, `color:` for its title.
   */
  styles?: string[];
}

/** C4 element node, typed as mermaid's typeC4Shape names them. */
export const C4_SHAPES = [
  "person",
  "external_person",
  "system",
  "external_system",
  "system_db",
  "system_queue",
  "container",
  "external_container",
  "container_db",
  "container_queue",
  "component",
  "external_component",
  "component_db",
  "component_queue",
  "external_system_db",
  "external_system_queue",
  "external_container_db",
  "external_container_queue",
  "external_component_db",
  "external_component_queue",
] as const;
export type C4Shape = (typeof C4_SHAPES)[number];

/**
 * What each C4 shape is called on the node, drawn in guillemets above the name.
 *
 * Here rather than beside the component that draws it because it is a fact
 * about the model, and because measurement needs it too: the tag is a line of
 * text inside the box, so a node's height depends on it, and `measureNode`
 * cannot import a React component to find out what it says. A shape with no
 * entry falls back to its own name.
 */
export const C4_TAGS: Record<string, string> = {
  person: "Person",
  external_person: "Person (ext)",
  system: "System",
  external_system: "System (ext)",
  system_db: "System DB",
  system_queue: "System Queue",
  container: "Container",
  external_container: "Container (ext)",
  container_db: "Container DB",
  container_queue: "Container Queue",
  component: "Component",
  external_component: "Component (ext)",
  component_db: "Component DB",
  component_queue: "Component Queue",
};

export interface C4NodeData extends Record<string, unknown> {
  label: string;
  c4Shape: C4Shape;
  descr: string;
  /** What a container or a component is built with; people and systems have none. */
  techn?: string;
  extra?: C4Extra;
  direction: Direction;
}

/** The named arguments any C4 statement takes: `$tags="v1"`. */
export interface C4Extra {
  sprite?: string;
  tags?: string;
  link?: string;
}

export interface C4EdgeInfo {
  /** mermaid rel type: rel, birel, rel_u, rel_d, rel_l, rel_r, rel_b. */
  relType: string;
  techn: string;
  descr?: string;
  extra?: C4Extra;
  /** A dynamic diagram's: which step it is, by its place among the others. */
  step?: number;
}

/**
 * The SysML requirement family, as mermaid's `requirementDiagram` writes it.
 *
 * The six requirement kinds are named by the keyword that opens their block,
 * not by the "Functional Requirement" mermaid reports them as, so the value is
 * what gets written back. `element` is the seventh: the model element a
 * requirement is satisfied, verified or traced by — a SysML block, a test case,
 * a simulation.
 */
export const REQ_TYPES = [
  "requirement",
  "functionalRequirement",
  "interfaceRequirement",
  "performanceRequirement",
  "physicalRequirement",
  "designConstraint",
  "element",
] as const;
export type ReqType = (typeof REQ_TYPES)[number];

export const REQ_RISKS = ["Low", "Medium", "High"] as const;
export type ReqRisk = (typeof REQ_RISKS)[number];

export const REQ_VERIFY = ["Analysis", "Demonstration", "Inspection", "Test"] as const;
export type ReqVerify = (typeof REQ_VERIFY)[number];

/** The relationships SysML draws between requirements and what meets them. */
export const REQ_RELATIONS = [
  "contains",
  "copies",
  "derives",
  "satisfies",
  "verifies",
  "refines",
  "traces",
] as const;
export type ReqRelation = (typeof REQ_RELATIONS)[number];

/**
 * A requirement, or an element, in one shape.
 *
 * One node type rather than two because they are drawn, measured and edited
 * as the same titled table: what differs is which rows there are. A
 * requirement has an id, a text, a risk and a verification method; an element
 * has a type and a document reference. Every row is optional, because the
 * syntax lets every one be left out — and one left out is not written back.
 */
export interface RequirementNodeData extends Record<string, unknown> {
  label: string;
  reqType: ReqType;
  reqId?: string;
  text?: string;
  risk?: ReqRisk;
  verifyMethod?: ReqVerify;
  /** Element only: what kind of model element it is ("block", "test case"). */
  elementType?: string;
  /** Element only: where it is documented. */
  docRef?: string;
  /** classDef names assigned via `class a name` or `a:::name`. */
  classes?: string[];
  /** Inline styles from a `style <id> ...` statement. */
  styles?: string[];
  direction: Direction;
}

/**
 * The rows a requirement node shows under its title, as label/value pairs.
 *
 * Here rather than beside the component that draws them because measurement
 * and the SVG renderer need the same rows, and neither can import a React
 * component to find out what they are.
 */
export function requirementRows(d: RequirementNodeData): Array<[string, string]> {
  const rows: Array<[string, string | undefined]> =
    d.reqType === "element"
      ? [
          ["Type", d.elementType],
          ["Doc ref", d.docRef],
        ]
      : [
          ["Id", d.reqId],
          ["Text", d.text],
          ["Risk", d.risk],
          ["Verification", d.verifyMethod],
        ];
  return rows.filter((r): r is [string, string] => Boolean(r[1]));
}

/** Architecture-beta service node. */
export interface ServiceNodeData extends Record<string, unknown> {
  label: string;
  /** How it is drawn: a box with the icon inside, or the icon alone. */
  style?: NodeStyle;
  /** Built-in name (cloud, database, disk, internet, server) or iconify "logos:aws-s3". */
  /** `service a "txt"[Label]`: words where the icon would be. */
  iconText?: string;
  icon: string;
  direction: Direction;
}

/** Architecture-beta connection endpoints. */
export type ArchDir = "L" | "R" | "T" | "B";
export interface ArchEdgeInfo {
  lhsDir: ArchDir;
  rhsDir: ArchDir;
  /** Arrow pointing into the lhs / rhs endpoint. */
  lhsInto: boolean;
  rhsInto: boolean;
  /** Endpoint attaches to a group border rather than the node itself. */
  lhsGroup: boolean;
  rhsGroup: boolean;
}

export type ShapeNode = Node<ShapeNodeData, "shape">;
export type StateNode = Node<StateNodeData, "state">;
export type EntityNode = Node<EntityNodeData, "entity">;
export type ClassNode = Node<ClassNodeData, "class">;
export type ParticipantNode = Node<ParticipantNodeData, "participant">;
export type ServiceNode = Node<ServiceNodeData, "service">;
export type JunctionNode = Node<Record<string, unknown>, "junction">;
export type C4Node = Node<C4NodeData, "c4">;
export type RequirementNode = Node<RequirementNodeData, "requirement">;
export type NoteNode = Node<NoteNodeData, "note">;
export type GroupNode = Node<GroupNodeData, "group">;
/**
 * A mindmap node's outline, as Mermaid names its seven: no border (the text,
 * underlined), `[square]`, `(rounded)`, `((circle))`, `)cloud(`, `))bang((`
 * and `{{hexagon}}`.
 */
export const MINDMAP_SHAPES = [
  "default",
  "rect",
  "rounded",
  "circle",
  "cloud",
  "bang",
  "hexagon",
] as const;
export type MindmapShape = (typeof MINDMAP_SHAPES)[number];

export interface MindmapNodeData extends Record<string, unknown> {
  label: string;
  /** See `ShapeNodeData.markdown`. */
  markdown?: boolean;
  shape: MindmapShape;
  /** `::icon(fa fa-book)` — the icon's class list, as written. */
  icon?: string;
  /** `:::urgent big` — CSS classes Mermaid puts on the node. */
  classes?: string[];
  /**
   * The id written before the brackets (`launch((Launch))`). Mermaid does not
   * use it for anything a reader sees; kept so a file keeps its own ids.
   */
  mmId?: string;
  /** 0 for the root. */
  depth: number;
  /** Which first-level branch this is in, for its colour; -1 for the root. */
  branch: number;
  /** The colour the file gives its branch, where it gives it one. */
  own?: string;
  /** A first-level idea read from the file: how many of them there were. */
  among?: number;
}

export type MindmapNode = Node<MindmapNodeData, "mindmap">;

/**
 * A timeline period: the time it names (`2004`, `Q3`, `Launch week`) and the
 * events that happened in it, in order.
 */
export interface TimelinePeriodData extends Record<string, unknown> {
  label: string;
  events: string[];
  /** The id of the section it is in, or null before the first section. */
  section: string | null;
  /**
   * Which section, counting from 0, for its colour; -1 for none. In a
   * timeline with no sections each period has a colour, as if one.
   */
  sectionIndex: number;
  /** The colour the file gives that section, or the period with no sections. */
  own?: string;
  /** How many sections, or periods with no sections, were read with it. */
  among?: number;
  /**
   * Top to bottom, the width of the name column — every period's the same,
   * so the axis runs straight. Worked out when the timeline is read.
   */
  headerW?: number;
  direction?: Direction;
}

/** A timeline section: a named run of consecutive periods. */
export interface TimelineSectionData extends Record<string, unknown> {
  label: string;
  sectionIndex: number;
  /** The colour the file gives it, where it gives it one. */
  own?: string;
  among?: number;
  direction?: Direction;
}

/** The timeline's title, drawn above it. Its text is the diagram's `title`. */
export interface TimelineTitleData extends Record<string, unknown> {
  label: string;
  direction?: Direction;
}

/** Mermaid's four card priorities, in its own spelling. */
export const KANBAN_PRIORITIES = ["Very High", "High", "Low", "Very Low"] as const;
export type KanbanPriority = (typeof KANBAN_PRIORITIES)[number];

/** A kanban column: a named list of cards. */
export interface KanbanColumnData extends Record<string, unknown> {
  label: string;
  /** The id written before the brackets, when the file had one. */
  kbId?: string;
  /** The file wrote it bare (`Todo`), not bracketed (`[Todo]`). */
  bare?: boolean;
  index: number;
  /** How many cards it holds, for its header; worked out on reading, never written. */
  count?: number;
  direction?: Direction;
}

/** A kanban card, and what Mermaid can say about it. */
export interface KanbanCardData extends Record<string, unknown> {
  label: string;
  kbId?: string;
  bare?: boolean;
  /** The id of the column it is in. */
  column: string;
  assigned?: string;
  ticket?: string;
  priority?: KanbanPriority;
  direction?: Direction;
}

export type KanbanColumnNode = Node<KanbanColumnData, "kbcolumn">;
export type KanbanCardNode = Node<KanbanCardData, "kbcard">;

/**
 * A sankey node: a name the flows meet at. Its place and height come from
 * the flows (see `kinds/sankey.ts`); nothing about it is written but its name.
 */
export interface SankeyNodeData extends Record<string, unknown> {
  label: string;
  /** What flows in and out of it, worked out on reading, never written. */
  inflow: number;
  outflow: number;
  /** Its height on the canvas, from the larger of the two. */
  h: number;
  /** Its colour, by the order it is first named in. */
  colour: number;
  /** The colour the file gives it, where it gives it one. */
  own?: string;
  /** Its name is drawn before it (the last column) rather than after. */
  labelBefore?: boolean;
  /** It is on a loop of flows, which Mermaid cannot draw. */
  looped?: boolean;
}

export type SankeyNodeNode = Node<SankeyNodeData, "sknode">;

/**
 * The file a git graph on the canvas was read from, shared by every node of
 * it: a commit is a step among steps that are not nodes (`branch`,
 * `checkout`), so the canvas writes back by editing these lines — see
 * `kinds/gitgraph.ts`.
 */
export interface GitDoc {
  code: string;
  /** The lines of the steps that made a commit, each a node. */
  commitLines: number[];
}

/** A commit on the canvas: a commit, a merge or a cherry-pick. */
export interface GitCommitData extends Record<string, unknown> {
  /** Its id as written; "" when Mermaid names it. */
  label: string;
  /** The step's line in the file. */
  line: number;
  branch: string;
  lane: number;
  kind: "commit" | "merge" | "pick";
  /** NORMAL, HIGHLIGHT or REVERSE, as written — not `type`, which is the node's. */
  commitType: string;
  tag: string;
  /** A cherry-pick: the id it copies. */
  picked?: string;
  doc: GitDoc;
}

/** A branch's name, at the start of its lane, and the lane drawn from it. */
export interface GitBranchData extends Record<string, unknown> {
  label: string;
  lane: number;
  /** The one there is from the start: no line of the file names it. */
  first: boolean;
  /** How long the lane runs, from the label's end. */
  length: number;
  doc: GitDoc;
}

export type GitCommitNode = Node<GitCommitData, "gtcommit">;

/** A use case diagram's actor: a figure with its name under it. */
export interface UcActorData extends Record<string, unknown> {
  label: string;
  /** Mermaid's `type`: a stick figure, a hollow one, a solid one, or an icon. */
  actorType: "normal" | "hollow" | "awesome" | "icon";
  business?: boolean;
  stereotype?: string;
  direction: Direction;
  styles?: string[];
  classes?: string[];
}

/** A use case: an ellipse (or, written with brackets, a rectangle) with its name in it. */
export interface UcCaseData extends Record<string, unknown> {
  label: string;
  shape: "ellipse" | "rect";
  business?: boolean;
  stereotype?: string;
  direction: Direction;
  styles?: string[];
  classes?: string[];
}

export type UcActorNode = Node<UcActorData, "ucactor">;

/** A fishbone diagram's effect, category or cause: its text, where it is, and its line. */
export interface IkNodeData extends Record<string, unknown> {
  label: string;
  role: "head" | "category" | "cause";
  /** 0 the effect, 1 a category, 2 and on its causes. */
  depth: number;
  line: number;
}

/** The spine, bones and ticks behind a fishbone's nodes, in canvas coordinates. */
export interface IkBonesData extends Record<string, unknown> {
  label: string;
  strokes: Array<{ x1: number; y1: number; x2: number; y2: number; role: string }>;
}

export type IkNodeNode = Node<IkNodeData, "iknode">;
export type IkBonesNode = Node<IkBonesData, "ikbones">;

/** An event model's frame: what it is, its name as written, and its line. */
export interface EmFrameData extends Record<string, unknown> {
  /** The name as written: `AddItem`, or `Shop.AddItem` with its namespace. */
  label: string;
  entity: "ui" | "pcr" | "cmd" | "rmo" | "evt";
  /** `rf`: a reset frame, which no frame before it leads into. */
  reset: boolean;
  /** The frame's id in the file, `01`. */
  fid: string;
  line: number;
  /** Its data as shown: written inline, or a data block it names. */
  data?: string;
  /** Inline data as written between the braces; absent when it has none or names a block. */
  inline?: string;
  /** The data block it names, `[[Item]]`. */
  dataRef?: string;
}

/** The lanes behind an event model's frames, in canvas coordinates. */
export interface EmLanesData extends Record<string, unknown> {
  label: string;
  lanes: Array<{ y: number; height: number; label: string }>;
  width: number;
}

export type EmFrameNode = Node<EmFrameData, "emframe">;
export type EmLanesNode = Node<EmLanesData, "emlanes">;

/** A gantt chart's task: as written, and as Mermaid worked it out. */
export interface GnTaskData extends Record<string, unknown> {
  label: string;
  line: number;
  /** Its id, start and end as written: `a1`, `after a1`, `3d`. */
  tid: string;
  start: string;
  /** The day it starts on, as the file writes dates; empty when it cannot. */
  startsOn: string;
  end: string;
  tags: string[];
  milestone: boolean;
  vert: boolean;
  done: boolean;
  active: boolean;
  crit: boolean;
  section: number;
  /** Where its name is written: inside its bar, or beside it. */
  labelAt: "in" | "right" | "left";
  /** Where the layout put it: a drag is measured from here. */
  x: number;
  /** Whether the file's tasks could be matched to Mermaid's, so it can be edited. */
  editable: boolean;
}

/** A gantt chart's picture behind its tasks: bands, sections, axis, excluded days. */
export interface GnChartData extends Record<string, unknown> {
  label: string;
  chart: import("../render/gantt").GnChart;
}

export type GnTaskNode = Node<GnTaskData, "gntask">;

/** A Wardley map's component, anchor, pipeline or component of one. */
export interface WlNodeData extends Record<string, unknown> {
  label: string;
  role: "component" | "anchor" | "pipeline" | "pcomp";
  line: number;
  inertia: boolean;
  /** How it is sourced: build, buy, outsource, market, or "". */
  strategy: string;
  /** Whether it has an evolve arrow. */
  evolve: boolean;
  /** Where its name is written, from its middle. */
  dx: number;
  dy: number;
  editable: boolean;
}

/** A Wardley map's note: its words, where they are written. */
export interface WlNoteData extends Record<string, unknown> {
  label: string;
  line: number;
  editable: boolean;
}

/** A Wardley map's frame: axes, stages, pipelines, evolve arrows and the rest drawn behind. */
export interface WlMapData extends Record<string, unknown> {
  label: string;
  map: import("../render/wardley").WlMap;
  xLabel: string;
  yLabel: string;
}

/** A Wardley map's link: dashed or not, the way its flow goes, its label, its line. */
export interface WlLinkInfo {
  dashed: boolean;
  flow: "" | "forward" | "backward" | "bidirectional";
  label: string;
  line: number;
}

export type WlNodeNode = Node<WlNodeData, "wlnode">;

/** A quadrant chart's point: its name, its line, how Mermaid colours and sizes it. */
export interface QdPointData extends Record<string, unknown> {
  label: string;
  line: number;
  /** Its own colour (a class, or styling), or "" for the theme's. */
  fill: string;
  /** The one in its own styling. */
  own?: string;
  radius: number;
  editable: boolean;
}

/** A quadrant chart's quadrants, border, labels and title, where Mermaid puts them. */
export interface QdChartData extends Record<string, unknown> {
  label: string;
  chart: import("../render/quadrant").QdChart;
}

export type QdPointNode = Node<QdPointData, "qdpoint">;

/** A packet diagram's field, or the part of one carried into the next row. */
export interface PkBlockData extends Record<string, unknown> {
  label: string;
  line: number;
  /** 0 the field itself; 1 and on, its continuations in the rows after. */
  part: number;
  /** The bit numbers over it. */
  lead: number;
  trail: number;
  showBits: boolean;
  /** The whole field's width, in bits. */
  bits: number;
  editable: boolean;
}

/** A packet diagram's title, under its rows. */
export interface PkChartData extends Record<string, unknown> {
  label: string;
  title: string;
  titleY: number;
  w: number;
}

export type PkBlockNode = Node<PkBlockData, "pkblock">;

/** A treemap's section or leaf: its name, its line, its value or what it holds in all. */
export interface TmBoxData extends Record<string, unknown> {
  label: string;
  line: number;
  /** A leaf's value as written; null for a section. */
  value: number | null;
  total: number;
  /** Its colour, by the order Mermaid's scale meets the sections; -1 for none. */
  colour: number;
  /** The fill of the class it is in, where that has one. */
  own?: string;
  /** The type size its name fits at; 0 when it fits at none and is not shown. */
  size: number;
  showValues: boolean;
  cls: string;
}

export type TmBoxNode = Node<TmBoxData, "tmsection" | "tmleaf">;

/** A tree view's node: its name, folder or file, its line and what follows it. */
export interface TvNodeData extends Record<string, unknown> {
  label: string;
  line: number;
  dir: boolean;
  icon: boolean;
  desc: string;
  cls: string;
  editable: boolean;
}

/** A tree view's lines, descriptions and highlights, behind its names. */
export interface TvTreeData extends Record<string, unknown> {
  label: string;
  picture: import("../render/treeview").TvPicture;
}

export type TvNodeNode = Node<TvNodeData, "tvnode">;

/** A Venn diagram's set (a circle) or union (a label where circles cross). */
export interface VnAreaData extends Record<string, unknown> {
  label: string;
  sets: string[];
  line: number;
  size: number;
  /** What its file gives it, or "": then it is the theme's `hue`th. */
  colour: string;
  /** That one as a picker has it; another once one is picked. */
  own?: string;
  hue: number;
  stroke: string;
  opacity: number;
  ink: string;
  /** Where its label goes, from its box's corner. */
  tx: number;
  ty: number;
}

/** A Venn diagram's title, styled overlaps and text nodes, behind its sets. */
export interface VnPictureData extends Record<string, unknown> {
  label: string;
  title: string;
  w: number;
  fills: Array<{ path: string; fill: string; dy: number }>;
  texts: Array<{ x: number; y: number; text: string }>;
}

export type VnAreaNode = Node<VnAreaData, "vnset" | "vnunion">;

/** A Cynefin framework's item: its words, its domain, its line. */
export interface CfItemData extends Record<string, unknown> {
  label: string;
  domain: "complex" | "complicated" | "chaotic" | "clear" | "confusion";
  line: number;
  editable: boolean;
}

/** A Cynefin framework's domains, boundaries and transitions, behind its items. */
export interface CfPictureData extends Record<string, unknown> {
  label: string;
  w: number;
  h: number;
  pad: number;
  title: string;
  described: boolean;
  paths: { fold: string; boundary: string; cliff: string; confusion: string };
  arrows: Array<{ d: string; lx: number; ly: number; label: string }>;
  overflow: Array<{
    x: number;
    y: number;
    w: number;
    text: string;
    domain: CfItemData["domain"];
  }>;
  drawn: number[];
}

export type CfItemNode = Node<CfItemData, "cfitem">;

/** A railroad diagram's rule: its name, its place among the rules, its track. */
export interface RrRuleData extends Record<string, unknown> {
  label: string;
  index: number;
  drawing: import("../render/railroad").RrDrawing;
  /** Its definition as written, between `=` and `;` — `railroad-beta` only. */
  definition: string;
  editable: boolean;
}

export type RrRuleNode = Node<RrRuleData, "rrrule">;

/** A pie chart's slice: its label and value, its line, its wedge and share. */
export interface PiSliceData extends Record<string, unknown> {
  label: string;
  value: number;
  line: number;
  /** Its colour, by its place among the slices, and the one it was given instead. */
  colour: number;
  own?: string;
  path: string;
  tx: number;
  ty: number;
  share: string;
  editable: boolean;
}

/** A pie chart's title and legend, around its slices. */
export interface PiPictureData extends Record<string, unknown> {
  label: string;
  title: string;
  legend: Array<{ x: number; y: number; text: string; own?: string }>;
}

export type PiSliceNode = Node<PiSliceData, "pislice">;

/** An XY chart's bar or point on a line: its row (category) in its series, its value. */
export interface XyPointData extends Record<string, unknown> {
  /** Its category, as the x axis names it. */
  label: string;
  value: number;
  /** Its series' line, and its row among the categories. */
  line: number;
  row: number;
  series: string;
  plot: number;
  own?: string;
  horizontal: boolean;
  /** Where its value sits along the value axis, from its box's top (or left). */
  pin: number;
  /** A bar's rectangle in its box (the box is never thinner than can be picked). */
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  /** Its category can be renamed (the x axis lists them). */
  named: boolean;
  editable: boolean;
}

/** An XY chart's line: its path, behind its points. */
export interface XyLineData extends Record<string, unknown> {
  label: string;
  path: string;
  plot: number;
  own?: string;
}

/** What is behind an XY chart's bars and lines: titles, axes, legend. */
export interface XyPictureData extends Record<string, unknown> {
  label: string;
  back: XyBack;
  scale: XyScale | null;
  horizontal: boolean;
  editable: boolean;
  /** How many values each row drew. */
  drawn: number[];
  /** The series' colours, where they were given one. */
  own?: Array<string | undefined>;
}

/** A radar chart's rings, axes, title and legend, behind its curves. */
export interface RdPictureData extends Record<string, unknown> {
  label: string;
  title: string;
  axes: string[];
  /** The curves' colours, where they were given one. */
  own?: Array<string | undefined>;
  ticks: number;
  polygon: boolean;
  /** The curves' labels, when the legend is shown. */
  legend: string[];
  min: number;
  max: number;
  /** Which curves are drawn (a curve with a value too few or too many is not). */
  drawn: boolean[];
  editable: boolean;
}

/** A radar chart's curve: its place among the curves, its shape. */
export interface RdCurveData extends Record<string, unknown> {
  label: string;
  curve: number;
  /** The colour it was given, if it was. */
  own?: string;
  path: string;
  editable: boolean;
}

/** A curve's value on an axis: the point it passes through there. */
export interface RdPointData extends Record<string, unknown> {
  /** The axis's label. */
  label: string;
  curve: number;
  /** Its curve's colour, where that was given one. */
  own?: string;
  curveLabel: string;
  axis: number;
  value: number;
  editable: boolean;
}

export type RdPictureNode = Node<RdPictureData, "rdpicture">;
export type RdCurveNode = Node<RdCurveData, "rdcurve">;
export type RdPointNode = Node<RdPointData, "rdpoint">;

/** A user journey's title, actors' legend, task lines and arrow, behind its tasks. */
export interface JyPictureData extends Record<string, unknown> {
  label: string;
  title: string;
  left: number;
  actors: string[];
  /** Each task's middle and the top of its dashed line. */
  drops: number[];
  arrowEnd: number;
  editable: boolean;
}

/** A user journey's section: its band over its tasks. */
export interface JySectionData extends Record<string, unknown> {
  label: string;
  line: number;
  fill: number;
  /** The colour the file gives it, where it gives it one. */
  own?: string;
  lines: string[];
  editable: boolean;
}

/** A user journey's task: its box, its actors' dots on it. */
export interface JyTaskData extends Record<string, unknown> {
  label: string;
  line: number;
  fill: number;
  /** The colour the file gives its section, where it gives it one. */
  own?: string;
  score: number;
  /** Its actors, by their place in the legend. */
  people: Array<{ name: string; colour: number }>;
  lines: string[];
  /** Its place among all the tasks. */
  order: number;
  editable: boolean;
}

/** A task's face: how it went, higher the better. */
export interface JyFaceData extends Record<string, unknown> {
  label: string;
  line: number;
  score: number;
  editable: boolean;
}

export type JyPictureNode = Node<JyPictureData, "jypicture">;
export type JySectionNode = Node<JySectionData, "jysection">;
export type JyTaskNode = Node<JyTaskData, "jytask">;
export type JyFaceNode = Node<JyFaceData, "jyface">;
export type XyBarNode = Node<XyPointData, "xybar">;
export type XyPointNode = Node<XyPointData, "xypoint">;
export type XyLineNode = Node<XyLineData, "xyline">;
export type XyPictureNode = Node<XyPictureData, "xypicture">;
export type PiPictureNode = Node<PiPictureData, "pipicture">;
export type RrTitleNode = Node<{ label: string } & Record<string, unknown>, "rrtitle">;
export type CfPictureNode = Node<CfPictureData, "cfpicture">;
export type VnPictureNode = Node<VnPictureData, "vnpicture">;
export type TvTreeNode = Node<TvTreeData, "tvtree">;
export type TmTitleNode = Node<{ label: string } & Record<string, unknown>, "tmtitle">;
export type PkChartNode = Node<PkChartData, "pkchart">;
export type QdChartNode = Node<QdChartData, "qdchart">;
export type WlNoteNode = Node<WlNoteData, "wlnote">;
export type WlMapNode = Node<WlMapData, "wlmap">;
export type GnChartNode = Node<GnChartData, "gnchart">;
export type UcCaseNode = Node<UcCaseData, "uccase">;
export type GitBranchNode = Node<GitBranchData, "gtbranch">;

export type TimelinePeriodNode = Node<TimelinePeriodData, "tlperiod">;
export type TimelineSectionNode = Node<TimelineSectionData, "tlsection">;
export type TimelineTitleNode = Node<TimelineTitleData, "tltitle">;

export type AnyNode =
  | SankeyNodeNode
  | GitCommitNode
  | UcActorNode
  | IkNodeNode
  | IkBonesNode
  | EmFrameNode
  | EmLanesNode
  | GnTaskNode
  | WlNodeNode
  | QdPointNode
  | PkBlockNode
  | TmBoxNode
  | TvNodeNode
  | VnAreaNode
  | CfItemNode
  | RrRuleNode
  | PiSliceNode
  | RdPictureNode
  | RdCurveNode
  | RdPointNode
  | JyPictureNode
  | JySectionNode
  | JyTaskNode
  | JyFaceNode
  | XyBarNode
  | XyPointNode
  | XyLineNode
  | XyPictureNode
  | PiPictureNode
  | RrTitleNode
  | CfPictureNode
  | VnPictureNode
  | TvTreeNode
  | TmTitleNode
  | PkChartNode
  | QdChartNode
  | WlNoteNode
  | WlMapNode
  | GnChartNode
  | UcCaseNode
  | GitBranchNode
  | KanbanColumnNode
  | KanbanCardNode
  | TimelinePeriodNode
  | TimelineSectionNode
  | TimelineTitleNode
  | MindmapNode
  | ShapeNode
  | StateNode
  | EntityNode
  | ClassNode
  | ParticipantNode
  | ServiceNode
  | JunctionNode
  | C4Node
  | RequirementNode
  | NoteNode
  | GroupNode;

export function isGroup(n: AnyNode): n is GroupNode {
  return n.type === "group";
}

/* ---------- edge data ---------- */

/**
 * What a flowchart's link says beyond its line and its head. Its looks are
 * drawn (`linkStyle.ts`); the rest is kept, so that writing the file does not
 * take it out.
 */
export interface LinkInfo {
  /** `a e1@--> b`. */
  id?: string;
  /** How many ranks it spans: `-->` is 1, `--->` 2. Left out when 1. */
  length?: number;
  /** `linkStyle 0 stroke:red`. */
  styles?: string[];
  /** `curve: linear` on its id, or `linkStyle 0 interpolate linear`. */
  curve?: string;
  classes?: string[];
  /** Whatever else `e1@{ … }` said: `animate`, `animation`, `step`. */
  meta?: Record<string, unknown>;
}

export interface SeqEdgeInfo {
  op: SeqOp;
  /**
   * The arrow as written, when it is one `op` only comes close to
   * (`<<->>`, `-|\\`). Picking another arrow leaves it behind.
   */
  raw?: string;
  /** `A->>()B`: a dot on the lifeline it reaches, leaves, or both. */
  central?: "to" | "from" | "both";
  /** `wrap:` or `nowrap:` in front of the text. */
  wrap?: boolean;
}

export interface ErEdgeInfo {
  cardA: ErCard;
  cardB: ErCard;
  identifying: boolean;
}

export interface ClassEdgeInfo {
  left: ClassMarker;
  right: ClassMarker;
  dotted: boolean;
  card1?: string;
  card2?: string;
}

/**
 * One edge data shape for every kind; the kind-specific part is optional.
 * flowchart uses stroke/arrow, er uses `er`, class uses `cls`, state uses
 * only the label.
 */
export interface FlowEdgeData extends Record<string, unknown> {
  label: string;
  /**
   * The label is a Mermaid markdown string — written ``"`…`"`` — whose
   * `**bold**`, `_italic_` and line breaks are drawn rather than shown.
   */
  markdown?: boolean;
  stroke?: EdgeStroke;
  arrow?: ArrowType;
  /** Flowchart: what a link says beyond its line and its arrowhead. */
  link?: LinkInfo;
  /**
   * `linkStyle default …`, which is on every link: here to be drawn, and never
   * written with the link, the line being the file's own.
   */
  linkDefault?: string[];
  /** Flowchart: arrowheads at both ends (<-->, x--x, o--o). */
  both?: boolean;
  er?: ErEdgeInfo;
  cls?: ClassEdgeInfo;
  seq?: SeqEdgeInfo;
  arch?: ArchEdgeInfo;
  c4?: C4EdgeInfo;
  /** Requirement diagrams: which SysML relationship the connection is. */
  req?: { rel: ReqRelation };
  /** Set when several edges share the same node pair: index, count, and
   *  a direction-normalizing sign for the perpendicular offset. */
  par?: { i: number; n: number; s?: 1 | -1 };
  /** Corners the edge is routed through, in absolute canvas coordinates. */
  points?: Array<{ x: number; y: number }>;
  /** How it is presented: where its label sits, how it is routed. */
  style?: EdgeStyle;
  /** A sankey flow: see `SankeyFlowInfo`. */
  sk?: SankeyFlowInfo;
  /**
   * A git graph's link from a commit to the next: along a lane, turning off
   * it to start a branch, into another to merge, or dashed from what a
   * cherry-pick copies.
   */
  /**
   * A use case diagram's relationship: an association (its arrow as
   * Mermaid numbers them), an include, an extend, a generalization, or the
   * dotted line from a note to what it is about.
   */
  uc?: {
    rel: "association" | "include" | "extend" | "generalization" | "note";
    arrowType: number;
  };
  gt?: {
    mode: "line" | "branch" | "merge" | "pick";
    lane: number;
    /** Where it crosses between lanes: at the commit it leaves, or the one it reaches. */
    cross?: "source" | "target";
  };
  /** An event model's relation: written with `->>`, or drawn from the order. */
  em?: { explicit: boolean };
  /** A Wardley map's link. */
  wl?: WlLinkInfo;
}

/**
 * A sankey flow: its value as written, the line it was read from and the
 * lines before it (comments, blanks), so a file written back keeps them; and
 * where its band runs, worked out on reading.
 */
export interface SankeyFlowInfo {
  value: string;
  raw?: string;
  lead?: string[];
  /** Lines after the last flow, on the last; lines before the header, on the first. */
  tail?: string[];
  pre?: string[];
  /** The band: its width, and how far down its source and target it starts. */
  w?: number;
  sy?: number;
  ty?: number;
  /** It closes a loop, which Mermaid cannot draw. */
  looped?: boolean;
}

export type FlowEdge = Edge<FlowEdgeData>;

/** What a palette item drops onto the canvas. */
export type NodeSeed =
  | { type: "shape"; shape: Shape }
  | { type: "state"; stateType: StateType }
  | { type: "entity" }
  | { type: "class" }
  | { type: "participant"; ptype: "participant" | "actor" }
  | { type: "service"; icon: string }
  | { type: "junction" }
  | { type: "c4"; c4Shape: C4Shape }
  | { type: "requirement"; reqType: ReqType }
  // An icon on a group is how a VNet, a VPC or a subscription is drawn:
  // a container that says what it is. Optional, since most groups are just
  // groups.
  | { type: "group"; icon?: string }
  | { type: "note" }
  | { type: "seqnote" }
  | { type: "seqblock"; op: "loop" | "alt" | "opt" }
  | { type: "mindmap"; shape: MindmapShape }
  | { type: "tlperiod" }
  | { type: "tlsection" }
  | { type: "kbcard" }
  | { type: "kbcolumn" }
  | { type: "sknode" }
  | { type: "gtcommit" }
  | { type: "gtbranch" }
  | { type: "blblock" }
  | { type: "blgroup" }
  | { type: "ucactor" }
  | { type: "uccase"; shape: "ellipse" | "rect" }
  | { type: "ikcategory" }
  | { type: "ikcause" }
  | { type: "emframe"; entity: "ui" | "pcr" | "cmd" | "rmo" | "evt" }
  /** Something new in one of the families in `model/families.ts`. */
  | { type: "fam"; what: string };

/* ---------- sizing ---------- */

export function defaultSize(
  shape: Shape,
  direction?: Direction,
): { width: number; height: number } {
  switch (shape) {
    case "sm-circ":
    case "f-circ":
    case "fr-circ":
      return { width: 20, height: 20 };
    case "cross-circ":
      return { width: 60, height: 60 };
    case "hourglass":
      return { width: 40, height: 40 };
    case "bolt":
      return { width: 36, height: 60 };
    case "fork":
      // A bar across the flow.
      return direction === "LR" || direction === "RL"
        ? { width: 10, height: 70 }
        : { width: 70, height: 10 };
    case "tri":
    case "flip-tri":
      return { width: 150, height: 100 };
    case "person":
      return { width: 130, height: 110 };
    case "cloud":
    case "bang":
      return { width: 180, height: 90 };
    case "bucket":
      return { width: 130, height: 84 };
    case "docs":
    case "st-rect":
    case "sl-rect":
    case "lin-cyl":
    case "folder":
    case "console":
    case "browser":
      return { width: 160, height: 70 };
    case "text":
      return { width: 140, height: 30 };
    case "circle":
    case "doublecircle":
      return { width: 96, height: 96 };
    case "diamond":
      return { width: 150, height: 86 };
    default:
      return { width: 160, height: 54 };
  }
}

/**
 * A picture does not change the box.
 *
 * Mermaid's image shape carries a `w`/`h` for the picture, and the obvious
 * reading is that the node grows around it — but a diagram is a set of boxes
 * whose sizes are the author's, and having one silently become two thirds
 * taller because of the file it points at is not a size anybody chose. The
 * picture is fitted into the shape instead (`.shape-image` in the
 * stylesheet), and a node that should be bigger is resized like any other.
 *
 * Unless there is no box. A picture with its frame switched off has nothing
 * to be fitted into, and a 160×54 rectangle around a 60px logo is not a box
 * the author chose either — it is the absence of one, drawn at the default
 * size. So that node is the size of what it shows, which is also how mermaid
 * draws it and how a bare service node has always behaved here.
 */

/**
 * Whether a node's own style takes the frame off it: `fill:none` together
 * with `stroke:none`, which is what the inspector's "No frame" writes.
 *
 * Only the node's own declarations, not any classDef it also carries. The
 * canvas resolves both (`styleProps` in `ShapeNode`) and passes the result
 * in; this reading is for the callers that have the model and not the
 * stylesheet.
 */
export function isFrameless(styles: string[] | undefined): boolean {
  const says = (key: string) => styles?.some((s) => s.replace(/\s+/g, "") === `${key}:none`);
  return Boolean(says("fill") && says("stroke"));
}

/** The type size a node's own style asks for, in pixels, or the default. */
export function labelSize(styles: string[] | undefined): number {
  const d = (styles ?? []).find((s) => s.trim().startsWith("font-size:"));
  const m = /^(\d+(?:\.\d+)?)px$/.exec(d?.slice(d.indexOf(":") + 1).trim() ?? "");
  return m ? Number(m[1]) : LABEL_SIZE;
}

/*
 * `estimateSize` used to live here: one constant per node type — 150×46 for
 * any state, a flat 210 wide for every entity and class — as the size to lay
 * out with before the browser had measured anything.
 *
 * It is gone, and `measureNode` in `src/measureNode.ts` answers instead, by
 * measuring the text the node actually carries. The constants were harmless
 * while the only consumer was an editor that re-measured a frame later; they
 * stop being harmless the moment something has to draw the diagram without a
 * browser, because then the guess is the final answer. The floors those
 * constants encoded did not disappear — `defaultSize` above still holds the
 * ones that are real, and the rest came from the stylesheet.
 */

/**
 * Whether a family is a flowchart under another header: Mermaid's
 * `swimlane-beta` is the flowchart grammar, its top-level subgraphs lanes —
 * the same nodes, edges, inspector and palette, another layout.
 */
export function flowLike(kind: DiagramKind): boolean {
  return kind === "flowchart" || kind === "swimlane" || kind === "agentflow";
}
