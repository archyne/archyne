import type { DiagramKind } from "../model/types";

// On its own, so that asking whether a family can be drawn does not load
// the drawing: the app asks at every export, and draws only then.

/**
 * The families that have a drawing here.
 *
 * Every family the canvas edits. The two before the requirement family did
 * so for reasons rather than for want of typing, and both are settled: an
 * architecture service is an icon, and
 * icons now come in resolved through `RenderOptions.icons` so the emitter stays
 * pure and sync; a sequence diagram is not routed at all, and has its own
 * geometry in `render/sequence.ts`.
 *
 * The guard stays for a kind this build does not know — Mermaid grows families,
 * and one parsed but not drawn should say so rather than come back empty.
 */
export const SUPPORTED = new Set<DiagramKind>([
  "journey",
  "radar",
  "xychart",
  "pie",
  "railroad",
  "agentflow",
  "cynefin",
  "venn",
  "treeview",
  "treemap",
  "packet",
  "quadrant",
  "wardley",
  "gantt",
  "sequence",
  "flowchart",
  "state",
  "er",
  "class",
  "c4",
  "architecture",
  "requirement",
  "mindmap",
  "timeline",
  "kanban",
  "sankey",
  "gitgraph",
  "block",
  "usecase",
  "swimlane",
  "ishikawa",
  "eventmodeling",
]);

/** Whether this family has a drawing here, for callers deciding a route. */
export function canRender(kind: DiagramKind): boolean {
  return SUPPORTED.has(kind);
}
