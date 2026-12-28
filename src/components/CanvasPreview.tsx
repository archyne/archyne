import { useEffect, useMemo, useState } from "react";
import { MindmapEdgeSlot, MindmapNodeSlot } from "./mindmap/lazy";
import { TimelinePeriodSlot, TimelineSectionSlot, TimelineTitleSlot } from "./timeline/lazy";
import { KanbanCardSlot, KanbanColumnSlot } from "./kanban/lazy";
import { SankeyFlowSlot, SankeyNodeSlot } from "./sankey/lazy";
import { GitBranchSlot, GitCommitSlot, GitLinkSlot } from "./gitgraph/lazy";
import { UcActorSlot, UcCaseSlot } from "./usecase/lazy";
import { IkBonesSlot, IkNodeSlot } from "./ishikawa/lazy";
import { EmFrameSlot, EmLanesSlot, EmRelationSlot } from "./eventmodeling/lazy";
import { FAMILY_EDGE_TYPES, FAMILY_NODE_TYPES } from "./families/catalogue";
import { isFamily, placedBy } from "../model/families";
import {
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  Background,
  Controls,
  type EdgeTypes,
  type NodeTypes,
} from "@xyflow/react";
import { ShapeNodeView, GroupNodeView } from "./ShapeNode";
import {
  ClassNodeView,
  EntityNodeView,
  MarkerDefs,
  RequirementNodeView,
  StateNodeView,
} from "./KindNodes";
import { MessageEdge, ParticipantNodeView } from "./SequenceView";
import { C4NodeView, JunctionNodeView, ServiceNodeView } from "./ArchView";
import { NoteNodeView } from "./NoteNode";
import { RoutedEdge } from "./RoutedEdge";
import {
  laidOutFromOrder,
  loadKanban,
  loadMindmap,
  loadSankey,
  loadGitGraph,
  loadBlock,
  loadIshikawa,
  loadEventModeling,
  loadTimeline,
  parseDiagram,
} from "../model/diagram";
import { diagramFont } from "../model/fonts";
import { readPositions } from "../model/positions";
import { inFace } from "../textMetrics";
import { autoLayout } from "../layout/autoLayout";
import { annotateParallel, placeNodes, withStoredLooks } from "../store";
import { StaticGraphProvider } from "./GraphSource";
import { useT } from "../i18n";
import type { AnyNode, DiagramKind, FlowEdge, MindmapNode } from "../model/types";
import { stacked } from "../stacking";
import { MIN_ZOOM } from "../zoom";

/**
 * The same node components the editor draws with, so the preview is not an
 * approximation of the canvas — it *is* the canvas, without the editing.
 */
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

/** A little air around the diagram, so it does not touch the frame. */
// Per side, as React Flow 13 reads a percentage — the 0.06 React Flow 12 took
// as a margin on the whole; a bare number would now mean pixels.
const FIT = { padding: "3%" as const, duration: 0 };

/**
 * The flow itself, inside the provider so it can re-fit once measured.
 *
 * React Flow measures nodes after the first paint, so the `fitView` it does
 * on mount is computed from nodes with no size — which is why a diagram
 * arrived off-centre and half out of frame. `onNodesInitialized` fires once
 * the real sizes are known, and that is the fit that counts.
 */
