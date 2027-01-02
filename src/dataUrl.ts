/**
 * What the clipboard needs of a picture. Apart from `export.ts`, which has the
 * renderer's way to one behind it and is loaded when something is exported.
 */

/**
 * Turn a data URL into a blob without `fetch`.
 *
 * `fetch("data:…")` would be the one-liner, but the Content Security Policy
 * names the handful of hosts `connect-src` allows and `data:` is not among
 * them — and widening it for a clipboard convenience is not a trade worth
 * making. Both shapes the exports produce are handled: base64 for the raster
 * formats, percent-encoded text for SVG.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || comma < 0) throw new Error("not a data URL");
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const mime = header.split(";")[0] || "application/octet-stream";

  if (header.endsWith(";base64")) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(payload)], { type: mime });
}

/**
 * Whether this browser can be handed an image. Firefox only gained
 * `ClipboardItem` in 127 and the desktop shell can be older still, so the
 * button is hidden rather than offered and then failing.
 */
export function canCopyImage(): boolean {
  return (
    typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function"
  );
}

export function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("could not read the picture"));
    reader.readAsDataURL(blob);
  });
}
