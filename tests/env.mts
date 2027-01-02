/**
 * Shared configuration for the browser-driven e2e scripts.
 *
 * These started as things you ran by hand against `npm run dev` in Edge, so
 * both the URL and the browser were baked in. CI has neither: the runner has
 * no Edge, and it serves the *built* app with `vite preview` on :4173 rather
 * than the dev server — the production bundle is what users get, and the dev
 * server's injected refresh preamble sits awkwardly with the app's own
 * `script-src 'self'` CSP.
 *
 * Both stay overridable, and the defaults are the local ones, so
 * `npm run dev` + `npx tsx tests/e2e-*.mts` still works with no ceremony.
 */

import type { Page } from "playwright";

/** Where the app is served. CI sets this to the `vite preview` port. */
export const BASE = process.env.ARCHYNE_URL ?? "http://localhost:5173";

/**
 * Playwright browser channel. Undefined means the bundled Chromium, which is
 * what CI installs; locally `PLAYWRIGHT_CHANNEL=msedge` uses the installed
 * Edge and skips the download.
 */
export const CHANNEL = process.env.PLAYWRIGHT_CHANNEL ?? undefined;

/** Every document's source as the browser has it stored, by the document's id. */
export function storedSources(page: Page): Promise<Record<string, string>> {
  return page.evaluate(
    () =>
      new Promise<Record<string, string>>((resolve, reject) => {
        const opening = indexedDB.open("archyne-documents");
        opening.onerror = () => reject(opening.error as Error);
        opening.onsuccess = () => {
          const asking = opening.result.transaction("sources").objectStore("sources").getAll();
          asking.onerror = () => reject(asking.error as Error);
          asking.onsuccess = () => {
            opening.result.close();
            const all = asking.result as Array<{ id: string; code: string }>;
            resolve(Object.fromEntries(all.map((s) => [s.id, s.code])));
          };
        };
      }),
  );
}

/** `${BASE}/?code=…` for a diagram loaded through a share link. */
export function codeUrl(code: string): string {
  return `${BASE}/?code=${encodeURIComponent(code)}`;
}
