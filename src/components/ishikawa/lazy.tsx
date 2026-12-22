import { lazy, Suspense } from "react";
import type { NodeProps } from "@xyflow/react";
import type { IkBonesNode, IkNodeNode } from "../../model/types";

/**
 * A fishbone's nodes and the picture of its bones, as React Flow slots,
 * loaded the first time one is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./IkViews");
const NodeView = lazy(() => load().then((m) => ({ default: m.IkNodeView })));
const BonesView = lazy(() => load().then((m) => ({ default: m.IkBonesView })));

export function IkNodeSlot(props: NodeProps<IkNodeNode>) {
  return (
    <Suspense fallback={null}>
      <NodeView {...props} />
    </Suspense>
  );
}

export function IkBonesSlot(props: NodeProps<IkBonesNode>) {
  return (
    <Suspense fallback={null}>
      <BonesView {...props} />
    </Suspense>
  );
}
