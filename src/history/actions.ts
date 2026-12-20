/** What the History tab does to the document on screen. */
import { codeOwner, useGraphStore } from "../store";
import { useWorkspace } from "../workspace";
import { toast } from "../toast";
import { checkpoint, type Version } from "./versions";

function activeDocId(): string {
  return codeOwner() ?? useWorkspace.getState().activeId;
}

/**
 * Put `version` on the canvas.
 *
 * As an ordinary edit — Ctrl+Z takes it back — and with what was on screen
 * kept as a version first, so a restore is never the end of the road even
 * after the undo stack has moved on.
 */
export async function restoreVersion(version: Version): Promise<void> {
  const store = useGraphStore.getState();
  await checkpoint(activeDocId(), store.code, "beforeRestore").catch(() => null);
  await store.applyCode(version.code, { record: true });
  useGraphStore.getState().requestFit();
  toast("history.restored");
}

/** Keep what is on screen as a version, under `name` when one is given. */
export async function saveVersion(name: string): Promise<void> {
  const trimmed = name.trim();
  await checkpoint(
    activeDocId(),
    useGraphStore.getState().code,
    trimmed ? "named" : "manual",
    trimmed || null,
  );
  toast("history.saved");
}
