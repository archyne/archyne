import { useRef } from "react";

type Field = HTMLTextAreaElement | HTMLInputElement;

/**
 * Putting an icon in a label's field, where the caret was left — or before the
 * words, if it never was in there. `onSelect` is for the field, `insert` for
 * the `InsertIcon` button under it.
 */
export function useInsertIcon(text: string, onInsert: (text: string) => void) {
  const caret = useRef(0);
  return {
    onSelect: (e: React.SyntheticEvent<Field>) => {
      caret.current = e.currentTarget.selectionStart ?? 0;
    },
    insert: (icon: string) => {
      const at = Math.min(caret.current, text.length);
      const [before, after] = [text.slice(0, at), text.slice(at)];
      // An icon's name ends where a space does, and begins at one.
      const head = before + (before && !/\s$/.test(before) ? " " : "") + icon;
      caret.current = head.length + 1;
      onInsert(head + (/^\s/.test(after) ? "" : " ") + after);
    },
  };
}
