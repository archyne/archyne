import { lazy, Suspense } from "react";
import type { EdgeProps, NodeProps } from "@xyflow/react";
import type { FlowEdge, MindmapNode } from "../../model/types";

/**
 * The mindmap's node and link, as React Flow types, loaded the first time a
 * mindmap is drawn — the canvas registers these slots, not the views, so a
 * session with no mindmap in it never downloads them.
 */
const NodeView = lazy(() =>
  import("./MindmapViews").then((m) => ({ default: m.MindmapNodeView })),
);
const EdgeView = lazy(() => import("./MindmapViews").then((m) => ({ default: m.MindmapEdge })));

export function MindmapNodeSlot(props: NodeProps<MindmapNode>) {
  return (
    <Suspense fallback={null}>
      <NodeView {...props} />
    </Suspense>
  );
}

export function MindmapEdgeSlot(props: EdgeProps<FlowEdge>) {
  return (
    <Suspense fallback={null}>
      <EdgeView {...props} />
    </Suspense>
  );
}
