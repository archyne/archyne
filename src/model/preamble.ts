/**
 * What comes before a diagram's header, and the header's own spelling —
 * kept when the canvas writes the diagram again.
 *
 * Most families are written from the canvas's nodes and edges: the writer
 * knows what a flowchart is, not what this file said about itself. So the
 * first edit on the canvas used to drop everything above the header — the
 * front matter (`config: layout: elk`, a theme, `look: handDrawn`, a
 * `title`), an `%%{init: …}%%` directive, a comment — and to respell the
 * header itself, so `flowchart-elk`, which asks for the ELK layout, became
 * `flowchart` and the layout went with it. Each was a setting the person had
 * chosen, lost without a word.
 *
 * The families written line by line from the file (pie, sankey, gantt, …)
 * keep their preamble already; their output starts with it, and is left
 * alone.
 */

/** The header's line and everything above it. */
interface Head {
  /** The text above the header, newline included, or "". */
  preamble: string;
  /** The header line, as written. */
  header: string;
}

/**
 * Where the header is: the first line that is not front matter, a `%%`
 * comment or directive, or blank. Null when there is none, or when front
 * matter is opened and never closed.
 */
export function splitHead(code: string): Head | null {
  const lines = code.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((l, k) => k > 0 && l.trim() === "---");
    if (close < 0) return null;
    i = close + 1;
  }
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t && !t.startsWith("%%")) {
      const preamble = lines.slice(0, i).join("\n");
      return { preamble: preamble ? `${preamble}\n` : "", header: lines[i] };
    }
  }
  return null;
}

/**
 * Header keywords that are the same family spelled another way. The writer
 * spells it its way; the file's own spelling is put back. `flowchart-elk`
 * matters — it is a layout choice; `graph` is the older name for the same
 * thing, and keeping it keeps the change to what was edited.
 */
const SPELLINGS: Array<{ written: RegExp; kept: RegExp }> = [
  { written: /^flowchart\b/, kept: /^(flowchart-elk|graph)\b/ },
  { written: /^stateDiagram-v2\b/, kept: /^(stateDiagram)(?!-v2)\b/ },
  { written: /^classDiagram\b/, kept: /^(classDiagram-v2)\b/ },
  { written: /^agentflow\b/, kept: /^(agentflow-beta)\b/ },
];

/** `next`, with `previous`'s preamble and header spelling where `next` has its own instead. */
export function keepPreamble(previous: string, next: string): string {
  const before = splitHead(previous);
  const after = splitHead(next);
  if (!before || !after) return next;
  let out = next;
  for (const { written, kept } of SPELLINGS) {
    const keyword = kept.exec(before.header.trim())?.[1];
    if (!keyword || !written.test(after.header.trim())) continue;
    const header = after.header.trimStart().replace(written, keyword);
    out = out.replace(after.header, header);
  }
  // `TD` and `TB` are one direction, and Mermaid reports only the second.
  const written = splitHead(out);
  if (written && /\sTD\b/.test(before.header) && /\sTB\s*$/.test(written.header)) {
    out = out.replace(written.header, written.header.replace(/\bTB(\s*)$/, "TD$1"));
  }
  // A writer that kept a preamble of its own knows best what it holds.
  if (before.preamble && !after.preamble) out = before.preamble + out;
  return out;
}
