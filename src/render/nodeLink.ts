import type { NodeLink } from "../model/types";
import { decodeEntities } from "../model/entities";
import { esc } from "./svgText";

/**
 * The scheme an address starts with, as a browser reads it: it skips the
 * spaces and line breaks hidden in `java script:`, so they are skipped here.
 */
const schemeOf = (href: string): string | undefined =>
  /^([a-z][a-z0-9+.-]*):/i.exec(href.replace(/[^!-~]/g, ""))?.[1].toLowerCase();

/**
 * Whether an address may be put in a drawing. A file from somebody else is
 * drawn too, and a link that runs a script is a script in the page it is in;
 * these three are the ones Mermaid refuses.
 */
export const isSafeHref = (href: string): boolean =>
  !/^(javascript|data|vbscript)$/.test(schemeOf(href) ?? "");

/**
 * The address as the app itself may open it: a page or a mail. A path
 * (`docs/x.md`) is relative to where the drawing is published, which is not
 * here.
 */
export const openableHref = (href: string): string | undefined =>
  /^(https?|mailto)$/.test(schemeOf(href) ?? "") ? href.trim() : undefined;

/** A node's drawing inside the link it opens. */
export function linked(markup: string, link: NodeLink | undefined): string {
  if (!link || !isSafeHref(link.href)) return markup;
  const { href, tip, target } = link;
  const where = target
    ? ` target="${target}"${target === "_blank" ? ` rel="noopener"` : ""}`
    : "";
  const title = tip ? `<title>${esc(decodeEntities(tip))}</title>` : "";
  return `<a href="${esc(href)}"${where}>${title}${markup}</a>`;
}
