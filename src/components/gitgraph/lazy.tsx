import { lazy, Suspense } from "react";
import type { EdgeProps, NodeProps } from "@xyflow/react";
import type { FlowEdge, GitBranchNode, GitCommitNode } from "../../model/types";

/**
 * A git graph's commit, branch label and link, as React Flow slots, loaded
 * the first time one is drawn — see `mindmap/lazy.tsx`.
 */
const load = () => import("./GitViews");
const CommitView = lazy(() => load().then((m) => ({ default: m.GitCommitView })));
const BranchView = lazy(() => load().then((m) => ({ default: m.GitBranchView })));
const LinkView = lazy(() => load().then((m) => ({ default: m.GitLink })));

export function GitCommitSlot(props: NodeProps<GitCommitNode>) {
  return (
    <Suspense fallback={null}>
      <CommitView {...props} />
    </Suspense>
  );
}

export function GitBranchSlot(props: NodeProps<GitBranchNode>) {
  return (
    <Suspense fallback={null}>
      <BranchView {...props} />
    </Suspense>
  );
}

export function GitLinkSlot(props: EdgeProps<FlowEdge>) {
  return (
    <Suspense fallback={null}>
      <LinkView {...props} />
    </Suspense>
  );
}
