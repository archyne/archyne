import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { MindmapEdgeSlot, MindmapNodeSlot } from "./mindmap/lazy";
import { TimelinePeriodSlot, TimelineSectionSlot, TimelineTitleSlot } from "./timeline/lazy";
import { KanbanCardSlot, KanbanColumnSlot } from "./kanban/lazy";
import { SankeyFlowSlot, SankeyNodeSlot } from "./sankey/lazy";
import { GitBranchSlot, GitCommitSlot, GitLinkSlot } from "./gitgraph/lazy";
import { UcActorSlot, UcCaseSlot } from "./usecase/lazy";
import { IkBonesSlot, IkNodeSlot } from "./ishikawa/lazy";
import { EmFrameSlot, EmLanesSlot, EmRelationSlot } from "./eventmodeling/lazy";
import { FAMILY_EDGE_TYPES, FAMILY_NODE_TYPES } from "./families/catalogue";
import type { MenuState } from "./ContextMenu";
import {
  Background,
  ConnectionMode,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type EdgeChangeset,
  type NodeChangeset,
  type NodeTypes,
} from "@xyflow/react";
import { useRef } from "react";
import { formFamily, useGraphStore } from "../store";
import type { AnyNode, DiagramKind, FlowEdge, NodeSeed } from "../model/types";
import { GroupNodeView, ShapeNodeView } from "./ShapeNode";
import {
  ClassNodeView,
  EntityNodeView,
  MarkerDefs,
  RequirementNodeView,
  StateNodeView,
} from "./KindNodes";
import { MessageEdge, ParticipantNodeView } from "./SequenceView";
import { C4NodeView, JunctionNodeView, ServiceNodeView } from "./ArchView";
import { RoutedEdge } from "./RoutedEdge";
import { NoteNodeView } from "./NoteNode";
import { SequenceOverlay } from "./SequenceOverlay";
import { useKeyboardConnect } from "./useKeyboardConnect";
import { useDragGuides } from "./useDragGuides";
import { useCoarsePointer } from "./useMediaQuery";
import { embedDragPans } from "../host";
import { GuideLines } from "./GuideLines";
import { Heading } from "./Heading";
import { headingFor } from "../model/heading";
import { GRID } from "../guides";
import { MermaidPreview } from "./MermaidPreview";
import { useT } from "../i18n";
import type { EdgeTypes } from "@xyflow/react";
import { diagramFont } from "../model/fonts";
import { drawingOf } from "../model/drawingTheme";
import { usePrefs } from "../prefs";
import "./drawing.css";
import { isGroup } from "../model/types";
import { pasteFrom } from "../clipboard";
import { addSeed } from "../iconPicture";
import { isLocked } from "../model/order";
import { stacked } from "../stacking";
import { MIN_ZOOM } from "../zoom";
import { CONNECT_RADIUS } from "../reconnect";
import type { Side } from "../nextNode";
import { useCanvasTool, useCanvasToolKeys, usePanning } from "./useCanvasTool";

const ContextMenu = lazy(() =>
  import("./ContextMenu").then((m) => ({ default: m.ContextMenu })),
);
const NextNode = lazy(() => import("./NextNode").then((m) => ({ default: m.NextNode })));
const CropDialog = lazy(() => import("./CropDialog").then((m) => ({ default: m.CropDialog })));

const nodeTypes: NodeTypes = {
  shape: ShapeNodeView,
  group: GroupNodeView,
  state: StateNodeView,
  entity: EntityNodeView,
  class: ClassNodeView,
  participant: ParticipantNodeView,
  service: ServiceNodeView,
  junction: JunctionNodeView,
  c4: C4NodeView,
  requirement: RequirementNodeView,
  note: NoteNodeView,
  mindmap: MindmapNodeSlot,
  tlperiod: TimelinePeriodSlot,
  tlsection: TimelineSectionSlot,
  tltitle: TimelineTitleSlot,
  kbcolumn: KanbanColumnSlot,
  kbcard: KanbanCardSlot,
  sknode: SankeyNodeSlot,
  gtcommit: GitCommitSlot,
  gtbranch: GitBranchSlot,
  ucactor: UcActorSlot,
  uccase: UcCaseSlot,
  iknode: IkNodeSlot,
  ikbones: IkBonesSlot,
  emframe: EmFrameSlot,
  emlanes: EmLanesSlot,
  ...FAMILY_NODE_TYPES,
};

