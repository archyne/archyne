/// <reference types="vitest/config" />
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { precacheList } from "./src/pwa/precache.ts";

/**
 * The version, read from the manifest that already holds it.
 *
 * The About dialog used to carry its own copy, which meant the number was
 * right until the first release nobody thought to update it for — it said
 * 0.1.0 through two of them. A build-time constant cannot go stale: there is
 * one number, in the file the release process already bumps.
 */
const { version } = JSON.parse(
  readFileSync(fileURLToPath(new URL("./package.json", import.meta.url)), "utf8"),
) as { version: string };

/**
 * Emit `sw.js`: `src/pwa/sw.js` with this build's version and precache list
 * written in. The version is a hash of every emitted file, so any change to
 * the build — a chunk, the page itself — installs a fresh cache.
 */
function serviceWorker(): Plugin {
  return {
    name: "archyne-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const hash = createHash("sha256");
      const files = Object.values(bundle)
        .sort((a, b) => a.fileName.localeCompare(b.fileName))
        .map((item) => {
          const body = item.type === "asset" ? item.source : item.code;
          hash.update(item.fileName).update(body);
          return { fileName: item.fileName, size: Buffer.byteLength(body) };
        });
      const list = precacheList(files);
      const template = readFileSync(
        fileURLToPath(new URL("./src/pwa/sw.js", import.meta.url)),
        "utf8",
      );
      // A formatter or an edit that changed either marker would otherwise
      // ship a worker that caches nothing, and nothing would say so.
      for (const marker of ["__ARCHYNE_SW_VERSION__", "/* __ARCHYNE_PRECACHE__ */ []"]) {
        if (!template.includes(marker)) {
          throw new Error(`src/pwa/sw.js no longer contains ${marker}`);
        }
      }
      const source = template
        .replace("__ARCHYNE_SW_VERSION__", `${version}-${hash.digest("hex").slice(0, 12)}`)
        .replace("/* __ARCHYNE_PRECACHE__ */ []", JSON.stringify(list));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

/** A React Flow package's TypeScript entry, in place of its compiled build. */
function xyflowSource(pkg: "react" | "system"): string {
  const entry = fileURLToPath(
    new URL(`./node_modules/@xyflow/${pkg}/src/index.ts`, import.meta.url),
  );
  readFileSync(entry); // fails the build here, by name, if the sources are gone
  return entry;
}

export default defineConfig({
  // Relative base so the build also works from file:// (Electron shell).
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), serviceWorker()],
  resolve: {
    // React Flow 13 is published compiled by the React Compiler, whose
    // memoising rewrite makes it half again as large: the first download
    // grew by 25 KB gzipped (299.9 → 324.9 KB, over the 310 KB budget). The
    // package also ships its TypeScript sources, which compile here as React
    // Flow 12's did — 302 KB. If a release stops shipping `src/`, the build
    // fails on the missing file rather than quietly growing.
    alias: [
      { find: /^@xyflow\/react$/, replacement: xyflowSource("react") },
      { find: /^@xyflow\/system$/, replacement: xyflowSource("system") },
    ],
  },
  build: {
    rolldownOptions: {
      // The editor, and the read-only viewer an <iframe> embeds — a page of
      // its own so an embedded diagram loads the renderer and not the editor.
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        view: fileURLToPath(new URL("./view.html", import.meta.url)),
      },
    },
  },
  optimizeDeps: {
    // Transformers.js ships Web Workers and .wasm that Vite should not try to
    // pre-bundle; it is imported lazily only when a local model runs anyway.
    exclude: ["@huggingface/transformers"],
  },
  worker: {
    // The generation worker (src/ai/aiWorker.ts) imports Transformers.js
    // dynamically. Vite's default worker format is `iife`, which cannot carry
    // a dynamic import — so the built worker would fail where the dev one
    // works, which is the worst of both.
    format: "es",
  },
  test: {
    environment: "jsdom",
    // Installs a complete localStorage and empties it between tests; see the
    // file for why jsdom's own is not enough here.
    setupFiles: ["./src/test-setup.ts"],
    // Vitest's default is 5s, which the tests that go through mermaid's own
    // parser exceed under the load of the whole suite running at once — a
    // different three or four of them each run, on timing rather than on
    // anything they assert. They pass in isolation and they pass here; a
    // timeout is meant to catch a hang, not to race a parser.
    testTimeout: 20_000,
  },
});
