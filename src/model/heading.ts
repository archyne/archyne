import type { DiagramKind } from "./types";

/** The `title:` in a diagram's front matter, if it has one. */
export function diagramTitle(code: string): string | null {
  const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code)?.[1] ?? "";
  const title = /^title:\s*(.+)$/m
    .exec(front)?.[1]
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2")
    .trim();
  return title || null;
}

/** The families whose title is a statement of theirs, and no part of their drawing. */
const SAID = new Set<DiagramKind>(["sequence", "c4", "treeview", "eventmodeling"]);

/** The families that draw the title they are given among their own shapes. */
const DRAWN = new Set<DiagramKind>([
  "cynefin",
  "gantt",
  "journey",
  "packet",
  "pie",
  "quadrant",
  "radar",
  "railroad",
  "timeline",
  "treemap",
  "venn",
  "wardley",
  "xychart",
]);

/** The `title` a diagram says in a statement of its own, not in its front matter. */
export function saidTitle(code: string): string | null {
  // Not `title ->> Bob: hi`, a message from somebody of that name.
  const own = /^[ \t]*title(?:[ \t]*:|[ \t])[ \t]*(?![-<:])(\S.*)$/m
    .exec(code.replace(/^\s*---\r?\n[\s\S]*?\r?\n---/, ""))?.[1]
    .trim()
    .replace(/^"(.*)"$/, "$1");
  return own || null;
}

/**
 * The title that goes over the drawing: the family's own `title` where it has
 * one, which Mermaid too prefers, or the one in the front matter. None for a
 * family that has drawn its own already.
 */
export function headingOf(kind: DiagramKind, code: string): string | null {
  if (SAID.has(kind) || DRAWN.has(kind)) {
    const own = saidTitle(code);
    if (own) return DRAWN.has(kind) ? null : own;
  }
  return diagramTitle(code);
}
