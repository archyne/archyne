import { n } from "./svgText";

/**
 * An icon, placed at a size, from markup the caller resolved.
 *
 * A nested `<svg>` is the right primitive: it carries its own `viewBox`, so
 * giving it `x`, `y`, `width` and `height` scales the drawing into that box
 * without anybody parsing the paths. Any `width`/`height` the pack shipped is
 * dropped first — Iconify writes `1em`, which would otherwise win.
 */
export function iconMarkup(markup: string, x: number, y: number, size: number): string {
  const opening = markup.match(/^\s*<svg\b[^>]*>/i);
  if (!opening) return "";
  const attrs = opening[0]
    .replace(/^\s*<svg/i, "")
    .replace(/>$/, "")
    .replace(/\s(width|height|x|y)\s*=\s*"[^"]*"/gi, "");
  const rest = markup.slice(opening[0].length);
  return `<svg${attrs} x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}">${rest}`;
}
