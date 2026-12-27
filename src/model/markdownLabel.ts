/**
 * A Mermaid markdown string — ``a["`**Bold** and _italic_`"]`` — read into
 * runs of text, each bold, italic, both or neither.
 *
 * Mermaid draws exactly this subset in a markdown string: strong (`**`/`__`),
 * emphasis (`*`/`_`), and line breaks, which are literal newlines inside the
 * backticks. Everything else markdown has — links, code, headings — it prints
 * as text, and so does this; the HTML beside it is `labelMarkup.ts`'s. As in
 * CommonMark, an underscore inside a word is a character, not emphasis:
 * `snake_case_name` stays as written.
 *
 * Like `label.ts`, this produces strings and flags, never markup. The canvas
 * turns runs into `<strong>`/`<em>` elements and the SVG into `<tspan>`s with
 * escaped text; a label cannot put HTML into the page by being markdown.
 */
import { decodeLabel, withBreaks } from "./label";
import { DRAWN, hasMarkup, readMarkup, type Piece, type RunLook } from "./labelMarkup";

/** A piece of a line that is drawn one way: see `Piece` for the two drawings. */
export interface Run extends RunLook {
  text: string;
  bold: boolean;
  italic: boolean;
  icon?: string;
  math?: string;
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

/** A stretch of a line, by its offsets, and the emphasis on it. */
interface Stretch {
  from: number;
  to: number;
  bold: boolean;
  italic: boolean;
}

/** The stretches of `line` between two offsets, its markers left out. */
function parseLine(
  line: string,
  start: number,
  end: number,
  bold: boolean,
  italic: boolean,
  out: Stretch[],
): void {
  // Read alone: a marker has its other half inside the same words.
  const words = line.slice(start, end);
  let from = 0;
  const flush = (to: number) => {
    if (to > from) out.push({ from: start + from, to: start + to, bold, italic });
  };
  for (let i = 0; i < words.length; i++) {
    const two = words.slice(i, i + 2);
    const one = words[i];
    const mark = two === "**" || two === "__" ? two : one === "*" || one === "_" ? one : "";
    if (!mark) continue;
    const close = closerOf(words, i, mark);
    if (close <= 0) continue;
    flush(i);
    const inner = [start + i + mark.length, start + close] as const;
    if (mark.length === 2) parseLine(line, ...inner, true, italic, out);
    else parseLine(line, ...inner, bold, true, out);
    from = close + mark.length;
    i = from - 1;
  }
  flush(words.length);
}

/** Whether two runs are drawn alike, so that they are one. A drawing never is. */
function alike(a: Run, b: Run): boolean {
  if (a.icon || a.math || b.icon || b.math) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof Run)[]);
  keys.delete("text");
  return [...keys].every((k) => a[k] === b[k]);
}

/** Join neighbouring runs that look the same. */
function merged(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (last && alike(last, run)) last.text += run.text;
    else out.push({ ...run });
  }
  return out;
}

/**
 * A line's pieces with the emphasis markdown puts on them. The two can cross —
 * `**a <u>b</u> c**` — so the emphasis is read from the whole line and laid
 * over the pieces it falls on.
 */
function emphasised(pieces: Piece[]): Run[] {
  const line = pieces.map((p) => p.text).join("");
  const stretches: Stretch[] = [];
  parseLine(line, 0, line.length, false, false, stretches);
  const runs: Run[] = [];
  let at = 0;
  for (const piece of pieces) {
    const end = at + piece.text.length;
    for (const s of stretches) {
      const from = Math.max(at, s.from);
      const to = Math.min(end, s.to);
      if (to <= from) continue;
      runs.push({
        ...asRun(piece),
        text: line.slice(from, to),
        bold: piece.bold || s.bold,
        italic: piece.italic || s.italic,
      });
    }
    at = end;
  }
  return runs;
}

function asRun({ look, icon, math, text, bold, italic }: Piece): Run {
  return { text, bold, italic, ...look, ...(icon ? { icon } : {}), ...(math ? { math } : {}) };
}

const plain = (text: string): Run => ({ text, bold: false, italic: false });

/**
 * The lines of a text Mermaid does not read as HTML — a sequence message, a
 * class's member — as runs: split on `<br>`, and nothing else in it means
 * anything. Except, with `math`, a formula: a sequence diagram has those.
 */
export function textRuns(label: string, math = false): Run[][] {
  const text = withBreaks(label);
  if (!math || !text.includes("$$")) {
    // Split before it is decoded: a `&lt;br&gt;` is one somebody writes about.
    return text.split(/<br\s*\/?>/i).map((line) => [plain(decodeLabel(line))]);
  }
  return text.split(/<br\s*\/?>/i).map((line) =>
    line
      .split(/\$\$(.+?)\$\$/)
      .map((part, i) =>
        i % 2 ? { ...plain(DRAWN), math: decodeLabel(part).trim() } : plain(decodeLabel(part)),
      )
      .filter((run) => run.text),
  );
}

/**
 * A label's lines, as runs: its HTML, its icons and its formulas read, and in a
 * markdown one its emphasis too, with a newline a line break.
 */
export function labelRuns(label: string, markdown = false): Run[][] {
  if (!markdown && !hasMarkup(label)) return textRuns(label);
  return readMarkup(withBreaks(label), markdown).map((pieces) => {
    const runs = merged(markdown ? emphasised(pieces) : pieces.map(asRun));
    return runs.length > 0 || markdown ? runs : [plain("")];
  });
}

/**
 * The text a label shows, one string per line, with no markup left in it.
 * What is drawn rather than written has no text, and leaves none.
 */
export function plainLines(label: string, markdown = false): string[] {
  return labelRuns(label, markdown).map((runs) => {
    const line = runs.map((r) => r.math ?? (r.icon ? "" : r.text)).join("");
    // The space that stood between an icon and its words.
    return runs.some((r) => r.icon) ? line.trim() : line;
  });
}

/** Whether any of a label is bold — the widest it can be drawn. */
export function hasBold(label: string, markdown = false): boolean {
  return labelRuns(label, markdown).some((line) => line.some((r) => r.bold));
}
