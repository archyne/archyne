import { useState } from "react";
import { labelToText, textToLabel } from "../model/label";
import { emphasisKey, toggleEmphasis } from "../model/emphasis";
import { useGraphStore } from "../store";

/**
 * Renaming a node in place, on the canvas.
 *
 * Double-clicking a node and typing its name is how every diagram editor
 * works, and here it existed on flowchart shapes alone — in the other six
 * families the only way to change a label was to find the field in the
 * inspector. This is that editor, lifted out of `ShapeNodeView` so the rest
 * can have it rather than grow six copies of it.
 *
 * `multiline` follows what mermaid will accept, which is not a detail we get
 * to decide. A second line is `<br>` in the file — the field shows it as a
 * line and writes it back as markup, see `model/label.ts` — and an
 * architecture diagram's parser rejects `<br>` outright, so a service is
 * renamed one line at a time and Enter there has nothing to do but finish.
 *
 * The caller owns the markup: it says where the field goes and what opens
 * it, because a picture node puts it under the icon, a table under the
 * title, and a participant in the head. All this owns is the state, the
 * conversion, and the keys.
 *
 * `formatting` is for a label that can be a Mermaid markdown string — a
 * flowchart's. There Ctrl+B and Ctrl+I bold and italicise the selection, and
 * the label is written back as a markdown string from then on.
 */
export function useRename(
  id: string,
  label: string,
  options: {
    multiline?: boolean;
    className?: string;
    style?: React.CSSProperties;
    /** Which field of the node holds the text. A note keeps its in `text`. */
    field?: string;
    /** Bold and italic are possible: `{ markdown }` says whether it already is one. */
    formatting?: { markdown: boolean };
    /** Its name is all it goes by, so another's cannot be given: see `model/names.ts`. */
    byName?: boolean;
  } = {},
) {
  const {
    multiline = false,
    className = "",
    style,
    field: key = "label",
    formatting,
    byName,
  } = options;
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // Whether the draft is a markdown string: it was one, or Ctrl+B/I made it.
  const [markdown, setMarkdown] = useState(false);

  const begin = (e: React.MouseEvent) => {
    e.stopPropagation();
    const md = Boolean(formatting?.markdown);
    setMarkdown(md);
    setDraft(multiline ? labelToText(label, md) : label);
    setEditing(true);
  };

  const commit = () => {
    setEditing(false);
    const next = multiline ? textToLabel(draft.trim(), markdown) : draft.trim();
    const becameMarkdown = markdown && !formatting?.markdown;
    if (byName && next && next !== label) {
      void import("../model/names").then((m) => m.giveName(id, next));
    } else if (next && (next !== label || becameMarkdown)) {
      updateNodeData(id, { [key]: next, ...(becameMarkdown ? { markdown: true } : {}) });
    }
  };

  /**
   * The field, laid over the words rather than put in place of them.
   *
   * Most of these nodes are the size of what they hold, so a field with a
   * width of its own is a node that changes shape the moment it is
   * double-clicked — which it did, in seven families out of eight. So the
   * text stays in the layout, unseen, holding the box open, and the field
   * is positioned on top of it. What is held open is the *draft*, not the
   * label: the box then follows what is being typed, and ends the rename at
   * the size it had been showing all along.
   */
  const field = (
    <span className="node-rename-slot" style={style}>
      <span aria-hidden="true" className="node-rename-ghost">
        {draft || " "}
      </span>
      <textarea
        className={`node-rename nodrag${className ? ` ${className}` : ""}`}
        value={draft}
        // No wrapping: a long name scrolls under the caret instead of
        // folding onto a second line the node has no room for. The lines
        // Shift+Enter puts in are still lines.
        wrap="off"
        rows={draft.split("\n").length}
        cols={1}
        // Legitimate autofocus: this is only rendered after a double-click
        // asking to type, so focus belongs here.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          const emphasis = formatting ? emphasisKey(e) : null;
          if (emphasis) {
            e.preventDefault();
            const el = e.currentTarget;
            const next = toggleEmphasis(draft, el.selectionStart, el.selectionEnd, emphasis);
            setDraft(next.value);
            setMarkdown(true);
            // After React has put the new value in, keep the same words selected.
            requestAnimationFrame(() => el.setSelectionRange(next.start, next.end));
            return;
          }
          // Enter finishes the rename, which leaves the textarea's own Enter
          // for the line break — under Shift, where every other field puts it.
          if (e.key === "Enter" && !(multiline && e.shiftKey)) {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") setEditing(false);
        }}
      />
    </span>
  );

  return { editing, begin, field };
}
