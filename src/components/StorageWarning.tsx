import { useEffect } from "react";
import { onlyHere, switchTo } from "../documents";
import { useFileStore } from "../files";
import { useT } from "../i18n";
import { toast, toastError } from "../toast";
import { retryUnstored, unreadCount, useUnstored, useWorkspace } from "../workspace";

/** How often to see whether there is room again. */
const RETRY_MS = 3000;

/**
 * Said for as long as the browser does not store what is being drawn.
 *
 * Not a toast: those go after a few seconds, and this stays true until there is
 * room or the work is in a file. In the first load rather than fetched when it
 * is needed, which is no time to find that it cannot be.
 */
export function StorageWarning() {
  const t = useT();
  const waiting = useUnstored((s) => Object.keys(s.codes).length > 0);
  // Read through `onlyHere`, which asks all three.
  useUnstored((s) => s.codes);
  useWorkspace((s) => s.docs);
  useFileStore((s) => s.savedCode);
  const docs = onlyHere();

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(retryUnstored, RETRY_MS);
    return () => clearInterval(timer);
  }, [waiting]);

  if (docs.length === 0) {
    // Found out at the start, and there is nothing to do about it but start again.
    const count = unreadCount();
    if (count === 0) return null;
    return (
      <div className="storage-warning" role="alert">
        <span>{t("storage.unread", { count: String(count) })}</span>
        <button type="button" onClick={() => location.reload()}>
          {t("storage.reload")}
        </button>
      </div>
    );
  }

  const save = async () => {
    const { activeId } = useWorkspace.getState();
    if (!docs.some((d) => d.id === activeId)) await switchTo(docs[0].id);
    await useFileStore.getState().save();
    // Not said when the file picker was cancelled.
    if (!onlyHere().some((d) => d.id === useWorkspace.getState().activeId))
      toast("toast.saved");
  };

  return (
    <div className="storage-warning" role="alert">
      <span>{t("storage.failing", { names: docs.map((d) => d.name).join(", ") })}</span>
      <button
        type="button"
        onClick={() => void save().catch((err: unknown) => toastError("toast.saveFailed", err))}
      >
        {t("storage.save")}
      </button>
    </div>
  );
}
