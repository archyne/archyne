/**
 * Ctrl+B and Ctrl+I in a label field: wrap the selection in `**` or `_`, or
 * take the marks off when it already has them — the way every text editor
 * does it, written as the Mermaid markdown string the label becomes.
 *
 * With nothing selected the word around the caret is the selection, and with
 * no word either the caret lands between a fresh pair of marks, ready to
 * type into.
 */

export type Emphasis = "bold" | "italic";

const MARK: Record<Emphasis, string> = { bold: "**", italic: "_" };
const WORD = /[\p{L}\p{N}_'-]/u;

export interface Edit {
  value: string;
  start: number;
  end: number;
}

export function toggleEmphasis(
  value: string,
  start: number,
  end: number,
  kind: Emphasis,
): Edit {
  const mark = MARK[kind];
  let from = Math.min(start, end);
  let to = Math.max(start, end);

  // A caret in a word means the word.
  if (from === to) {
    while (from > 0 && WORD.test(value[from - 1]) && value[from - 1] !== "_") from--;
    while (to < value.length && WORD.test(value[to]) && value[to] !== "_") to++;
  }

  // Already wrapped, marks outside the selection: take them off.
  const before = value.slice(from - mark.length, from);
  const after = value.slice(to, to + mark.length);
  if (before === mark && after === mark && from >= mark.length) {
    return {
      value:
        value.slice(0, from - mark.length) +
        value.slice(from, to) +
        value.slice(to + mark.length),
      start: from - mark.length,
      end: to - mark.length,
    };
  }
  // Already wrapped, marks inside the selection: the same.
  const inner = value.slice(from, to);
  if (inner.length >= mark.length * 2 && inner.startsWith(mark) && inner.endsWith(mark)) {
    const bare = inner.slice(mark.length, inner.length - mark.length);
    return {
      value: value.slice(0, from) + bare + value.slice(to),
      start: from,
      end: from + bare.length,
    };
  }

  return {
    value: value.slice(0, from) + mark + inner + mark + value.slice(to),
    start: from + mark.length,
    end: to + mark.length,
  };
}

/** The emphasis a key press asks for, if it is Ctrl/⌘+B or Ctrl/⌘+I. */
export function emphasisKey(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): Emphasis | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
  const key = e.key.toLowerCase();
  return key === "b" ? "bold" : key === "i" ? "italic" : null;
}
