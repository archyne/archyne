import type { Mermaid } from "mermaid";
// The light module, not `../icons`: that one holds the collection loaders, and
// the parse path must not carry a megabyte of icon data. Drawing *with*
// Mermaid — which needs the packs — lives in `./mermaidRender.ts` for the same
// reason: a dynamic import is emitted as a chunk if the module is reachable at
// all, so the loaders had to leave this file entirely, not merely go unused.

// mermaid is imported lazily: it is ~2 MB and (in Node) requires DOM globals
// to exist before the module is evaluated.
let mermaidPromise: Promise<Mermaid> | null = null;

/** A file as Mermaid read it: which diagram it is, and the store its parser filled. */
export interface MermaidRead {
  type: string;
  db: Record<string, (...a: unknown[]) => unknown>;
  /** Mermaid 13 only: its model, which `db` is made from. */
  model?: Record<string, unknown>;
}

/** What Mermaid 11 and 12 had, and 13 does not. */
interface WithStore {
  mermaidAPI?: { getDiagramFromText?(code: string): Promise<unknown> };
}

let reader: typeof import("./mermaid13") | undefined;

/**
 * Read a file with whichever Mermaid is installed. Rejects, as Mermaid does,
 * for one it cannot read. Call it inside `withMermaid`.
 */
export async function readMermaid(mermaid: Mermaid, code: string): Promise<MermaidRead> {
  const api = (mermaid as unknown as WithStore).mermaidAPI;
  if (api?.getDiagramFromText) return (await api.getDiagramFromText(code)) as MermaidRead;
  // Kept, not imported each time: even of a module already there, `import()`
  // lets the page draw first, and a box just ticked shows as it was.
  reader ??= await import("./mermaid13");
  try {
    return await reader.readWithMermaid13(mermaid, code);
  } catch (err) {
    // Advice to whoever programs with Mermaid, not to whoever writes a diagram.
    const [said, advice] = String((err as Error)?.message).split(/\nTo use a plugin's diagram/);
    throw advice === undefined ? err : new Error(said, { cause: err });
  }
}

/** The longest source mermaid will draw — see `maxTextSize` below. */
export const MAX_TEXT_SIZE = 5_000_000;

/**
 * The most links mermaid will read. Its own limit is 500, past which it
 * refuses the file: a service map of a few hundred nodes did not open at all.
 */
export const MAX_EDGES = 5_000;

/**
 * mermaid's per-kind parser DBs are singletons cleared at the start of each
 * parse/render — two concurrent calls corrupt each other (empty results, no
 * error). Every mermaid operation must go through this lock.
 */
let chain: Promise<unknown> = Promise.resolve();
/**
 * Render with mermaid, having first told it what this diagram is drawn with.
 *
 * Both of the things done here exist because the canvas and the preview drew
 * *different pictures* of one file: the canvas knows the icons a diagram
 * carries and the names it can fall back on, and mermaid knew neither.
 *
 * Every route to mermaid's renderer goes through this — the preview tab, the
 * read-only view for families Archyne cannot edit, and export — so the two
 * views cannot drift apart again by somebody forgetting a step.
 */
export function withMermaid<T>(fn: (m: Mermaid) => Promise<T>): Promise<T> {
  const run = chain.then(async () => fn(await getMermaid()));
  chain = run.catch(() => undefined);
  return run;
}

export function getMermaid(): Promise<Mermaid> {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((m) => {
      m.default.initialize({
        startOnLoad: false,
        // Diagram source is untrusted input: it arrives from `?code=` links,
        // the embed bridge's `load` message, and opened .mmd files, and the
        // rendered SVG is written straight into the DOM with innerHTML
        // (MermaidPreview).
        //
        // What this setting actually buys, measured against mermaid 11.9 —
        // labels are *not* it: `common.sanitizeText` runs DOMPurify over every
        // label at every security level, "loose" included. The live difference
        // is `utils.formatUrl`, which only calls `sanitizeUrl` when the level
        // is not "loose". So under "loose" a `click x href "javascript:…"`
        // lands in the rendered anchor verbatim, and a shared link becomes
        // one-click script execution in the app's origin; under "strict" it
        // becomes about:blank. (The other difference, `click x call fn()`, is
        // inert here either way — binding it requires calling mermaid's
        // `bindFunctions`, which Archyne never does.)
        //
        // Mermaid 13 refuses such a link at every level, but this is also read
        // with whichever Mermaid an embedder has.
        //
        // The CSP in index.html blocks javascript: URLs too, but that is a
        // meta tag a self-hoster can drop or a proxy can rewrite; this is the
        // layer that must hold on its own. Archyne uses no `click`
        // interactions, so strict costs nothing — tests/e2e-csp.mts pins both
        // halves of that claim.
        //
        // `securityLevel` is on mermaid's `secure` list, so a `%%{init}%%`
        // directive inside a diagram cannot downgrade it back to "loose".
        securityLevel: "strict",
        // Never inject mermaid's own "Syntax error" bomb into the DOM —
        // the editor surfaces parse errors in its own banner.
        suppressErrorRendering: true,
        // Mermaid's own limit is 50,000 characters, past which it draws
        // "Maximum text size in diagram exceeded" instead of the diagram. A
        // picture carried in the file as a data URI is a few thousand on its
        // own, so a draw.io architecture of a dozen icons — aks-baseline, at
        // 57,000 — showed that in the preview and in export while the canvas
        // drew it whole. What makes a diagram slow to draw is its edges, which
        // `maxEdges` still caps; this one is on mermaid's `secure` list too, so
        // a `%%{init}%%` directive cannot change it.
        maxTextSize: MAX_TEXT_SIZE,
        maxEdges: MAX_EDGES,
        // Mermaid 13 has a limit on what it draws as well, four million
        // characters, which the same pictures are in again.
        limits: { maxOutputLength: 4 * MAX_TEXT_SIZE },
      });
      return m.default;
    });
  }
  return mermaidPromise;
}
