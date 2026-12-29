/**
 * The hand the canvas draws with, fetched with the first diagram drawn by hand
 * and not with the app: few are, and it is there before their nodes are.
 */
type Hand = typeof import("./render/sketch");

let hand: Hand | undefined;

export async function loadHand(): Promise<void> {
  hand ??= await import("./render/sketch");
}

export const handLoaded = (): Hand | undefined => hand;
