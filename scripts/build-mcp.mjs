/**
 * Build the MCP server into dist-mcp/, for `npx archyne mcp`.
 *
 * Everything it uses is in there, Mermaid and the DOM its parser needs
 * included. The package on npm declares no dependencies (see
 * pack-manifest.mjs), so an import left for npm to resolve would work in this
 * checkout and nowhere else. The build fails on one.
 *
 * Run:  npm run build:mcp
 */
import { build } from "esbuild";
import { copyFile, cp, rm } from "node:fs/promises";
import { builtinModules } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outdir = resolve(root, "dist-mcp");

/**
 * jsdom looks up the path of the script it runs a synchronous XMLHttpRequest
 * in, as it loads. Nothing here makes one, and there is no such file beside
 * the bundle to be found.
 */
const noSyncXhr = {
  name: "no-sync-xhr",
  setup(b) {
    b.onLoad({ filter: /XMLHttpRequest-impl\.js$/ }, async ({ path }) => {
      const { readFile } = await import("node:fs/promises");
      const source = await readFile(path, "utf8");
      const contents = source.replace('require.resolve("./xhr-sync-worker.js")', "null");
      if (contents === source) throw new Error("jsdom no longer looks up its XHR worker here");
      return { contents, loader: "js" };
    });
  },
};

/**
 * What no tool here reaches, and what stands in for it.
 *
 * The editor's store comes with Generate, and that with the engine that runs a
 * model on the computer: an agent has its own. jsdom comes with an HTTP client
 * to fetch a page's scripts and pictures, which stops the server from starting
 * on the oldest Node the package says it runs on. Without it the server has
 * nothing to fetch with.
 */
const LEFT_OUT = {
  "@huggingface/transformers": "export {};",
  undici: `module.exports = {
    getGlobalDispatcher: () => null,
    interceptors: { decompress: () => (dispatch) => dispatch },
    Dispatcher: class {},
    DecoratorHandler: class {},
  };`,
};
const leaveOut = {
  name: "leave-out",
  setup(b) {
    const names = new RegExp(`^(${Object.keys(LEFT_OUT).join("|")})$`);
    b.onResolve({ filter: names }, ({ path }) => ({ path, namespace: "left-out" }));
    b.onLoad({ filter: /.*/, namespace: "left-out" }, ({ path }) => ({
      contents: LEFT_OUT[path],
    }));
  },
};

await rm(outdir, { recursive: true, force: true });
const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: ["mcp/server.ts"],
  outdir,
  outExtension: { ".js": ".mjs" },
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "node",
  target: "node22",
  minify: true,
  // Of the packages that are CommonJS, which `require` Node's own modules.
  banner: {
    js: 'import{createRequire as __archyneRequire}from"node:module";const require=__archyneRequire(import.meta.url);',
  },
  plugins: [noSyncXhr, leaveOut],
  metafile: true,
  logLevel: "warning",
});

// What is read as a file: the rasteriser, and the letters it writes with.
await copyFile(
  resolve(root, "node_modules/@resvg/resvg-wasm/index_bg.wasm"),
  resolve(outdir, "resvg.wasm"),
);
await cp(resolve(root, "mcp/fonts"), resolve(outdir, "fonts"), { recursive: true });

const outputs = Object.values(metafile.outputs);
// jsdom draws a <canvas> if this happens to be installed, and does without.
const OPTIONAL = ["@napi-rs/canvas"];
const ours = (path) =>
  path.startsWith("node:") || builtinModules.includes(path) || OPTIONAL.includes(path);
const left = new Set(
  outputs.flatMap((o) =>
    o.imports.filter((i) => i.external && !ours(i.path)).map((i) => i.path),
  ),
);
if (left.size > 0) {
  console.error(
    `The MCP server would look for ${[...left].join(", ")}, which npm will not install.`,
  );
  process.exit(1);
}
const bytes = outputs.reduce((sum, o) => sum + o.bytes, 0);
console.log(`built the MCP server: ${(bytes / 1024 / 1024).toFixed(1)} MB in dist-mcp/`);
