/**
 * The icon packs there are to draw from, by the prefix a diagram uses.
 *
 * Whoever draws says which: the application registers all of its own, in
 * `iconPacks.ts`, and the published renderer has none until it is given some.
 * Here with no dependency at all, so that registering one brings nothing in.
 */
import type { IconifyJSON } from "@iconify/types";

/**
 * A set of icons in Iconify's format, or how to get it. The shape is Mermaid's
 * own, so what is written for its `registerIconPacks` works here as it is.
 */
export type IconPack = { name: string } & (
  { icons: IconifyJSON } | { loader: () => Promise<IconifyJSON> }
);

const loaders = new Map<string, () => Promise<IconifyJSON>>();
const loaded = new Map<string, Promise<IconifyJSON>>();

/**
 * Make packs available, each fetched when a diagram first names an icon of it.
 * One by a name already taken replaces it.
 */
export function registerIconPacks(packs: IconPack[]): void {
  for (const pack of packs) {
    loaded.delete(pack.name);
    loaders.set(pack.name, "icons" in pack ? async () => pack.icons : pack.loader);
  }
}

export const hasIconPack = (name: string): boolean => loaders.has(name);

/** A pack, or null if there is none by this name. Rejects if it cannot be got. */
export function loadIconPack(name: string): Promise<IconifyJSON> | null {
  const loader = loaders.get(name);
  if (!loader) return null;
  let got = loaded.get(name);
  if (!got) {
    got = loader();
    loaded.set(name, got);
    // One that failed is asked for again the next time it is wanted.
    got.catch(() => loaded.delete(name));
  }
  return got;
}
