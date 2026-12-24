import { lazy, Suspense } from "react";
import type { NodeProps } from "@xyflow/react";
import type {
  TimelinePeriodNode,
  TimelineSectionNode,
  TimelineTitleNode,
} from "../../model/types";

/**
 * A timeline's three node types, as React Flow slots, loaded the first time a
 * timeline is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./TimelineViews");
const PeriodView = lazy(() => load().then((m) => ({ default: m.TimelinePeriodView })));
const SectionView = lazy(() => load().then((m) => ({ default: m.TimelineSectionView })));
const TitleView = lazy(() => load().then((m) => ({ default: m.TimelineTitleView })));

export function TimelinePeriodSlot(props: NodeProps<TimelinePeriodNode>) {
  return (
    <Suspense fallback={null}>
      <PeriodView {...props} />
    </Suspense>
  );
}

export function TimelineSectionSlot(props: NodeProps<TimelineSectionNode>) {
  return (
    <Suspense fallback={null}>
      <SectionView {...props} />
    </Suspense>
  );
}

export function TimelineTitleSlot(props: NodeProps<TimelineTitleNode>) {
  return (
    <Suspense fallback={null}>
      <TitleView {...props} />
    </Suspense>
  );
}
