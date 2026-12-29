/**
 * The hand the canvas draws with, fetched with the first diagram drawn by hand
 * and not with the app: few are, and it is there before their nodes are.
 */
type Hand = typeof import("./render/sketch") & typeof import("./components/Frame");

let hand: Hand | undefined;

/** Where it cannot be fetched, the diagram is drawn without it: better plain than not at all. */
export async function loadHand(): Promise<void> {
  if (hand) return;
  try {
    const [pen, frame] = await Promise.all([
      import("./render/sketch"),
      import("./components/Frame"),
    ]);
    hand = { ...pen, ...frame };
  } catch (err) {
    console.warn(err);
  }
}

export const handLoaded = (): Hand | undefined => hand;
