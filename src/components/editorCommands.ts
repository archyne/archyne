import { formatMermaid } from "../format";
import { useGraphStore } from "../store";

/**
 * Commands that act on the Mermaid editor from outside it.
 *
 * Their own module rather than exports from `CodeEditor`: the Format button
 * and the command palette both need them, and a file that exports a
 * component plus loose functions loses hot reload.
 *
 * Free of CodeMirror on purpose. The editor is loaded after the canvas has
 * drawn, so anything the palette or the panel import must not pull it in;
 * the mounted editor registers what it can do here instead.
 */
let formatInEditor: (() => boolean) | null = null;

/** Called by the editor on mount (with its formatter) and unmount (null). */
export function registerEditorFormatter(format: (() => boolean) | null) {
  formatInEditor = format;
}

/**
 * Format whatever the user is looking at.
 *
 * Through the editor when it is mounted, so the cursor survives; through the
 * store when it is not — the Preview and Outline tabs unmount it, and a
 * command should not depend on which tab happens to be open.
 */
export function formatActiveEditor(): boolean {
  if (formatInEditor) return formatInEditor();
  const store = useGraphStore.getState();
  const formatted = formatMermaid(store.code);
  if (formatted === store.code) return false;
  store.setCodeFromEditor(formatted);
  return true;
}
