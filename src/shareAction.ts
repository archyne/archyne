/**
 * "Copy share link": the diagram on screen, as a link anyone can open.
 *
 * Kept apart from `share.ts`, which must stay a leaf the store can import;
 * this end reaches the store, the clipboard and the toasts.
 */
import { useGraphStore } from "./store";
import { diagramTitle } from "./model/heading";
import { encodeShare, LONG_LINK, shareBase, shareLink } from "./share";
import { embedSnippet } from "./viewer/options";
import { t } from "./i18n";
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

/**
 * "Copy embed code": an `<iframe>` that shows the diagram read-only on any
 * page — a wiki, a blog, a README rendered as a site. It points at the
 * viewer (`view.html`) beside the editor, with the diagram in the fragment as
 * a share link carries it, so the page that embeds it uploads nothing either.
 */
export async function copyEmbedCode(): Promise<string | null> {
  const code = useGraphStore.getState().code;
  const viewUrl = new URL("view.html", shareBase(location)).href;
  const snippet = embedSnippet(
    viewUrl,
    encodeShare(code),
    diagramTitle(code) ?? t("viewer.label"),
  );
  try {
    await navigator.clipboard.writeText(snippet);
  } catch (err) {
    toastError("toast.copyFailed", err);
    return null;
  }
  toast("toast.embedCopied");
  return snippet;
}
