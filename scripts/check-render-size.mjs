/**
 * How heavy is the renderer, on its own?
 *
 * The pitch for `archyne-render` is "easy to import", and weight is most of
 * what that means in practice — a consumer choosing between Mermaid's renderer
 * and this one is choosing what to put in their bundle. Until there is a
 * number, every packaging decision is a guess.
 *
 * So this bundles `src/render/renderSvg.ts` as a library would, with nothing
 * else in the graph, and reports what comes out. It also prints what the graph
 * actually pulled in, because the interesting failure is not "it grew 4 KB" but
 * "it now contains React".
 *
 *   node scripts/check-render-size.mjs
 *   node scripts/check-render-size.mjs --check   # fail over the budget
 */
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = resolve(root, "src/render/renderSvg.ts");

/**
 * What the renderer must not drag in.
 *
 * Not a size limit — a shape limit. Any of these appearing in the graph means
 * the emitter has picked up a dependency on the application, and the failure
 * that produced is the one `tests/e2e-render.mts` caught the hard way: a module
 * that touches `window` while it is evaluating, so importing the renderer in
 * Node throws before a line of it runs.
 */
const FORBIDDEN = ["react", "react-dom", "@xyflow/react", "zustand", "mermaid", "codemirror"];

/**
 * A budget with room to grow, so it flags a jump rather than every commit.
 *
 * Raised from 24 to 28 KB in November 2026, when the router learned to draw a
 * line whose pinned end it cannot reach, to keep lines placed by hand in
 * their lanes, and to bring a trunk in as one line: 23.3 KB went to 25.8. The
 * exported SVG has to route as the canvas does, so the renderer carries all of
 * it. Raise it again only for a jump that is meant.
 *
 * Raised from 28 to 30 KB in December 2026, when the renderer learned to draw
 * mindmaps — outlines, links, branch colours — so the exported picture and
 * the embedded viewer draw one as the canvas does: 27.x KB went to 28.2.
 *
 * Raised from 30 to 31 KB in December 2026, when sankey diagrams came onto
 * the canvas — every family is to — and the renderer learned to draw them:
 * 29.9 KB went to 30.8.
 *
 * Split in two the same month, when git graphs followed and raising a total
 * by hand at every family had become a ritual: the total is the core —
 * routing, labels, the first families' shapes, what every drawing shares —
 * plus each family's own modules. The core has this budget; each family has
 * `FAMILY_BUDGET_GZIP`. The core was 26.8 KB when it was split off.
 */
const CORE_BUDGET_GZIP = 28 * 1024;

/**
 * What one family may add. Its drawing lives in modules of its own — the
 * geometry the canvas shares, and the SVG it writes — measured here alone,
 * with everything they share with the rest left out. Mindmaps and boards
 * still write their SVG inside `renderSvg.ts`, so only their
 * geometry is counted; a family added from now on is counted whole.
 */
const FAMILY_BUDGET_GZIP = 2.5 * 1024;
const FAMILIES = {
  journey: ["src/render/journey.ts", "src/render/journeySvg.ts"],
  radar: ["src/render/radar.ts", "src/render/radarSvg.ts"],
  xychart: ["src/render/xychart.ts", "src/render/xychartSvg.ts"],
  pie: ["src/render/pie.ts", "src/render/pieSvg.ts"],
  railroad: ["src/render/railroad.ts", "src/render/railroadSvg.ts"],
  cynefin: ["src/render/cynefin.ts", "src/render/cynefinSvg.ts"],
  venn: ["src/render/venn.ts", "src/render/vennSvg.ts"],
  treeview: ["src/render/treeview.ts", "src/render/treeviewSvg.ts"],
  treemap: ["src/render/treemap.ts", "src/render/treemapSvg.ts"],
  packet: ["src/render/packet.ts", "src/render/packetSvg.ts"],
  quadrant: ["src/render/quadrant.ts", "src/render/quadrantSvg.ts"],
  wardley: ["src/render/wardley.ts", "src/render/wardleySvg.ts"],
  gantt: ["src/render/gantt.ts", "src/render/ganttSvg.ts"],
  mindmap: ["src/render/mindmap.ts"],
  timeline: ["src/render/timeline.ts", "src/render/timelineSvg.ts"],
  kanban: ["src/render/kanban.ts"],
  sankey: ["src/render/sankey.ts", "src/render/sankeySvg.ts"],
  gitgraph: ["src/render/gitgraph.ts", "src/render/gitSvg.ts"],
  usecase: ["src/render/usecase.ts", "src/render/ucSvg.ts"],
  ishikawa: ["src/render/ishikawa.ts", "src/render/ikSvg.ts"],
  eventmodeling: ["src/render/eventmodeling.ts", "src/render/emSvg.ts"],
  // Not a family but a look any of them can have, and a part of its own too.
  "by hand": ["src/render/sketch.ts"],
};

