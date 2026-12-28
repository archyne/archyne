import { readTitleStyle, type TitleStyle } from "./titleStyle";
import type { DiagramKind } from "./types";

/** A YAML string, out of its quotes. */
function unquoted(text: string): string {
  if (/^'.*'$/.test(text)) return text.slice(1, -1).replace(/''/g, "'");
  if (/^".*"$/.test(text)) return text.slice(1, -1).replace(/\\(["\\])/g, "$1");
  return text;
}

/** The `title:` in a diagram's front matter, if it has one. */
export function diagramTitle(code: string): string | null {
  const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code)?.[1] ?? "";
  const title = /^title:[ \t]*(.+)$/m.exec(front)?.[1].trim() ?? "";
  return unquoted(title).trim() || null;
}

/** The families whose title is a statement of theirs, and no part of their drawing. */
export const SAID = new Set<DiagramKind>(["sequence", "c4", "treeview", "eventmodeling"]);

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

// Not `title ->> Bob: hi`, a message from somebody of that name.
export const SAID_RE = /^([ \t]*title(?:[ \t]*:|[ \t])[ \t]*)(?![-<:])(\S.*)$/m;

/** The `title` a diagram says in a statement of its own, not in its front matter. */
export function saidTitle(code: string): string | null {
  const own = SAID_RE.exec(code.replace(/^\s*---\r?\n[\s\S]*?\r?\n---/, ""))?.[2]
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

/** Whether it has no title at all, its own included, and can be given one. */
export const isUntitled = (kind: DiagramKind, code: string) =>
  !headingOf(kind, code) && !(DRAWN.has(kind) && saidTitle(code));

/** The title over the drawing, with how it is drawn where the file says so. */
export interface Heading extends TitleStyle {
  text: string;
}

export function headingFor(kind: DiagramKind, code: string): Heading | undefined {
  const text = headingOf(kind, code);
  return text ? { text, ...readTitleStyle(code) } : undefined;
}
