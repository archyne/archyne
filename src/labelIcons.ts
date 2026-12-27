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
import { nearest } from "./model/nearest";

const SETS = {
  solid: () => import("@iconify-json/fa6-solid").then((m) => m.icons),
  regular: () => import("@iconify-json/fa6-regular").then((m) => m.icons),
  brands: () => import("@iconify-json/fa6-brands").then((m) => m.icons),
};
type SetName = keyof typeof SETS;

const loaded = new Map<SetName, Promise<IconifyJSON>>();
function load(set: SetName): Promise<IconifyJSON> {
  let got = loaded.get(set);
  if (!got) {
    got = SETS[set]();
    loaded.set(set, got);
    // One that failed is not kept, or it would have failed for good.
    got.catch(() => loaded.delete(set));
  }
  return got;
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
/** The names looked for in every set and in none of them. */
const absent = new Set<string>();
function icon(ref: string): Promise<IconifyIcon | null> {
  let got = found.get(ref);
  if (!got) {
    got = find(ref).then(
      (data) => {
        if (!data) absent.add(ref);
        return data;
      },
      () => {
        // Offline, most likely: asked again the next time it is wanted.
        found.delete(ref);
        return null;
      },
    );
    found.set(ref, got);
  }
  return got;
}

function html(data: IconifyIcon): string {
  const svg = iconToSVG(data, { height: "auto" });
  return iconToHTML(replaceIDs(svg.body), svg.attributes);
}

/** An icon as an `<svg>`, or nothing when there is none by that name. */
export async function labelIconHtml(ref: string): Promise<string> {
  const data = await icon(ref);
  return data ? html(data) : "";
}

/**
 * Whether an icon already asked for is one there is not — rather than one that
 * could not be fetched, which is no mistake in the diagram.
 */
export const isNoIcon = (ref: string): boolean => absent.has(ref);

/** What to write before an icon's name for each set. */
const PREFIX: Record<SetName, string> = { solid: "fa", regular: "far", brands: "fab" };
const NAMES = Object.keys(PREFIX) as SetName[];

/** The icons whose names are nearest to one there is not: `fa:user` for `fa:usr`. */
export async function iconsLike(ref: string): Promise<string[]> {
  const name = ref.slice(ref.indexOf(":") + 1);
  const refs = new Map<string, string>();
  for (const set of NAMES) {
    for (const own of Object.keys((await load(set)).icons)) {
      if (!refs.has(own)) refs.set(own, `${PREFIX[set]}:${own}`);
    }
  }
  return nearest(name, refs.keys()).map((own) => refs.get(own)!);
}

/** An icon to choose from: how a label names it, and its drawing. */
export interface LabelIconChoice {
  ref: string;
  html: string;
}

/** The ones a diagram is likeliest to want, before anything is searched for. */
const COMMON =
  "user users user-tie house gear lock key shield-halved server database hard-drive cloud " +
  "network-wired wifi globe laptop mobile-screen desktop code terminal bug robot microchip " +
  "envelope phone comment bell calendar clock check xmark circle-check circle-xmark " +
  "triangle-exclamation circle-info circle-question magnifying-glass file file-lines folder " +
  "box cart-shopping credit-card money-bill truck building industry chart-line chart-pie " +
  "flag star heart bolt fire rocket play stop arrow-right arrows-rotate download upload link " +
  "trash pen plus";

/**
 * The icons whose names hold every word of `query`, those that begin with it
 * first; with nothing asked, the common ones. An old name finds its icon too.
 */
export async function searchLabelIcons(query: string, limit = 150): Promise<LabelIconChoice[]> {
  const words = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out: LabelIconChoice[] = [];
  const add = (set: SetName, icons: IconifyJSON, name: string) => {
    const data = pick(icons, name);
    if (data) out.push({ ref: `${PREFIX[set]}:${name}`, html: html(data) });
  };
  if (words.length === 0) {
    const solid = await load("solid");
    for (const name of COMMON.split(" ")) add("solid", solid, name);
    return out;
  }
  const holds = (name: string) => words.every((w) => name.includes(w));
  const was = new Set(
    Object.entries(await oldNames())
      .filter(([old]) => holds(old))
      .map(([, now]) => now),
  );
  const asked = words.join("-");
  const matches: [number, SetName, IconifyJSON, string][] = [];
  for (const [i, set] of NAMES.entries()) {
    const icons = await load(set);
    for (const name of Object.keys(icons.icons)) {
      if (!holds(name) && !was.has(name)) continue;
      const near = name === asked ? 0 : name.startsWith(asked) ? 1 : holds(name) ? 2 : 3;
      matches.push([near * NAMES.length + i, set, icons, name]);
    }
  }
  matches.sort((a, b) => a[0] - b[0] || a[3].localeCompare(b[3]));
  for (const [, set, icons, name] of matches.slice(0, limit)) add(set, icons, name);
  return out;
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
  const asked = [
    ...code.matchAll(/(fa[bklrs]?):fa-([\w-]+)/g),
    // And of a node that is one: `a@{ icon: "fa:user" }`.
    ...code.matchAll(/\bicon:\s*["']?(fa[bklrs]?):([\w-]+)/g),
  ];
  for (const [, prefix, name] of asked) {
    const data = await icon(`${prefix}:${name}`);
    if (!data) continue;
    const pack = packs.get(prefix) ?? { prefix, icons: {} };
    pack.icons[name] = data;
    packs.set(prefix, pack);
  }
  return [...packs].map(([name, icons]) => ({ name, icons }));
}
