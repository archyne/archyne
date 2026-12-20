import type { Command } from "@codemirror/view";
import { formatMermaid } from "../format";
import { applyMetaFold } from "./metaFold";

/**
 * Reindent the document in place.
 *
 * A whole-document change rather than a fresh state, so it lands as one undo
 * entry, and the cursor is carried through it — formatting while typing must
 * not send you back to line 1.
 *
 * Here rather than in `editorCommands.ts`, which the command palette and the
 * panel import: this needs CodeMirror, and that module must not, or the
 * editor is in the initial download whether the panel is open or not.
 */
export const formatDocument: Command = (view) => {
  const current = view.state.doc.toString();
  const formatted = formatMermaid(current);
  if (formatted === current) return false;
  const head = view.state.selection.main.head;
  view.dispatch({
    changes: { from: 0, to: current.length, insert: formatted },
    selection: { anchor: Math.min(head, formatted.length) },
    scrollIntoView: true,
  });
  // The rewrite took the folds with it.
  applyMetaFold(view);
  return true;
};