const edgeTypes: EdgeTypes = {
  message: MessageEdge,
  // Drawn by the router like any other connection: it gives each its own
  // berth on the face and its own lane, as the exported SVG does. The arc
  // this used to be hung from React Flow's first handle, which is the left
  // face — so a connection to a node on the right left from behind its own
  // box and crossed it.
  parallel: RoutedEdge,
  routed: RoutedEdge,
  mindmap: MindmapEdgeSlot,
  skflow: SankeyFlowSlot,
  gtlink: GitLinkSlot,
  emrel: EmRelationSlot,
  ...FAMILY_EDGE_TYPES,
};

/**
 * The size of the minimap, passed as inline style rather than set in CSS.
 *
 * The default is a 200×150 slab; at this size it reads as a navigation aid
 * rather than a second diagram competing with the real one. It has to be
 * given here because React Flow sizes its `<svg>` and lays out its viewBox
 * from `style.width`/`style.height`, falling back to that 200×150 default —
 * shrinking the box in the stylesheet alone leaves the drawing at its
 * original size and aspect, so the viewport rectangle spills out of the box
 * as soon as the canvas is panned.
 */
const MINIMAP_SIZE = { width: 148, height: 104 };

/**
 * The room round a drawing fitted in the window, and with a title over it. In
 * per cent, or pixels: React Flow 13 takes a bare 0.1 for a tenth of a pixel.
 */
const FIT = { padding: "5%" } as const;
const FIT_TITLED = { padding: { top: "88px", x: "5%", bottom: "5%" } } as const;

const DEFAULT_SEED: Record<DiagramKind, NodeSeed> = {
  journey: { type: "fam", what: "task" },
  radar: { type: "fam", what: "axis" },
  xychart: { type: "fam", what: "next" },
  pie: { type: "fam", what: "slice" },
  railroad: { type: "fam", what: "rule" },
  agentflow: { type: "shape", shape: "round" },
  cynefin: { type: "fam", what: "item" },
  venn: { type: "fam", what: "set" },
  treeview: { type: "fam", what: "file" },
  treemap: { type: "fam", what: "item" },
  packet: { type: "fam", what: "field" },
  quadrant: { type: "fam", what: "point" },
  wardley: { type: "fam", what: "component" },
  gantt: { type: "fam", what: "task" },
  flowchart: { type: "shape", shape: "square" },
  state: { type: "state", stateType: "normal" },
  er: { type: "entity" },
  class: { type: "class" },
  sequence: { type: "participant", ptype: "participant" },
  architecture: { type: "service", icon: "server" },
  c4: { type: "c4", c4Shape: "system" },
  requirement: { type: "requirement", reqType: "requirement" },
  mindmap: { type: "mindmap", shape: "default" },
  timeline: { type: "tlperiod" },
  kanban: { type: "kbcard" },
  sankey: { type: "sknode" },
  gitgraph: { type: "gtcommit" },
  block: { type: "blblock" },
  usecase: { type: "uccase", shape: "ellipse" },
  swimlane: { type: "shape", shape: "square" },
  ishikawa: { type: "ikcause" },
  eventmodeling: { type: "emframe", entity: "evt" },
};

/**
 * The node the pointer was over when a connection was let go.
 *
 * From the document rather than from React Flow's own answer, which is a
 * connection *point* within reach and so tells us nothing about the node the
 * gesture ended on. The innermost node wins: a child inside a group is what
 * the pointer is over, not the group behind it.
 */
