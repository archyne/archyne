import { lazy, Suspense } from "react";
import type { NodeProps } from "@xyflow/react";
import type { UcActorNode, UcCaseNode } from "../../model/types";

/**
 * A use case diagram's actor and use case, as React Flow slots, loaded the
 * first time one is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./UsecaseViews");
const ActorView = lazy(() => load().then((m) => ({ default: m.UcActorView })));
const CaseView = lazy(() => load().then((m) => ({ default: m.UcCaseView })));

export function UcActorSlot(props: NodeProps<UcActorNode>) {
  return (
    <Suspense fallback={null}>
      <ActorView {...props} />
    </Suspense>
  );
}

export function UcCaseSlot(props: NodeProps<UcCaseNode>) {
  return (
    <Suspense fallback={null}>
      <CaseView {...props} />
    </Suspense>
  );
}
