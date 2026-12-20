/**
 * Restore points taken without being asked.
 *
 * Two kinds. A **baseline** when a document comes on screen — opened, switched
 * to, the app reloaded — so "how it was before I started today" is always
 * there. And an **autosave point** while you work: once the editing pauses,
 * if the last point for this document is more than a few minutes old. Both are
 * skipped when nothing changed since the newest version (`checkpoint`
 * de-duplicates), so leaving a diagram open costs nothing.
 *
 * The moments that replace the drawing wholesale — a save, an agent rewriting
 * the file, Reload from disk, Generate, Restore — take their own points where
 * they happen, through `checkpoint` directly.
 */
import { codeOwner, useGraphStore } from "../store";
import { checkpoint } from "./versions";

/** Quiet time after the last edit before a point is considered. */
export const IDLE_MS = 15_000;
/** Least time between two autosave points of one document. */
export const EVERY_MS = 5 * 60_000;

export function startHistory({
  now = Date.now,
  idleMs = IDLE_MS,
  everyMs = EVERY_MS,
}: { now?: () => number; idleMs?: number; everyMs?: number } = {}): () => void {
  let shown: string | null = null;
  const last = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const autosave = (force: boolean) => {
    const doc = codeOwner();
    if (!doc) return;
    const at = now();
    if (!force && at - (last.get(doc) ?? 0) < everyMs) return;
    last.set(doc, at);
    void checkpoint(doc, useGraphStore.getState().code, "auto").catch(() => undefined);
  };

  const unsubscribe = useGraphStore.subscribe((state, previous) => {
    const doc = codeOwner();
    if (!doc) return;
    // A different document on screen counts even when its text happens to
    // equal the last one's — the first boot shows the sample, which is
    // already what the store held before anything was loaded.
    if (doc !== shown) {
      // A document has just come on screen: its baseline, and the clock for
      // autosave points starts now.
      shown = doc;
      last.set(doc, now());
      void checkpoint(doc, state.code, "opened").catch(() => undefined);
      return;
    }
    if (state.code === previous.code) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => autosave(false), idleMs);
  });

  // Leaving the tab or closing the window: whatever was done since the last
  // point is kept, however recent that point is.
  const onHide = () => {
    if (document.visibilityState === "hidden") autosave(true);
  };
  document.addEventListener("visibilitychange", onHide);

  return () => {
    unsubscribe();
    if (timer) clearTimeout(timer);
    document.removeEventListener("visibilitychange", onHide);
  };
}
