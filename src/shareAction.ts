/**
 * "Copy share link": the diagram on screen, as a link anyone can open.
 *
 * Kept apart from `share.ts`, which must stay a leaf the store can import;
 * this end reaches the store, the clipboard and the toasts.
 */
import { useGraphStore } from "./store";
import { LONG_LINK, shareLink } from "./share";
import { toast, toastError } from "./toast";

export async function copyShareLink(): Promise<string | null> {
  const link = shareLink(useGraphStore.getState().code);
  try {
    await navigator.clipboard.writeText(link);
  } catch (err) {
    toastError("toast.copyFailed", err);
    return null;
  }
  if (link.length > LONG_LINK) {
    toast("toast.shareLinkLong", "info", { kb: String(Math.ceil(link.length / 1024)) });
  } else {
    toast("toast.shareLinkCopied");
  }
  return link;
}