function nodeIdAt(event: MouseEvent | TouchEvent): string | undefined {
  const at = "changedTouches" in event ? event.changedTouches[0] : event;
  if (!at) return undefined;
  const el = document.elementFromPoint(at.clientX, at.clientY);
  return el?.closest<HTMLElement>(".react-flow__node")?.dataset.id;
}

/** Whether a line was let go over the empty canvas, and not over a panel on it. */
function overPane(event: MouseEvent | TouchEvent): boolean {
  const at = "changedTouches" in event ? event.changedTouches[0] : event;
  const el = at && document.elementFromPoint(at.clientX, at.clientY);
  return !!el?.closest(
    ".react-flow__pane, .react-flow__edges, .react-flow__edgelabel-renderer",
  );
}

/** How far a line is pulled, in px of the screen, before letting it go means a node there. */
const NEXT_AWAY = 40;

export function CanvasView() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const kind = useGraphStore((s) => s.kind);
  const arranging = useGraphStore((s) => s.arranging);
  const accTitle = useGraphStore((s) => s.accTitle);
  const accDescr = useGraphStore((s) => s.accDescr);
  const applyNodes = useGraphStore((s) => s.onNodesChange);
  const applyEdges = useGraphStore((s) => s.onEdgesChange);
  // React Flow 13 hands its changes over as a changeset; the store takes the
  // array the app's own panels build too.
  const onNodesChange = useCallback(
    (changes: NodeChangeset<AnyNode>) => applyNodes(changes.toArray()),
    [applyNodes],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<FlowEdge>) => applyEdges(changes.toArray()),
    [applyEdges],
  );
  const onConnect = useGraphStore((s) => s.onConnect);
  const onNodeDragStop = useGraphStore((s) => s.onNodeDragStop);
  const addNode = useGraphStore((s) => s.addNode);
  const selectOnly = useGraphStore((s) => s.selectOnly);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const code = useGraphStore((s) => s.code);
  // Only the boxes are fitted, and the title stands over them.
  const titled = useMemo(() => !!headingFor(kind, code), [kind, code]);
  const fit = titled ? FIT_TITLED : FIT;
  const fitting = useRef(fit);
  useEffect(() => {
    fitting.current = fit;
  }, [fit]);
  const fitSeq = useGraphStore((s) => s.fitSeq);
  const [menu, setMenu] = useState<MenuState | null>(null);
  /** The node whose picture is being cropped, if any. */
  const [cropping, setCropping] = useState<string | null>(null);

  /**
   * Fit the drawing into view when the store asks.
   *
   * Replacing the document does not move the viewport, so a diagram that grew
   * downwards put its new part off the bottom of the screen and the canvas
   * looked untouched. The store bumps a counter when something replaced the
   * drawing wholesale; this answers it. Deliberately not on `nodes`: fitting
   * on every change would yank the viewport around while someone is working.
   */
  useEffect(() => {
    if (fitSeq === 0) return;
    // After the nodes have been measured, or the fit is computed against
    // boxes that do not have their real size yet.
    const id = requestAnimationFrame(() => void fitView({ ...fitting.current, duration: 200 }));
    return () => cancelAnimationFrame(id);
  }, [fitSeq, fitView]);

  /**
   * Paste onto the canvas: a picture from anywhere becomes an image node in
   * the middle of the view, the app's own copy its nodes again. Heard on the
   * document, since nothing on the canvas takes focus the way a field does.
   */
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if (el.closest?.(".modal") || useGraphStore.getState().unsupported) return;
      const view = document.querySelector(".canvas-wrap")?.getBoundingClientRect();
      if (!view) return;
      e.preventDefault();
      pasteFrom(
        e.clipboardData,
        screenToFlowPosition({ x: view.left + view.width / 2, y: view.top + view.height / 2 }),
      );
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [screenToFlowPosition]);
  const connect = useKeyboardConnect();
  /**
   * Whether a connection is being dragged, so the canvas can show every
   * node's connection points while it is.
   *
   * They are hidden the rest of the time — four dots on every node at every
   * moment sat over the labels and the icons they were meant to serve — and
   * shown on the node under the pointer and on the selected one. That is
   * enough to start a connection but not to finish one: the node being aimed
   * at is nowhere near the pointer when the drag begins.
   */
  const [connecting, setConnecting] = useState(false);
  const dragGuides = useDragGuides();
  const coarse = useCoarsePointer();
  useCanvasToolKeys();
  const panning = usePanning();
  const face = useGraphStore((s) => diagramFont(s.code));
  // The user's own look is read inside, for a file that says none.
  const usual = usePrefs((s) => s.look);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawing = useMemo(() => drawingOf(code), [code, usual]);
  const look = {
    ...(face ? { "--diagram-font": face } : {}),
    ...Object.fromEntries(
      Object.entries(drawing?.colours ?? {}).map(([k, v]) => [
        `--dw-${k.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)}`,
        v,
      ]),
    ),
    ...(drawing?.weight ? { "--dw-weight": drawing.weight } : {}),
  } as React.CSSProperties;
  const tool = useCanvasTool((s) => s.tool);
  const setTool = useCanvasTool((s) => s.setTool);
  /** The end of a connection being moved shows every connection point too. */
  const reconnecting = useGraphStore((s) => s.reconnecting);
  // A touchscreen, or a host that asked for it (`&pan=drag`): a plain drag
  // on the empty canvas pans, and Shift + drag still draws the rectangle.
  const dragPans = coarse || embedDragPans();
  const unsupported = useGraphStore((s) => s.unsupported);
  const parseError = useGraphStore((s) => s.parseError);
  const t = useT();
  /** True when the pointer moved the viewport since the last mousedown —
   * used to not open the context menu after a right-button pan. */
  const panMovedRef = useRef(false);
  /** Where the line being drawn was pulled from, on the screen. */
  const lineFrom = useRef({ x: 0, y: 0 });

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData("application/x-graph-node");
      if (!raw) return;
      e.preventDefault();
      addSeed(
        JSON.parse(raw) as NodeSeed,
        screenToFlowPosition({ x: e.clientX, y: e.clientY }),
      );
    },
    [screenToFlowPosition],
  );

  // Mark the pending connection source so it is visible, not just announced,
  // and what the last Generate answer added or renamed, so it is seen where
  // it landed.
  const aiHighlight = useGraphStore((s) => s.aiHighlight);
  const clearAiHighlight = useGraphStore((s) => s.clearAiHighlight);
  // Boxes and connections drawn over the containers they are not in, as well
  // as the ones they are: see `stacking.ts`.
  const oneNode = nodes.some((n) => n.selected);
  const layered = useMemo(() => stacked(nodes, edges), [nodes, edges]);
  const flowNodes = useMemo(() => {
    const changed = new Set(aiHighlight?.nodes ?? []);
    const held = layered.nodes.some(isLocked)
      ? layered.nodes.map((n) =>
          isLocked(n)
            ? {
                ...n,
                className: `${n.className ?? ""} locked`.trim(),
                draggable: false,
                deletable: false,
              }
            : n,
        )
      : layered.nodes;
    if (!connect.source && changed.size === 0) return held;
    return held.map((n) => {
      const extra = [
        n.id === connect.source ? "connect-source" : "",
        changed.has(n.id) ? "ai-changed" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return extra ? { ...n, className: `${n.className ?? ""} ${extra}`.trim() } : n;
    });
  }, [layered, connect.source, aiHighlight]);
  const flowEdges = useMemo(() => {
    const changed = new Set((aiHighlight?.edges ?? []).map(([a, b]) => `${a}\u0000${b}`));
    if (changed.size === 0) return layered.edges;
    return layered.edges.map((e) =>
      changed.has(`${e.source}\u0000${e.target}`)
        ? { ...e, className: `${e.className ?? ""} ai-changed`.trim() }
        : e,
    );
  }, [layered, aiHighlight]);

  if (unsupported) {
    const form = formFamily(unsupported);
    // Valid Mermaid we cannot edit visually. Render it rather than refusing
    // the file; the code panel stays fully editable.
    return (
      <main className="canvas-wrap read-only" aria-label={t("canvas.label")}>
        <div className="read-only-banner" role="status">
          {/* A gantt or pie chart has its editor — the list — just not here. */}
          <strong>
            {form ? t(`${form}.bannerTitle`) : t("unsupported.title", { type: unsupported })}
          </strong>
          <span>{t(form ? `${form}.bannerBody` : "unsupported.body")}</span>
        </div>
        <MermaidPreview code={code} className="read-only-preview" />
      </main>
    );
  }

  return (
    <main
      style={look}
      data-drawing={drawing?.colours ? "" : undefined}
      className={`canvas-wrap${connecting || reconnecting ? " connecting" : ""}${panning ? " panning" : ""}`}
      /* A diagram's own accessible title names the region when the author
         gave one — "Payment flow — diagram canvas" rather than the same
         generic label on every diagram. */
      aria-label={accTitle ? `${accTitle} — ${t("canvas.label")}` : t("canvas.label")}
      aria-describedby="canvas-summary"
      onMouseDownCapture={() => {
        panMovedRef.current = false;
        // The next thing done on the canvas ends the "just changed" marking.
        clearAiHighlight();
      }}
    >
      <MarkerDefs />
      <ReactFlow<AnyNode, FlowEdge>
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        minZoom={MIN_ZOOM}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        // Where a mindmap node sits is the tree's to say; connecting one to
        // another is how it moves.
        nodesDraggable={kind !== "mindmap" && kind !== "timeline"}
        onConnectStart={(event) => {
          const at = "touches" in event ? event.touches[0] : event;
          lineFrom.current = { x: at.clientX, y: at.clientY };
          setConnecting(true);
        }}
        onConnectEnd={(event, connection) => {
          setConnecting(false);
          // React Flow finishes a connection only when it is let go within
          // `connectionRadius` of a connection point. That is a distance
          // from a *point*, so whether the middle of a node counts depends
          // on how big the node is: released dead centre, a 160×54 flowchart
          // box connected and a 180×174 service did not — the same gesture,
          // two answers, for a reason nobody can see. Released anywhere on a
          // node, it connects, which is what draw.io does.
          if (connection.isValid || !connection.fromNode) return;
          const target = nodeIdAt(event);
          const { nodes } = useGraphStore.getState();
          const over = nodes.find((n) => n.id === target);
          const from = connection.fromNode.id;
          // Over nothing, or a container the node is not itself: a node goes
          // there, joined to this one. Not a press that hardly moved.
          const at = "changedTouches" in event ? event.changedTouches[0] : event;
          const { x, y } = lineFrom.current;
          if (
            at &&
            (over ? isGroup(over) && target !== from : overPane(event)) &&
            Math.hypot(at.clientX - x, at.clientY - y) > NEXT_AWAY
          ) {
            // As it is: the node goes to the grid by its corner, and once.
            const end = screenToFlowPosition(
              { x: at.clientX, y: at.clientY },
              { snapToGrid: false },
            );
            const side = (connection.fromHandle?.id ?? "R") as Side;
            void import("../nextNode").then((m) => m.addNext(from, { at: end, side }));
            return;
          }
          // Not the node it came from: with the whole node a target, every
          // abandoned drag that wandered back over its own node would leave
          // a loop behind. A deliberate one still works — released on a
          // point of the same node, which React Flow accepts itself.
          if (!target || target === connection.fromNode.id) return;
          // Not a group either. A container covers most of the canvas, and
          // "anywhere on it" would turn every drag that ends in open space
          // inside one into a connection to the container. Its own points
          // are still there for the times that is what you meant.
          if (!over || isGroup(over)) return;
          onConnect({
            source: connection.fromNode.id,
            target,
            sourceHandle: connection.fromHandle?.id ?? null,
            targetHandle: null,
          });
        }}
        onNodeDrag={(_, __, dragged) => dragGuides.track(dragged)}
        onNodeDragStop={(_, node, dragged) => {
          dragGuides.settle(dragged);
          onNodeDragStop(node);
        }}
        onDrop={onDrop}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).classList.contains("react-flow__pane")) {
            addNode(DEFAULT_SEED[kind], screenToFlowPosition({ x: e.clientX, y: e.clientY }));
          }
        }}
        onEdgeDoubleClick={(_, edge) => {
          void edge;
          requestAnimationFrame(() => document.getElementById("inspector-label")?.focus());
        }}
        onNodeDoubleClick={(_, node) => {
          if (node.type === "shape") return; // shape nodes edit inline
          requestAnimationFrame(() => document.getElementById("inspector-label")?.focus());
        }}
        onNodeContextMenu={(e, node) => {
          e.preventDefault();
          // Right-clicking a node that is part of a multi-selection acts on
          // the whole selection, like draw.io.
          const selectedCount = nodes.filter((n) => n.selected).length;
          if (node.selected && selectedCount > 1) {
            setMenu({ x: e.clientX, y: e.clientY, target: "selection" });
            return;
          }
          selectOnly(node.id, "node");
          setMenu({ x: e.clientX, y: e.clientY, target: "node", id: node.id });
        }}
        onSelectionContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY, target: "selection" });
        }}
        onEdgeContextMenu={(e, edge) => {
          e.preventDefault();
          selectOnly(edge.id, "edge");
          setMenu({ x: e.clientX, y: e.clientY, target: "edge", id: edge.id });
        }}
        onPaneContextMenu={(e) => {
          e.preventDefault();
          if (panMovedRef.current) return; // it was a right-button pan
          setMenu({
            x: (e as React.MouseEvent).clientX,
            y: (e as React.MouseEvent).clientY,
            target: "pane",
          });
        }}
        /* A mouse drags a selection rectangle and pans with the middle or
           right button. A touchscreen has neither of those buttons, so there
           the same gesture has to pan — otherwise a finger only ever draws a
           marquee and the diagram cannot be moved at all. */
        selectionOnDrag={!dragPans && !panning}
        selectionMode={SelectionMode.Partial}
        /* With the hand (H, or Space held) a left drag pans as well, from
           anywhere: the boxes and lines under it are made inert in the
           stylesheet, so the press reaches the canvas behind them. Space is
           ours, not React Flow's, so that it works the same as the button. */
        panOnDrag={dragPans || panning ? true : [1, 2]}
        panActivationKeyCode={null}
        onMove={() => (panMovedRef.current = true)}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={CONNECT_RADIUS}
        snapToGrid
        snapGrid={[GRID, GRID]}
        fitView
        fitViewOptions={fit}
        // React Flow 13 lifts a selected edge, and the edges of a selected
        // node, above the nodes; 12 did not. Kept as it was: a line drawn
        // over the boxes it joins hides their labels.
        elevateEdgesOnSelect={false}
        // Nor a selected node: what is under another is seen under it, or
        // "Send to back" would seem to do nothing to the node just sent.
        elevateNodesOnSelect={false}
        proOptions={{ hideAttribution: true }}
        deleteKeyCode={["Delete", "Backspace"]}
      >
        <Background gap={18} />
        <GuideLines />
        <Heading />
        {oneNode && (
          <Suspense fallback={null}>
            <NextNode />
          </Suspense>
        )}
        {kind === "sequence" && <SequenceOverlay />}
        <Controls fitViewOptions={fit}>
          {/* One button, the pointer or the hand, whichever is in use: a
              click swaps it, and the cursor on the canvas follows — the arrow
              to select, the hand to move the canvas. */}
          <ControlButton
            onClick={() => setTool(tool === "pan" ? "select" : "pan")}
            title={t(tool === "pan" ? "canvas.toolPan" : "canvas.toolSelect")}
            aria-label={t("shortcuts.toolToggle")}
            aria-pressed={tool === "pan"}
            className="canvas-tool"
          >
            {tool === "pan" ? (
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6 7V3a1 1 0 0 1 2 0v4V2.5a1 1 0 0 1 2 0V7V3.5a1 1 0 0 1 2 0V9c0 3-1.6 5-4.4 5C5.3 14 4.6 12.8 3.4 11L2.2 9.1a1 1 0 0 1 1.6-1.2L5 9.2V4.5a1 1 0 0 1 2 0V7" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3 2l9 6.2-4 .8 2.4 4.4-1.6.8L6.4 9.8 3 12.6z" />
              </svg>
            )}
          </ControlButton>
        </Controls>
        <MiniMap pannable zoomable style={MINIMAP_SIZE} />
      </ReactFlow>
      {menu && (
        <Suspense fallback={null}>
          <ContextMenu menu={menu} onClose={() => setMenu(null)} onCropImage={setCropping} />
        </Suspense>
      )}
      {cropping && (
        <Suspense fallback={null}>
          <CropDialog nodeId={cropping} onClose={() => setCropping(null)} />
        </Suspense>
      )}

      {/* Arranging runs the layout engine, which takes its time on a large
          drawing. Laid over the canvas and inert, so the drawing underneath
          keeps panning and the gesture that asked for it stays answered —
          a slow arrangement must not read as a dead one. */}
      {arranging && (
        <div className="canvas-arranging" role="status">
          <span className="canvas-arranging-spinner" aria-hidden="true" />
          <span>{t("canvas.arranging")}</span>
        </div>
      )}

      {/* Why the canvas is bare.
          Code that does not parse leaves nothing to draw — and since a
          document that has just been switched to no longer keeps the
          previous one's picture, "nothing to draw" now means an empty
          canvas. Without this it is an empty canvas that says nothing, and
          an empty document and a broken one look identical.

          Laid over the canvas rather than replacing it, and inert, so
          everything the canvas still does — panning, dropping a shape,
          the context menu — goes on working underneath. Not a live region
          either: `StatusAnnouncer` already announces the parse error, and
          two of them would say it twice. */}
      {parseError && nodes.length === 0 && (
        <div className="canvas-blank" aria-hidden="true">
          <strong>{t(code.trim() ? "canvas.brokenTitle" : "canvas.emptyTitle")}</strong>
          <span>{t(code.trim() ? "canvas.brokenBody" : "canvas.emptyBody")}</span>
        </div>
      )}
      {/* How to drive the canvas without a pointer. Visible to screen
          readers only; sighted users have the palette and drag handles. */}
      {/* What is on the canvas, before how to drive it. A screen reader
          lands here with no way to perceive the shape of the diagram, so it
          is stated: the family, how much of it there is, the author's own
          description when there is one, and where the readable version is.
          The Outline tab is that version; this points at it rather than
          pretending the canvas is self-describing. */}
      <p className="visually-hidden" id="canvas-summary">
        {t("canvas.summary", {
          kind: t(`kind.${kind}`),
          nodes: String(nodes.filter((n) => !isGroup(n)).length),
          groups: String(nodes.filter(isGroup).length),
          edges: String(edges.length),
        })}
        {accDescr ? ` ${accDescr}` : ""}
      </p>
      <p className="visually-hidden">{t("canvas.keyboardHelp")}</p>
      <p className="visually-hidden" role="status" aria-atomic="true">
        {connect.message}
      </p>
    </main>
  );
}