function Flow({
  nodes,
  edges,
  face,
}: {
  nodes: AnyNode[];
  edges: FlowEdge[];
  face: string | undefined;
}) {
  const { fitView } = useReactFlow();
  const measured = useNodesInitialized();
  // Stacked as the canvas stacks them, or a box lying across two lanes is
  // hidden under both here as well.
  const layered = useMemo(() => stacked(nodes, edges), [nodes, edges]);

  useEffect(() => {
    if (!measured) return;
    void fitView(FIT);
    // A group is measured after the children that size it, so one fit on
    // `measured` can still be computed from a container that has not grown
    // yet. A second pass on the next frame catches that.
    const again = requestAnimationFrame(() => void fitView(FIT));
    return () => cancelAnimationFrame(again);
  }, [measured, fitView, nodes]);

  return (
    <ReactFlow
      style={face ? ({ "--diagram-font": face } as React.CSSProperties) : undefined}
      nodes={layered.nodes}
      edges={layered.edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={FIT}
      minZoom={MIN_ZOOM}
      // The canvas runs loose, and so must this: every handle a node offers
      // is a `source`, and without loose mode React Flow refuses to attach
      // an edge whose target handle is unnamed — which silently dropped
      // every connection and left a preview of boxes and nothing between.
      connectionMode={ConnectionMode.Loose}
      // Read-only: this is a preview, and an edit here would have nowhere to
      // go — the document has not been placed yet.
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={18} />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

/**
 * A read-only Archyne canvas for a Mermaid document. *
 * Shown beside Mermaid's own rendering because the two do not look alike, and
 * the one that matters when deciding whether to accept an import is the one
 * the diagram will actually be edited on. React Flow brings its own zoom and
 * pan, which is the other half of being able to judge a large drawing.
 */
export function CanvasPreview({ code }: { code: string }) {
  const t = useT();
  // Keyed by the code they were built from, so a change shows the spinner
  // again without the effect having to reset state on the way in.
  const [graph, setGraph] = useState<{
    code: string;
    kind: DiagramKind;
    nodes: AnyNode[];
    edges: FlowEdge[];
  } | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    let alive = true;

    void (async () => {
      try {
        const parsed = await parseDiagram(code);
        const on = <T,>(fn: () => T) => inFace(diagramFont(code), fn);
        // A sequence diagram is not laid out from geometry: its rows come
        // from the order of the messages, which lives in the store's
        // `seqItems` and not in the document. Drawing it here would put every
        // participant in a column with nothing between them, so the preview
        // says so and points at the rendering that can show it.
        if (parsed.kind === "sequence") {
          if (alive) setGraph({ code, kind: "sequence", nodes: [], edges: [] });
          return;
        }
        // The same order the editor uses: positions out of the document when
        // it carries them, ELK when it does not.
        // Exactly the order the editor uses. In particular the layout runs
        // over *placed* nodes, not the bare parse: ELK needs each node's size
        // to lay one out, and `placeNodes` is what gives it one. Handing it
        // the bare nodes — as this first did — laid every architecture
        // diagram out as a column of boxes overlapping their own groups.
        const stored = laidOutFromOrder(parsed.kind) ? null : readPositions(code);
        let nodes = placeNodes(parsed.nodes, stored ?? {}, parsed.kind);
        if (parsed.kind === "mindmap") {
          // Laid out from its tree, as the editor lays it out.
          const mindmap = await loadMindmap();
          nodes = placeNodes(
            parsed.nodes,
            on(() => mindmap.layoutMindmap(parsed.nodes as MindmapNode[], parsed.edges)),
            parsed.kind,
          );
        } else if (parsed.kind === "timeline") {
          // From its order, as the editor lays it out.
          const timeline = await loadTimeline();
          nodes = placeNodes(
            parsed.nodes,
            on(() => timeline.layoutTimeline(parsed.nodes, parsed.direction)),
            parsed.kind,
          );
        } else if (parsed.kind === "kanban") {
          const kanban = await loadKanban();
          nodes = placeNodes(
            parsed.nodes,
            on(() => kanban.layoutKanban(parsed.nodes)),
            parsed.kind,
          );
        } else if (parsed.kind === "sankey") {
          const sankey = await loadSankey();
          nodes = placeNodes(
            parsed.nodes,
            on(() => sankey.layoutSankey(parsed.nodes)),
            parsed.kind,
          );
        } else if (parsed.kind === "gitgraph") {
          const git = await loadGitGraph();
          nodes = placeNodes(
            parsed.nodes,
            on(() => git.layoutGitGraph(parsed.nodes)),
            parsed.kind,
          );
        } else if (parsed.kind === "ishikawa") {
          const ishikawa = await loadIshikawa();
          nodes = placeNodes(
            parsed.nodes,
            on(() => ishikawa.layoutIshikawa(parsed.nodes)),
            parsed.kind,
          );
        } else if (isFamily(parsed.kind)) {
          nodes = placeNodes(
            parsed.nodes,
            on(() => placedBy(parsed.nodes)),
            parsed.kind,
          );
        } else if (parsed.kind === "eventmodeling") {
          const em = await loadEventModeling();
          nodes = placeNodes(
            parsed.nodes,
            on(() => em.layoutEventModeling(parsed.nodes)),
            parsed.kind,
          );
        } else if (parsed.kind === "block") {
          const block = await loadBlock();
          nodes = placeNodes(
            parsed.nodes,
            on(() => block.layoutBlock(parsed.nodes)),
            parsed.kind,
          );
        } else if (!stored) {
          const laid = (
            await on(() =>
              autoLayout(nodes, parsed.edges, parsed.direction, "layered", parsed.kind),
            )
          ).positions;
          nodes = placeNodes(parsed.nodes, laid, parsed.kind);
        }
        // Its node looks, corners and connection styles too, or an imported
        // drawing's connections are routed from scratch here and look
        // nothing like they will on the canvas.
        const looked = withStoredLooks(code, nodes, parsed.edges);
        const edges = annotateParallel(parsed.kind, looked.edges);
        if (alive) setGraph({ code, kind: parsed.kind, nodes: looked.nodes, edges });
      } catch (err) {
        if (alive)
          setError({ code, message: err instanceof Error ? err.message : String(err) });
      }
    })();

    return () => {
      alive = false;
    };
  }, [code]);

  if (error?.code === code) return <div className="preview-error">{error.message}</div>;
  if (graph?.code !== code) return <div className="palette-hint">{t("import.rendering")}</div>;
  if (graph.nodes.length === 0)
    return <div className="palette-hint">{t("import.noCanvas")}</div>;

  return (
    <ReactFlowProvider>
      {/* The edge components route from the whole graph, not from their own
          two endpoints, so they need to be told which graph this is. */}
      <StaticGraphProvider graph={{ nodes: graph.nodes, edges: graph.edges, kind: graph.kind }}>
        {/* Arrowheads live in a defs block beside the flow, as they do on the
            canvas — an edge with no marker is an edge with no arrow. Told
            which graph too, for the heads its links colour. */}
        <MarkerDefs />
        <Flow nodes={graph.nodes} edges={graph.edges} face={diagramFont(code)} />
      </StaticGraphProvider>
    </ReactFlowProvider>
  );
}
