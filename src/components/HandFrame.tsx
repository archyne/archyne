import type { FrameProps } from "./Frame";
import { useHand } from "./useHand";

/**
 * The border of the box it stands in, gone over by hand. Nothing where the
 * diagram is not drawn so; `drawing.css` takes the box's own border off.
 */
export function HandFrame(props: FrameProps) {
  const hand = useHand();
  return hand ? <hand.Frame {...props} hand={hand} /> : null;
}
