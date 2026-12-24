/**
 * Keep the Obsidian plugin's version following the app's.
 *
 * One number, in the repository root's `package.json`; the plugin's
 * `manifest.json` (which Obsidian reads, and whose version names the release
 * the community list downloads) and `package.json` are derived from it. With
 * `--check` nothing changes and a drift exits non-zero, for CI.
 *
 * The prerelease suffix is dropped, as for the VS Code extension (see its
 * `sync-version.mjs`): Obsidian compares plugin versions as plain
 * `major.minor.patch` and offers an update only when that number grows.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = JSON.parse(readFileSync(resolve(here, "..", "..", "..", "package.json"), "utf8"));
const files = [resolve(here, "..", "manifest.json"), resolve(here, "..", "package.json")];
const check = process.argv.includes("--check");

const m = /^(\d+\.\d+\.\d+)/.exec(root.version);
if (!m) throw new Error(`Cannot read a version out of "${root.version}"`);
const base = m[1];

let drifted = false;
for (const file of files) {
  const source = readFileSync(file, "utf8");
  const own = JSON.parse(source).version;
  if (own === base) continue;
  drifted = true;
  if (check) {
    console.error(`${file} says ${own}; the app is ${root.version}, which means ${base}.`);
    continue;
  }
  // By hand rather than a JSON round-trip, which would reformat the file.
  const updated = source.replace(
    /^(\s*"version":\s*")[^"]*(",)$/m,
    (_, before, after) => `${before}${base}${after}`,
  );
  if (updated === source) throw new Error(`No "version" field found in ${file}`);
  writeFileSync(file, updated);
  console.log(`${file}: ${own} → ${base}`);
}

if (check && drifted) {
  console.error("Run `npm run version:sync` in extensions/obsidian and commit the result.");
  process.exit(1);
}
if (!drifted) console.log(`Plugin version is ${base}, following the app at ${root.version}.`);
