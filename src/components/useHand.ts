import { handLoaded } from "../byHand";
import { useDrawing } from "./useDrawing";

export type Hand = NonNullable<ReturnType<typeof handLoaded>>;

/** The pen, while the diagram is drawn by hand. */
export function useHand(): Hand | undefined {
  return useDrawing()?.sketch ? handLoaded() : undefined;
}

/** A link's path as it is, or by hand. */
export function useHandLine(): (d: string, id: string) => string {
  const hand = useHand();
  return (d, id) => hand?.sketchPath(d, id, 1) ?? d;
}
