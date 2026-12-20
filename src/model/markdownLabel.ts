/**
 * A Mermaid markdown string — ``a["`**Bold** and _italic_`"]`` — read into
 * runs of text, each bold, italic, both or neither.
 *
 * Mermaid draws exactly this subset in a markdown string: strong (`**`/`__`),
 * emphasis (`*`/`_`), and line breaks, which are literal newlines inside the
 * backticks. Everything else — links, code, headings — it prints as text, and
 * so does this. As in CommonMark, an underscore inside a word is a character,
 * not emphasis: `snake_case_name` stays as written.
 *
 * Like `label.ts`, this produces strings and flags, never markup. The canvas
 * turns runs into `<strong>`/`<em>` elements and the SVG into `<tspan>`s with
 * escaped text; a label cannot put HTML into the page by being markdown.
 */
import { decodeLabel } from "./label";

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
}

const WORD = /[\p{L}\p{N}]/u;

/** Where the closer for the delimiter opening at `at` is, or -1. */
function closerOf(line: string, at: number, mark: string): number {
  const after = at + mark.length;
  // An opener must be followed by something that is not a space.
  if (after >= line.length || /\s/.test(line[after])) return -1;
  // `_` opens only at the start of a word, not inside one.
  if (mark[0] === "_" && at > 0 && WORD.test(line[at - 1])) return -1;
  for (let i = after + 1; i <= line.length - mark.length; i++) {
    if (line.startsWith(mark, i) && !/\s/.test(line[i - 1])) {
      // A single `*` must not be half of a `**`.
      if (mark.length === 1 && line[i + 1] === mark) {
        i++;
        continue;
      }
      // `_` closes only at the end of a word.
      if (
        mark[0] === "_" &&
        i + mark.length < line.length &&
        WORD.test(line[i + mark.length])
      ) {
        continue;
      }
      return i;
    }
  }
  return -1;
}

function parseLine(line: string, bold: boolean, italic: boolean, out: Run[]): void {
  let text = "";
  const flush = () => {
    if (text) out.push({ text, bold, italic });
    text = "";
  };
  for (let i = 0; i < line.length; i++) {
    const two = line.slice(i, i + 2);
    const mark =
      two === "**" || two === "__" ? two : line[i] === "*" || line[i] === "_" ? line[i] : "";
    if (mark) {
      const close = closerOf(line, i, mark);
      if (close > 0) {
        flush();
        const inner = line.slice(i + mark.length, close);
        if (mark.length === 2) parseLine(inner, true, italic, out);
        else parseLine(inner, bold, true, out);
        i = close + mark.length - 1;
        continue;
      }
    }
    text += line[i];
  }
  flush();
}

/** Join neighbouring runs that look the same. */
function merged(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (last && last.bold === run.bold && last.italic === run.italic) last.text += run.text;
    else out.push({ ...run });
  }
  return out;
}

/**
 * A label's lines, as runs. A plain label is one plain run per line, split on
 * `<br>` as `labelLines` does; a markdown one also splits on its newlines and
 * reads its emphasis.
 */
export function labelRuns(label: string, markdown = false): Run[][] {
  const lines = decodeLabel(label).split(markdown ? /<br\s*\/?>|\n/i : /<br\s*\/?>/i);
  if (!markdown) return lines.map((text) => [{ text, bold: false, italic: false }]);
  return lines.map((line) => {
    const runs: Run[] = [];
    parseLine(line, false, false, runs);
    return merged(runs);
  });
}

/** The text a label shows, one string per line, with no markup left in it. */
export function plainLines(label: string, markdown = false): string[] {
  return labelRuns(label, markdown).map((runs) => runs.map((r) => r.text).join(""));
}

/** Whether any of a label is bold — the widest it can be drawn. */
export function hasBold(label: string, markdown = false): boolean {
  return markdown && labelRuns(label, true).some((line) => line.some((r) => r.bold));
}
