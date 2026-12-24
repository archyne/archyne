/**
 * Build the Obsidian plugin into `out/`: the three files Obsidian's community
 * list installs, and all a vault's `.obsidian/plugins/archyne/` needs.
 *
 *   main.js        the plugin, bundled (Obsidian's own modules left
 *                  external), carrying the editor packed inside it — the
 *                  repository root's `dist/`, the same bundle the web and
 *                  desktop apps and the VS Code extension run — which it
 *                  unpacks into its folder the first time a canvas opens
 *                  (see `src/pack.ts`)
 *   manifest.json  read by Obsidian
 *   styles.css     loaded by Obsidian with the plugin
 *
 * `--install <vault>` copies the result into that vault's plugin folder too.
 * Run `npm run build` at the repository root first: the plugin ships the app,
 * it does not build it.
 */
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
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

/**
 * Every file of the app but the local model's runtime (ONNX's WebAssembly,
 * ~27 MB): the model runs in a worker, and a worker cannot start from the
 * plugin's folder inside a view whose page is Obsidian's own origin (see
 * `src/page.ts`), so the file could never be used there.
 */
async function appFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    if (/^ort-wasm.*\.wasm$/.test(entry.name)) continue;
    const full = resolve(entry.parentPath, entry.name);
    files.push({ path: relative(dir, full).split(sep).join("/"), data: await readFile(full) });
  }
  // A stable order, so the same app always packs to the same bytes and name.
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}

// The archive format lives in `src/pack.ts`, tested there; the build reaches
// it through esbuild rather than writing it out a second time.
const packer = await build({
  entryPoints: [resolve(plugin, "src", "pack.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { pack } = await import(
  `data:text/javascript;base64,${Buffer.from(packer.outputFiles[0].text).toString("base64")}`
);

const files = await appFiles(dist);
const gz = gzipSync(pack(files), { level: 9 });
const PACK = gz.toString("base64");
const PACK_ID = createHash("sha256").update(gz).digest("hex").slice(0, 16);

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
  plugins: [
    {
      name: "archyne-app-pack",
      setup(b) {
        b.onResolve({ filter: /^archyne:app-pack$/ }, (args) => ({
          path: args.path,
          namespace: "archyne",
        }));
        b.onLoad({ filter: /.*/, namespace: "archyne" }, () => ({
          contents:
            `export const PACK = ${JSON.stringify(PACK)};\n` +
            `export const PACK_ID = ${JSON.stringify(PACK_ID)};\n`,
          loader: "js",
        }));
      },
    },
  ],
});

await cp(resolve(plugin, "manifest.json"), resolve(out, "manifest.json"));
await cp(resolve(plugin, "styles.css"), resolve(out, "styles.css"));
const size = (await stat(resolve(out, "main.js"))).size;
console.log(
  `Built the plugin into ${out}: ${files.length} files of the app packed as ${PACK_ID}, ` +
    `main.js ${(size / 1e6).toFixed(1)} MB`,
);

const at = process.argv.indexOf("--install");
if (at >= 0) {
  const vault = process.argv[at + 1];
  if (!vault) throw new Error("--install needs the vault's folder");
  const target = resolve(vault, ".obsidian", "plugins", "archyne");
  await rm(target, { recursive: true, force: true });
  await cp(out, target, { recursive: true });
  console.log(`Installed into ${target}`);
}
