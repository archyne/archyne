/**
 * Whether somebody else is holding this diagram, and what follows from it.
 *
 * A leaf module on purpose: it imports nothing. The two questions here are
 * asked by `embed.ts` and by `workspace.ts`, and `embed.ts` reaches the store
 * which reaches `workspace.ts` — so answering them anywhere else would put a
 * cycle under a constant that is evaluated while the modules are still being
 * loaded.
 */

/** VS Code's webview API. Declared here because it exists nowhere else. */
interface VsCodeApi {
  postMessage(message: unknown): void;
}
declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeApi;
  }
}

/** True inside a VS Code webview, where the extension host is the peer. */
export function inWebview(): boolean {
  return typeof window.acquireVsCodeApi === "function";
}

let vscode: VsCodeApi | null = null;

/**
 * The webview's one handle on the extension host.
 *
 * `acquireVsCodeApi()` may be called once per page — a second call throws —
 * and two features talk over it: the canvas bridge (`embed.ts`) and
 * Generate's host engine (`ai/hostBridge.ts`). So it is acquired here, once,
 * and shared.
 */
export function vscodeApi(): VsCodeApi | null {
  if (!inWebview()) return null;
  vscode ??= window.acquireVsCodeApi!();
  return vscode;
}

/**
 * True when Archyne is running inside something that hands it a diagram:
 * `?embed=1` in an iframe, or a VS Code webview, where there is no query
 * string to put it in and the presence of the API is the fact itself.
 */
export function isEmbedded(): boolean {
  if (inWebview()) return true;
  return hostParams().has("embed");
}

/**
 * The embedding parameters: the query string, and a
 * `<meta name="archyne-host" content="embed=1&…">` in the page.
 *
 * The meta is for a host that hands Archyne its page as a document rather
 * than a URL — Obsidian's plugin loads it as an iframe's `srcdoc`, which has
 * no query string to carry them. It is read from the page itself, so only
 * whoever wrote the page could have put it there.
 */
export function hostParams(): URLSearchParams {
  const params = new URLSearchParams();
  try {
    for (const [k, v] of new URLSearchParams(location.search)) params.append(k, v);
    const meta = document.querySelector('meta[name="archyne-host"]')?.getAttribute("content");
    if (meta) for (const [k, v] of new URLSearchParams(meta)) params.append(k, v);
  } catch {
    // No location or document: not embedded in anything.
  }
  return params;
}

/**
 * True when an embedding page asked for `&pan=drag`: dragging the empty canvas
 * moves the view, as in the host's own canvases, and the selection rectangle
 * moves to Shift + drag. Without it a drag draws the rectangle and the view
 * pans with the middle or right button, or with Space held.
 */
export function embedDragPans(): boolean {
  if (!isEmbedded()) return false;
  return hostParams().get("pan") === "drag";
}

/**
 * True when the document belongs to the host, not to Archyne.
 *
 * In a VS Code webview the file is a `TextDocument` the editor owns: it holds
 * the dirty state, it decides when bytes reach the disk, and Ctrl+S is its
 * key. Archyne offering its own Save beside that is not a duplicate but a
 * contradiction — two buttons that write different things at different times.
 * The same goes for opening a file, and for the whole multi-document
 * workspace: a webview is bound to one document, and switching to another
 * behind the host's back would send that one's text back as an edit to the
 * file the host has open.
 *
 * So the controls those describe are hidden, and everything that edits the
 * diagram in front of you stays — the host is saving the result either way.
 */
export function hostOwnsFile(): boolean {
  if (inWebview()) return true;
  return isEmbedded() && hostParams().get("file") === "host";
}

/**
 * True when the page framing this one is the host, whoever it is: asked for
 * with `peer=parent`, and honoured only when Archyne is not served over HTTP.
 *
 * An origin allowlist answers "which of the pages that can frame me may read
 * the diagram" — on the web, any page can. An app that ships Archyne as files
 * of its own is not on the web: Obsidian's plugin writes the page into an
 * iframe's `srcdoc` itself, so the one framing it is the app that wrote it,
 * and that app's origin is not one a URL can spell (`app://obsidian.md` parses
 * with an opaque origin). Over `http:` or `https:` the parameter means
 * nothing, so it cannot be used to switch the allowlist off on a hosted copy.
 */
export function trustsParent(): boolean {
  try {
    if (!isEmbedded() || /^https?:$/.test(location.protocol)) return false;
  } catch {
    return false;
  }
  return hostParams().get("peer") === "parent";
}
