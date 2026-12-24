import { rewriteHtml } from "../../vscode/src/rewrite";

/**
 * The app's `index.html`, made into the document an Obsidian view's iframe
 * shows.
 *
 * Not loaded by URL. Obsidian serves a plugin's files under `app://<id>/…`
 * and answers a page loaded from there for the page alone: every script and
 * stylesheet that page then asks for is refused (`ERR_BLOCKED_BY_CLIENT`) —
 * vault files are not meant to run as sites. The same files asked for by a
 * document of Obsidian's own origin are served. So the page goes in as the
 * iframe's `srcdoc`, which takes the framing page's origin, and three things
 * are rewritten for it to load there:
 *
 *   - a `<base>`, so `./assets/…` resolves into the plugin's folder rather
 *     than against `about:srcdoc`;
 *   - the page's CSP, whose `'self'` would now mean Obsidian's origin: the
 *     folder's origin is added beside it (the VS Code extension's
 *     `rewriteHtml`, which has the tests for this part);
 *   - the embedding parameters, which a `srcdoc` has no query string to
 *     carry, as `<meta name="archyne-host">` — read by `hostParams()` in the
 *     app's `src/host.ts`. One of them, `styles=inline`, is because a
 *     `srcdoc` also inherits Obsidian's CSP, which refuses stylesheets from
 *     the plugin's folder: the app takes them in as `<style>` instead
 *     (`src/inlineStyles.ts`).
 *
 * Pure, so the repository's test runner can hold it.
 */
export function pageFor(html: string, appUrl: string): string {
  const base = appUrl.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
  const origin = /^[a-z][a-z0-9+.-]*:\/\/[^/]+/i.exec(base)?.[0];
  if (!origin) throw new Error(`Not a URL with an origin: ${appUrl}`);
  return rewriteHtml(html, `'self' ${origin}`, base).replace(
    /<head>/i,
    `<head>\n    <meta name="archyne-host" content="embed=1&amp;peer=parent&amp;file=host&amp;styles=inline">`,
  );
}
