import { lazy, Suspense } from "react";
import type { EdgeProps, NodeProps } from "@xyflow/react";
import type { FlowEdge, SankeyNodeNode } from "../../model/types";

/**
 * A sankey diagram's node and flow, as React Flow slots, loaded the first
 * time one is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./SankeyViews");
const NodeView = lazy(() => load().then((m) => ({ default: m.SankeyNodeView })));
const FlowView = lazy(() => load().then((m) => ({ default: m.SankeyFlow })));

export function SankeyNodeSlot(props: NodeProps<SankeyNodeNode>) {
  return (
    <Suspense fallback={null}>
      <NodeView {...props} />
    </Suspense>
  );
}

export function SankeyFlowSlot(props: EdgeProps<FlowEdge>) {
  return (
    <Suspense fallback={null}>
      <FlowView {...props} />
    </Suspense>
  );
}