const result = await build({
  entryPoints: [ENTRY],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  minify: true,
  write: false,
  metafile: true,
  // The one dependency the emitter genuinely has that a consumer would supply.
  external: [],
});

const [out] = result.outputFiles;
const raw = out.contents.byteLength;
const gzip = gzipSync(out.contents).byteLength;

const inputs = Object.keys(
  result.metafile.outputs[Object.keys(result.metafile.outputs)[0]].inputs,
);
const packages = new Set();
for (const input of inputs) {
  const m = /node_modules[/\\](@[^/\\]+[/\\][^/\\]+|[^/\\]+)/.exec(input);
  if (m) packages.add(m[1].replace(/\\/g, "/"));
}

console.log(
  `renderSvg bundled: ${(raw / 1024).toFixed(1)} KB raw, ${(gzip / 1024).toFixed(1)} KB gzipped`,
);
console.log(`  ${inputs.length} modules`);
console.log(
  `  packages: ${packages.size ? [...packages].sort().join(", ") : "none — all first-party"}`,
);

const heaviest = inputs
  .map((i) => ({
    file: relative(root, resolve(root, i)),
    bytes: result.metafile.inputs[i]?.bytes ?? 0,
  }))
  .sort((a, b) => b.bytes - a.bytes)
  .slice(0, 5);
console.log("  heaviest:");
for (const h of heaviest) console.log(`    ${(h.bytes / 1024).toFixed(1)} KB  ${h.file}`);

let failed = false;
for (const name of FORBIDDEN) {
  if (packages.has(name)) {
    console.error(`\n✗ the renderer pulled in "${name}", which makes it an application again`);
    failed = true;
  }
}
// Each family on its own: its modules bundled with every import that is not
// one of them left external, so what is measured is what the family brings.
console.log("  by family (its own modules):");
let families = 0;
for (const [family, files] of Object.entries(FAMILIES)) {
  const own = new Set(files.map((f) => resolve(root, f)));
  const isOwn = (dir, path) =>
    path.startsWith(".") &&
    [resolve(dir, path), resolve(dir, `${path}.ts`)].some((p) => own.has(p));
  const alone = await build({
    stdin: {
      contents: files.map((f) => `export * from "./${f}";`).join("\n"),
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    minify: true,
    write: false,
    plugins: [
      {
        name: "family-only",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) => {
            if (args.importer === "<stdin>" || isOwn(args.resolveDir, args.path)) return;
            return { path: args.path, external: true };
          });
        },
      },
    ],
  });
  const size = gzipSync(alone.outputFiles[0].contents).byteLength;
  families += size;
  const over = size > FAMILY_BUDGET_GZIP;
  console.log(`    ${(size / 1024).toFixed(1)} KB  ${family}${over ? "  ✗" : ""}`);
  if (over) {
    console.error(
      `\n✗ ${family} adds ${(size / 1024).toFixed(1)} KB gzipped, over the ${(FAMILY_BUDGET_GZIP / 1024).toFixed(1)} KB a family may`,
    );
    failed = true;
  }
}

// The rest is the core. Compressed apart, the families weigh a little more
// than inside the whole, so this errs toward a lighter core, never a heavier.
const core = gzip - families;
console.log(`    ${(core / 1024).toFixed(1)} KB  the core (the rest)`);
if (core > CORE_BUDGET_GZIP) {
  console.error(
    `\n✗ the core is ${(core / 1024).toFixed(1)} KB gzipped, over its ${(CORE_BUDGET_GZIP / 1024).toFixed(0)} KB budget`,
  );
  failed = true;
}

// A sanity check on the entry itself, so a rename cannot make this pass vacuously.
const entrySource = await readFile(ENTRY, "utf8");
if (!entrySource.includes("export function renderSvg")) {
  console.error("\n✗ the entry no longer exports renderSvg — this measured the wrong thing");
  failed = true;
}

if (failed && process.argv.includes("--check")) process.exit(1);
if (!failed) console.log("\nwithin budget, and first-party only");
