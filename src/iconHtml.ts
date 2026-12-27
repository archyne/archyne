/**
 * An icon's markup, by its name.
 *
 * The collections it looks in are those of `iconRegistry.ts`: what draws a
 * diagram needs this, and must not carry the collections for it.
 */
import { getIconData, iconToSVG, iconToHTML, replaceIDs } from "@iconify/utils";
import { CUSTOM, iconName } from "./model/iconLibrary";
import { carriedIcons } from "./iconRefs";
import { loadIconPack } from "./iconRegistry";
import { BUILTIN } from "./builtinIcons";

/**
 * Render an icon name: a built-in ("database"), one from a bundled
 * collection ("logos:aws-s3"), or one the diagram brought with it
 * ("custom:azure-vnet").
 */
export async function getIconHtml(name: string): Promise<string> {
  const sep = name.indexOf(":");
  if (sep < 0) return BUILTIN[name] ?? BUILTIN.server;
  if (name.startsWith(`${CUSTOM}:`)) {
    // Already sanitised on the way into the library; nothing unchecked
    // reaches the page.
    return carriedIcons()[name.slice(CUSTOM.length + 1)] ?? BUILTIN.server;
  }
  const pack = loadIconPack(name.slice(0, sep));
  if (!pack) return BUILTIN.server;
  try {
    const json = await pack;
    const wanted = name.slice(sep + 1);
    // Microsoft renumbers its files between releases, and Mermaid Chart's
    // diagrams name icons by that number (`azure:10001-icon-service-key-vaults`).
    // Falling back to the readable half of the name means such a diagram
    // opens correctly here whichever release either side is carrying.
    const data = getIconData(json, wanted) ?? getIconData(json, iconName(wanted));
    if (!data) return BUILTIN.server;
    const svg = iconToSVG(data, { height: "auto" });
    return iconToHTML(replaceIDs(svg.body), svg.attributes);
  } catch {
    return BUILTIN.server;
  }
}
