import { lazy, Suspense } from "react";
import type { EdgeProps, NodeProps } from "@xyflow/react";
import type { EmFrameNode, EmLanesNode, FlowEdge } from "../../model/types";

/**
 * An event model's frames, lanes and relations, as React Flow slots, loaded
 * the first time one is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./EmViews");
const FrameView = lazy(() => load().then((m) => ({ default: m.EmFrameView })));
const LanesView = lazy(() => load().then((m) => ({ default: m.EmLanesView })));
const Relation = lazy(() => load().then((m) => ({ default: m.EmRelation })));

export function EmFrameSlot(props: NodeProps<EmFrameNode>) {
  return (
    <Suspense fallback={null}>
      <FrameView {...props} />
    </Suspense>
  );
}

export function EmLanesSlot(props: NodeProps<EmLanesNode>) {
  return (
    <Suspense fallback={null}>
      <LanesView {...props} />
    </Suspense>
  );
}

export function EmRelationSlot(props: EdgeProps<FlowEdge>) {
  return (
    <Suspense fallback={null}>
      <Relation {...props} />
    </Suspense>
  );
}
