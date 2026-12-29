import { useViewport, ViewportPortal } from "@xyflow/react";
import { absoluteBoxes } from "../boxes";
import { useT } from "../i18n";
import { addNext, seedAfter, type Side } from "../nextNode";
import { useGraphStore } from "../store";
import { isGroup } from "../model/types";
import "./nextNode.css";

const SIDES: Array<[Side, string]> = [
  ["T", "↑"],
  ["R", "→"],
  ["B", "↓"],
  ["L", "←"],
];

/** From the edge of the node to the middle of the plus, in px of the screen. */
const OUT = 24;
/** How wide it is there: `nextNode.css`. */
const SIZE = 24;
/** Smaller than this, a node is too small for four buttons round it. */
const LEAST_ZOOM = 0.45;

/**
 * A plus on each side of the node picked: the node that follows it, joined to
 * it, with its name ready to be typed. Alt+Shift and an arrow, in App.tsx, is the same.
 */
export function NextNode() {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const { zoom } = useViewport();
  const picked = nodes.filter((n) => n.selected);
  const node = picked.length === 1 && seedAfter(picked[0]) ? picked[0] : null;

  if (!node || isGroup(node) || node.dragging || zoom < LEAST_ZOOM) return null;
  const boxes = absoluteBoxes(nodes);
  const b = boxes.get(node.id)!;
  const out = OUT / zoom;
  const at: Record<Side, [number, number]> = {
    L: [b.x - out, b.y + b.h / 2],
    R: [b.x + b.w + out, b.y + b.h / 2],
    T: [b.x + b.w / 2, b.y - out],
    B: [b.x + b.w / 2, b.y + b.h + out],
  };
  // Not over another node, which it would keep from the pointer.
  const half = SIZE / 2 / zoom;
  const others = nodes
    .filter((n) => n.id !== node.id && !isGroup(n))
    .map((n) => boxes.get(n.id)!);
  const free = SIDES.filter(([side]) => {
    const [x, y] = at[side];
    return !others.some(
      (o) => x + half > o.x && x - half < o.x + o.w && y + half > o.y && y - half < o.y + o.h,
    );
  });
  return (
    <ViewportPortal>
      {free.map(([side, arrow]) => (
        <button
          key={side}
          type="button"
          className="next-node nodrag nopan"
          title={`${t("canvas.addNext")} (Alt+Shift+${arrow})`}
          aria-label={`${t("canvas.addNext")} ${arrow}`}
          style={{
            transform: `translate(${at[side][0]}px, ${at[side][1]}px) scale(${1 / zoom}) translate(-50%, -50%)`,
          }}
          onClick={(e) => {
            e.stopPropagation();
            addNext(node.id, side);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M6 2v8M2 6h8" />
          </svg>
        </button>
      ))}
    </ViewportPortal>
  );
}
