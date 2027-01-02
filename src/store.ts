import { keepPreamble } from "./model/preamble";
import { flowLike } from "./model/types";
import { create } from "zustand";
import {
  EdgeChangeset,
  NodeChangeset,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from "@xyflow/react";
import type {
  AnyNode,
  ArchDir,
  SeqItem,
  C4Node,
  ClassDefs,
  ClassNode,
  DiagramKind,
  Direction,
  EntityNode,
  FlowEdge,
  FlowEdgeData,
  GroupNode,
  JunctionNode,
  KanbanCardNode,
  KanbanColumnNode,
  SankeyNodeNode,
  TimelinePeriodNode,
  TimelineSectionNode,
  MindmapNode,
  MindmapShape,
  NodeSeed,
  NoteNode,
  ParticipantNode,
  RequirementNode,
  ServiceNode,
  ShapeNode,
  StateNode,
} from "./model/types";
import { DEFAULT_AI_MODEL, type AiModel, type AiTurn } from "./ai/types";
import type { LocalStatus } from "./ai/transformers";

/**
 * What carries a file's own lines over an edit on the canvas: loaded with the
 * first file read, since until then there are none to carry. The parse that
 * loads it always comes before the first edit (see `applyCode`).
 */
let keeper:
  | (typeof import("./model/keepSource") &
      typeof import("./model/editSource") &
      typeof import("./model/clicks"))
  | null = null;
async function loadKeeper(): Promise<void> {
  if (keeper) return;
  const [keep, edit, clicks] = await Promise.all([
    import("./model/keepSource"),
    import("./model/editSource"),
    import("./model/clicks"),
  ]);
  keeper = { ...keep, ...edit, ...clicks };
}

/**
 * Generate's own code — the engines, the prompt, the house style, the
 * comparison of drawings — loaded with the first request rather than with
 * the editor, which most sessions use without ever asking for one.
 */
function loadAi() {
  return Promise.all([
    import("./ai/provider"),
    import("./ai/server"),
    import("./ai/generate"),
    import("./ai/style"),
    import("./ai/changes"),
  ]).then(([provider, server, generate, style, changes]) => ({
    getProvider: provider.getProvider,
    ServerError: server.ServerError,
    DiagramGenerationError: generate.DiagramGenerationError,
    generateDiagram: generate.generateDiagram,
    applyHouseStyle: style.applyHouseStyle,
    diagramChanges: changes.diagramChanges,
  }));
}
import { IMG_SIZE, isGroup } from "./model/types";
import { hugsPicture, isIconNode } from "./render/iconNode";

/** `.shape-label.with-image`'s padding, left plus right. */
const PICTURE_PAD_X = 16;
/** The smallest a picture is made by dragging, so it cannot vanish. */
const MIN_PICTURE = 8;

/**
 * A frameless picture made to fill a w×h box. It has no frame to size, so
 * the picture itself is scaled — keeping its proportions, which is why the
 * tighter of the two directions decides — and the node hugs it again.
 */
function pictureAt(node: AnyNode, w: number, h: number): AnyNode {
  if (node.type !== "shape" || !hugsPicture(node.data)) return node;
  if (isIconNode(node.data)) {
    const { icon } = iconLayout(node.data, { width: w, height: h });
    return {
      ...node,
      data: { ...node.data, imgWidth: icon, imgHeight: icon },
      style: { ...node.style, width: undefined, height: undefined },
      width: undefined,
      height: undefined,
      measured: undefined,
    };
  }
  const img = { w: node.data.imgWidth ?? IMG_SIZE, h: node.data.imgHeight ?? IMG_SIZE };
  // What the node adds round the picture when it hugs it: the label's
  // padding, and its name under or over it.
  const hug = measureNode({
    ...node,
    style: undefined,
    width: undefined,
    height: undefined,
    measured: undefined,
  });
  const across = Math.max(1, w - PICTURE_PAD_X);
  const down = Math.max(1, h - (hug.height - img.h));
  const scale = Math.min(across / img.w, down / img.h);
  return {
    ...node,
    data: {
      ...node.data,
      imgWidth: Math.max(MIN_PICTURE, Math.round(img.w * scale)),
      imgHeight: Math.max(MIN_PICTURE, Math.round(img.h * scale)),
    },
    style: { ...node.style, width: undefined, height: undefined },
    width: undefined,
    height: undefined,
    measured: undefined,
  } as AnyNode;
}
import { iconLayout, measureNode } from "./measureNode";
import {
  defaultEdgeData,
  mindmapModule,
  timelineModule,
  kanbanModule,
  sankeyModule,
  gitGraphModule,
  blockModule,
  usecaseModule,
  ishikawaModule,
  eventModelingModule,
  canTidy,
  laidOutFromOrder,
  placedByHand,
  parseDiagram,
  numberSteps,
  presentEdge,
  serializeDiagram,
  UnsupportedDiagramError,
} from "./model/diagram";
import {
  patchPositions,
  readPositions,
  stripPositions,
  type PositionMap,
} from "./model/positions";
import {
  patchWaypoints,
  waypointKeys,
  type Waypoint,
  type WaypointMap,
} from "./model/waypoints";
import { diagramFont } from "./model/fonts";
import { setFace } from "./textMetrics";
import {
  carryOverTitleStyle,
  patchTitleStyle,
  readTitleStyle,
  type TitleStyle,
} from "./model/titleStyle";
import { isPlain, patchEdgeStyles, type EdgeStyle, type EdgeStyleMap } from "./model/edgeStyle";
import { aroundLocked, isLocked, placesAt } from "./model/order";
import {
  canPlace,
  fits,
  nodesOf,
  placePart,
  rowsWithout,
  takePart,
  withContents,
  type Part,
} from "./model/parts";
import {
  isPlainNode,
  patchNodeStyles,
  type NodeStyle,
  type NodeStyleMap,
} from "./model/nodeStyle";
import { isWordless } from "./render/namedShapes";
import {
  CUSTOM,
  iconName,
  patchIconLibrary,
  readIconLibrary,
  usedIcons,
  type IconLibrary,
} from "./model/iconLibrary";
import { sanitiseSvg } from "./model/svg";
import { setCarriedIcons } from "./icons";
import { setDrawing } from "./edgeTheme";
import { loadHand } from "./byHand";
import { loadDrawing } from "./model/drawingTheme";
import { useIconPack } from "./iconPack";
import { removeSeqItemAt } from "./model/kinds/sequence";
import { SEQ_SPACING, SEQ_TOP } from "./seqLayout";
import type { Arrangement, LayoutStyle } from "./layout/autoLayout";
import { useIconPrefs } from "./iconPrefs";
import {
  adoptSharedAtBoot,
  EMBEDDED,
  loadWorkspace,
  onMoved,
  touchActive,
  useWorkspace,
  writeDocCode,
} from "./workspace";
import { addressWithoutShare, sharedCodeIn } from "./share";
import { checkpoint } from "./history/versions";
import { carryWaypoints, type Side } from "./orthogonal";

/** Smallest a group may be, whether dragged or typed. */
export const GROUP_MIN = { width: 140, height: 100 };

/**
 * Smallest anything else may be. Well under any default size, because the
 * point of resizing a node is often to make it small — but not to zero,
 * which would leave nothing to grab hold of again.
 */
export const NODE_MIN = { width: 48, height: 28 };

/** The floor for one node: groups have their own, everything else shares. */
export function minSize(n: AnyNode): { width: number; height: number } {
  return isGroup(n) ? GROUP_MIN : NODE_MIN;
}

/** True when this node has been given a size, rather than taking its own. */
export function hasCustomSize(n: AnyNode): boolean {
  return !isGroup(n) && n.style?.width !== undefined;
}

export type AlignEdge = "left" | "centerX" | "right" | "top" | "middleY" | "bottom";

// `boxOf` and `absoluteBoxes` used to be defined here. They moved to
// `./boxes` because they are arithmetic over the node list and nothing more,
// while this module reaches the workspace, the file bindings and `window` —
// which meant a renderer could not ask where a node was without booting the
// editor. Re-exported so the components that reach for them here still can.
export { absoluteBoxes } from "./boxes";
// `annotateParallel` and `placeNodes` moved to `./graph` for the reason
// `absoluteBoxes` did: they are pure functions of a parse, and a renderer has
// to reach them without importing a module that touches `window` on its way
// past the workspace. Re-exported so the callers here keep working.
export { annotateParallel, placeNodes, withStoredLooks } from "./graph";
import { absoluteBoxes, boxOf, type Box } from "./boxes";
import type { NextLink } from "./nextNode";
import { annotateParallel, placeNodes, withStoredLooks } from "./graph";
import { cornersAfterMove } from "./reconnect";
import { t } from "./i18n";
import { familyModule, isFamily, placedBy, type FamilyEdit } from "./model/families";

/**
 * Mermaid's architecture renderer takes one connection per ordered pair of
 * services; a second is refused with this rather than written.
 */
const onlyOneConnection = (source: string, target: string) =>
  `mermaid's architecture renderer allows only one connection from ${source} to ${target} — edit the existing edge instead.`;

/**
 * A connection from a node to itself, in the two families whose own mermaid
 * renderer makes a mess of one. Both accept it — it parses and it renders —
 * but what comes out is an arrowhead and a label at the corner of the box
 * rather than a loop. The file is right and Archyne draws the loop, so this
 * is not a refusal: refusing valid mermaid is not ours to do, and it is the
 * silent disagreement that is worth saying out loud.
 *
 * Said when one is made, not when a file carrying one is opened: an edge you
 * did not just draw is not a decision waiting on you.
 */
const loopWarning = (kind: DiagramKind, source: string, target: string): string | null =>
  source === target && (kind === "c4" || kind === "architecture")
    ? `mermaid's ${kind === "c4" ? "C4" : "architecture"} renderer draws a connection from ${source} to itself as a stub at the corner of the node rather than as a loop — the file is valid, and Archyne draws the loop.`
    : null;

/** Why a sankey flow was refused: it would come back round. */
const sankeyLoop = (nodes: AnyNode[], source: string, target: string): string => {
  const name = (id: string) => String(nodes.find((n) => n.id === id)?.data.label ?? id);
  return source === target
    ? `A flow from ${name(source)} to itself: Mermaid cannot draw a sankey diagram with one, so it was not added.`
    : `A flow from ${name(source)} to ${name(target)} would come back round to where it started: Mermaid cannot draw a sankey diagram with a loop, so it was not added.`;
};

/** A face, as the letter an architecture diagram writes it with. */
const ARCH_DIR: Record<Side, ArchDir> = { left: "L", right: "R", top: "T", bottom: "B" };

/**
 * The space left between two nodes that aligning would otherwise overlap —
 * the same 40px auto-layout leaves between neighbours (`elk.spacing.nodeNode`
 * in `layout/autoLayout.ts`), so a row turned into a column looks laid out.
 */
const ARRANGE_GAP = 40;

/** The room auto-layout leaves inside a group's right and bottom edges. */
const GROUP_INSET = 16;

/**
 * The selected nodes, but only when they can be reasoned about together.
 *
 * React Flow keeps a child's position relative to its parent, so aligning a
 * top-level node against one inside a group would be comparing two different
 * coordinate systems and would move things somewhere nobody asked for. When
 * the selection spans parents there is no sensible answer, so there is no
 * answer: the commands are hidden rather than silently doing half the job.
 */
export function alignableSelection(nodes: AnyNode[]): AnyNode[] {
  const selected = nodes.filter((n) => n.selected);
  if (selected.length < 2) return [];
  const parent = selected[0].parentId;
  return selected.every((n) => n.parentId === parent) ? selected : [];
}

/**
 * The families with a container to put nodes in: a subgraph, a composite
 * state, an architecture group, a C4 boundary, a class namespace. Asked by
 * the store, the right-click menu and the selection panel alike, so the
 * three cannot disagree — the menu once left class diagrams out while the
 * store grouped them happily.
 */
export function canGroup(kind: DiagramKind): boolean {
  return (
    flowLike(kind) ||
    kind === "state" ||
    kind === "architecture" ||
    kind === "c4" ||
    kind === "class"
  );
}

/**
 * What grouping the selection would put in the new group, or nothing when
 * it cannot: the members must share a parent, as aligned nodes must.
 */
export function groupableSelection(nodes: AnyNode[]): AnyNode[] {
  // Groups may be grouped. A VNet holding a Subnet holding its machines
  // is the ordinary shape of a cloud diagram, and excluding groups here
  // meant the only way to nest one was to write it in the source by hand.
  const chosen = nodes.filter((n) => n.selected);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inside = (n: AnyNode, ancestor: string): boolean => {
    for (let p = n.parentId; p; p = byId.get(p)?.parentId) {
      if (p === ancestor) return true;
    }
    return false;
  };
  // A selected group brings its contents with it; taking those in as
  // members of their own accord would move them twice.
  const selected = chosen.filter(
    (n) => !chosen.some((other) => other.id !== n.id && inside(n, other.id)),
  );
  if (selected.length === 0) return [];
  const parent = selected[0].parentId;
  return selected.every((n) => n.parentId === parent) ? selected : [];
}

/**
 * The selected nodes that can be made one size: the leaves, or the groups
 * when nothing but groups is selected. A box matched to the group it sits
 * beside would swallow its neighbours, so the two never set each other's
 * size.
 */
export function sizableSelection(nodes: AnyNode[]): AnyNode[] {
  const selected = nodes.filter((n) => n.selected);
  const leaves = selected.filter((n) => !isGroup(n));
  const pick = leaves.length === 0 ? selected : leaves;
  return pick.length >= 2 ? pick : [];
}

export const SAMPLE = `flowchart TD
  start(["Start"])
  input[/"User request"/]
  check{"Valid?"}
  work["Process request"]
  err["Show error"]
  db[("Database")]
  done(["Done"])

  start --> input
  input --> check
  check -->|"yes"| work
  check -->|"no"| err
  work --> db
  db --> done
  err --> done
`;

/** A gantt chart to start from: "New…" offers it, though it is edited as a list. */
export const NEW_GANTT = `gantt
  title Project plan
  dateFormat YYYY-MM-DD
  section Plan
    Research :done, r1, 2026-01-05, 5d
    Design :active, d1, after r1, 4d
  section Build
    Build :crit, b1, after d1, 10d
    Launch :milestone, after b1, 0d
`;

/** A pie chart to start from, edited as a table of slices like a gantt chart's tasks. */
export const NEW_PIE = `pie showData
  title Where the time goes
  "Meetings" : 12
  "Building" : 22
  "Reviews" : 6
  "Support" : 4
`;

/** A quadrant chart to start from, its points placed on a plot beside Mermaid's drawing. */
export const NEW_QUADRANT = `quadrantChart
  title Which ideas first
  x-axis Low effort --> High effort
  y-axis Low impact --> High impact
  quadrant-1 Plan carefully
  quadrant-2 Do first
  quadrant-3 Fill-ins
  quadrant-4 Avoid
  Dark mode: [0.25, 0.7]
  Offline sync: [0.8, 0.85]
  New icons: [0.2, 0.25]
  Rewrite: [0.9, 0.3]
`;

/** An XY chart to start from, its data edited as a table. */
export const NEW_XY = `xychart-beta
  title "Monthly sales"
  x-axis [Jan, Feb, Mar, Apr, May, Jun]
  y-axis "Revenue (k€)" 0 --> 60
  bar "Revenue" [22, 28, 35, 31, 42, 50]
  line "Target" [25, 28, 31, 34, 37, 40]
`;

/** A sankey diagram to start from, its flows edited as a table. */
export const NEW_SANKEY = `sankey-beta

%% source,target,value
Solar,Grid,40
Wind,Grid,25
Gas,Grid,35
Grid,Homes,45
Grid,Industry,40
Grid,Losses,15
`;

/** A radar chart to start from, its values dragged on a radar or typed in a table. */
export const NEW_RADAR = `radar-beta
  title Two laptops compared
  axis speed["Speed"], battery["Battery"], screen["Screen"]
  axis weight["Lightness"], price["Price"]
  curve a["Model A"]{8, 6, 9, 5, 4}
  curve b["Model B"]{6, 9, 6, 8, 7}
  max 10
`;

/** A user journey to start from, its tasks scored with faces and its actors as chips. */
export const NEW_JOURNEY = `journey
  title Ordering a coffee in the app
  section Find
    Open the app: 4: Customer
    Look for oat milk: 2: Customer
  section Order
    Pay: 3: Customer, Bank
    Make the coffee: 4: Barista
  section Collect
    Pick it up: 5: Customer, Barista
`;

/** A git graph to start from, its steps edited as a list that knows what git would refuse. */
export const NEW_GITGRAPH = `gitGraph
  commit id: "init"
  commit id: "readme"
  branch feature
  checkout feature
  commit id: "login form"
  commit id: "validation"
  checkout main
  commit id: "hotfix" type: HIGHLIGHT
  merge feature tag: "v1.0"
`;

/** A packet diagram to start from, its fields edited by width. */
export const NEW_PACKET = `packet-beta
  title UDP header
  0-15: "Source port"
  16-31: "Destination port"
  32-47: "Length"
  48-63: "Checksum"
  64-95: "Data"
`;

/** A block diagram to start from, edited as the grid it is. */
export const NEW_BLOCK = `block-beta
  columns 3
  web["Web app"] api["API"]:2
  block:data["Data"]:3
    db[("Postgres")] cache["Redis"]
  end
  web --> api
  api --> db
`;

/** A treemap to start from, edited as the outline it is written as. */
export const NEW_TREEMAP = `treemap-beta
title Monthly budget
"Home"
    "Rent": 1200
    "Bills"
        "Power": 80
        "Internet": 40
"Food"
    "Groceries": 400
    "Eating out": 150
"Leisure"
    "Travel": 300
    "Books": 40
`;

/**
 * The families Mermaid draws and Archyne edits beside the drawing, keyed by
 * Mermaid's own name for each, with the document "New…" starts each from.
 */
export const FORM_FAMILIES = {
  gantt: NEW_GANTT,
  pie: NEW_PIE,
  quadrantChart: NEW_QUADRANT,
  xychart: NEW_XY,
  sankey: NEW_SANKEY,
  radar: NEW_RADAR,
  journey: NEW_JOURNEY,
  gitGraph: NEW_GITGRAPH,
  packet: NEW_PACKET,
  block: NEW_BLOCK,
  treemap: NEW_TREEMAP,
} as const;
export type FormFamily = keyof typeof FORM_FAMILIES;

/** The form-edited family an unsupported diagram type is, if it is one. */
export function formFamily(type: string | null | undefined): FormFamily | null {
  return type && Object.hasOwn(FORM_FAMILIES, type) ? (type as FormFamily) : null;
}

export const NEW_DIAGRAM: Record<DiagramKind, string> = {
  journey: NEW_JOURNEY,
  radar: NEW_RADAR,
  xychart: NEW_XY,
  pie: NEW_PIE,
  railroad: `railroad-beta
  title Numbers
  digit = choice(terminal("0"), terminal("1"), terminal("2"));
  number = sequence(optional(terminal("-")), oneOrMore(nonterminal("digit")));
  list = sequence(nonterminal("number"), zeroOrMore(sequence(terminal(","), nonterminal("number"))));
`,
  agentflow: `agentflow LR
  ask[/Customer asks/] --> plan(Plan the reply)
  plan --> enough{Enough to answer?}
  enough -->|no| search[[Search the docs]]
  search --> plan
  enough -->|yes| write{{Write the reply}}
  flow review [Review]
    write --> check(Check the tone)
  end
  check --> send[/Send/]
`,
  cynefin: `cynefin-beta
  title Where our work sits
  complex
    "New market launch"
    "Team culture"
  complicated
    "Data migration"
  clear
    "Payroll"
    "Expense claims"
  chaotic
    "Outage response"
  complex --> complicated : "Patterns found"
  chaotic --> complex : "Stabilised"
`,
  venn: `venn-beta
  title Skills on the team
  set Design ["Design"]: 20
  set Code ["Code"]: 30
  set Ops ["Operations"]: 15
  union Design,Code ["Front-end"]: 8
  union Code,Ops ["Platform"]: 6
`,
  treeview: `treeView-beta
  title Project
  src/
    components/
      App.tsx ## the shell
      Canvas.tsx
    main.ts ## where it starts
  docs/
    guide.md
  package.json
  README.md
`,
  treemap: NEW_TREEMAP,
  packet: NEW_PACKET,
  quadrant: NEW_QUADRANT,
  wardley: `wardley-beta
  title Tea shop
  anchor Business [0.95, 0.63]
  anchor Public [0.95, 0.78]
  component Cup of Tea [0.79, 0.61]
  component Cup [0.73, 0.78]
  component Tea [0.63, 0.81]
  component Hot Water [0.52, 0.80]
  component Water [0.38, 0.82]
  component Kettle [0.43, 0.35] inertia
  component Power [0.10, 0.70]
  Business -> Cup of Tea
  Public -> Cup of Tea
  Cup of Tea -> Cup
  Cup of Tea -> Tea
  Cup of Tea -> Hot Water
  Hot Water -> Water
  Hot Water -> Kettle
  Kettle -> Power
  evolve Kettle 0.62
  note "Standardising power lets kettles evolve" [0.30, 0.49]
`,
  gantt: NEW_GANTT,
  flowchart: 'flowchart TD\n  a["Start"] --> b["Next step"]\n',
  state: "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Working : start\n  Working --> [*]\n",
  er: 'erDiagram\n  CUSTOMER {\n    string name PK\n  }\n  CUSTOMER ||--o{ ORDER : "places"\n',
  class:
    "classDiagram\n  class Animal {\n    +int age\n    +makeSound() void\n  }\n  Animal <|-- Dog\n",
  sequence:
    "sequenceDiagram\n  actor U as User\n  participant S as Server\n  U->>S: request\n  S-->>U: response\n",
  architecture:
    "architecture-beta\n  group vpc(cloud)[VPC]\n  service web(internet)[Web] in vpc\n  service db(database)[Database] in vpc\n\n  web:R --> L:db\n",
  c4: 'C4Context\n  title System Context\n  Person(user, "User")\n  System(app, "Application")\n\n  Rel(user, app, "Uses")\n',
  requirement:
    'requirementDiagram\n  requirement Need {\n    id: "1"\n    text: "The system shall do one thing."\n  }\n  element Design {\n    type: "block"\n  }\n\n  Design - satisfies -> Need\n',
  mindmap:
    "mindmap\n  root((Product launch))\n    Marketing\n      Social\n      Press kit\n    Engineering\n      Backend\n      Frontend\n    Risks\n",
  timeline:
    "timeline\n  title Product roadmap\n  section Discovery\n    Q1 : Interviews : Survey\n  section Delivery\n    Q2 : Beta\n    Q3 : Launch\n",
  kanban:
    "kanban\n  Todo\n    [Write the brief]\n    [Book the venue]@{ priority: 'High' }\n  [In progress]\n    [Design the poster]@{ assigned: 'Ana' }\n  Done\n    [Pick a date]\n",
  sankey: NEW_SANKEY,
  gitgraph: NEW_GITGRAPH,
  block: NEW_BLOCK,
  eventmodeling: `eventmodeling
  tf 01 ui CartScreen
  tf 02 cmd AddItem { "sku": "A-1", "qty": 1 }
  tf 03 evt ItemAdded
  tf 04 rmo CartItems
  tf 05 ui CartScreen
  tf 06 cmd PlaceOrder
  tf 07 evt OrderPlaced
  tf 08 pcr Fulfilment
  tf 09 cmd ShipOrder
  tf 10 evt OrderShipped
`,
  ishikawa: `ishikawa-beta
  Late deliveries
    People
      Drivers new to the routes
      Too few staff at peak
    Process
      No route planning
      Orders batched once a day
    Equipment
      Old vans
    Environment
      Traffic
      Weather
`,
  swimlane: `swimlane-beta
  subgraph customer[Customer]
    order([Place order])
    pay[Pay]
  end
  subgraph shop[Shop]
    check{In stock?}
    pack[Pack the parcel]
  end
  subgraph courier[Courier]
    ship[Deliver]
  end
  order --> check
  check -->|yes| pay
  check -->|no| order
  pay --> pack
  pack --> ship
`,
  usecase: `usecase-beta
  direction LR
  actor Customer, Clerk(Shop clerk)
  systemBoundary shop[Online shop]
    Browse(Browse the catalogue)
    Buy(Check out)
    Pay(Pay by card)
  end
  Customer --> Browse
  Customer --> Buy
  Buy ..>:include Pay
  Clerk --> Pay
`,
};

/**
 * A requirement's name as it can be written back: on one line, and with no
 * double quote, which a quoted name in `requirementDiagram` cannot escape.
 */
function requirementName(label: string): string {
  return label
    .replace(/"/g, "'")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

/**
 * Renames that change a requirement's identity, applied to the graph.
 *
 * In `requirementDiagram` the name is the identifier — there is no alias, as
 * there is for a class or a state — so a requirement renamed on the canvas has
 * to be renamed everywhere it is referred to, or the next save writes the
 * relationships against a name that no longer exists. A name that is empty or
 * already taken is refused rather than merged: two requirements with one name
 * are one requirement to mermaid.
 */
export function renameRequirements(
  nodes: AnyNode[],
  edges: FlowEdge[],
  renames: Array<[string, string]>,
): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const map = new Map<string, string>();
  const taken = new Set(nodes.map((n) => n.id));
  for (const [from, label] of renames) {
    const to = requirementName(label);
    if (to === from) continue;
    if (!to || taken.has(to)) {
      map.set(from, from);
      continue;
    }
    taken.delete(from);
    taken.add(to);
    map.set(from, to);
  }
  if (map.size === 0) return { nodes, edges };
  const to = (id: string) => map.get(id) ?? id;
  return {
    nodes: nodes.map((n) =>
      n.type === "requirement" && map.has(n.id)
        ? ({ ...n, id: to(n.id), data: { ...n.data, label: to(n.id) } } as AnyNode)
        : n,
    ),
    edges: edges.map((e) =>
      map.has(e.source) || map.has(e.target)
        ? { ...e, source: to(e.source), target: to(e.target) }
        : e,
    ),
  };
}

export interface GraphState {
  code: string;
  kind: DiagramKind;
  nodes: AnyNode[];
  edges: FlowEdge[];
  direction: Direction;
  classDefs: ClassDefs;
  parseError: string | null;
  warning: string | null;
  /**
   * Set when the code is valid Mermaid of a family we cannot edit visually.
   * The canvas swaps to a read-only render rather than refusing the file.
   */
  unsupported: string | null;
  canUndo: boolean;
  canRedo: boolean;
  /** False until the first diagram has been parsed and laid out. */
  booted: boolean;
  /**
   * True while the diagram is being rearranged. Arranging runs the layout
   * engine, which takes its time on a large file — the canvas shows it as
   * work in progress so a slow drawing does not look like a dead one.
   */
  arranging: boolean;
  /**
   * Bumped whenever the drawing changed enough to be worth looking at again.
   *
   * The viewport belongs to the canvas — React Flow's `fitView` only exists
   * inside its provider — so the store cannot move it and says this instead.
   * A counter rather than a flag: two replacements in a row are two requests,
   * and a boolean would collapse them into one and fit only once.
   */
  fitSeq: number;
  /**
   * Which arrangement the canvas last rearranged with, when a real one was
   * asked for. `auto` hides the winner, so the run records it here — the
   * only place that knows. Cleared when a different document is loaded,
   * because then it would be a claim about a picture that is no longer on
   * screen; typed edits keep it, they happen after the arrangement, on top
   * of it. Null until the first rearrange of the current document.
   */
  lastArranged: LayoutStyle | null;
  c4Flavor: string;
  title: string;
  accTitle: string;
  accDescr: string;
  /** Sequence: ordered statement stream (messages reference edge ids). */
  seqItems: SeqItem[];

  /* ---- AI generation (see `src/ai/`) ---- */
  /** Whether the Generate panel is showing. The toolbar opens it. */
  aiOpen: boolean;
  /** Which of the small local models the next run should use. */
  aiModel: AiModel;
  /**
   * The conversation so far, most recent last. One entry per answered
   * exchange; half-drawn runs never land in it.
   */
  aiTurns: AiTurn[];
  /**
   * What the last answer added or renamed, marked on the canvas until the
   * next thing the person does there — so the change is seen where it is.
   * Connections are named by their two ends.
   */
  aiHighlight: { nodes: string[]; edges: Array<[string, string]> } | null;
  clearAiHighlight: () => void;
  /** Select on the canvas a node, or a connection by its two ends, that an answer changed. */
  aiShowChange: (change: { node: string } | { source: string; target: string }) => void;
  /**
   * The document the conversation belongs to. `swapHistory` resets the
   * thread whenever a different document comes on screen, so each document
   * keeps its own — and no thread follows you across tabs.
   */
  aiDocId: string | null;
  /**
   * Where the real local engine's model is, so the panel can show a download
   * in progress without pretending the chat is idle. In stub builds this
   * stays quiet.
   */
  aiModelStatus: LocalStatus;

  setAiOpen: (open: boolean) => void;
  setAiModel: (model: AiModel) => void;
  setAiModelStatus: (status: LocalStatus) => void;
  /**
   * Append the request as a new turn and run the local model on it. The
   * open document is what the model edits, so a follow-up changes that same
   * document.
   */
  aiGenerate: (request: string) => Promise<void>;
  /** Stop the running generation; the half-drawn turn disappears. */
  aiCancel: () => void;
  /**
   * Put the diagram back as it stood before this turn's answer landed.
   *
   * An answer applies itself now, so the way back has to name its turn: plain
   * undo serves the most recent change, but not the one three exchanges ago
   * that the reader has only just decided against.
   */
  aiUndoTurn: (turnId: string) => void;
  /** Ask the canvas to fit the drawing into view. */
  requestFit: () => void;
  /** Throw the whole conversation away ("New conversation"). */
  aiClear: () => void;

  setCodeFromEditor: (code: string) => void;
  applyCode: (
    code: string,
    opts?: {
      forceLayout?: boolean;
      record?: boolean;
      /**
       * This is the document already on screen, being typed into.
       *
       * Half a line is broken code, so the canvas would blank and come back
       * on nearly every keystroke; with this the last picture that parsed
       * stays up until the next one does. Every other caller is replacing
       * the document — switching to another, opening a file, taking one from
       * disk — and there the last picture belongs to something else.
       */
      editing?: boolean;
      /** What is picked in it, where that has other ids than on the canvas. */
      picked?: Set<string>;
    },
  ) => Promise<void>;
  /**
   * Resolves once the restored code has been re-parsed. The UI ignores the
   * promise, but anything sequencing edits (tests, the embed bridge) needs a
   * way to wait rather than guess.
   */
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  /** Keep a copy of the selection, and what is in it; false when there is none. */
  copySelection: () => boolean;
  /** The same, and take it away: only where it could be pasted back. */
  cutSelection: () => boolean;
  /** Hold the selection where it is, or let it go. */
  lockSelection: (on: boolean) => void;
  /** Draw the selection over, or under, everything else. */
  stackSelection: (end: "front" | "back") => void;
  pasteClipboard: () => "pasted" | "empty" | "otherKind" | "unavailable";
  /**
   * What a copy hands to other applications: the selection — a group with
   * what it holds — or the whole diagram when nothing is selected, and the
   * Mermaid that draws just that.
   */
  copiedPart: () => { nodes: AnyNode[]; edges: FlowEdge[]; code: string };
  /**
   * Put a picture on the canvas, centred on `at`. Only a flowchart can hold
   * one — Mermaid's image shape is a flowchart's — so false elsewhere.
   */
  pasteImage: (
    picture: { src: string; width: number; height: number; label?: string },
    at: { x: number; y: number },
  ) => boolean;
  /**
   * Swap a node's picture for a cropped one, drawn at `width`×`height`. A
   * node that was given a size grows or shrinks by what the picture did, so
   * the room round the picture stays as it was.
   */
  cropImage: (id: string, picture: { src: string; width: number; height: number }) => void;
  onNodesChange: (changes: NodeChange<AnyNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<FlowEdge>[]) => void;
  onConnect: (conn: Connection) => void;
  /**
   * Move one end of an existing connection to `node`. `side` pins it to that
   * face; without one, the router chooses — except in an architecture
   * diagram, where the face is part of the file and the caller always names
   * one.
   */
  reconnectEdge: (
    edgeId: string,
    end: "source" | "target",
    node: string,
    side: Side | null,
  ) => void;
  /** True while the end of a connection is being dragged somewhere else. */
  reconnecting: boolean;
  setReconnecting: (on: boolean) => void;
  onNodeDragStop: (dragged?: AnyNode) => void;
  setNodeSize: (id: string, w: number, h: number, x: number, y: number) => void;
  /**
   * Resize a node to an exact size and persist it.
   *
   * `setNodeSize` is the live half of a drag; this is the whole gesture in
   * one call, for the inspector's width and height fields — the way to
   * resize without dragging a handle (WCAG 2.5.7).
   */
  resizeNode: (id: string, w: number, h: number) => void;
  /**
   * Give a node its content-driven size back.
   *
   * Resizing is one-way otherwise: nothing about a 300×90 box says what it
   * would have been, and dragging a handle cannot land back on "whatever
   * this label needs". Groups are excluded — they have no size of their own
   * to return to.
   */
  resetNodeSize: (id: string) => void;
  /**
   * Resize a picture with no frame round it — the box being the picture, it
   * is the picture that is made bigger or smaller, to fit `w`×`h` with its
   * proportions kept, and the box goes back to hugging it. Otherwise the box
   * grew and the picture sat small in the middle of it, and the Mermaid,
   * whose image shape knows only the picture's size, kept the old one.
   */
  fitPictureTo: (id: string, w: number, h: number) => void;
  /**
   * Insert a corner into an edge's route, at `index` among the existing ones.
   *
   * The index is what makes this usable: a waypoint dragged out of the
   * segment between the second and third corners has to land between them,
   * not at the end, or the path folds back on itself.
   */
  addWaypoint: (edgeId: string, index: number, point: Waypoint, commit?: boolean) => void;
  moveWaypoint: (edgeId: string, index: number, point: Waypoint, commit?: boolean) => void;
  removeWaypoint: (edgeId: string, index: number) => void;
  /**
   * Replace an edge's corners outright.
   *
   * Sliding a run of an orthogonal route can add corners, drop them and move
   * others all at once — the arithmetic in `orthogonal.ts` returns the whole
   * new path — so there is nothing sensible to express as one insertion or
   * one move.
   */
  setWaypoints: (edgeId: string, points: Waypoint[], commit?: boolean) => void;
  /**
   * Change how one edge is presented — where its label sits, how it routes.
   * Merged into whatever is already there, so moving a label does not undo a
   * routing choice made a moment before.
   */
  setEdgeStyle: (edgeId: string, patch: EdgeStyle, commit?: boolean) => void;
  /** Change how one node is drawn — a box with its icon, or the icon alone. */
  setNodeStyle: (nodeId: string, patch: NodeStyle) => void;
  /** The icons this document carries, by name, already sanitised. */
  iconLibrary: IconLibrary;
  /**
   * Take an SVG into the document under `name`, and answer with the
   * reference a node should use. The markup is cleaned first; anything that
   * is not an icon is refused.
   */
  addCustomIcon: (name: string, svg: string) => string | null;
  /**
   * Take a whole folder in at once. Answers with the references accepted, in
   * the order given, so a caller can point a node at the first of them.
   */
  addCustomIcons: (files: Array<{ name: string; svg: string }>) => string[];
  /**
   * Add a corner at the middle of the edge's last segment.
   *
   * The pointer-free way in: the inspector has no geometry of its own, so
   * the midpoint is worked out here, from where the two ends actually are.
   */
  appendWaypoint: (edgeId: string) => void;
  /** Straighten an edge: drop every corner at once. */
  clearWaypoints: (edgeId: string) => void;
  /**
   * Write a dragged route out, once.
   *
   * Dragging a corner passes `commit: false` on every pointer move: writing
   * the comment at 60fps would fill the undo stack with one entry per frame
   * and rewrite the document each time. The gesture ends here instead.
   */
  commitWaypoints: () => void;
  /**
   * `next` joins it to a node already there, in the same step of undo:
   * see `nextNode.ts`.
   */
  addNode: (seed: NodeSeed, position: { x: number; y: number }, next?: NextLink) => void;
  /**
   * Mindmap: a new node under `parentId` (the selected node, else the root,
   * when not given), or straight after `afterId` as its sibling. Selected,
   * so typing a name is the next thing.
   */
  addMindmapNode: (opts?: {
    parentId?: string;
    afterId?: string;
    shape?: MindmapShape;
  }) => void;
  /** Mindmap: move a node up (-1) or down (+1) among its siblings. */
  moveMindmapNode: (id: string, delta: -1 | 1) => void;
  /**
   * Timeline: a new period after `afterId` (the selected period, else at the
   * end), in the same section; or, with `section: "new"`, a new section at
   * the end holding one new period. Selected, so naming it is next.
   */
  addTimelinePeriod: (opts?: { afterId?: string; section?: "new" }) => void;
  /** Timeline: one more event under a period. */
  addTimelineEvent: (periodId: string) => void;
  /** Timeline: move a period before (-1) or after (+1) its neighbour in its section. */
  moveTimelinePeriod: (id: string, delta: -1 | 1) => void;
  /**
   * Kanban: a card after `afterId`, or at the end of `column` (the selected
   * card's or column's, else the first), or a new column at the end with
   * one card. Selected, so naming it is next.
   */
  addKanbanCard: (opts?: { afterId?: string; column?: string | "new" }) => void;
  /** Kanban: a card to `column`, before the card at `index` there (end past the last). */
  moveKanbanCard: (id: string, column: string, index: number) => void;
  /** Kanban: a card one place up or down (`dy`), or to the column left or right (`dx`). */
  stepKanbanCard: (id: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1) => void;
  /**
   * Sankey: a new node, fed by `from` (the selected node, else the last
   * named), with what `from` has left over or ten. Selected, so naming it is
   * next. With no nodes yet, two and the flow between them.
   */
  addSankeyFlow: (opts?: { from?: string }) => void;
  /**
   * Sankey: a flow's ends and value. A change that would make it come back
   * round is refused with a warning — Mermaid cannot draw one.
   */
  setSankeyFlow: (
    id: string,
    patch: { source?: string; target?: string; value?: string },
  ) => void;
  /**
   * Git graph: the file an edit of its steps made (see `kinds/gitgraph.ts`),
   * and the commit it made picked — one step of undo.
   */
  gitApply: (edit: { code: string; line: number }) => void;
  /** Git graph: a commit after the selected one, on its branch, or at the end. */
  gitAddCommit: () => void;
  /** Git graph: a branch off the selected commit, or off the end, with a commit on it. */
  gitAddBranch: () => void;
  /**
   * Block diagram: the file an edit of its lines made (see `kinds/block.ts`),
   * and the node it names picked — one step of undo.
   */
  blockApply: (edit: { code: string; select: string | null }) => void;
  /**
   * Fishbone: the file an edit of its lines made (see `kinds/ishikawa.ts`),
   * and the node on the line it names picked — one step of undo.
   */
  ikApply: (edit: { code: string; line: number }) => void;
  /** Fishbone: a cause inside the selected node (the effect: a category), or a node after it. */
  ikAdd: (where: "inside" | "after") => void;
  /**
   * Event model: the file an edit of its lines made (see
   * `kinds/eventmodeling.ts`), and the frame on the line it names picked —
   * one step of undo.
   */
  emApply: (edit: { code: string; line: number }) => void;
  /** Event model: a frame of this kind after the selected one, or at the end. */
  emAdd: (entity: "ui" | "pcr" | "cmd" | "rmo" | "evt") => void;
  /**
   * One of the families in `model/families.ts`: the file an edit of its
   * lines made, and the node it names picked — one step of undo.
   */
  docApply: (edit: FamilyEdit) => void;
  /** One of those families: something new (`what`, as its palette says) after the node picked. */
  famAdd: (what: string) => void;
  /** Block diagram: a block, space or group near the selected node, or at the end. */
  blockAdd: (what: "block" | "space" | "group") => void;
  /** Sankey: nodes and flows gone, a node's flows with it — one step of undo. */
  removeSankey: (ids: string[]) => void;
  /**
   * Change what a node holds. `burst` names a gesture that sends many
   * changes — dragging through a colour picker sends one per pointer move —
   * so the gesture is one step of undo rather than one per colour passed.
   */
  updateNodeData: (
    id: string,
    patch: Record<string, unknown>,
    opts?: { burst?: string },
  ) => void;
  /**
   * The same for several nodes at once, each with its own patch: colouring
   * a selection is one change, and one step of undo, not one per node.
   */
  updateNodesData: (
    patches: Array<[id: string, patch: Record<string, unknown>]>,
    opts?: { burst?: string },
  ) => void;
  /** `burst` as for `updateNodesData`. */
  updateEdgeData: (id: string, patch: Partial<FlowEdgeData>, opts?: { burst?: string }) => void;
  setDirection: (d: Direction) => void;
  /** Write the title over the drawing, or take it off with "". */
  setTitle: (text: string) => Promise<void>;
  /** Write the font the whole diagram is in, or take it out with null. */
  setFont: (name: string | null) => Promise<void>;
  /**
   * How the title is drawn and where; null puts all of it back. `burst` as for
   * `updateNodesData`: a colour being picked is one step of undo.
   */
  setTitleStyle: (patch: TitleStyle | null, opts?: { burst?: string }) => void;
  /** Whether the title over the drawing is what is picked. */
  titleSelected: boolean;
  selectTitle: (on: boolean) => void;
  setDiagramMeta: (patch: { title?: string; accTitle?: string; accDescr?: string }) => void;
  /**
   * Rearrange the whole diagram.
   *
   * The style is chosen at the moment it is asked for and is not remembered:
   * Mermaid has syntax for a direction and none for an arrangement, so what
   * the document keeps is the positions this produced.
   */
  runAutoLayout: (style?: Arrangement) => Promise<void>;
  /**
   * Put what is nearly in line in line and part what overlaps, leaving the
   * rest where it is (`layout/tidy.ts`). False when there was nothing to do.
   */
  tidyUp: () => Promise<boolean>;
  newDiagram: (kind: DiagramKind) => void;
  /**
   * Stash the current undo history under `outgoingId` and adopt the one
   * belonging to `incomingId`. Called when the workspace switches documents.
   */
  swapHistory: (outgoingId: string, incomingId: string) => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  moveMessage: (id: string, delta: number) => void;
  /**
   * Put a message on a given row of the statement stream.
   *
   * Blocks live in that same stream as an opening row and a matching `end`,
   * so landing between the two is what puts a message inside a loop / alt /
   * opt — there is no separate containment to maintain.
   */
  moveMessageTo: (id: string, index: number) => void;
  updateSeqItem: (index: number, item: SeqItem) => void;
  removeSeqItem: (index: number) => void;
  selectOnly: (id: string, target: "node" | "edge") => void;
  /**
   * Select exactly these nodes, as a Ctrl or Shift click in a list does.
   * Edges are left as they were, as a Ctrl-click on the canvas leaves them.
   */
  selectNodes: (ids: string[]) => void;
  selectAll: () => void;
  /** Move every selected node by a pixel delta (keyboard nudging). */
  nudgeSelection: (dx: number, dy: number) => void;
  /**
   * Line the selected nodes up on one edge, or on their shared centre.
   *
   * Dragging can get two boxes nearly level; only arithmetic gets them
   * actually level. It is also a way to arrange a diagram without dragging
   * anything, which is the same reason the group size fields exist.
   */
  alignSelection: (edge: AlignEdge) => void;
  /** Even the gaps between the selected nodes along one axis. */
  distributeSelection: (axis: "x" | "y") => void;
  /** Make the selection as wide, or as tall, as the largest of it. */
  matchSelectionSize: (dim: "width" | "height") => void;
  deleteSelection: () => void;
  /** Re-derive edge presentation (colors) — used on theme change. */
  refreshEdges: () => void;
  deleteElement: (id: string, target: "node" | "edge") => void;
  duplicateNode: (id: string) => void;
  removeFromGroup: (id: string) => void;
}

let parseTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * The document whose source the store holds — not always the active one.
 *
 * Opening a document sets it active at once and loads its source after, and
 * loading takes a while: mermaid parses, a diagram with no positions is laid
 * out, and on the first load of the page mermaid itself has to be fetched.
 * Saving "the active document" in that window wrote whatever was on screen
 * — nothing at all, just after a reload, or the document being left — into
 * the one being opened or the one being left. A diagram was found empty in
 * the morning that had been full the night before, and an imported page was
 * empty the moment it arrived. Everything that saves the store's source now
 * saves it to the document it was loaded for, and nothing saves it before it
 * has been loaded for one.
 */
let loadedDoc: string | null = null;

/** Which document the store's source belongs to, once one has been loaded. */
export function codeOwner(): string | null {
  return loadedDoc;
}

/** The document the latest `applyCode` is reading, which is `loadedDoc` once it has. */
let loadingDoc: string | null = null;

// The text stays on screen, and is another document's from here on.
onMoved((from, to) => {
  if (loadedDoc === from) loadedDoc = to;
  if (loadingDoc === from) loadingDoc = to;
});

/** Write a document's source, and note that it changed. */
function persist(code: string, doc: string | null = loadedDoc) {
  if (EMBEDDED || !doc) return;
  const { activeId, docs } = useWorkspace.getState();
  // Deleted while it was still being read: its source would come back alone.
  if (!docs.some((d) => d.id === doc)) return;
  writeDocCode(doc, code);
  if (doc === activeId) touchActive();
}

/** Each `applyCode` in turn, so one that a later one overtook can stand down. */
let applySeq = 0;

export function loadInitialCode(): string {
  let fromUrl: string | null = null;
  try {
    // A share link: `#pako:…` (see share.ts), or the older `?code=`.
    fromUrl = sharedCodeIn(location);
  } catch {
    // no URL access (tests)
  }

  // The workspace is built either way, so that a shared link opens into a
  // real document the user can then keep, rename or save.
  const { state, code } = loadWorkspace(SAMPLE);

  if (!fromUrl) {
    useWorkspace.setState(state);
    return code;
  }
  // Embedded, the host owns the one document and nothing is stored.
  if (EMBEDDED) {
    useWorkspace.setState(state);
    return fromUrl;
  }
  // Beside the user's work, unless what is open holds none (`adoptSharedAtBoot`).
  const adopted = adoptSharedAtBoot(state, code, fromUrl, SAMPLE);
  useWorkspace.setState(adopted.state);
  forgetShareInAddress();
  return fromUrl;
}

/**
 * Take the diagram out of the address bar once it is a document, so that a
 * reload shows the document — edits and all — rather than reopening the link.
 */
export function forgetShareInAddress(): void {
  try {
    history.replaceState(history.state, "", addressWithoutShare(location));
  } catch {
    // no history API (tests): the worst case is the link reopening on reload
  }
}

/**
 * Move every connection's corners to keep up with the nodes that moved.
 *
 * Reads the absolute geometry twice — before the change and after — because
 * a node inside a group moves when the group is dragged without its own
 * position changing at all, and the corners have to follow that too.
 */
function carryEdges(before: AnyNode[], after: AnyNode[], edges: FlowEdge[]): FlowEdge[] {
  const was = absoluteBoxes(before);
  const now = absoluteBoxes(after);
  const shift = (id: string) => {
    const a = was.get(id);
    const b = now.get(id);
    return a && b ? { x: b.x - a.x, y: b.y - a.y } : { x: 0, y: 0 };
  };

  let touched = false;
  const next = edges.map((e) => {
    const points = e.data?.points;
    if (!points || points.length === 0) return e;
    const carried = carryWaypoints(
      points,
      shift(e.source),
      shift(e.target),
      was.get(e.source),
      was.get(e.target),
    );
    if (carried === points) return e;
    touched = true;
    return { ...e, data: { ...(e.data ?? { label: "" }), points: carried } };
  });
  return touched ? next : edges;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

/** Rewrite one turn of the conversation while the others stay untouched. */
function patchTurn(turns: AiTurn[], id: string, patch: Partial<AiTurn>): AiTurn[] {
  return turns.map((t) => (t.id === id ? { ...t, ...patch } : t));
}

export const useGraphStore = create<GraphState>((set, get) => {
  /**
   * Undo/redo: because the mermaid code is the single source of truth, the
   * history is just a stack of code snapshots replayed through applyCode.
   */
  let past: string[] = [];
  let future: string[] = [];
  let lastEditorEdit = 0;
  /** The last change sent as part of a gesture, and when — see `updateNodeData`. */
  let lastBurst: { key: string; at: number } | null = null;
  /**
   * Whether a change is in the same gesture as the one before it, and soon
   * after: it then joins that one's step of undo — the same 900ms the code
   * editor groups typing by.
   */
  const joinsBurst = (ids: string[], burst: string | undefined): boolean => {
    const now = Date.now();
    // Where ids are lines, the first change of the gesture may have moved them.
    const key = burst ? `${isFamily(get().kind) || ids.join(",")}:${burst}` : null;
    const joins = key !== null && lastBurst?.key === key && now - lastBurst.at < 900;
    lastBurst = key ? { key, at: now } : null;
    return joins;
  };
  const syncHistoryFlags = () => set({ canUndo: past.length > 0, canRedo: future.length > 0 });

  /**
   * One history per document, kept in memory only.
   *
   * With a single shared stack, undoing after switching documents would
   * replay a snapshot belonging to a different diagram over the one on
   * screen — silent, and destructive. Histories are deliberately not
   * persisted: a stack of full-document snapshots is large, and nobody
   * expects undo to reach across a reload.
   */
  const histories = new Map<string, { past: string[]; future: string[] }>();

  const record = (oldCode: string) => {
    if (!oldCode || past[past.length - 1] === oldCode) return;
    past.push(oldCode);
    if (past.length > 100) past.shift();
    future.length = 0;
    syncHistoryFlags();
  };

  /** Clipboard for copy/paste, kept out of react state. */
  let clipboard: Part | null = null;
  let pasted = 0;

  /**
   * The in-flight generation, so a new one can cut the old one off and the
   * Stop button can too. Not in state: it is a handle, not something to paint.
   */
  let aiRun: AbortController | null = null;
  // Turns are numbered, never re-used across a clear: the conversation may be
  // wiped and start again, but its ids must stay unique for the lifetimes of
  // the ui that holds them.
  let aiTurnSeq = 0;

  // The collectors read the canvas unless handed a part of it: a copy writes
  // the Mermaid of the selection alone, with the same layout comments.
  const collectPositions = (nodes = get().nodes): PositionMap => {
    const positions: PositionMap = {};
    for (const n of nodes) {
      positions[n.id] = {
        x: n.position.x,
        y: n.position.y,
        // A group has no natural size, so its own is always recorded. Every
        // other node keeps whatever its content asks for unless it has been
        // resized on purpose — writing the measured size of every node would
        // bloat the comment and freeze labels at the width they happened to
        // render at.
        ...(isGroup(n)
          ? {
              w: Number(n.style?.width ?? n.measured?.width ?? 320),
              h: Number(n.style?.height ?? n.measured?.height ?? 220),
            }
          : hasCustomSize(n)
            ? { w: Number(n.style?.width), h: Number(n.style?.height) }
            : {}),
      };
    }
    return positions;
  };

  const collectWaypoints = (edges = get().edges): WaypointMap => {
    const keys = waypointKeys(edges);
    const map: WaypointMap = {};
    for (const e of edges) {
      const points = e.data?.points;
      if (points?.length) map[keys.get(e.id)!] = points;
    }
    return map;
  };

  /** The icons the document should keep: the ones its nodes still name. */
  const collectIcons = (nodes = get().nodes): IconLibrary => {
    const referenced = nodes
      .map((n) => (n.data as { icon?: string }).icon)
      .filter((i): i is string => typeof i === "string");
    return usedIcons(get().iconLibrary, referenced);
  };

  const collectNodeStyles = (nodes = get().nodes): NodeStyleMap => {
    const map: NodeStyleMap = {};
    for (const n of nodes) {
      const style = (n.data as { style?: NodeStyle }).style;
      if (!isPlainNode(style)) map[n.id] = style!;
    }
    return map;
  };

  const collectEdgeStyles = (edges = get().edges): EdgeStyleMap => {
    const keys = waypointKeys(edges);
    const map: EdgeStyleMap = {};
    for (const e of edges) {
      const style = e.data?.style;
      if (!isPlain(style)) map[keys.get(e.id)!] = style!;
    }
    return map;
  };

  /**
   * Apply an edit to one edge's corners and write the result out.
   *
   * Going through `repatchPositions` rather than `regenerate` is the point:
   * a corner is layout, so the user's own text is left exactly as it is.
   */
  const patchWaypointList = (
    edgeId: string,
    edit: (points: Waypoint[]) => Waypoint[],
    commit = true,
  ): void => {
    const edge = get().edges.find((e) => e.id === edgeId);
    if (!edge) return;
    const next = edit(edge.data?.points ?? []);
    // Back through `annotateParallel` so the edge type is decided in one
    // place: a straightened edge that overlaps another goes back to being
    // fanned out, which nothing here would otherwise undo.
    set({
      edges: annotateParallel(
        get().kind,
        get().edges.map((e) =>
          e.id === edgeId
            ? {
                ...e,
                data: {
                  ...(e.data ?? { label: "" }),
                  ...(next.length > 0 ? { points: next } : { points: undefined }),
                },
              }
            : e,
        ),
      ),
    });
    if (commit) repatchPositions();
  };

  /** Rebuild the mermaid text from the canvas (structural change). */
  /** Set by a structural mindmap edit, so the next relayout refits the view. */
  let fitAfterRelayout = false;

  /** One step of a dynamic diagram more, or less, is another number for the rest. */
  const renumber = () => {
    const { edges, c4Flavor, classDefs } = get();
    const numbered = numberSteps(edges, c4Flavor);
    if (numbered === edges) return;
    set({
      edges: numbered.map((e, i) =>
        e === edges[i] ? e : { ...e, label: presentEdge("c4", e, classDefs).label },
      ),
    });
  };

  const regenerate = (opts?: { record?: boolean }) => {
    // A read-only diagram has no parsed graph behind it. Serializing from the
    // empty node list would silently replace the user's gantt (or pie, or
    // mindmap) with a blank diagram of whatever kind was loaded before it.
    // Guarding here covers every edit path at once.
    if (get().unsupported) return;
    if (opts?.record !== false) record(get().code);
    if (get().kind === "c4") renumber();
    const code = codeFor(get().nodes, get().edges);
    set({ code, parseError: null });
    draw();
    persist(code);
    const k = get().kind;
    if (laidOutFromOrder(k)) relayoutTree(code);
  };

  /**
   * A mindmap's structure changed: read it back, so the tree is laid out
   * afresh and every node has the id the file gives it, and keep the
   * selection on the nodes that were selected — whose ids may have moved.
   */
  const relayoutTree = (code: string) => {
    const kind = get().kind;
    const mindmap = kind === "mindmap" ? mindmapModule() : null;
    const timeline = kind === "timeline" ? timelineModule() : null;
    const kanban = kind === "kanban" ? kanbanModule() : null;
    const sankey = kind === "sankey" ? sankeyModule() : null;
    const git = kind === "gitgraph" ? gitGraphModule() : null;
    const block = kind === "block" ? blockModule() : null;
    const ishikawa = kind === "ishikawa" ? ishikawaModule() : null;
    const em = kind === "eventmodeling" ? eventModelingModule() : null;
    const fam = isFamily(kind) ? familyModule(kind) : null;
    if (
      !mindmap &&
      !timeline &&
      !kanban &&
      !sankey &&
      !git &&
      !block &&
      !ishikawa &&
      !em &&
      !fam
    ) {
      return;
    }
    // A branch added, moved or gone can land off-screen; the view follows it.
    // Not a change of words, which would make the view jump at each key.
    const refit = fitAfterRelayout;
    fitAfterRelayout = false;
    const ids = mindmap
      ? mindmap.canonicalIds(get().nodes, get().edges)
      : timeline
        ? timeline.canonicalIds(get().nodes)
        : kanban
          ? kanban.canonicalIds(get().nodes)
          : sankey
            ? sankey.canonicalIds(get().nodes, get().edges)
            : git
              ? git.canonicalIds(get().nodes, get().direction)
              : block
                ? block.canonicalIds(get().nodes, get().edges)
                : ishikawa
                  ? ishikawa.canonicalIds(get().nodes)
                  : em
                    ? em.canonicalIds(get().nodes, get().edges)
                    : fam!.canonicalIds(get().nodes, get().edges);
    const selected = new Set(
      [...get().nodes, ...get().edges]
        .filter((n) => n.selected)
        .map((n) => ids.get(n.id))
        .filter((id): id is string => Boolean(id)),
    );
    void get()
      // Picked from the start: a field that is being used goes with its node.
      .applyCode(code, { record: false, picked: selected })
      .then(() => {
        if (get().kind !== kind) return;
        set({
          nodes: get().nodes.map((n) => ({ ...n, selected: selected.has(n.id) })),
          // A flow too, in a sankey diagram, where flows are what is edited.
          ...(kind === "sankey" || kind === "block"
            ? { edges: get().edges.map((e) => ({ ...e, selected: selected.has(e.id) })) }
            : {}),
        });
        if (refit) get().requestFit();
      });
  };

  /**
   * The code the drawing on the canvas is of, and what the writer makes of
   * that drawing: what the next edit is told apart from.
   */
  let drawn: { code: string; kind: DiagramKind; text: string } | null = null;
  const draw = () => {
    const { code, kind, nodes, edges } = get();
    drawn = keeper?.canEdit(kind) ? { code, kind, text: plainText(nodes, edges) } : null;
  };

  /** What the family's writer makes of these nodes and edges, and nothing kept. */
  const plainText = (nodes: AnyNode[], edges: FlowEdge[], positions?: PositionMap): string => {
    const { kind, direction, classDefs, c4Flavor, title, accTitle, accDescr, seqItems } = get();
    return serializeDiagram({
      kind,
      direction,
      nodes,
      edges,
      classDefs,
      c4Flavor,
      title,
      accTitle,
      accDescr,
      items: seqItems,
      positions,
    });
  };

  /**
   * The Mermaid for these nodes and edges, layout comments and all. A `part`
   * is some of the diagram, to be put somewhere else: the file's comments,
   * which are about the whole of it, stay behind.
   */
  const codeFor = (nodes: AnyNode[], edges: FlowEdge[], part = false): string => {
    const { code, kind } = get();
    const positions = collectPositions(nodes);
    const text = plainText(nodes, edges);
    // The edit alone, in the file as it was written (see model/editSource.ts).
    const edited =
      !part && drawn?.code === code && drawn.kind === kind
        ? (keeper?.editSource(code, drawn.text, text, kind) ?? null)
        : null;
    let kept: string;
    if (edited !== null) {
      const placed = !laidOutFromOrder(kind) && Object.keys(positions).length > 0;
      kept = placed ? patchPositions(edited, positions) : edited;
    } else {
      // Or the file written whole, with what it said above its header, and
      // below it where the canvas has no word for it: see model/preamble.ts
      // and model/keepSource.ts.
      const whole = plainText(nodes, edges, positions);
      // A family's writer has the file's own lines, those above the header
      // too: one it left out was taken out.
      const headed = isFamily(kind) ? whole : keepPreamble(code, whole);
      kept = keeper?.keepSource(code, headed, kind, { comments: !part }) ?? headed;
    }
    kept = keeper?.writeClicks(kept, kind, nodes) ?? kept;
    const tree =
      kind === "mindmap"
        ? mindmapModule()
        : kind === "timeline"
          ? timelineModule()
          : kind === "sankey"
            ? sankeyModule()
            : null;
    if (!part) kept = tree?.withColours(kept, nodes, code, edges) ?? kept;
    if (!part) kept = carryOverTitleStyle(code, kept);
    return patchIconLibrary(
      patchNodeStyles(
        patchEdgeStyles(
          patchWaypoints(kept, collectWaypoints(edges)),
          collectEdgeStyles(edges),
        ),
        collectNodeStyles(nodes),
      ),
      collectIcons(nodes),
    );
  };

  /**
   * Only the layout changed (a drag, a resize, a waypoint) — leave the
   * user's text alone and rewrite the two trailing comments.
   */
  const repatchPositions = () => {
    record(get().code);
    const code = patchIconLibrary(
      patchNodeStyles(
        patchEdgeStyles(
          patchWaypoints(patchPositions(get().code, collectPositions()), collectWaypoints()),
          collectEdgeStyles(),
        ),
        collectNodeStyles(),
      ),
      collectIcons(),
    );
    if (drawn?.code === get().code) drawn.code = code;
    set({ code });
    persist(code);
  };

  /** How nodes are presented: kept beside their places, not in the diagram's text. */
  const restyleNodes = (
    patches: Map<string, Omit<NodeStyle, "locked"> & { locked?: boolean }>,
  ) => {
    if (patches.size === 0) return;
    set({
      nodes: get().nodes.map((n) => {
        const patch = patches.get(n.id);
        if (!patch) return n;
        const style = { ...(n.data as { style?: NodeStyle }).style, ...patch };
        return { ...n, data: { ...n.data, style } };
      }) as AnyNode[],
    });
    repatchPositions();
  };

  /** Move every node to where a layout pass says it should be. */
  const applyPositions = (positions: PositionMap, dropCorners: boolean) => {
    if (Object.keys(positions).length === 0) return;
    const { nodes, edges } = get();
    set({
      ...(dropCorners
        ? {
            edges: edges.map((e) =>
              e.data?.points?.length ? { ...e, data: { ...e.data, points: [] } } : e,
            ),
          }
        : {}),
      nodes: nodes.map((n) => {
        const p = positions[n.id];
        if (!p) return n;
        return {
          ...n,
          position: { x: p.x, y: p.y },
          // A group's new size has to be written everywhere the size lives,
          // not just into `style`. React Flow sizes the element it draws from
          // `width`/`height` and only falls back to the style, so a frame
          // whose style said 327 and whose `width` still said 920 was drawn
          // at 920: every container came out at its imported size in its
          // newly computed place, which is why the boxes spilled out of their
          // groups and the groups overlapped each other. `measured` is
          // dropped so React Flow takes the new size from the DOM rather than
          // keeping what it had measured of the old one.
          ...(isGroup(n) && p.w !== undefined
            ? {
                style: { ...n.style, width: p.w, height: p.h },
                width: p.w,
                height: p.h,
                measured: undefined,
              }
            : {}),
        };
      }),
    });
    repatchPositions();
  };

  const freshId = (prefix: string): string => {
    let max = 0;
    const re = new RegExp(`^${prefix}(\\d+)$`);
    for (const n of get().nodes) {
      const m = n.id.match(re);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefix}${max + 1}`;
  };

  return {
    code: "",
    kind: "flowchart",
    nodes: [],
    edges: [],
    direction: "TD",
    classDefs: {},
    parseError: null,
    warning: null,
    unsupported: null,
    canUndo: false,
    canRedo: false,
    booted: false,
    arranging: false,
    reconnecting: false,
    titleSelected: false,
    fitSeq: 0,
    lastArranged: null,
    c4Flavor: "C4Context",
    title: "",
    accTitle: "",
    accDescr: "",
    seqItems: [],

    aiOpen: false,
    aiModel: DEFAULT_AI_MODEL,
    aiTurns: [],
    aiHighlight: null,
    aiDocId: null,
    aiModelStatus: { state: "idle" },

    clearAiHighlight: () => {
      if (get().aiHighlight) set({ aiHighlight: null });
    },

    aiShowChange: (change) => {
      if ("node" in change) {
        get().selectOnly(change.node, "node");
        return;
      }
      const edge = get().edges.find(
        (e) => e.source === change.source && e.target === change.target,
      );
      if (edge) get().selectOnly(edge.id, "edge");
    },

    setCodeFromEditor: (code) => {
      // Group typing bursts into one history entry.
      const now = Date.now();
      if (now - lastEditorEdit > 900) record(get().code);
      lastEditorEdit = now;
      set({ code });
      persist(code);
      clearTimeout(parseTimer);
      // Read back for the document it was typed in, and only while that one
      // is still on screen. Switching within the pause used to let it run
      // anyway, for whichever document was active by then: it overtook that
      // document's own load and saved the text typed in the other into it.
      const doc = loadedDoc;
      parseTimer = setTimeout(() => {
        if (doc !== loadedDoc || doc !== (useWorkspace.getState().activeId || null)) return;
        void get().applyCode(code, { editing: true });
      }, 400);
    },

    applyCode: async (code, opts) => {
      if (opts?.record) record(get().code);
      // The document this source is for: the one active now, when the load
      // starts. Not when it ends — by then another may have been opened.
      loadingDoc = useWorkspace.getState().activeId || null;
      const seq = ++applySeq;
      // Overtaken by a later load — another document opened, or more typed —
      // while this one was being parsed or laid out. Its result is stale and
      // would land on the wrong document, so it is dropped.
      const overtaken = () => seq !== applySeq;
      // This is a replacement only when it is not a re-parse of a half-typed
      // line. A fresh document has not been rearranged, whatever the previous
      // one was — see the note on `lastArranged`.
      if (!opts?.editing) set({ lastArranged: null });
      try {
        // Before it is read: a link takes its colour as it is.
        const drawing = await loadDrawing(code);
        if (overtaken()) return;
        setDrawing(drawing);
        const [parsed] = await Promise.all([
          parseDiagram(code),
          loadKeeper(),
          drawing?.sketch && loadHand(),
        ]);
        if (overtaken()) return;
        // From here on what is measured is this document, in its own font.
        setFace(diagramFont(code));
        // A mindmap is laid out from its tree, always (see kinds/mindmap.ts).
        // So is a timeline, from its order (see kinds/timeline.ts).
        const mindmap = parsed.kind === "mindmap" ? mindmapModule() : null;
        const timeline = parsed.kind === "timeline" ? timelineModule() : null;
        const kanban = parsed.kind === "kanban" ? kanbanModule() : null;
        const sankey = parsed.kind === "sankey" ? sankeyModule() : null;
        const git = parsed.kind === "gitgraph" ? gitGraphModule() : null;
        const block = parsed.kind === "block" ? blockModule() : null;
        const ishikawa = parsed.kind === "ishikawa" ? ishikawaModule() : null;
        const em = parsed.kind === "eventmodeling" ? eventModelingModule() : null;
        let positions =
          laidOutFromOrder(parsed.kind) || opts?.forceLayout ? null : readPositions(code);
        let nodes = placeNodes(parsed.nodes, positions ?? {}, parsed.kind);
        if (mindmap) {
          positions = mindmap.layoutMindmap(parsed.nodes as MindmapNode[], parsed.edges);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (timeline) {
          positions = timeline.layoutTimeline(parsed.nodes, parsed.direction);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (kanban) {
          positions = kanban.layoutKanban(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (sankey) {
          positions = sankey.layoutSankey(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (git) {
          positions = git.layoutGitGraph(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (ishikawa) {
          positions = ishikawa.layoutIshikawa(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (em) {
          positions = em.layoutEventModeling(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (isFamily(parsed.kind)) {
          positions = placedBy(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (block) {
          positions = block.layoutBlock(parsed.nodes);
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        } else if (!positions && parsed.kind !== "sequence") {
          const { autoLayout } = await import("./layout/autoLayout");
          if (overtaken()) return;
          positions = (
            await autoLayout(nodes, parsed.edges, parsed.direction, "layered", parsed.kind)
          ).positions;
          if (overtaken()) return;
          nodes = placeNodes(parsed.nodes, positions, parsed.kind);
        }
        // Carry the selection across the re-parse.
        //
        // Re-parsing rebuilds every node from the text, and the rebuilt ones
        // arrived unselected. Any position-only edit rewrites the positions
        // comment, which schedules a re-parse 400ms later — so moving a node
        // with the arrow keys deselected it a moment afterwards and the next
        // press did nothing. Aligning a selection had the same fate, and made
        // it obvious. A node that is still there keeps its selection; one
        // that the edit removed cannot.
        const selectedIds =
          opts?.picked ??
          new Set(
            get()
              .nodes.filter((n) => n.selected)
              .map((n) => n.id),
          );
        if (selectedIds.size > 0) {
          nodes = nodes.map((n) => (selectedIds.has(n.id) ? { ...n, selected: true } : n));
        }

        // How a node is drawn lives in its own comment, keyed by id, and is
        // matched back on here rather than surviving on the node objects,
        // which a re-parse replaces.
        // The document's own icons, over the ones this browser has kept: a
        // file that carries a different drawing under the same name is
        // describing itself, and wins.
        const carried = { ...useIconPack.getState().icons, ...(readIconLibrary(code) ?? {}) };
        setCarriedIcons(carried);

        // Node looks, corners and connection styles live in comments, matched
        // back onto the fresh parse — the same way the preview and the
        // renderer do it.
        const looked = withStoredLooks(code, nodes, parsed.edges);
        nodes = looked.nodes;
        const routed = looked.edges;

        // Before the state changes, not after: whatever listens to the store
        // (the history's recorder) must see this code as this document's.
        loadedDoc = loadingDoc;
        set({
          iconLibrary: carried,
          kind: parsed.kind,
          nodes,
          edges: annotateParallel(parsed.kind, routed),
          direction: parsed.direction,
          classDefs: parsed.classDefs,
          warning: parsed.warning ?? null,
          c4Flavor: parsed.c4Flavor ?? "C4Context",
          title: parsed.title ?? "",
          accTitle: parsed.accTitle ?? "",
          accDescr: parsed.accDescr ?? "",
          seqItems: parsed.items ?? [],
          parseError: null,
          unsupported: null,
          code,
        });
        draw();
        persist(code);
      } catch (err) {
        if (overtaken()) return;
        if (err instanceof UnsupportedDiagramError) {
          // Not an error from the user's point of view: the file is fine, we
          // just can't offer visual editing for it. Drop the stale graph so
          // the canvas can't be edited into the wrong diagram, and keep the
          // code so it still renders, saves and round-trips untouched.
          loadedDoc = loadingDoc;
          set({
            unsupported: err.diagramType,
            nodes: [],
            edges: [],
            seqItems: [],
            // A form-edited family Mermaid refused: its editor stays, with
            // the reason shown where every parse error is.
            parseError: err.invalid ?? null,
            warning: null,
            code,
          });
          persist(code);
        } else {
          // Not saved: the text came from the document and is still in it.
          // But it is that document's text the editor now shows, and what is
          // typed into it from here belongs there.
          loadedDoc = loadingDoc;
          set({
            parseError: err instanceof Error ? err.message : String(err),
            code,
            // Both belong to the parse that last succeeded, and it was not
            // this one: a warning about the previous code reads as a warning
            // about this, and a read-only family left set would put the
            // canvas into a preview of a document that is no longer here.
            warning: null,
            unsupported: null,
            // Nothing to show, unless this is the document already on screen
            // and the code is mid-keystroke. Switching from a diagram that
            // parses to one that does not used to leave the first one on the
            // canvas: you were in Untitled 9, looking at Untitled 10.
            ...(opts?.editing ? {} : { nodes: [], edges: [], seqItems: [] }),
          });
        }
      } finally {
        if (!get().booted) set({ booted: true });
      }
    },

    onNodesChange: (changes) => {
      if (get().kind === "sequence") {
        // Participants stay on the top row — only horizontal dragging.
        for (const c of changes) {
          if (c.type === "position" && c.position) c.position.y = 0;
        }
      }
      if (get().kind === "kanban") {
        const gone = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
        if (gone.size > 0) {
          fitAfterRelayout = true;
          // A column goes with its cards: they are what it is.
          const cards = get()
            .nodes.filter(
              (n) => n.type === "kbcard" && gone.has(n.data.column) && !gone.has(n.id),
            )
            .map((n) => ({ type: "remove" as const, id: n.id }));
          changes = [...changes, ...cards];
        }
      }
      if (get().kind === "timeline") {
        // Not dragged: a timeline's geometry is its order.
        changes = changes.filter((c) => c.type !== "position");
        const gone = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
        if (gone.size > 0) {
          fitAfterRelayout = true;
          // A section's periods outlive it: they join the section before it
          // (or none), rather than vanishing with a heading.
          const sections = get().nodes.filter((n) => n.type === "tlsection");
          const heir = (id: string): string | null => {
            const i = sections.findIndex((s) => s.id === id);
            for (let j = i - 1; j >= 0; j--)
              if (!gone.has(sections[j].id)) return sections[j].id;
            return null;
          };
          const kept = get().nodes.map((n) =>
            n.type === "tlperiod" && n.data.section && gone.has(n.data.section)
              ? ({ ...n, data: { ...n.data, section: heir(n.data.section) } } as AnyNode)
              : n,
          );
          set({ nodes: kept });
        }
      }
      if (get().kind === "mindmap") {
        const mindmap = mindmapModule();
        // Not dragged: where a node sits is the layout's to say.
        changes = changes.filter((c) => c.type !== "position");
        const asked = changes.filter((c) => c.type === "remove").map((c) => c.id);
        if (asked.length > 0) fitAfterRelayout = true;
        if (mindmap && asked.length > 0) {
          const parent = mindmap.parentMap(get().edges);
          const doomed = new Set<string>();
          for (const id of asked) {
            // The root goes only with the whole map, which is a new diagram.
            if (!parent.has(id)) continue;
            for (const d of mindmap.subtree(id, get().edges)) doomed.add(d);
          }
          changes = [
            ...changes.filter((c) => c.type !== "remove"),
            ...[...doomed].map((id) => ({ type: "remove" as const, id })),
          ];
        }
      }
      const removed = new Set(changes.filter((c) => c.type === "remove").map((c) => c.id));
      // React Flow 13 applies changes as a changeset; the store keeps taking
      // arrays, which the app's own panels build too.
      let nodes = new NodeChangeset<AnyNode>(changes).applyTo(get().nodes);
      if (removed.size > 0) {
        nodes = nodes.map((n) =>
          n.parentId && removed.has(n.parentId)
            ? { ...n, parentId: undefined, extent: undefined }
            : n,
        );
        const ids = new Set(nodes.map((n) => n.id));
        const edges = annotateParallel(
          get().kind,
          get().edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
        );
        set({ nodes, edges, seqItems: rowsWithout(get().seqItems, removed) });
        regenerate();
      } else {
        // A connection's corners are absolute positions, so moving a node
        // would otherwise leave them exactly where they were and send the
        // line off on an errand. Carry them the same way instead — each
        // corner following the end it is nearer.
        const moved = changes.some((c) => c.type === "position" && c.position);
        set({
          nodes,
          ...(moved ? { edges: carryEdges(get().nodes, nodes, get().edges) } : {}),
        });
      }
    },

    onEdgesChange: (changes) => {
      // A mindmap's links are its tree: they change when a branch moves or
      // goes, never on their own (see `presentEdge`).
      if (get().kind === "mindmap") changes = changes.filter((c) => c.type !== "remove");
      const hadRemove = changes.some((c) => c.type === "remove");
      let edges = new EdgeChangeset<FlowEdge>(changes).applyTo(get().edges);
      if (hadRemove) edges = annotateParallel(get().kind, edges);
      const ids = new Set(edges.map((e) => e.id));
      set({
        edges,
        ...(hadRemove
          ? {
              seqItems: get().seqItems.filter(
                (it) => it.kind !== "message" || ids.has(it.edgeId),
              ),
            }
          : {}),
      });
      if (hadRemove) regenerate();
    },

    onConnect: (conn) => {
      if (!conn.source || !conn.target) return;
      const kind = get().kind;
      if (kind === "mindmap") {
        // In a tree a connection can mean one thing: this node, and its
        // branch, now hang from that one. Not under itself or its own
        // descendants, and the root hangs from nothing.
        const mindmap = mindmapModule();
        if (!mindmap) return;
        const { source, target } = conn;
        const parent = mindmap.parentMap(get().edges);
        if (!parent.has(target) || mindmap.subtree(target, get().edges).has(source)) return;
        if (parent.get(target) === source) return;
        const edges = [
          ...get().edges.filter((e) => e.target !== target),
          presentEdge("mindmap", {
            id: `${source}->${target}`,
            source,
            target,
            data: { label: "" },
          }),
        ];
        // Last among its new siblings: moved to the end of the list, which is
        // the order siblings are written in.
        const moved = get().nodes.find((n) => n.id === target)!;
        set({ edges, nodes: [...get().nodes.filter((n) => n.id !== target), moved] });
        fitAfterRelayout = true;
        regenerate();
        return;
      }
      if (kind === "usecase") {
        // A relationship joins actors and use cases; Mermaid refuses one to
        // a boundary or a note.
        const nodes = get().nodes;
        const ends = usecaseModule()?.relationsBetween(
          nodes.find((n) => n.id === conn.source),
          nodes.find((n) => n.id === conn.target),
        );
        if (!ends?.length) {
          set({
            warning:
              "A relationship joins actors and use cases: a system boundary or a note cannot be one of its ends, so it was not drawn.",
          });
          return;
        }
      }
      if (isFamily(kind)) {
        const family = familyModule(kind);
        const nodes = get().nodes;
        const source = nodes.find((n) => n.id === conn.source);
        const target = nodes.find((n) => n.id === conn.target);
        const edit = source && target && family?.connect?.(get().code, source, target);
        if (!edit) return;
        if ("refused" in edit) set({ warning: t(edit.refused) });
        else get().docApply(edit);
        return;
      }
      if (kind === "eventmodeling") {
        // A `->>` written on the frame it leads into, from one written
        // earlier: Mermaid draws no other.
        const em = eventModelingModule();
        const line = (id: string) => {
          const n = get().nodes.find((x) => x.id === id);
          return n?.type === "emframe" ? n.data.line : null;
        };
        const from = line(conn.source);
        const to = line(conn.target);
        if (!em || from === null || to === null) return;
        const edit = em.connectFrames(get().code, from, to);
        if (!edit) return;
        if ("refused" in edit) {
          set({
            warning: t(
              edit.refused === "later"
                ? "em.connectLater"
                : edit.refused === "self"
                  ? "em.connectSelf"
                  : "em.connectAlready",
            ),
          });
          return;
        }
        get().emApply(edit);
        return;
      }
      if (kind === "sankey") {
        // A flow, of ten, unless it would come back round: Mermaid takes
        // such a file and then cannot draw it.
        const sankey = sankeyModule();
        if (!sankey) return;
        if (sankey.wouldLoop(get().edges, conn.source, conn.target)) {
          set({ warning: sankeyLoop(get().nodes, conn.source, conn.target) });
          return;
        }
        const flow = presentEdge("sankey", {
          id: freshId("flow"),
          source: conn.source,
          target: conn.target,
          selected: true,
          data: defaultEdgeData("sankey"),
        });
        set({
          nodes: get().nodes.map((n) => ({ ...n, selected: false }) as AnyNode),
          edges: [...get().edges.map((e) => ({ ...e, selected: false })), flow],
        });
        regenerate();
        return;
      }
      if (
        kind === "architecture" &&
        get().edges.some((e) => e.source === conn.source && e.target === conn.target)
      ) {
        set({ warning: onlyOneConnection(conn.source, conn.target) });
        return;
      }
      const loop = loopWarning(kind, conn.source, conn.target);

      const data = defaultEdgeData(kind);
      if (kind === "architecture" && data.arch) {
        data.arch.lhsDir = (conn.sourceHandle as ArchDir) || "R";
        data.arch.rhsDir = (conn.targetHandle as ArchDir) || "L";
      }
      // `linkStyle default` is on every link, this one too.
      const linkDefault = get().edges[0]?.data?.linkDefault;
      if (linkDefault) data.linkDefault = linkDefault;
      const edge = presentEdge(kind, {
        id: `e${get().edges.length}_${conn.source}_${conn.target}_${Date.now()}`,
        source: conn.source,
        target: conn.target,
        ...(kind === "architecture"
          ? { sourceHandle: data.arch!.lhsDir, targetHandle: data.arch!.rhsDir }
          : {}),
        data,
      });
      set({
        edges: annotateParallel(kind, [...get().edges, edge]),
        ...(kind === "sequence"
          ? { seqItems: [...get().seqItems, { kind: "message" as const, edgeId: edge.id }] }
          : {}),
        ...(loop ? { warning: loop } : {}),
      });
      // `regenerate` rewrites the code and clears `parseError`; it leaves
      // `warning` alone, which is what lets the note above survive the save
      // it triggers.
      regenerate();
    },

    reconnectEdge: (edgeId, end, node, side) => {
      const { kind, nodes, edges } = get();
      const edge = edges.find((e) => e.id === edgeId);
      if (!edge) return;
      const source = end === "source" ? node : edge.source;
      const target = end === "target" ? node : edge.target;
      if (
        kind === "architecture" &&
        edges.some((e) => e.id !== edgeId && e.source === source && e.target === target)
      ) {
        set({ warning: onlyOneConnection(source, target) });
        return;
      }
      const boxes = absoluteBoxes(nodes);
      const kept = boxes.get(end === "source" ? target : source);
      const moved = boxes.get(node);
      if (!kept || !moved) return;

      const data: FlowEdgeData = { ...(edge.data ?? { label: "" }) };
      let handles: Pick<FlowEdge, "sourceHandle" | "targetHandle"> = {};
      if (kind === "architecture" && data.arch) {
        // The face is written into the file here, so it is the face, not a
        // corner, that holds the end — and the corners go, having been laid
        // out for the face it left.
        const dir = ARCH_DIR[side ?? "right"];
        data.arch = { ...data.arch, ...(end === "source" ? { lhsDir: dir } : { rhsDir: dir }) };
        data.points = undefined;
        handles = { sourceHandle: data.arch.lhsDir, targetHandle: data.arch.rhsDir };
      } else {
        const corners = cornersAfterMove(data.points ?? [], end, kept, moved, side);
        data.points = corners.length > 0 ? corners : undefined;
      }
      const loop = loopWarning(kind, source, target);
      set({
        edges: annotateParallel(
          kind,
          edges.map((e) =>
            e.id === edgeId
              ? presentEdge(kind, { ...e, source, target, ...handles, data }, get().classDefs)
              : e,
          ),
        ),
        ...(loop ? { warning: loop } : {}),
      });
      regenerate();
    },

    setReconnecting: (on) => set({ reconnecting: on }),

    onNodeDragStop: (dragged) => {
      // One of the families in model/families.ts: a drop means what its
      // module says it means; anything else, and it goes back.
      if (isFamily(get().kind)) {
        const family = familyModule(get().kind);
        const node = dragged && get().nodes.find((n) => n.id === dragged.id);
        const edit = node && family?.dropped?.(get().code, node, node.position, get().nodes);
        if (edit && "code" in edit) {
          get().docApply(edit);
          return;
        }
        // Back where it was; the reason after the re-read, which clears warnings.
        const why = edit ? t(edit.refused) : null;
        void get()
          .applyCode(get().code, { record: false })
          .then(() => why && set({ warning: why }));
        return;
      }
      // A kanban card lands in the column it was dropped over, at the place
      // among that column's cards its middle came to rest at.
      if (get().kind === "kanban") {
        const kanban = kanbanModule();
        const card = dragged && get().nodes.find((n) => n.id === dragged.id);
        if (!kanban || !card || card.type !== "kbcard") return;
        const size = kanban.cardSize(card);
        const target = kanban.dropTarget(
          get().nodes,
          card.id,
          card.position.x + size.w / 2,
          card.position.y + size.h / 2,
        );
        if (target) get().moveKanbanCard(card.id, target.column, target.index);
        return;
      }
      // Draw.io-style reparenting: dropping a node inside a group joins it,
      // dropping it outside leaves it.
      const { kind, nodes } = get();
      if (dragged && kind !== "sequence") {
        const byId = new Map(nodes.map((n) => [n.id, n]));
        const absOf = (n: AnyNode): { x: number; y: number } => {
          let x = n.position.x;
          let y = n.position.y;
          let p = n.parentId;
          while (p) {
            const pn = byId.get(p);
            if (!pn) break;
            x += pn.position.x;
            y += pn.position.y;
            p = pn.parentId;
          }
          return { x, y };
        };
        const node = byId.get(dragged.id);
        if (node && !isGroup(node)) {
          const size = measureNode(node);
          const w = node.measured?.width ?? size.width;
          const h = node.measured?.height ?? size.height;
          const abs = { ...absOf(node) };
          const cx = abs.x + w / 2;
          const cy = abs.y + h / 2;
          let target: AnyNode | undefined;
          let targetDepth = -1;
          for (const g of nodes) {
            if (!isGroup(g)) continue;
            const ga = absOf(g);
            const gw = Number(g.style?.width ?? g.measured?.width ?? 320);
            const gh = Number(g.style?.height ?? g.measured?.height ?? 220);
            if (cx >= ga.x && cx <= ga.x + gw && cy >= ga.y && cy <= ga.y + gh) {
              let depth = 0;
              let p = g.parentId;
              while (p) {
                depth++;
                p = byId.get(p)?.parentId;
              }
              if (depth > targetDepth) {
                targetDepth = depth;
                target = g;
              }
            }
          }
          if ((target?.id ?? undefined) !== node.parentId) {
            const base = target ? absOf(target) : { x: 0, y: 0 };
            const updated: AnyNode = {
              ...node,
              parentId: target?.id,
              extent: undefined,
              position: { x: abs.x - base.x, y: abs.y - base.y },
            };
            // Keep parents before children in the array.
            set({ nodes: [...nodes.filter((n) => n.id !== node.id), updated] });
            regenerate();
            return;
          }
        }
      }
      repatchPositions();
    },

    setNodeSize: (id, w, h, x, y) => {
      set({
        nodes: get().nodes.map((n) =>
          n.id === id
            ? {
                ...n,
                position: { x, y },
                style: { ...n.style, width: w, height: h },
                width: w,
                height: h,
              }
            : n,
        ),
      });
    },

    resizeNode: (id, w, h) => {
      const node = get().nodes.find((n) => n.id === id);
      if (!node || isLocked(node)) return;
      if (node.type === "shape" && hugsPicture(node.data)) {
        get().fitPictureTo(id, w, h);
        return;
      }
      const min = minSize(node);
      get().setNodeSize(
        id,
        Math.max(min.width, Math.round(w)),
        Math.max(min.height, Math.round(h)),
        node.position.x,
        node.position.y,
      );
      repatchPositions();
    },

    fitPictureTo: (id, w, h) => {
      const node = get().nodes.find((n) => n.id === id);
      if (!node || node.type !== "shape" || !hugsPicture(node.data)) return;
      set({ nodes: get().nodes.map((n) => (n.id === id ? pictureAt(n, w, h) : n)) });
      regenerate();
    },

    resetNodeSize: (id) => {
      const node = get().nodes.find((n) => n.id === id);
      if (!node || isGroup(node)) return;
      set({
        nodes: get().nodes.map((n) =>
          n.id === id
            ? {
                ...n,
                style: { ...n.style, width: undefined, height: undefined },
                width: undefined,
                height: undefined,
                measured: undefined,
              }
            : n,
        ),
      });
      repatchPositions();
    },

    addWaypoint: (edgeId, index, point, commit = true) => {
      patchWaypointList(
        edgeId,
        (points) => [
          ...points.slice(0, index),
          { x: Math.round(point.x), y: Math.round(point.y) },
          ...points.slice(index),
        ],
        commit,
      );
    },

    moveWaypoint: (edgeId, index, point, commit = true) => {
      patchWaypointList(
        edgeId,
        (points) =>
          points.map((p, i) =>
            i === index ? { x: Math.round(point.x), y: Math.round(point.y) } : p,
          ),
        commit,
      );
    },

    setWaypoints: (edgeId, points, commit = true) => {
      patchWaypointList(
        edgeId,
        () => points.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })),
        commit,
      );
    },

    iconLibrary: {},

    addCustomIcons: (files) => {
      // Through the browser's pack first: it cleans, names and keeps them, so
      // the same icons are there for the next diagram too.
      const refs = useIconPack.getState().add(files);
      const pack = useIconPack.getState().icons;
      const library = { ...get().iconLibrary };
      for (const ref of refs) {
        const key = ref.slice(CUSTOM.length + 1);
        if (pack[key]) library[key] = pack[key];
      }
      set({ iconLibrary: library });
      setCarriedIcons(library);
      return refs;
    },

    addCustomIcon: (name, svg) => {
      const clean = sanitiseSvg(svg);
      if (!clean) return null;
      const key = iconName(name);
      const library = { ...get().iconLibrary, [key]: clean };
      set({ iconLibrary: library });
      setCarriedIcons(library);
      return `${CUSTOM}:${key}`;
    },

    setNodeStyle: (nodeId, patch) => restyleNodes(new Map([[nodeId, patch]])),

    lockSelection: (on) => {
      const { nodes, kind } = get();
      if (!placedByHand(kind)) return;
      restyleNodes(new Map(nodes.filter((n) => n.selected).map((n) => [n.id, { locked: on }])));
    },

    stackSelection: (end) => {
      const { nodes, kind } = get();
      if (!placedByHand(kind)) return;
      const ids = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
      const places = placesAt(end, nodes, ids);
      restyleNodes(new Map([...places].map(([id, z]) => [id, { z }])));
    },

    setEdgeStyle: (edgeId, patch, commit = true) => {
      set({
        edges: get().edges.map((e) =>
          e.id === edgeId
            ? {
                ...e,
                data: {
                  ...(e.data ?? { label: "" }),
                  style: { ...(e.data?.style ?? {}), ...patch },
                },
              }
            : e,
        ),
      });
      if (commit) repatchPositions();
    },

    commitWaypoints: () => repatchPositions(),

    removeWaypoint: (edgeId, index) => {
      patchWaypointList(edgeId, (points) => points.filter((_, i) => i !== index));
    },

    appendWaypoint: (edgeId) => {
      const edge = get().edges.find((e) => e.id === edgeId);
      if (!edge) return;
      const boxes = absoluteBoxes(get().nodes);
      const centre = (id: string): Waypoint | null => {
        const b = boxes.get(id);
        return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
      };
      const from = centre(edge.source);
      const to = centre(edge.target);
      if (!from || !to) return;
      const points = edge.data?.points ?? [];
      const last = points[points.length - 1] ?? from;
      get().addWaypoint(edgeId, points.length, {
        x: (last.x + to.x) / 2,
        y: (last.y + to.y) / 2,
      });
    },

    clearWaypoints: (edgeId) => {
      patchWaypointList(edgeId, () => []);
    },

    addNode: (seed, position, next) => {
      const { direction } = get();
      const put = (node: AnyNode) => {
        const nodes = [...get().nodes.map((n) => ({ ...n, selected: false }) as AnyNode), node];
        if (!next) {
          set({ nodes });
          regenerate();
          return;
        }
        set({ nodes: next.place(nodes, node) });
        get().onConnect({ target: node.id, ...next });
      };
      if (seed.type === "mindmap") {
        if (get().kind === "mindmap") get().addMindmapNode({ shape: seed.shape });
        return;
      }
      if (seed.type === "fam") {
        if (isFamily(get().kind)) get().famAdd(seed.what);
        return;
      }
      if (seed.type === "emframe") {
        if (get().kind === "eventmodeling") get().emAdd(seed.entity);
        return;
      }
      if (seed.type === "ikcause" || seed.type === "ikcategory") {
        if (get().kind !== "ishikawa") return;
        // A category hangs off the spine, whatever is picked: the effect's.
        if (seed.type === "ikcategory") {
          set({ nodes: get().nodes.map((n) => ({ ...n, selected: false }) as AnyNode) });
        }
        get().ikAdd("inside");
        return;
      }
      if (seed.type === "ucactor" || seed.type === "uccase") {
        if (get().kind !== "usecase") return;
        const node: AnyNode =
          seed.type === "ucactor"
            ? {
                id: freshId("actor"),
                type: "ucactor",
                position,
                selected: true,
                data: { label: "Actor", actorType: "normal", direction },
              }
            : {
                id: freshId("case"),
                type: "uccase",
                position,
                selected: true,
                data: { label: "Use case", shape: seed.shape, direction },
              };
        const size = measureNode(node);
        const sized = {
          ...node,
          width: size.width,
          height: size.height,
          style: { ...size },
        } as AnyNode;
        put(sized);
        return;
      }
      if (seed.type === "blblock" || seed.type === "blgroup") {
        if (get().kind === "block") get().blockAdd(seed.type === "blblock" ? "block" : "group");
        return;
      }
      if (seed.type === "gtcommit" || seed.type === "gtbranch") {
        if (get().kind === "gitgraph") {
          if (seed.type === "gtcommit") get().gitAddCommit();
          else get().gitAddBranch();
        }
        return;
      }
      if (seed.type === "sknode") {
        if (get().kind === "sankey") get().addSankeyFlow();
        return;
      }
      if (seed.type === "kbcard" || seed.type === "kbcolumn") {
        if (get().kind === "kanban") {
          get().addKanbanCard(seed.type === "kbcolumn" ? { column: "new" } : {});
        }
        return;
      }
      if (seed.type === "tlperiod" || seed.type === "tlsection") {
        if (get().kind === "timeline") {
          get().addTimelinePeriod(seed.type === "tlsection" ? { section: "new" } : {});
        }
        return;
      }
      if (seed.type === "seqnote" || seed.type === "seqblock") {
        if (get().kind !== "sequence") return;
        const items = [...get().seqItems];
        const row = Math.max(
          0,
          Math.min(items.length, Math.round((position.y - SEQ_TOP) / SEQ_SPACING)),
        );
        if (seed.type === "seqnote") {
          let nearest = "";
          let best = Infinity;
          for (const n of get().nodes) {
            if (n.type !== "participant") continue;
            const w = n.measured?.width ?? measureNode(n).width;
            const d = Math.abs(n.position.x + w / 2 - position.x);
            if (d < best) {
              best = d;
              nearest = n.id;
            }
          }
          if (!nearest) return;
          items.splice(row, 0, {
            kind: "note",
            placement: "over",
            a: nearest,
            text: "Note",
          });
        } else {
          // Wrap the message at the drop row, if any; otherwise insert empty.
          const wrapEnd = items[row]?.kind === "message" ? row + 1 : row;
          items.splice(wrapEnd, 0, { kind: "end" });
          if (seed.op === "alt") {
            items.splice(wrapEnd, 0, { kind: "divider", op: "else", label: "" });
          }
          items.splice(row, 0, { kind: "block", op: seed.op, label: "condition" });
        }
        set({ seqItems: items });
        regenerate();
        return;
      }
      let node: AnyNode;
      switch (seed.type) {
        case "shape":
          node = {
            id: freshId("n"),
            type: "shape",
            position,
            data: { label: "New node", shape: seed.shape, direction },
          } satisfies ShapeNode;
          // Never seen on a dot or a bar, so not written into the file either.
          if (isWordless(seed.shape)) node.data.label = node.id;
          break;
        case "state": {
          const prefix = seed.stateType === "normal" ? "s" : seed.stateType;
          node = {
            id: freshId(prefix),
            type: "state",
            position,
            data: {
              label: seed.stateType === "normal" ? "NewState" : "",
              stateType: seed.stateType,
              direction,
            },
          } satisfies StateNode;
          break;
        }
        case "entity":
          node = {
            id: freshId("ENTITY"),
            type: "entity",
            position,
            data: {
              label: freshId("ENTITY"),
              attributes: [{ type: "string", name: "id", keys: ["PK"], comment: "" }],
              direction,
            },
          } satisfies EntityNode;
          break;
        case "class":
          node = {
            id: freshId("Class"),
            type: "class",
            position,
            data: {
              label: freshId("Class"),
              members: [],
              methods: [],
              annotations: [],
              direction,
            },
          } satisfies ClassNode;
          break;
        case "participant": {
          const id = freshId(seed.ptype === "actor" ? "actor" : "p");
          node = {
            id,
            type: "participant",
            position: { x: position.x, y: 0 },
            data: { label: id, ptype: seed.ptype, direction },
          } satisfies ParticipantNode;
          break;
        }
        case "service": {
          const id = freshId("svc");
          useIconPrefs.getState().recordRecent(seed.icon);
          node = {
            id,
            type: "service",
            position,
            data: { label: id, icon: seed.icon, direction },
          } satisfies ServiceNode;
          break;
        }
        case "junction":
          node = {
            id: freshId("j"),
            type: "junction",
            position,
            data: {},
          } satisfies JunctionNode;
          break;
        case "requirement": {
          const element = seed.reqType === "element";
          const id = freshId(element ? "Element" : "Requirement");
          node = {
            id,
            type: "requirement",
            position,
            data: element
              ? { label: id, reqType: "element", elementType: "block", direction }
              : { label: id, reqType: seed.reqType, text: "The system shall …", direction },
          } satisfies RequirementNode;
          break;
        }
        case "c4": {
          const id = freshId("el");
          node = {
            id,
            type: "c4",
            position,
            data: { label: id, c4Shape: seed.c4Shape, descr: "", direction },
          } satisfies C4Node;
          break;
        }
        case "note":
          node = {
            id: freshId("note"),
            type: "note",
            position,
            data: { text: "Note", direction },
          } satisfies NoteNode;
          break;
        case "group": {
          const kind = get().kind;
          const gid = freshId("g");
          node = {
            id: gid,
            type: "group",
            position,
            data: {
              label: gid,
              subgraphId: gid,
              // A named icon when the palette gave one — dropping the
              // Azure "Virtual Networks" icon should make a VNet, not a
              // generic cloud with the wrong picture on it.
              ...(kind === "architecture" ? { icon: seed.icon ?? "cloud" } : {}),
              ...(kind === "c4" ? { boundaryType: "SYSTEM" } : {}),
            },
            style: { width: 340, height: 240 },
          } satisfies GroupNode;
          break;
        }
      }
      if (seed.type === "entity" || seed.type === "class") {
        node = { ...node, data: { ...node.data, label: node.id } } as AnyNode;
      }
      node.selected = true;
      put(node);
    },

    addMindmapNode: (opts = {}) => {
      const mindmap = mindmapModule();
      if (!mindmap || get().kind !== "mindmap") return;
      const nodes = get().nodes;
      const edges = get().edges;
      const parentOf = mindmap.parentMap(edges);
      const minds = nodes.filter((n): n is MindmapNode => n.type === "mindmap");
      const root = minds.find((n) => !parentOf.has(n.id));
      if (!root) return;
      const selected = minds.find((n) => n.selected);
      const parentId = opts.afterId
        ? (parentOf.get(opts.afterId) ?? root.id)
        : (opts.parentId ?? selected?.id ?? root.id);
      const parent = minds.find((n) => n.id === parentId) ?? root;
      const id = freshId("idea");
      const node: MindmapNode = {
        id,
        type: "mindmap",
        position: { ...parent.position },
        selected: true,
        data: {
          label: "New idea",
          shape: opts.shape ?? "default",
          depth: parent.data.depth + 1,
          branch: parent.data.depth === 0 ? -1 : parent.data.branch,
        },
      };
      // Siblings are written in list order: a new sibling goes straight
      // after the one it was added next to, a new child after the rest.
      const unselected = nodes.map((n) => ({ ...n, selected: false }));
      const at = opts.afterId ? unselected.findIndex((n) => n.id === opts.afterId) + 1 : -1;
      const next =
        at > 0
          ? [...unselected.slice(0, at), node, ...unselected.slice(at)]
          : [...unselected, node];
      set({
        nodes: next,
        edges: [
          ...edges,
          presentEdge("mindmap", {
            id: `${parent.id}->${id}`,
            source: parent.id,
            target: id,
            data: { label: "" },
          }),
        ],
      });
      fitAfterRelayout = true;
      regenerate();
    },

    addTimelinePeriod: (opts = {}) => {
      if (get().kind !== "timeline") return;
      const nodes: AnyNode[] = get().nodes.map((n) => ({ ...n, selected: false }) as AnyNode);
      const sections = nodes.filter((n): n is TimelineSectionNode => n.type === "tlsection");
      const periods = nodes.filter((n): n is TimelinePeriodNode => n.type === "tlperiod");
      const after =
        periods.find((p) => p.id === opts.afterId) ??
        periods.find((p) => get().nodes.find((n) => n.id === p.id)?.selected);
      const added: AnyNode[] = [];
      let section: string | null = after ? after.data.section : (sections.at(-1)?.id ?? null);
      if (opts.section === "new") {
        const id = freshId("section");
        added.push({
          id,
          type: "tlsection",
          position: { x: 0, y: 0 },
          data: { label: "New section", sectionIndex: sections.length },
        } satisfies TimelineSectionNode);
        section = id;
      }
      const sectionIndex = section
        ? Math.max(
            0,
            sections.findIndex((s) => s.id === section),
          )
        : -1;
      added.push({
        id: freshId("period"),
        type: "tlperiod",
        position: { x: 0, y: 0 },
        selected: true,
        data: { label: "New period", events: [], section, sectionIndex },
      } satisfies TimelinePeriodNode);
      // The written order is the list's order within a section: straight
      // after the period it was added next to, else at the end.
      const at =
        after && opts.section !== "new" ? nodes.findIndex((n) => n.id === after.id) + 1 : -1;
      set({
        nodes:
          at > 0 ? [...nodes.slice(0, at), ...added, ...nodes.slice(at)] : [...nodes, ...added],
      });
      fitAfterRelayout = true;
      regenerate();
    },

    addTimelineEvent: (periodId) => {
      const period = get().nodes.find((n) => n.id === periodId);
      if (!period || period.type !== "tlperiod") return;
      get().updateNodeData(periodId, { events: [...period.data.events, "New event"] });
    },

    moveTimelinePeriod: (id, delta) => {
      if (get().kind !== "timeline") return;
      const nodes = get().nodes;
      const me = nodes.find((n) => n.id === id);
      if (!me || me.type !== "tlperiod") return;
      const siblings = nodes
        .filter(
          (n): n is TimelinePeriodNode =>
            n.type === "tlperiod" && n.data.section === me.data.section,
        )
        .map((n) => n.id);
      const i = siblings.indexOf(id);
      const j = i + delta;
      if (j < 0 || j >= siblings.length) return;
      const a = nodes.findIndex((n) => n.id === siblings[i]);
      const b = nodes.findIndex((n) => n.id === siblings[j]);
      const next = [...nodes];
      [next[a], next[b]] = [next[b], next[a]];
      set({ nodes: next });
      regenerate();
    },

    addKanbanCard: (opts = {}) => {
      if (get().kind !== "kanban") return;
      const nodes: AnyNode[] = get().nodes.map((n) => ({ ...n, selected: false }) as AnyNode);
      const columns = nodes.filter((n): n is KanbanColumnNode => n.type === "kbcolumn");
      const picked = get().nodes.find((n) => n.selected);
      const after = nodes.find(
        (n): n is KanbanCardNode =>
          n.type === "kbcard" &&
          n.id === (opts.afterId ?? (picked?.type === "kbcard" ? picked.id : "")),
      );
      const added: AnyNode[] = [];
      let column =
        opts.column && opts.column !== "new"
          ? opts.column
          : (after?.data.column ?? (picked?.type === "kbcolumn" ? picked.id : columns[0]?.id));
      if (opts.column === "new" || !column) {
        column = freshId("column");
        added.push({
          id: column,
          type: "kbcolumn",
          position: { x: 0, y: 0 },
          draggable: false,
          data: { label: "New column", index: columns.length },
        } satisfies KanbanColumnNode);
      }
      added.push({
        id: freshId("card"),
        type: "kbcard",
        position: { x: 0, y: 0 },
        selected: true,
        data: { label: "New card", column },
      } satisfies KanbanCardNode);
      // Written in list order within a column: straight after the card it
      // was added next to, else after the column's last card.
      const inColumn = nodes.filter((n) => n.type === "kbcard" && n.data.column === column);
      const anchor = after ?? inColumn.at(-1) ?? nodes.find((n) => n.id === column);
      const at = anchor && opts.column !== "new" ? nodes.indexOf(anchor) + 1 : -1;
      set({
        nodes:
          at > 0 ? [...nodes.slice(0, at), ...added, ...nodes.slice(at)] : [...nodes, ...added],
      });
      fitAfterRelayout = true;
      regenerate();
    },

    moveKanbanCard: (id, column, index) => {
      const kanban = kanbanModule();
      if (!kanban || get().kind !== "kanban") return;
      const nodes = kanban.moveCard(get().nodes, id, column, index);
      set({ nodes });
      // Let go where it was: back into its place, and no step of undo that
      // changes nothing.
      if (codeFor(nodes, get().edges) === get().code) relayoutTree(get().code);
      else regenerate();
    },

    addSankeyFlow: (opts = {}) => {
      const sankey = sankeyModule();
      if (!sankey || get().kind !== "sankey") return;
      const nodes = get().nodes.map((n) => ({ ...n, selected: false }) as AnyNode);
      const edges = get().edges.map((e) => ({ ...e, selected: false }));
      const picked = get().nodes.find((n) => n.selected && n.type === "sknode");
      const skNodes = nodes.filter((n): n is SankeyNodeNode => n.type === "sknode");
      const make = (label: string, selected = false): SankeyNodeNode => ({
        id: freshId("sk"),
        type: "sknode",
        position: { x: 0, y: 0 },
        selected,
        data: { label, inflow: 0, outflow: 0, h: 0, colour: skNodes.length },
      });
      let from = skNodes.find((n) => n.id === (opts.from ?? picked?.id)) ?? skNodes.at(-1);
      const added: SankeyNodeNode[] = [];
      if (!from) {
        from = make(sankey.freshName(nodes, "Source"));
        added.push(from);
      }
      const to = make(sankey.freshName([...nodes, ...added], "New node"), true);
      added.push(to);
      const spare = from.data.inflow - from.data.outflow;
      const value = spare > 0 ? String(Math.round(spare * 100) / 100) : "10";
      const flow = presentEdge("sankey", {
        id: freshId("flow"),
        source: from.id,
        target: to.id,
        data: { label: "", sk: { value } },
      });
      set({ nodes: [...nodes, ...added], edges: [...edges, flow] });
      fitAfterRelayout = true;
      regenerate();
    },

    setSankeyFlow: (id, patch) => {
      const sankey = sankeyModule();
      const edge = get().edges.find((e) => e.id === id);
      if (!sankey || !edge?.data?.sk) return;
      const source = patch.source ?? edge.source;
      const target = patch.target ?? edge.target;
      const others = get().edges.filter((e) => e.id !== id);
      if (
        (source !== edge.source || target !== edge.target) &&
        sankey.wouldLoop(others, source, target)
      ) {
        set({ warning: sankeyLoop(get().nodes, source, target) });
        return;
      }
      const sk = {
        ...edge.data.sk,
        ...(patch.value !== undefined ? { value: patch.value } : {}),
      };
      set({
        edges: get().edges.map((e) =>
          e.id === id ? { ...e, source, target, data: { ...e.data!, sk } } : e,
        ),
      });
      regenerate();
    },

    gitApply: (edit) => {
      if (get().kind !== "gitgraph") return;
      fitAfterRelayout = true;
      void get()
        .applyCode(edit.code, { record: true })
        .then(() => {
          if (get().kind === "gitgraph") get().selectOnly(`g${edit.line}`, "node");
        });
    },

    gitAddCommit: () => {
      const git = gitGraphModule();
      if (!git || get().kind !== "gitgraph") return;
      const picked = get().nodes.find((n) => n.selected && n.type === "gtcommit");
      get().gitApply(
        git.addCommitAfter(get().code, picked?.type === "gtcommit" ? picked.data.line : null),
      );
    },

    gitAddBranch: () => {
      const git = gitGraphModule();
      if (!git || get().kind !== "gitgraph") return;
      const picked = get().nodes.find((n) => n.selected && n.type === "gtcommit");
      const taken = new Set(
        get()
          .nodes.filter((n) => n.type === "gtbranch")
          .map((n) => String(n.data.label)),
      );
      let name = "feature";
      for (let k = 2; taken.has(name); k++) name = `feature-${k}`;
      get().gitApply(
        git.addBranchFrom(
          get().code,
          picked?.type === "gtcommit" ? picked.data.line : null,
          name,
        ),
      );
    },

    blockApply: (edit) => {
      if (get().kind !== "block") return;
      fitAfterRelayout = true;
      void get()
        .applyCode(edit.code, { record: true })
        .then(() => {
          if (get().kind === "block" && edit.select) get().selectOnly(edit.select, "node");
        });
    },

    docApply: (edit) => {
      const kind = get().kind;
      if (!isFamily(kind)) return;
      void get()
        .applyCode(edit.code, { record: true })
        .then(() => {
          if (get().kind !== kind || !edit.select) return;
          const isEdge = get().edges.some((e) => e.id === edit.select);
          get().selectOnly(edit.select, isEdge ? "edge" : "node");
        });
    },

    famAdd: (what) => {
      const kind = get().kind;
      const family = isFamily(kind) ? familyModule(kind) : null;
      if (!family?.add) return;
      const picked = get().nodes.find((n) => n.selected) ?? null;
      const edit = family.add(get().code, picked, what);
      if (edit) {
        fitAfterRelayout = true;
        get().docApply(edit);
      }
    },

    emApply: (edit) => {
      if (get().kind !== "eventmodeling") return;
      fitAfterRelayout = true;
      void get()
        .applyCode(edit.code, { record: true })
        .then(() => {
          if (get().kind === "eventmodeling") get().selectOnly(`em${edit.line}`, "node");
        });
    },

    emAdd: (entity) => {
      const em = eventModelingModule();
      if (!em || get().kind !== "eventmodeling") return;
      const picked = get().nodes.find((n) => n.selected && n.type === "emframe");
      const edit = em.addFrame(
        get().code,
        picked?.type === "emframe" ? picked.data.line : null,
        entity,
      );
      if (edit) get().emApply(edit);
    },

    ikApply: (edit) => {
      if (get().kind !== "ishikawa") return;
      fitAfterRelayout = true;
      void get()
        .applyCode(edit.code, { record: true })
        .then(() => {
          if (get().kind === "ishikawa") get().selectOnly(`ik${edit.line}`, "node");
        });
    },

    ikAdd: (where) => {
      const ishikawa = ishikawaModule();
      if (!ishikawa || get().kind !== "ishikawa") return;
      const picked = get().nodes.find((n) => n.selected && n.type === "iknode");
      const head = get().nodes.find((n) => n.type === "iknode" && n.data.depth === 0);
      const at = picked ?? head;
      if (!at || at.type !== "iknode") return;
      const text =
        at.data.depth === 0 || (where === "after" && at.data.depth === 1)
          ? "New category"
          : "New cause";
      const edit =
        where === "inside"
          ? ishikawa.addInside(get().code, at.data.line, text)
          : ishikawa.addAfter(get().code, at.data.line, text);
      if (edit) get().ikApply(edit);
    },

    blockAdd: (what) => {
      const block = blockModule();
      if (!block || get().kind !== "block") return;
      const picked = get().nodes.find((n) => n.selected)?.id ?? null;
      const code = get().code;
      get().blockApply(
        what === "block"
          ? block.addBlockNear(code, picked, "New block")
          : what === "space"
            ? block.addSpaceNear(code, picked)
            : block.addGroupNear(code, picked, "New group", "New block"),
      );
    },

    removeSankey: (ids) => {
      if (get().kind !== "sankey") return;
      const gone = new Set(ids);
      set({
        nodes: get().nodes.filter((n) => !gone.has(n.id)),
        edges: get().edges.filter(
          (e) => !gone.has(e.id) && !gone.has(e.source) && !gone.has(e.target),
        ),
      });
      fitAfterRelayout = true;
      regenerate();
    },

    stepKanbanCard: (id, dx, dy) => {
      const card = get().nodes.find((n) => n.id === id);
      if (!card || card.type !== "kbcard") return;
      const columns = get()
        .nodes.filter((n) => n.type === "kbcolumn")
        .map((n) => n.id);
      const cards = (column: string) =>
        get()
          .nodes.filter((n) => n.type === "kbcard" && n.data.column === column)
          .map((n) => n.id);
      if (dx !== 0) {
        const to = columns[columns.indexOf(card.data.column) + dx];
        if (!to) return;
        // Beside the place it had, as near as the other column allows.
        const at = Math.min(cards(card.data.column).indexOf(id), cards(to).length);
        get().moveKanbanCard(id, to, at);
        return;
      }
      const here = cards(card.data.column).filter((c) => c !== id);
      const at = cards(card.data.column).indexOf(id) + dy;
      if (at < 0 || at > here.length) return;
      get().moveKanbanCard(id, card.data.column, at);
    },

    moveMindmapNode: (id, delta) => {
      const mindmap = mindmapModule();
      if (!mindmap || get().kind !== "mindmap") return;
      const parent = mindmap.parentMap(get().edges).get(id);
      if (!parent) return;
      const nodes = get().nodes;
      const parentOf = mindmap.parentMap(get().edges);
      const siblings = nodes.filter((n) => parentOf.get(n.id) === parent).map((n) => n.id);
      const i = siblings.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= siblings.length) return;
      // Swap the two siblings' places in the list, which is their order.
      const a = nodes.findIndex((n) => n.id === siblings[i]);
      const b = nodes.findIndex((n) => n.id === siblings[j]);
      const next = [...nodes];
      [next[a], next[b]] = [next[b], next[a]];
      set({ nodes: next });
      regenerate();
    },

    updateNodeData: (id, patch, opts) => get().updateNodesData([[id, patch]], opts),

    updateNodesData: (patches, opts) => {
      if (patches.length === 0) return;
      const byId = new Map(patches);
      const joins = joinsBurst([...byId.keys()], opts?.burst);
      let nodes = get().nodes.map((n) => {
        const patch = byId.get(n.id);
        return patch ? ({ ...n, data: { ...n.data, ...patch } } as AnyNode) : n;
      });
      let edges = get().edges;
      if (get().kind === "requirement") {
        const renames = patches.flatMap(([id, patch]): Array<[string, string]> =>
          typeof patch.label === "string" ? [[id, patch.label]] : [],
        );
        ({ nodes, edges } = renameRequirements(nodes, edges, renames));
      }
      set({ nodes, edges });
      regenerate({ record: !joins });
    },

    updateEdgeData: (id, patch, opts) => {
      const { kind, classDefs } = get();
      const joins = joinsBurst([id], opts?.burst);
      const mapped = get().edges.map((e) => {
        if (e.id !== id || !e.data) return e;
        const data: FlowEdgeData = {
          ...e.data,
          ...patch,
          ...(patch.er ? { er: { ...e.data.er!, ...patch.er } } : {}),
          ...(patch.cls ? { cls: { ...e.data.cls!, ...patch.cls } } : {}),
          ...(patch.arch ? { arch: { ...e.data.arch!, ...patch.arch } } : {}),
        };
        const next = { ...e, data };
        if (data.arch) {
          next.sourceHandle = data.arch.lhsDir;
          next.targetHandle = data.arch.rhsDir;
        }
        return presentEdge(kind, next, classDefs);
      });
      // presentEdge resets the edge type — re-derive parallel fan-out.
      set({ edges: annotateParallel(kind, mapped) });
      regenerate({ record: !joins });
    },

    setTitle: async (text) => {
      const { withTitle } = await import("./model/writeTitle");
      const { kind, code } = get();
      let next = withTitle(kind, code, text);
      // The look goes with the title it was for.
      if (!text.trim()) next = patchTitleStyle(next, null);
      if (next !== code) await get().applyCode(next, { record: true, editing: true });
    },

    setFont: async (name) => {
      const { withFont } = await import("./model/writeFont");
      const { code } = get();
      const next = withFont(code, name);
      if (next !== code) await get().applyCode(next, { record: true, editing: true });
    },

    setTitleStyle: (patch, opts) => {
      const { code } = get();
      const joins = joinsBurst(["%title"], opts?.burst);
      const next = patchTitleStyle(code, patch && { ...readTitleStyle(code), ...patch });
      if (next === code) return;
      if (!joins) record(code);
      if (drawn?.code === code) drawn.code = next;
      set({ code: next });
      persist(next);
    },

    selectTitle: (on) => {
      if (on === get().titleSelected) return;
      // One thing at a time: what else was picked no longer is.
      set({
        titleSelected: on,
        ...(on
          ? {
              nodes: get().nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
              edges: get().edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
            }
          : {}),
      });
    },

    setDiagramMeta: (patch) => {
      set(patch);
      regenerate();
    },

    setDirection: (direction) => {
      set({
        direction,
        nodes: get().nodes.map((n) =>
          isGroup(n) ? n : ({ ...n, data: { ...n.data, direction } } as AnyNode),
        ),
      });
      regenerate();
    },

    runAutoLayout: async (style = "auto") => {
      const { nodes, edges, direction, kind } = get();
      // Arranging a large drawing takes seconds, and another document may be
      // opened meanwhile: the arrangement is for this one, and dropped if it
      // is no longer the one on screen when it is ready.
      const doc = loadedDoc;
      set({ arranging: true });
      try {
        if (kind === "sequence") {
          set({
            nodes: nodes.map((n, i) => ({ ...n, position: { x: i * 220, y: 0 } })),
          });
          repatchPositions();
          // A sequence gets a column of participants, not one of the five
          // arrangements — the menu's claim would be a lie, so none is made.
          set({ lastArranged: null });
          return;
        }
        const { autoLayout, withRoutes } = await import("./layout/autoLayout");
        if (loadedDoc !== doc) return;
        const drawn = await autoLayout(nodes, edges, direction, style, kind);
        if (loadedDoc !== doc) return;
        // The old corners go. A corner is layout — the store patches it back
        // into the document through `repatchPositions` for that very reason —
        // and rearranging replaces the layout. Kept, they stay at the
        // coordinates they were dropped at while every node moves out from
        // under them, so a connection sets off sideways to a point that means
        // nothing any more and comes back: a visible spur to nowhere. Undo
        // brings them back with the arrangement they belonged to.
        //
        // In their place, the corners the arrangement routed each line through,
        // where it routed them (`autoLayout`): the boxes were placed so those
        // lines would have room, and a line routed afresh went its own way.
        const { places, dx, dy } = aroundLocked(get().nodes, drawn.positions);
        const kept = new Set(
          get()
            .nodes.filter(isLocked)
            .map((n) => n.id),
        );
        const routes = Object.fromEntries(
          Object.entries(drawn.routes)
            // A line to a node that was not moved is not the one arranged.
            .filter(([id]) => {
              const e = kept.size ? get().edges.find((x) => x.id === id) : undefined;
              return !e || !(kept.has(e.source) || kept.has(e.target));
            })
            .map(([id, points]) => [id, points.map((p) => ({ x: p.x + dx, y: p.y + dy }))]),
        );
        set({ edges: withRoutes(get().edges, routes) });
        applyPositions(places, false);
        set({ lastArranged: drawn.arranged });
      } finally {
        set({ arranging: false });
      }
    },

    tidyUp: async () => {
      if (!canTidy(get().kind)) return false;
      const doc = loadedDoc;
      const { tidy } = await import("./layout/tidy");
      if (loadedDoc !== doc) return false;
      const { nodes, edges } = get();
      const places = tidy(nodes);
      if (Object.keys(places).length === 0) return false;
      const moved = nodes.map((n) => {
        const p = places[n.id];
        return p ? ({ ...n, position: { x: p.x, y: p.y } } as AnyNode) : n;
      });
      // The corners somebody placed go with the nodes, as they do in a drag.
      set({ edges: carryEdges(nodes, moved, edges) });
      applyPositions(places, false);
      return true;
    },

    swapHistory: (outgoingId, incomingId) => {
      if (outgoingId) histories.set(outgoingId, { past, future });
      const next = histories.get(incomingId) ?? { past: [], future: [] };
      past = next.past;
      future = next.future;
      syncHistoryFlags();
      // Each document owns its own AI conversation: a request is about the
      // diagram on screen, so it dies when its diagram steps off. The guard
      // keeps the first mount (aiDocId null) from being mistaken for a move.
      if (get().aiDocId !== incomingId) {
        aiRun?.abort();
        set({ aiDocId: incomingId, aiTurns: [], aiHighlight: null });
      }
    },

    newDiagram: (kind) => {
      void get().applyCode(NEW_DIAGRAM[kind], { forceLayout: true, record: true });
    },

    undo: async () => {
      if (past.length === 0) return;
      future.push(get().code);
      const prev = past.pop()!;
      syncHistoryFlags();
      await get().applyCode(prev);
    },

    redo: async () => {
      if (future.length === 0) return;
      past.push(get().code);
      const next = future.pop()!;
      syncHistoryFlags();
      await get().applyCode(next);
    },

    setAiOpen: (open) => set({ aiOpen: open }),
    setAiModel: (model) => set({ aiModel: model }),
    // The real engine reports its download through this; stub builds never
    // call it, so the status line stays quiet there.
    setAiModelStatus: (status) => set({ aiModelStatus: status }),

    aiGenerate: async (request) => {
      aiRun?.abort();
      const ctrl = new AbortController();
      aiRun = ctrl;
      const id = `ai-${++aiTurnSeq}`;
      // The request becomes the next pair of bubbles straight away — before
      // even Generate's own code has loaded on a first request — so the
      // thread reads like a conversation from the moment Send is pressed,
      // and the streaming below fills its answer side.
      set({
        aiHighlight: null,
        aiTurns: [
          ...get().aiTurns,
          {
            id,
            request: request.trim(),
            state: "working",
            code: "",
            error: null,
            attempts: 1,
            codeBefore: null,
          },
        ],
      });
      const {
        getProvider,
        ServerError,
        DiagramGenerationError,
        generateDiagram,
        applyHouseStyle,
        diagramChanges,
      } = await loadAi();
      // The local engine loads its model on first use, so "available" is not
      // the gate here: only the mode mattering is "no provider at all" —
      // and then the request was never sent, so its bubble goes again.
      const provider = getProvider((status) => set({ aiModelStatus: status }));
      if (!provider || ctrl.signal.aborted) {
        set({ aiTurns: get().aiTurns.filter((t) => t.id !== id) });
        return;
      }
      try {
        const result = await generateDiagram(
          {
            kind: get().kind,
            // Without the positions comment: it is a line of JSON coordinates
            // the model has no use for (the answer is laid out afresh), and a
            // small model shown one tends to recite it back — measured on the
            // 1.5B, a two-second answer became a thousand tokens of loop.
            code: stripPositions(get().code),
            request: request.trim(),
            model: get().aiModel,
          },
          provider,
          {
            signal: ctrl.signal,
            // Paint the running text, so "Draw" shows work rather than a
            // busy cursor with nothing happening.
            onToken: (text) => set({ aiTurns: patchTurn(get().aiTurns, id, { code: text }) }),
            // A retry starts a fresh draw: the half-written first answer is
            // gone and a new one takes its place.
            onAttempt: (attempt) =>
              set({ aiTurns: patchTurn(get().aiTurns, id, { attempts: attempt, code: "" }) }),
          },
        );
        // The house style is applied here rather than asked of the model —
        // see `src/ai/style.ts` for why. A pass that produced something
        // mermaid cannot read is thrown away: the model's own answer parsed,
        // and a styling flourish is never worth losing the drawing over.
        let code = result.code;
        try {
          const styled = applyHouseStyle(code);
          await parseDiagram(styled);
          code = styled;
        } catch {
          /* keep the answer exactly as the model drew it */
        }
        // What was on the canvas a moment ago, kept on the turn so this one
        // exchange can be taken back later without disturbing the others.
        const before = get().code;
        code = carryOverTitleStyle(before, code);
        // Kept in the history as well as on the turn: the turn's way back is
        // gone once the conversation is cleared, the history's is not.
        if (loadedDoc) await checkpoint(loadedDoc, before, "beforeGenerate").catch(() => null);
        // The answer goes onto the canvas by itself. A turn is an instruction
        // to change the drawing, so making the reader press a second button
        // to watch their own request take effect is a step with nothing in
        // it — and the fit afterwards is what makes the change visible: a new
        // node laid out below the last one is off-screen otherwise, which
        // reads as nothing having happened at all.
        //
        // Applied *before* the turn is called done, and not after: a turn
        // that reports having landed while the canvas still holds the old
        // drawing is telling the reader something that is not yet true.
        await get().applyCode(code, { record: true, forceLayout: true });
        get().requestFit();
        // What changed, for the conversation to say and the canvas to show.
        const changes = await diagramChanges(before, code);
        set({
          aiTurns: patchTurn(get().aiTurns, id, {
            state: "done",
            code,
            error: null,
            attempts: result.attempts,
            codeBefore: before,
            changes,
          }),
          aiHighlight: changes
            ? {
                nodes: [...changes.addedNodes, ...changes.renamedNodes].map((n) => n.id),
                edges: changes.addedEdges.map((e) => [e.source, e.target] as [string, string]),
              }
            : null,
        });
      } catch (err) {
        if (isAbortError(err)) {
          // Stopped on purpose: the half-drawn turn never happened, so the
          // conversation shows only exchanges that reached an end.
          set({ aiTurns: get().aiTurns.filter((t) => t.id !== id) });
          return;
        }
        const failed = err instanceof DiagramGenerationError ? err : null;
        const turn = get().aiTurns.find((t) => t.id === id);
        set({
          aiTurns: patchTurn(get().aiTurns, id, {
            state: "error",
            // The last draw is shown back, so the user sees what the model
            // made of their request instead of an opaque failure.
            code: failed?.code ?? turn?.code ?? "",
            error: err instanceof Error ? err.message : String(err),
            reason: err instanceof ServerError ? err.reason : null,
            attempts: failed?.attempts ?? turn?.attempts ?? 1,
          }),
        });
      } finally {
        if (aiRun === ctrl) aiRun = null;
      }
    },

    aiCancel: () => aiRun?.abort(),

    aiUndoTurn: (turnId) => {
      const turn = get().aiTurns.find((t) => t.id === turnId);
      // Only a turn that actually reached the canvas has a way back.
      if (!turn || !turn.codeBefore) return;
      const back = turn.codeBefore;
      // The turn keeps its answer but gives up its way back: undoing the same
      // exchange twice would restore a document that is no longer the one it
      // came before.
      set({
        aiTurns: patchTurn(get().aiTurns, turnId, { codeBefore: null }),
        aiHighlight: null,
      });
      void get()
        .applyCode(back, { record: true, forceLayout: true })
        .then(() => get().requestFit());
    },

    requestFit: () => set({ fitSeq: get().fitSeq + 1 }),

    aiClear: () => set({ aiTurns: [] }),

    copySelection: () => {
      const chosen = get().nodes.filter((n) => n.selected);
      clipboard = takePart(
        get(),
        chosen.map((n) => n.id),
      );
      return clipboard !== null;
    },

    cutSelection: () => {
      if (!canPlace(get().kind)) return false;
      const free = get().nodes.filter((n) => n.selected && !isLocked(n));
      const part = takePart(
        get(),
        free.map((n) => n.id),
      );
      if (!part) return false;
      clipboard = part;
      // What was copied, and nothing else that is selected: a link picked
      // along with it would be gone for good.
      get().onNodesChange(part.nodes.map((n) => ({ type: "remove", id: n.id })));
      return true;
    },

    pasteClipboard: () => {
      if (!clipboard) return "empty";
      const { kind } = get();
      if (!fits(clipboard, kind)) return "otherKind";
      if (!canPlace(kind)) return "unavailable";
      const now = Date.now();
      const whole = placePart(clipboard, get(), (i) => `e${now}_${++pasted}_${i}`);
      set({
        nodes: whole.nodes,
        edges: annotateParallel(
          kind,
          whole.edges.map((e) => presentEdge(kind, e, whole.classDefs)),
        ),
        seqItems: whole.seqItems,
        classDefs: whole.classDefs,
      });
      regenerate();
      return "pasted";
    },

    copiedPart: () => {
      const { nodes: all, edges: allEdges, kind, code } = get();
      const chosen = all.filter((n) => n.selected);
      // A sequence diagram's rows are a stream that names its participants;
      // a few of them torn out of it is not a diagram. It goes whole.
      if (chosen.length === 0 || kind === "sequence")
        return { nodes: all, edges: allEdges, code };
      // A group brings what it holds, at any depth, and a node taken out of its
      // group stands where it stood, on its own.
      const keep = withContents(
        get(),
        chosen.map((n) => n.id),
      );
      const nodes = nodesOf(all, keep);
      const edges = allEdges.filter((e) => keep.has(e.source) && keep.has(e.target));
      return { nodes, edges, code: codeFor(nodes, edges, true) };
    },

    pasteImage: (picture, at) => {
      const { kind, direction } = get();
      if (!flowLike(kind)) return false;
      const node: ShapeNode = {
        id: freshId("img"),
        type: "shape",
        position: { x: at.x - picture.width / 2, y: at.y - picture.height / 2 },
        selected: true,
        // Drawn as draw.io pictures are: the picture, with no box round it.
        data: {
          label: picture.label ?? "",
          shape: "square",
          direction,
          img: picture.src,
          imgWidth: picture.width,
          imgHeight: picture.height,
          styles: ["fill:none", "stroke:none"],
        },
      };
      set({ nodes: [...get().nodes.map((n) => ({ ...n, selected: false })), node] });
      regenerate();
      return true;
    },

    cropImage: (id, picture) => {
      set({
        nodes: get().nodes.map((n) => {
          if (n.id !== id || n.type !== "shape" || !n.data.img) return n;
          const was = { w: n.data.imgWidth ?? IMG_SIZE, h: n.data.imgHeight ?? IMG_SIZE };
          const sized = n.style?.width != null && n.style?.height != null;
          return {
            ...n,
            data: {
              ...n.data,
              img: picture.src,
              imgWidth: picture.width,
              imgHeight: picture.height,
            },
            ...(sized
              ? {
                  style: {
                    ...n.style,
                    width: Math.max(1, Number(n.style!.width) - was.w + picture.width),
                    height: Math.max(1, Number(n.style!.height) - was.h + picture.height),
                  },
                }
              : {}),
          };
        }),
      });
      regenerate();
    },

    groupSelection: () => {
      const { kind, nodes } = get();
      if (!canGroup(kind)) return;
      const selected = groupableSelection(nodes);
      if (selected.length === 0) return;
      const parent = selected[0].parentId;

      const PAD = 28;
      const TITLE = 34;
      const boxes = selected.map((n) => {
        const s = measureNode(n);
        // A container is as big as it was drawn, which is in its style; only
        // a leaf can be estimated from its contents. `Number(undefined)` is
        // NaN rather than nullish, so the fallback has to be explicit.
        const styled = (v: unknown): number | null => {
          const parsed = Number(v);
          return Number.isFinite(parsed) ? parsed : null;
        };
        const w = n.measured?.width ?? styled(n.style?.width) ?? s.width;
        const h = n.measured?.height ?? styled(n.style?.height) ?? s.height;
        return {
          x1: n.position.x,
          y1: n.position.y,
          x2: n.position.x + w,
          y2: n.position.y + h,
        };
      });
      const x1 = Math.min(...boxes.map((b) => b.x1)) - PAD;
      const y1 = Math.min(...boxes.map((b) => b.y1)) - PAD - TITLE;
      const x2 = Math.max(...boxes.map((b) => b.x2)) + PAD;
      const y2 = Math.max(...boxes.map((b) => b.y2)) + PAD;

      const gid = freshId("g");
      const group: GroupNode = {
        id: gid,
        type: "group",
        position: { x: x1, y: y1 },
        data: {
          label: gid,
          subgraphId: gid,
          ...(kind === "architecture" ? { icon: "cloud" } : {}),
          ...(kind === "c4" ? { boundaryType: "SYSTEM" } : {}),
        },
        style: { width: x2 - x1, height: y2 - y1 },
        ...(parent ? { parentId: parent } : {}),
      };
      const selectedIds = new Set(selected.map((n) => n.id));
      const rest = nodes.map((n) =>
        selectedIds.has(n.id)
          ? ({
              ...n,
              parentId: gid,
              position: { x: n.position.x - x1, y: n.position.y - y1 },
              selected: false,
            } as AnyNode)
          : n,
      );
      // Parents must precede children: insert the group before its members.
      const firstChild = rest.findIndex((n) => selectedIds.has(n.id));
      rest.splice(firstChild, 0, { ...group, selected: true });
      set({ nodes: rest });
      regenerate();
    },

    updateSeqItem: (index, item) => {
      const items = [...get().seqItems];
      if (!items[index]) return;
      items[index] = item;
      set({ seqItems: items });
      regenerate();
    },

    removeSeqItem: (index) => {
      set({ seqItems: removeSeqItemAt(get().seqItems, index) });
      regenerate();
    },

    selectOnly: (id, target) => {
      set({
        nodes: get().nodes.map((n) => ({ ...n, selected: target === "node" && n.id === id })),
        edges: get().edges.map((e) => ({ ...e, selected: target === "edge" && e.id === id })),
      });
    },

    selectNodes: (ids) => {
      const chosen = new Set(ids);
      set({
        // Only what changes gets a new object, for the reason the arranging
        // commands give: replacing every node makes React Flow re-sync.
        nodes: get().nodes.map((n) =>
          !!n.selected === chosen.has(n.id) ? n : { ...n, selected: chosen.has(n.id) },
        ),
      });
    },

    selectAll: () => {
      set({
        nodes: get().nodes.map((n) => ({ ...n, selected: true })),
        edges: get().edges.map((e) => ({ ...e, selected: true })),
      });
    },

    nudgeSelection: (dx, dy) => {
      const nodes = get().nodes;
      if (!nodes.some((n) => n.selected && !isLocked(n))) return;
      set({
        nodes: nodes.map((n) =>
          n.selected && !isLocked(n)
            ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
            : n,
        ),
      });
      // Position-only change: rewrite the positions comment and leave the
      // rest of the user's mermaid text alone, exactly as a drag does.
      repatchPositions();
    },

    alignSelection: (edge) => {
      const targets = alignableSelection(get().nodes);
      if (targets.length === 0) return;

      const boxes = targets.map(boxOf);
      // The bounding box of the selection, which is what every edge is
      // measured against — including the centre, so "centre" means the
      // middle of what you selected rather than the average of the nodes.
      const left = Math.min(...boxes.map((b) => b.x));
      const right = Math.max(...boxes.map((b) => b.x + b.w));
      const top = Math.min(...boxes.map((b) => b.y));
      const bottom = Math.max(...boxes.map((b) => b.y + b.h));

      const moved = new Map<string, { x: number; y: number }>();
      targets.forEach((n, i) => {
        const b = boxes[i];
        const pos = { x: b.x, y: b.y };
        if (edge === "left") pos.x = left;
        else if (edge === "right") pos.x = right - b.w;
        else if (edge === "centerX") pos.x = (left + right) / 2 - b.w / 2;
        else if (edge === "top") pos.y = top;
        else if (edge === "bottom") pos.y = bottom - b.h;
        else if (edge === "middleY") pos.y = (top + bottom) / 2 - b.h / 2;
        moved.set(n.id, { x: Math.round(pos.x), y: Math.round(pos.y) });
      });

      // Lining up one axis puts whatever shared a line on the other axis on
      // top of each other: "Left" on a row of icons stacked the whole row
      // into one box, which is never what anyone arranging a diagram meant.
      // So whatever would now overlap is moved along the other axis, in the
      // order it stood, until it clears the one before. A column aligned
      // left never overlapped and does not move.
      const across = edge === "left" || edge === "centerX" || edge === "right" ? "y" : "x";
      const along = across === "y" ? "x" : "y";
      const span = (b: Box) => (across === "y" ? [b.y, b.y + b.h] : [b.x, b.x + b.w]);
      // Boxes that already overlapped on that axis stood side by side — a
      // row, give or take a few pixels — and go in the order they stood in
      // along it. Sorting the row by its own few pixels of drift put
      // "Postgres" ahead of "CDN" for standing 15px higher.
      const order: Array<{ id: string; b: Box }> = [];
      let run: typeof order = [];
      let reach = -Infinity;
      const flush = () => order.push(...run.sort((p, q) => p.b[along] - q.b[along]));
      for (const item of targets
        .map((n, i) => ({ id: n.id, b: boxes[i] }))
        .sort((p, q) => span(p.b)[0] - span(q.b)[0])) {
        const [lo, hi] = span(item.b);
        if (lo >= reach) {
          flush();
          run = [];
        }
        run.push(item);
        reach = Math.max(reach, hi);
      }
      flush();
      let end = -Infinity;
      for (const { id, b } of order) {
        const pos = moved.get(id)!;
        const start = pos[across];
        const next = start < end ? Math.round(end + ARRANGE_GAP) : start;
        moved.set(id, { ...pos, [across]: next });
        end = Math.max(end, next + (across === "y" ? b.h : b.w));
      }

      // A row turned into a column is taller than the group drawn round the
      // row, and a node hanging out of its own group reads as having left
      // it. So the group grows to keep what it holds, by the inset layout
      // gives it (`elk.padding`); it never shrinks, since that room was
      // somebody's choice.
      const group = get().nodes.find((n) => n.id === targets[0].parentId);
      let size: { width: number; height: number } | undefined;
      if (group && isGroup(group)) {
        const g = boxOf(group);
        const width = Math.max(
          g.w,
          ...targets.map((n, i) => moved.get(n.id)!.x + boxes[i].w + GROUP_INSET),
        );
        const height = Math.max(
          g.h,
          ...targets.map((n, i) => moved.get(n.id)!.y + boxes[i].h + GROUP_INSET),
        );
        if (width > g.w || height > g.h) size = { width, height };
      }

      set({
        // Only what moves gets a new object. Replacing every node makes
        // React Flow re-sync its list and drop the selection, so the panel
        // vanished after one click and nothing could be chained — which is
        // why `nudgeSelection` touches only what it moves too.
        nodes: get().nodes.map((n) => {
          if (size && n.id === group?.id) {
            return {
              ...n,
              style: { ...n.style, ...size },
              width: size.width,
              height: size.height,
            };
          }
          const next = isLocked(n) ? undefined : moved.get(n.id);
          return next ? { ...n, position: next } : n;
        }),
      });
      repatchPositions();
    },

    distributeSelection: (axis) => {
      const targets = alignableSelection(get().nodes);
      // Two nodes are already evenly spaced with respect to each other;
      // there is nothing between them to move.
      if (targets.length < 3) return;

      const withBoxes = targets
        .map((n) => ({ n, b: boxOf(n) }))
        .sort((p, q) => (axis === "x" ? p.b.x - q.b.x : p.b.y - q.b.y));

      const first = withBoxes[0].b;
      const last = withBoxes[withBoxes.length - 1].b;
      const span = axis === "x" ? last.x + last.w - first.x : last.y + last.h - first.y;
      const used = withBoxes.reduce((sum, { b }) => sum + (axis === "x" ? b.w : b.h), 0);
      // Equal *gaps*, not equal centres: with boxes of different sizes those
      // are different arrangements, and even gaps is what looks tidy.
      const gap = (span - used) / (withBoxes.length - 1);

      const moved = new Map<string, { x: number; y: number }>();
      let cursor = axis === "x" ? first.x : first.y;
      for (const { n, b } of withBoxes) {
        moved.set(n.id, {
          x: axis === "x" ? Math.round(cursor) : b.x,
          y: axis === "y" ? Math.round(cursor) : b.y,
        });
        cursor += (axis === "x" ? b.w : b.h) + gap;
      }

      set({
        // Only what moves gets a new object. Replacing every node makes
        // React Flow re-sync its list and drop the selection, so the panel
        // vanished after one click and nothing could be chained — which is
        // why `nudgeSelection` touches only what it moves too.
        nodes: get().nodes.map((n) => {
          const next = isLocked(n) ? undefined : moved.get(n.id);
          return next ? { ...n, position: next } : n;
        }),
      });
      repatchPositions();
    },

    matchSelectionSize: (dim) => {
      if (get().kind === "sequence") return;
      const targets = sizableSelection(get().nodes);
      if (targets.length === 0) return;

      const boxes = new Map(targets.map((n) => [n.id, boxOf(n)]));
      // The largest, not the first selected: growing never cuts into what a
      // node holds, where shrinking could, and which node was clicked first
      // is not something anyone can see.
      const size = Math.round(
        Math.max(...[...boxes.values()].map((b) => (dim === "width" ? b.w : b.h))),
      );
      let pictures = false;

      set({
        nodes: get().nodes.map((n) => {
          const b = boxes.get(n.id);
          if (!b || isLocked(n)) return n;
          const w = dim === "width" ? size : b.w;
          const h = dim === "height" ? size : b.h;
          if (n.type === "shape" && hugsPicture(n.data)) {
            // Only the direction asked about binds: a picture held to its
            // own height would not widen at all.
            pictures = true;
            return pictureAt(
              n,
              dim === "width" ? w : Infinity,
              dim === "height" ? h : Infinity,
            );
          }
          return { ...n, style: { ...n.style, width: w, height: h }, width: w, height: h };
        }),
      });
      // A picture's size lives in its data, which only a full rewrite
      // reaches; a box's lives in the positions comment, which a patch does.
      if (pictures) regenerate();
      else repatchPositions();
    },

    refreshEdges: () => {
      set({
        edges: annotateParallel(
          get().kind,
          get().edges.map((e) => presentEdge(get().kind, e, get().classDefs)),
        ),
      });
    },

    deleteSelection: () => {
      const nodeRemovals = get()
        .nodes.filter((n) => n.selected && !isLocked(n))
        .map((n) => ({ type: "remove" as const, id: n.id }));
      const edgeRemovals = get()
        .edges.filter((e) => e.selected)
        .map((e) => ({ type: "remove" as const, id: e.id }));
      if (edgeRemovals.length) get().onEdgesChange(edgeRemovals);
      if (nodeRemovals.length) get().onNodesChange(nodeRemovals);
    },

    deleteElement: (id, target) => {
      if (target === "node") {
        get().onNodesChange([{ type: "remove", id }]);
      } else {
        get().onEdgesChange([{ type: "remove", id }]);
      }
    },

    duplicateNode: (id) => {
      const { nodes, kind } = get();
      const node = nodes.find((n) => n.id === id);
      if (!node || isGroup(node)) return;
      const taken = new Set(nodes.map((n) => n.id));
      let i = 2;
      let newId = `${id}_${i}`;
      while (taken.has(newId)) newId = `${id}_${++i}`;
      const clone = structuredClone(node);
      // As in `pasteClipboard`: a requirement is named by its id.
      if (clone.type === "requirement") clone.data.label = newId;
      const { style } = clone.data as { style?: NodeStyle };
      if (style?.locked) clone.data.style = { ...style, locked: undefined };
      const copy: AnyNode = {
        ...clone,
        id: newId,
        selected: true,
        position: {
          x: node.position.x + 36,
          y: kind === "sequence" ? 0 : node.position.y + 36,
        },
      };
      set({ nodes: [...nodes.map((n) => ({ ...n, selected: false })), copy] });
      regenerate();
    },

    removeFromGroup: (id) => {
      const { nodes } = get();
      const node = nodes.find((n) => n.id === id);
      if (!node?.parentId) return;
      const byId = new Map(nodes.map((n) => [n.id, n]));
      let x = node.position.x;
      let y = node.position.y;
      let p: string | undefined = node.parentId;
      while (p) {
        const pn = byId.get(p);
        if (!pn) break;
        x += pn.position.x;
        y += pn.position.y;
        p = pn.parentId;
      }
      set({
        nodes: nodes.map((n) =>
          n.id === id
            ? ({ ...n, parentId: undefined, extent: undefined, position: { x, y } } as AnyNode)
            : n,
        ),
      });
      regenerate();
    },

    moveMessage: (id, delta) => {
      const i = get().seqItems.findIndex((it) => it.kind === "message" && it.edgeId === id);
      if (i < 0) return;
      get().moveMessageTo(id, i + delta);
    },

    moveMessageTo: (id, index) => {
      const items = [...get().seqItems];
      const i = items.findIndex((it) => it.kind === "message" && it.edgeId === id);
      if (i < 0) return;
      const target = Math.max(0, Math.min(items.length - 1, index));
      if (target === i) return;
      const [item] = items.splice(i, 1);
      items.splice(target, 0, item);
      set({ seqItems: items });
      regenerate();
    },

    ungroupSelection: () => {
      const { nodes, edges } = get();
      const group = nodes.find((n) => n.selected && isGroup(n));
      if (!group) return;
      const remaining = nodes
        .filter((n) => n.id !== group.id)
        .map((n) =>
          n.parentId === group.id
            ? ({
                ...n,
                parentId: group.parentId,
                extent: group.parentId ? ("parent" as const) : undefined,
                position: {
                  x: n.position.x + group.position.x,
                  y: n.position.y + group.position.y,
                },
              } as AnyNode)
            : n,
        );
      set({
        nodes: remaining,
        edges: edges.filter((e) => e.source !== group.id && e.target !== group.id),
      });
      regenerate();
    },
  };
});
