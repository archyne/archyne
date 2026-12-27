/**
 * Which files of a build the service worker fetches at install, so that the
 * app opens offline the first time the network is gone.
 *
 * Everything the editor needs to start and draw — the app, its styles,
 * Mermaid's renderers, ELK — but not the heavy things only some people use:
 * the vendor icon packs (≈ 23 MB) and the local model's runtime (≈ 27 MB).
 * Those are kept the first time they are used instead, so a visitor who never
 * opens an architecture diagram or runs a local model never downloads them.
 *
 * Read by `vite.config.ts` at build time; no DOM, no app imports.
 */

/** Fetched when first used, not at install. */
export const ON_FIRST_USE =
  /\.wasm$|(^|\/)(logos|devicon|simple-icons|tabler|carbon|fa6-|icons-azure\.generated|transformers\.web|ort[.-])[^/]*$/;

/**
 * The most the install may fetch. A change that drags a large dependency
 * into the precache fails the build here rather than reaching every visitor's
 * disk unnoticed; raise it on purpose if that is what was meant.
 */
export const PRECACHE_BUDGET = 12 * 1024 * 1024;

/** Files in `public/` the app shows before anything else loads. */
const PUBLIC = ["manifest.webmanifest", "logo.svg", "logo.png", "icon-192.png"];

export interface BuiltFile {
  fileName: string;
  size: number;
}

/**
 * The precache list for a build: `./` (the page), the public files the page
 * links, and every emitted file not reserved for first use. Throws when the
 * total passes `PRECACHE_BUDGET`.
 */
export function precacheList(files: BuiltFile[], budget = PRECACHE_BUDGET): string[] {
  const chosen = files.filter(
    (f) =>
      f.fileName !== "index.html" &&
      f.fileName !== "sw.js" &&
      !f.fileName.endsWith(".map") &&
      !f.fileName.endsWith(".html") &&
      !ON_FIRST_USE.test(f.fileName),
  );
  const total = chosen.reduce((sum, f) => sum + f.size, 0);
  if (total > budget) {
    const biggest = [...chosen]
      .sort((a, b) => b.size - a.size)
      .slice(0, 5)
      .map((f) => `${f.fileName} (${(f.size / 1048576).toFixed(1)} MB)`)
      .join(", ");
    throw new Error(
      `The offline precache is ${(total / 1048576).toFixed(1)} MB, over its ` +
        `${(budget / 1048576).toFixed(0)} MB budget. Largest: ${biggest}. ` +
        `Add the new heavy file to ON_FIRST_USE in src/pwa/precache.ts, or raise the budget.`,
    );
  }
  // The embeddable viewer is a page of its own, so an embed opens offline too.
  const pages = files.some((f) => f.fileName === "view.html") ? ["view.html"] : [];
  return ["./", ...pages, ...PUBLIC, ...chosen.map((f) => f.fileName).sort()];
}
