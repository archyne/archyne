import { lazy, Suspense } from "react";
import type { NodeProps } from "@xyflow/react";
import type { KanbanCardNode, KanbanColumnNode } from "../../model/types";

/**
 * A board's two node types, as React Flow slots, loaded the first time a
 * board is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./KanbanViews");
const ColumnView = lazy(() => load().then((m) => ({ default: m.KanbanColumnView })));
const CardView = lazy(() => load().then((m) => ({ default: m.KanbanCardView })));

export function KanbanColumnSlot(props: NodeProps<KanbanColumnNode>) {
  return (
    <Suspense fallback={null}>
      <ColumnView {...props} />
    </Suspense>
  );
}

export function KanbanCardSlot(props: NodeProps<KanbanCardNode>) {
  return (
    <Suspense fallback={null}>
      <CardView {...props} />
    </Suspense>
  );
}
