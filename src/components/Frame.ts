import { createElement } from "react";
import { useInternalNode } from "@xyflow/react";
import type { Hand } from "./useHand";

export interface FrameProps {
  id: string;
  w?: number;
  h?: number;
  /** How thick the border of the box is, which this lies over. */
  border?: number;
  colour?: string;
  /** Another line than all round it. */
  line?: (w: number, h: number) => string;
}

/** What `HandFrame` draws, fetched with the pen it is drawn with. */
export function Frame({
  id,
  w,
  h,
  border = 0,
  colour,
  line,
  hand,
}: FrameProps & { hand: Hand }) {
  const size = useInternalNode(id)?.measured;
  const width = w ?? size?.width;
  const height = h ?? size?.height;
  if (!width || !height) return null;
  const d = line?.(width, height) ?? `M1 1H${width - 1}V${height - 1}H1Z`;
  const style = {
    ...(border ? { inset: -border } : {}),
    ...(colour ? { "--custom-stroke": colour } : {}),
  };
  // Without JSX: `byHand.ts` is read by the scripts too, which have none.
  return createElement(
    "svg",
    { className: "hand-frame", width, height, style },
    createElement("path", { d: hand.sketchPath(d, id) }),
  );
}
