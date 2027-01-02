/**
 * Whether a document is what its file has, without keeping the file's text twice.
 *
 * The list of documents is in `localStorage`, and had the whole text of each
 * document's file in it, pictures and all. All that is ever asked of that text is
 * whether another is the same, so the list has a mark of it.
 */
const MARK = "\u0001";
const marks = new Map<string, string>();
let held = 0;

/** A mark of `text`, or `text` itself if it is one already. */
export function savedMark(text: string): string;
export function savedMark(text: string | null): string | null;
export function savedMark(text: string | null): string | null {
  if (text === null || text.startsWith(MARK)) return text;
  const had = marks.get(text);
  if (had) return had;
  // cyrb53: 53 bits, and the length. Told apart from what the same person wrote
  // in the same diagram, not from what somebody made to look the same.
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & b) + (a >>> 0);
  const mark = `${MARK}${text.length.toString(36)}.${hash.toString(36)}`;
  // The list is written at every key pressed, with the same few texts in it.
  held += text.length;
  if (held > 10_000_000) {
    marks.clear();
    held = text.length;
  }
  marks.set(text, mark);
  return mark;
}

/** Whether `code` is what was `saved`, which is a text or the mark of one. */
export function isSaved(code: string, saved: string | null): boolean {
  if (saved === null) return false;
  return code === saved || (saved.startsWith(MARK) && savedMark(code) === saved);
}
