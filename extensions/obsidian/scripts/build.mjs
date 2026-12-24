/**
 * Build the Obsidian plugin into `out/`: what a vault's
 * `.obsidian/plugins/archyne/` folder holds.
 *
 *   main.js        the plugin, bundled (Obsidian's own modules left external)
 *   manifest.json  read by Obsidian
 *   styles.css     loaded by Obsidian with the plugin
 *   app/           the editor itself — the repository root's `dist/`, the same
 *                  bundle the web and desktop apps and the VS Code extension
 *                  run — loaded into each canvas view's iframe
 *
 * `--install <vault>` copies the result into that vault's plugin folder too.
 * Run `npm run build` at the repository root first: the plugin ships the app,
 * it does not build it.
 */
import { cp, mkdir, rm, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const plugin = resolve(here, "..");
const out = resolve(plugin, "out");
const dist = resolve(plugin, "..", "..", "dist");

try {
  await stat(resolve(dist, "index.html"));
} catch {
  console.error(
    `No build to bundle: ${dist} has no index.html. Run \`npm run build\` at the repository root first.`,
  );
  process.exit(1);
}

// Cleared first: the app's filenames carry content hashes, and a stale build
// would leave its chunks behind.
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: [resolve(plugin, "src", "main.ts")],
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2022",
  outfile: resolve(out, "main.js"),
  // Provided by Obsidian at run time, never bundled.
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
  logLevel: "warning",
});

await cp(resolve(plugin, "manifest.json"), resolve(out, "manifest.json"));
await cp(resolve(plugin, "styles.css"), resolve(out, "styles.css"));
// All of it but the local model's runtime (ONNX's WebAssembly, ~27 MB): the
// model runs in a worker, and a worker cannot start from the plugin's folder
// inside a view whose page is Obsidian's own origin (see `src/page.ts`), so
// the file could never be used there.
await cp(dist, resolve(out, "app"), {
  recursive: true,
  filter: (path) => !/[\\/]ort-wasm[^\\/]*\.wasm$/.test(path),
});
console.log(`Built the plugin into ${out}`);

const at = process.argv.indexOf("--install");
if (at >= 0) {
  const vault = process.argv[at + 1];
  if (!vault) throw new Error("--install needs the vault's folder");
  const target = resolve(vault, ".obsidian", "plugins", "archyne");
  await rm(target, { recursive: true, force: true });
  await cp(out, target, { recursive: true });
  console.log(`Installed into ${target}`);
}
