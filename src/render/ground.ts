/**
 * What a node's words stand on, and the colour they can be read in there.
 *
 * Shared by the canvas (`ShapeNode`) and `renderSvg`, so an export keeps the
 * words the canvas keeps.
 */
import { absoluteBoxes } from "../boxes";
import { readableOn } from "../model/importShared";
import { styleProps } from "../model/nodeStyle";
import type { AnyNode } from "../model/types";
import { isIconNode } from "./iconNode";

/** No paint at all: what stands there stands on the canvas itself. */
export function unpainted(v: string | undefined): boolean {
  return v === "none" || v === "transparent";
}

/**
 * A node's type, as it can be read where it is drawn.
 *
 * A drawing brought in from draw.io or Visio was made on a white page, and
 * its words with no box of their own — a room's name, a caption under an
 * icon — are in a dark colour chosen to read on white. On the dark canvas
 * they were dark on dark, and the drawing looked like boxes with nothing
 * written in them. Words standing on the canvas itself, in a colour too dark
 * to read there, are drawn in the theme's own colour instead. Only on the
 * canvas: the file keeps the colour it was given, and words on a fill of
 * their own are left as they are.
 */
export function onCanvas<T extends { color?: string }>(
  style: T,
  dark: boolean,
  onPage: boolean,
): T {
  if (!dark || !onPage || !style.color) return style;
  const colour = style.color.replace(/^(#[0-9a-f]{6})[0-9a-f]{2}$/i, "$1");
  return readableOn(colour) === "#ffffff" ? { ...style, color: undefined } : style;
}

/**
 * The nodes standing on something filled — a container, or a box drawn
 * beneath them — rather than straight on the canvas. Words there were
 * coloured to read on that fill, and are left as they are.
 *
 * By place, not by parentage: a draw.io room is as often a box laid under
 * its devices as a container holding them, and the names on it were turned
 * pale for the canvas and vanished on the pale box.
 */
const panelled = new WeakMap<AnyNode[], Set<string>>();
export function onFilled(nodes: AnyNode[]): Set<string> {
  const known = panelled.get(nodes);
  if (known) return known;
  const boxes = absoluteBoxes(nodes);
  const filled = nodes.filter((n) => {
    const fill = styleProps((n.data as { styles?: string[] }).styles ?? []).fill;
    if (n.type === "group") return !!fill && !/^(none|transparent)$/.test(fill);
    // A plate has nothing standing on it but its own icon.
    if (n.type === "shape" && isIconNode(n.data)) return false;
    return !!fill && !/^(none|transparent)$/.test(fill) && !(n.data as { img?: string }).img;
  });
  const out = new Set<string>();
  for (const n of nodes) {
    const b = boxes.get(n.id);
    if (!b) continue;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    for (const f of filled) {
      if (f === n) continue;
      const fb = boxes.get(f.id);
      if (fb && cx > fb.x && cx < fb.x + fb.w && cy > fb.y && cy < fb.y + fb.h) {
        out.add(n.id);
        break;
      }
    }
  }
  panelled.set(nodes, out);
  return out;
}
