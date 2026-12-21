/**
 * What every drawing in `render/` writes text and numbers into SVG with —
 * one escape, so there is one thing to get right.
 */

/**
 * Text going into markup.
 *
 * Every label here is untrusted: it arrives from a `?code=` link, from the
 * embed bridge, or from a file somebody opened. The output is a string nobody
 * will parse again before putting it on a page, so this is the only thing
 * standing between a diagram and script in whatever document embeds it.
 * Applied to *all* text and *all* attribute values, without exception, rather
 * than to the ones that look dangerous.
 */
export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Numbers, short enough to read and precise enough to draw. */
export function n(v: number): string {
  return String(Math.round(v * 100) / 100);
}
