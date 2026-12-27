/**
 * Whole icons in the drawings Mermaid makes.
 *
 * Mermaid 13 draws an icon with plain shapes and plain colours only: a
 * gradient, a mask or a picture in one is dropped, and what was painted with
 * it goes grey — nearly every Azure icon, and a good part of the logos. So it
 * is given a mark to draw instead of each of those, and the icon is put where
 * the mark came out.
 *
 * As an `<image>`: whatever is in an icon a document brought with it, nothing
 * in an image can run or reach the page, nor can its ids meet another's.
 */
import type { IconifyJSON } from "@iconify/types";

/** What Mermaid's converter (`plugin-icons`, `body.js`) does not take. */
const DROPPED =
  /url\(|\s(?:style|class|mask|filter|clip-path)=|<(?!\/|(?:g|path|rect|circle|ellipse|line|polyline|polygon|text|tspan|title|desc|metadata)\b)/;

interface Held {
  body: string;
  box: [left: number, top: number, width: number, height: number];
}
const held: Held[] = [];
/** A line of a length no diagram has, so that it is known for a mark. */
const FIRST = 70_000_001;
const MARK = /<path d="M0 0h(7\d{7})"[^>]*?\/>/g;

const marked = new WeakMap<IconifyJSON, IconifyJSON>();

/** The pack, with a mark for each icon Mermaid would draw only in part. */
export function withMarks(pack: IconifyJSON): IconifyJSON {
  const known = marked.get(pack);
  if (known) return known;
  const icons = { ...pack.icons };
  for (const [name, icon] of Object.entries(pack.icons)) {
    if (!DROPPED.test(icon.body)) continue;
    const { left, top, width, height } = {
      left: 0,
      top: 0,
      width: 16,
      height: 16,
      ...pack,
      ...icon,
    };
    icons[name] = { ...icon, body: `<path d="M0 0h${FIRST + held.length}"/>` };
    held.push({ body: icon.body, box: [left, top, width, height] });
  }
  const out = { ...pack, icons };
  marked.set(pack, out);
  return out;
}

/** The drawing, with the icons where their marks are. */
export function withIcons(svg: string): string {
  return svg.replace(MARK, (mark, n: string) => {
    const icon = held.at(Number(n) - FIRST);
    if (!icon) return mark;
    const [x, y, width, height] = icon.box;
    const file =
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"` +
      ` viewBox="${icon.box.join(" ")}">${icon.body}</svg>`;
    const href = `data:image/svg+xml,${encodeURIComponent(file)}`;
    return `<image x="${x}" y="${y}" width="${width}" height="${height}" href="${href}"/>`;
  });
}
