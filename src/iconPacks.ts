/**
 * The vendor collections the application ships, each loaded on first use.
 *
 * Alone in a module because of what it brings behind it, some twenty megabytes
 * in pieces. The published renderer has none of these: whoever uses it
 * registers the ones they want, with `registerIconPacks`.
 */
import { registerIconPacks, type IconPack } from "./iconRegistry";
// Iconify has 231 collections and none of them is Azure's, so a cloud diagram
// had no icon for a VNet unless the user went and fetched it.
import { azure } from "./render/azure";

const PACKS: IconPack[] = [
  azure,
  { name: "logos", loader: () => import("@iconify-json/logos").then((m) => m.icons) },
  { name: "devicon", loader: () => import("@iconify-json/devicon").then((m) => m.icons) },
  { name: "carbon", loader: () => import("@iconify-json/carbon").then((m) => m.icons) },
  { name: "tabler", loader: () => import("@iconify-json/tabler").then((m) => m.icons) },
  {
    name: "simple-icons",
    loader: () => import("@iconify-json/simple-icons").then((m) => m.icons),
  },
];

registerIconPacks(PACKS);

/** Their names, in the order a search goes through them. */
export const ICON_PACKS: string[] = PACKS.map((pack) => pack.name);
