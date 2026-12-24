/**
 * A diagram carried inside a link.
 *
 * The diagram travels in the URL's fragment — the part after `#` — because a
 * fragment is never sent to the server. Opening a share link therefore
 * uploads nothing to anybody, which is the whole of Archyne's privacy story
 * kept intact: whoever hosts the page sees a request for the page, and never
 * the diagram. The older `?code=` form put the source in the query string,
 * where every server and proxy on the way writes it to a log; it is still
 * read, so that links already sent keep working, and never written.
 *
 * The encoding is Mermaid Live's own `#pako:` — zlib-compressed JSON with a
 * `code` field, in URL-safe base64 — so a link made by either opens in
 * either: change the host and the same fragment reads. `#base64:`, the form
 * Mermaid Live wrote before compression, is read too.
 *
 * A leaf module: it imports nothing of the app's, so the store can ask it
 * what the URL holds while the modules are still being evaluated.
 */
import { strFromU8, strToU8, unzlibSync, zlibSync } from "fflate";

/** Where a link points when the page it was made on cannot be reached by anyone else. */
export const PUBLIC_URL = "https://archyne.github.io/archyne/";

/**
 * Past this many characters a link survives a browser but not every place a
 * link is pasted: chat apps, issue trackers and mail clients cut or refuse
 * long ones. Large diagrams — imported icons travel inside the source — are
 * told so rather than handed a link that will arrive broken.
 */
export const LONG_LINK = 8000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  // In slices: `String.fromCharCode(...bytes)` overflows the argument limit
  // on a diagram with an embedded picture.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const standard = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = standard + "=".repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The fragment, without its `#`, that carries `code`. */
export function encodeShare(code: string): string {
  // The fields beside `code` are the ones Mermaid Live expects to find, so
  // that the same fragment opens there with its default look.
  const state = {
    code,
    mermaid: JSON.stringify({ theme: "default" }, null, 2),
    autoSync: true,
    updateDiagram: true,
  };
  return "pako:" + toBase64Url(zlibSync(strToU8(JSON.stringify(state)), { level: 9 }));
}

/**
 * The diagram a fragment carries, or null when it carries none.
 *
 * Never throws: a fragment is whatever somebody typed or a chat app mangled,
 * and a link that cannot be read must leave the app opening as it would
 * without one.
 */
export function decodeShare(fragment: string): string | null {
  const hash = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  try {
    let json: string;
    if (hash.startsWith("pako:")) {
      json = strFromU8(unzlibSync(fromBase64Url(hash.slice(5))));
    } else if (hash.startsWith("base64:")) {
      json = strFromU8(fromBase64Url(hash.slice(7)));
    } else {
      return null;
    }
    const state: unknown = JSON.parse(json);
    if (state && typeof state === "object" && "code" in state) {
      const code = (state as { code: unknown }).code;
      if (typeof code === "string" && code.trim()) return code;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * The page a link should point at.
 *
 * The page in front of you when it can be reached from elsewhere — the public
 * demo, or a team's own self-hosted copy, which keeps their links on their
 * server. Otherwise the public demo: `npx archyne` serves on localhost, the
 * desktop app and the VS Code webview are not web pages at all, and a link to
 * any of them opens nothing on the recipient's machine.
 */
export function shareBase(
  loc: Pick<Location, "protocol" | "hostname" | "origin" | "pathname">,
): string {
  const local =
    loc.hostname === "localhost" ||
    loc.hostname === "127.0.0.1" ||
    loc.hostname === "[::1]" ||
    loc.hostname.endsWith(".localhost");
  if (loc.protocol !== "https:" || local) return PUBLIC_URL;
  return loc.origin + loc.pathname;
}

/** The `title:` in a diagram's front matter, if it has one. */
export function diagramTitle(code: string): string | null {
  const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code)?.[1] ?? "";
  const title = /^title:\s*(.+)$/m
    .exec(front)?.[1]
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2")
    .trim();
  return title || null;
}

/** The whole link for `code`. */
export function shareLink(
  code: string,
  loc: Pick<Location, "protocol" | "hostname" | "origin" | "pathname"> = location,
): string {
  return `${shareBase(loc)}#${encodeShare(code)}`;
}

/**
 * The diagram the current address carries, from either form, or null.
 *
 * `?code=` is the legacy form, plain URL-encoded source; the fragment is the
 * current one. When both are present the fragment wins — it is the one this
 * app writes.
 */
export function sharedCodeIn(loc: Pick<Location, "search" | "hash">): string | null {
  const fromHash = loc.hash ? decodeShare(loc.hash) : null;
  if (fromHash) return fromHash;
  try {
    const fromQuery = new URLSearchParams(loc.search).get("code");
    return fromQuery && fromQuery.trim() ? fromQuery : null;
  } catch {
    return null;
  }
}

/**
 * The address with the shared diagram taken out of it.
 *
 * Once a link has been opened, the diagram is a document in the workspace,
 * and the address still holding it would reopen it on every reload — a second
 * copy each time, or the edited one replaced by the original. The rest of the
 * query string (`?embed`, `&origin`, …) is left as it was.
 */
export function addressWithoutShare(
  loc: Pick<Location, "pathname" | "search" | "hash">,
): string {
  const params = new URLSearchParams(loc.search);
  params.delete("code");
  const search = params.toString();
  const hash = loc.hash && decodeShare(loc.hash) === null ? loc.hash : "";
  return loc.pathname + (search ? `?${search}` : "") + hash;
}
