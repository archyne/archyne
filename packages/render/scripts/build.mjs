/**
 * Build `archyne-render` from the application's own sources.
 *
 * There is no second copy of the renderer. `src/render/` in the repository root
 * is the renderer, the editor draws with the same modules, and this bundles two
 * entry points out of that tree. A package with its own copy of the geometry
 * would drift from the canvas within a release, which is the failure
 * `render/shapes.ts` and `render/markers.ts` exist to prevent — undoing it at
 * the packaging step would be a poor joke.
 *
 * Deliberately **not** an npm workspace, following `extensions/vscode/`: a
 * workspace changes how `npm ci` resolves at the root and how the provenance
 * publish behaves, and that pipeline has failed once already for a smaller
 * reason.
 *
 *   node scripts/build.mjs
 */
import { build } from "esbuild";
import { execFile } from "node:child_process";
import { rm, mkdir, copyFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, "..");
const root = resolve(pkg, "..", "..");
const dist = resolve(pkg, "dist");

/**
 * Left for the consumer's resolver rather than bundled.
 *
 * `mermaid` because it is a peer — anybody rendering Mermaid has it, and two
 * copies of a 2 MB package in one tree is a cost with no benefit. `elkjs`
 * because it is 1.4 MB that a document carrying its own positions never loads.
 * `katex` because Mermaid has it too, and one copy serves both. The Iconify
 * collections because they are data: each is imported by the first diagram that
 * names an icon of it.
 */
const EXTERNAL = ["mermaid", "elkjs", "elkjs/*", "katex", "@iconify/utils", "@iconify-json/*"];

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const result = await build({
  entryPoints: {
    index: resolve(root, "src/render/index.ts"),
    mermaid: resolve(root, "src/render/mermaid.ts"),
    // `<archyne-diagram>`: the custom element, defined on import.
    element: resolve(root, "src/render/element.ts"),
    // Microsoft's icons, for who asks for them.
    azure: resolve(root, "src/render/azure.ts"),
  },
  outdir: dist,
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  external: EXTERNAL,
  metafile: true,
  // Readable rather than minified: a consumer's own bundler will minify, and a
  // published library that cannot be read in `node_modules` is harder to trust
  // and harder to report a bug against.
  minify: false,
});

// Types, emitted by the compiler that already checks this code at the root.
await run("npx", ["tsc", "-p", resolve(pkg, "tsconfig.json")], { cwd: pkg, shell: true });

await copyFile(resolve(root, "LICENSE"), resolve(pkg, "LICENSE"));
// Whose the icons are: Microsoft's Azure set is in the build itself.
await copyFile(resolve(root, "NOTICE"), resolve(pkg, "NOTICE"));

/**
 * What must not be in the tarball, checked rather than hoped for.
 *
 * Every one of these has been in it. The first build shipped 1.8 MB of Iconify
 * data because the parser registered Mermaid's icon packs; the second shipped
 * React, xyflow and Zustand because `parseDiagram` imported an enum from React
 * Flow and read a colour off a store. Both were invisible until somebody
 * looked at the output, so now the build looks.
 */
const FORBIDDEN = [
  "react",
  "react-dom",
  "@xyflow",
  "zustand",
  "codemirror",
  "node_modules/@iconify-json",
  "icon-names.generated",
];

const bundled = Object.keys(result.metafile.inputs).map((f) => f.split("\\").join("/"));
const smuggled = FORBIDDEN.filter((name) => bundled.some((f) => f.includes(name)));
if (smuggled.length > 0) {
  console.error(
    `\narchyne-render pulled in ${smuggled.join(", ")} — that is an application, not a library.\n` +
      "Read the import chain from the entry, or run `npx esbuild --analyze`.",
  );
  process.exit(1);
}

/**
 * What each entry can reach, lazily or not. The vendors' collections are for the
 * consumer to install and register, so nothing here imports one, and Azure's is
 * for `azure` alone: a page built into one file carries whatever is reachable.
 */
const outputs = result.metafile.outputs;
for (const [file, { entryPoint }] of Object.entries(outputs)) {
  if (!entryPoint || !/render\/(index|mermaid|element|azure)\.ts$/.test(entryPoint)) continue;
  const barred = entryPoint.endsWith("azure.ts")
    ? /@iconify-json\/(?!fa6-)/
    : /icons-azure|@iconify-json\/(?!fa6-)/;
  const seen = new Set([file]);
  for (const at of seen) {
    for (const { path } of outputs[at]?.imports ?? []) seen.add(path);
    const inside = [at, ...Object.keys(outputs[at]?.inputs ?? {})].find((f) => barred.test(f));
    if (inside) {
      console.error(`\n${entryPoint} reaches ${inside}, which it must not carry.`);
      process.exit(1);
    }
  }
}

const sizes = Object.entries(result.metafile.outputs)
  .filter(([f]) => f.endsWith(".js"))
  .map(([f, o]) => `  ${(o.bytes / 1024).toFixed(1)} KB  ${f.replace(/\\/g, "/")}`)
  .sort();
console.log("built archyne-render:");
for (const s of sizes) console.log(s);
