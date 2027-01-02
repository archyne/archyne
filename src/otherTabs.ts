/**
 * What another tab of the browser does, brought on screen in this one.
 *
 * Every tab has the same documents, out of the same storage, and its own copy
 * of them in memory. `workspace.ts` sees to it that none of them writes over
 * another; this keeps them from drifting apart in the first place: the list
 * follows, and so does the document on screen, as long as all this tab has of it
 * is stored. What is not stored yet is left alone: writing it makes it a document
 * of its own (`moveApart`).
 *
 * It looks at what is stored rather than at what the event says, since a tab
 * that was asleep gets no events: it catches up when it is looked at again.
 */
import { createDoc, switchTo } from "./documents";
import { forgetWatched } from "./diskWatch";
import { useFileStore } from "./files";
import { codeOwner, SAMPLE, useGraphStore } from "./store";
import { onHeard, refreshCode } from "./sources";
import { toast } from "./toast";
import {
  DOC_PREFIX,
  INDEX_KEY,
  isKnownCode,
  moveApart,
  readDocCode,
  readOthers,
  replacedByLink,
  storedCode,
  takeFound,
  useWorkspace,
} from "./workspace";

/** The text last taken from another tab. */
let taken: string | null = null;

/** Take in what other tabs stored. False while a document is being opened: not yet. */
export async function catchUp(): Promise<boolean> {
  const opened = codeOwner();
  if (!opened) return false;
  await refreshCode(opened);
  const { activeId, docs } = useWorkspace.getState();
  if (activeId !== opened || codeOwner() !== opened) return false;
  const here = useGraphStore.getState().code;
  const stored = storedCode(activeId);
  const allStored = isKnownCode(activeId, here);
  const was = docs.find((d) => d.id === activeId);

  // A link opened in another tab took this one's place in the storage. Here it
  // stays on screen, as a document of its own. The sample is nobody's to keep.
  const replaced = replacedByLink(activeId, stored) && stored !== here;
  if (replaced && allStored && here !== SAMPLE) {
    moveApart(activeId, here, was?.name ?? "Untitled");
    return true;
  }

  // Deleted in the other tab, just as it is here: it goes here too.
  readOthers(stored === null && allStored ? "" : activeId);
  const left = useWorkspace.getState().docs;
  const doc = left.find((d) => d.id === activeId);
  if (!doc) {
    forgetWatched(activeId);
    useWorkspace.setState({ activeId: "" }); // nothing to capture on the way out
    const next = [...left].sort((a, b) => b.updatedAt - a.updatedAt)[0];
    await (next ? switchTo(next.id) : createDoc());
    return true;
  }

  // The file binding of what is on screen is the file store's; only what the
  // other tab changed of it, since this tab may have saved in the meantime.
  if (was && was.savedCode !== doc.savedCode) {
    useFileStore.setState({ savedCode: doc.savedCode });
  }
  if (was && was.path !== doc.path) useFileStore.setState({ path: doc.path, name: doc.name });
  else if (was?.name !== doc.name && useFileStore.getState().name) {
    useFileStore.setState({ name: doc.name });
  }

  if (stored === null || (stored !== here && !allStored)) return true;
  readDocCode(activeId); // from here on this is the text this tab started from
  if (stored === here) return true;
  // One undo step for a run of them: back to how it was before the other tab.
  const record = here !== taken;
  taken = stored;
  await useGraphStore.getState().applyCode(stored, { record, editing: true });
  return true;
}

/** Follow the other tabs; returns the stop function. */
export function followOtherTabs(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(look, 150);
  };
  const look = () => {
    // Out of sight there is no hurry, and being looked at again calls this.
    if (document.visibilityState !== "visible") return;
    if (running) return soon();
    running = true;
    void catchUp()
      .then((done) => {
        if (!done) soon();
      })
      .finally(() => {
        running = false;
      });
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === INDEX_KEY || e.key?.startsWith(DOC_PREFIX)) soon();
  };
  onHeard(() => {
    // The strip shows what kind each of them is.
    useWorkspace.setState((s) => ({ docs: [...s.docs] }));
    soon();
  });
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", look);
  const count = takeFound();
  if (count) toast("tabs.recovered", "note", { count: String(count) });
  look();
  return () => {
    clearTimeout(timer);
    onHeard(() => undefined);
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", look);
  };
}
