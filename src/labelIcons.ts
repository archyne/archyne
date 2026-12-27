/**
 * The Font Awesome icons a label can hold: `fa:fa-user`, `fab:fa-github`.
 *
 * Mermaid writes them as `<i class="fa fa-user">` and leaves the drawing to a
 * stylesheet the page has to bring, so without one — in Mermaid's own live
 * editor's export, on GitHub — there is nothing there. Here they are drawn, from
 * the free sets of version 6, each loaded only when an icon is asked of it.
 *
 * An icon in none of them is not drawn at all, and nothing stands in for it:
 * words are beside it, and a stray box among them would read as a fault.
 */
import { getIconData, iconToHTML, iconToSVG, replaceIDs } from "@iconify/utils";
import type { IconifyIcon, IconifyJSON } from "@iconify/types";

const SETS = {
  solid: () => import("@iconify-json/fa6-solid").then((m) => m.icons),
  regular: () => import("@iconify-json/fa6-regular").then((m) => m.icons),
  brands: () => import("@iconify-json/fa6-brands").then((m) => m.icons),
};
type SetName = keyof typeof SETS;

const loaded = new Map<SetName, Promise<IconifyJSON>>();
function load(set: SetName): Promise<IconifyJSON> {
  if (!loaded.has(set)) loaded.set(set, SETS[set]());
  return loaded.get(set)!;
}

/** The names icons had before version 6: `home`, which is `house` now. */
const oldNames = (): Promise<Record<string, string>> =>
  import("./fa-names.generated.json").then((m) => m.default as Record<string, string>);

/** Where each prefix looks, and where next: the sets were one until version 5. */
const LOOK: Record<string, SetName[]> = {
  fab: ["brands", "solid", "regular"],
  far: ["regular", "solid", "brands"],
};
const LOOK_FIRST_SOLID: SetName[] = ["solid", "regular", "brands"];

/** Whether an icon is one of these, by its name. */
export const isLabelIcon = (name: string): boolean => /^fa[bklrs]?:/.test(name);

/** An icon of a set — of its own, whatever a diagram calls it: `constructor`. */
function pick(set: IconifyJSON, name: string): IconifyIcon | null {
  const has = Object.hasOwn(set.icons, name) || Object.hasOwn(set.aliases ?? {}, name);
  return has ? getIconData(set, name) : null;
}

async function find(ref: string): Promise<IconifyIcon | null> {
  const [prefix, name] = ref.split(":");
  const names = await oldNames();
  const old = Object.hasOwn(names, name) ? names[name] : undefined;
  // Version 4 had its outlines beside the rest, as `envelope-o`.
  const outline = name.endsWith("-o") ? name.slice(0, -2) : undefined;
  if (outline) {
    const icon = pick(await load("regular"), old ?? outline);
    if (icon) return icon;
  }
  for (const set of LOOK[prefix] ?? LOOK_FIRST_SOLID) {
    const icons = await load(set);
    const icon = pick(icons, name) ?? (old ? pick(icons, old) : null);
    if (icon) return icon;
  }
  return null;
}

const found = new Map<string, Promise<IconifyIcon | null>>();
function icon(ref: string): Promise<IconifyIcon | null> {
  let got = found.get(ref);
  if (!got) {
    got = find(ref).catch(() => {
      // Offline, most likely: asked again the next time it is wanted.
      found.delete(ref);
      return null;
    });
    found.set(ref, got);
  }
  return got;
}

/** An icon as an `<svg>`, or nothing when there is none by that name. */
export async function labelIconHtml(ref: string): Promise<string> {
  const data = await icon(ref);
  if (!data) return "";
  const svg = iconToSVG(data, { height: "auto" });
  return iconToHTML(replaceIDs(svg.body), svg.attributes);
}

/**
 * The icons a diagram's text asks for, as packs Mermaid can look them up in —
 * those and no others, so the preview shows what the canvas does without the
 * sets being handed over whole.
 */
export async function labelIconPacks(
  code: string,
): Promise<{ name: string; icons: IconifyJSON }[]> {
  const packs = new Map<string, IconifyJSON>();
  for (const [, prefix, name] of code.matchAll(/(fa[bklrs]?):fa-([\w-]+)/g)) {
    const data = await icon(`${prefix}:${name}`);
    if (!data) continue;
    const pack = packs.get(prefix) ?? { prefix, icons: {} };
    pack.icons[name] = data;
    packs.set(prefix, pack);
  }
  return [...packs].map(([name, icons]) => ({ name, icons }));
}
