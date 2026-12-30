import { useEffect, useRef } from "react";
import { useUpdateNodeInternals } from "@xyflow/react";

/**
 * Has React Flow look for a node's handles again once its view is there, and
 * when its height changes if one is given.
 *
 * Not by `useUpdateNodeInternals` in an effect's dependencies: it is another
 * function at every render, and measuring renders the node. The two went on
 * for ever, with the page at full work and nobody touching it.
 */
export function useRemeasure(id: string, height?: number): void {
  const update = useUpdateNodeInternals();
  const latest = useRef(update);
  useEffect(() => {
    latest.current = update;
  });
  useEffect(() => latest.current(id), [id, height]);
}
