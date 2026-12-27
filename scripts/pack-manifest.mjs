/**
 * The package.json that npm publishes, which is not quite the repository's.
 *
 * `dependencies` in the repository means "in what is shipped": sbom.mjs and
 * audit-gate.mjs read it to disclose licences and to hold a release back on an
 * advisory. npm reads the same field as "install these", and what is shipped
 * has them inside it already, so `npx archyne` was fetching 800 MB that it
 * never opened. The two meanings part here: `prepack` takes the field out of
 * the manifest that goes in the tarball, `postpack` puts the file back. What
 * the package carries is said by the sbom.json beside it.
 *
 * Run by npm:  node scripts/pack-manifest.mjs --strip | --restore
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = join(root, "package.json");
const kept = join(root, "package.json.before-pack");

if (process.argv.includes("--restore")) {
  if (existsSync(kept)) renameSync(kept, manifest);
} else if (process.argv.includes("--strip")) {
  // A pack that failed half way left the real one here; what is in its place
  // has been stripped already.
  if (existsSync(kept)) renameSync(kept, manifest);
  const text = readFileSync(manifest, "utf8");
  const { dependencies, devDependencies, overrides, ...rest } = JSON.parse(text);
  void devDependencies;
  void overrides;
  writeFileSync(kept, text);
  writeFileSync(manifest, JSON.stringify(rest, null, 2) + "\n");
  console.error(`Left ${Object.keys(dependencies).length} bundled dependencies undeclared.`);
} else {
  console.error("Say --strip or --restore.");
  process.exit(1);
}
