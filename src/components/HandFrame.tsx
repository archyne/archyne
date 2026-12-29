import { useInternalNode } from "@xyflow/react";
import { handLoaded } from "../byHand";
import { useDrawing } from "./useDrawing";

/**
 * The border of the box it stands in, gone over by hand. Nothing where the
 * diagram is not drawn so; `drawing.css` takes the box's own border off.
 */
export function HandFrame({ id, w, h }: { id: string; w?: number; h?: number }) {
  const size = useInternalNode(id)?.measured;
  const width = w ?? size?.width;
  const height = h ?? size?.height;
  const hand = handLoaded();
  if (!useDrawing()?.sketch || !hand || !width || !height) return null;
  return (
    <svg className="hand-frame" width={width} height={height}>
      <path d={hand.sketchPath(`M1 1H${width - 1}V${height - 1}H1Z`, id)} />
    </svg>
  );
}
