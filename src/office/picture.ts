/** How large a picture says it is, which is all there is to know its proportions by. */
export interface Size {
  w: number;
  h: number;
}

const some = (w: number, h: number): Size | null => (w > 0 && h > 0 ? { w, h } : null);

/** An SVG's: what it shows, or else what it measures. */
export function sizeOfSvg(svg: string): Size | null {
  const opening = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? "";
  const said = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(opening)?.[1].trim() ?? "";
  const view = said("viewBox")
    .split(/[\s,]+/)
    .map(Number);
  if (view.length === 4 && view[2] > 0 && view[3] > 0) return { w: view[2], h: view[3] };
  const side = (name: string) => (said(name).endsWith("%") ? 0 : parseFloat(said(name)));
  return some(side("width"), side("height"));
}

/** A PNG's, a GIF's or a JPEG's, from its first bytes. */
export function sizeOfBytes(bytes: Uint8Array): Size | null {
  const at = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const starts = (...head: number[]) => head.every((v, i) => bytes[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47) && bytes.length >= 24) {
    return some(at.getUint32(16), at.getUint32(20));
  }
  if (starts(0x47, 0x49, 0x46) && bytes.length >= 10) {
    return some(at.getUint16(6, true), at.getUint16(8, true));
  }
  if (!starts(0xff, 0xd8)) return null;
  // A JPEG is a row of segments, each with its length; one of them is the frame.
  for (let i = 2; i + 9 <= bytes.length && bytes[i] === 0xff;) {
    const kind = bytes[i + 1];
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
      return some(at.getUint16(i + 7), at.getUint16(i + 5));
    }
    i += 2 + at.getUint16(i + 2);
  }
  return null;
}
