/**
 * Generate the names Font Awesome's icons used to have.
 *
 * `fa:fa-home` is what diagrams say, and what Mermaid's own documentation does;
 * the icon has been `house` since version 6, and the Iconify package this app
 * draws from knows only that. Font Awesome keeps the old names in two places —
 * the aliases of version 5 and the shims of version 4 — so both are read, and
 * what the packages have under neither is left out.
 *
 * The metadata is in a package of 20 MB that nothing here needs otherwise, so
 * it is not a dependency: unpack it and say where.
 *
 *   npm pack @fortawesome/fontawesome-free@6 && tar xzf fortawesome-*.tgz
 *   node scripts/build-fa-names.mjs package
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const from = process.argv[2];
if (!from) {
  console.error("Say where @fortawesome/fontawesome-free was unpacked.");
  process.exit(1);
}
const out = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "fa-names.generated.json",
);

const packs = await Promise.all(
  ["solid", "regular", "brands"].map(async (set) => {
    const { icons } = await import(`@iconify-json/fa6-${set}`);
    return icons;
  }),
);
const has = (name) => packs.some((p) => p.icons[name] ?? p.aliases?.[name]);
const read = (file) => readFileSync(join(from, "metadata", file), "utf8");

const names = {};
for (const [name, icon] of Object.entries(JSON.parse(read("icon-families.json")))) {
  for (const old of icon.aliases?.names ?? []) {
    if (!has(old) && has(name)) names[old] = name;
  }
}
for (const [old, shim] of Object.entries(yaml.load(read("shims.yml")))) {
  const name = names[shim.name] ?? shim.name;
  if (name && !names[old] && !has(old) && has(name)) names[old] = name;
}

const sorted = Object.fromEntries(Object.entries(names).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(out, JSON.stringify(sorted) + "\n");
console.log(`${Object.keys(sorted).length} old names`);
