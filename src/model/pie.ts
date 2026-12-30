/**
 * A pie chart's slices, as rows that can be edited one at a time.
 *
 * Read from the text, like a gantt chart's tasks (see `model/gantt.ts`):
 * every line that is not a slice — comments, `accTitle`, `accDescr` — is
 * kept as it was, and so is every slice nobody edited, quotes and spacing
 * and all.
 *
 * A slice is `"label" : value`, the label in double or single quotes, the
 * value a positive number. The title is a `title …` line, or the rest of the
 * header (`pie title Pets`, `pie showData title Pets`); `showData` is a flag
 * on the header that prints each slice's value beside its label.
 */

import { carried, pieAt, type Stood } from "./partColours";

export interface PieSlice extends Stood {
  kind: "slice";
  label: string;
  /** The value as written, so `5` stays `5` and `05.50` stays `05.50`. */
  value: string;
  raw: string;
  indent: string;
}

export interface PieOther {
  kind: "other";
  raw: string;
}

export type PieLine = PieSlice | PieOther;

const SLICE = /^(\s*)(?:"([^"]*)"|'([^']*)')\s*:\s*([^\s%]+)\s*(?:%%.*)?$/;
const HEADER = /^(\s*)pie\b(.*)$/;

export function readPie(code: string): PieLine[] {
  let place = 0;
  const lines = code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): PieLine => {
      const m = SLICE.exec(raw);
      if (!m) return { kind: "other", raw };
      return {
        kind: "slice",
        label: m[2] ?? m[3] ?? "",
        value: m[4],
        raw,
        indent: m[1],
        place: place++,
      };
    });
  return lines.map((l) => (l.kind === "slice" ? { ...l, among: place } : l));
}

/** The file again. The slices that have moved have taken their colours along. */
export function writePie(lines: PieLine[]): string {
  const parts = slices(lines).map((s) => s.slice);
  return carried(lines.map((l) => l.raw).join("\n") + "\n", pieAt, parts);
}

/** A number as Mermaid will read it: finite and not negative, else null. */
export function sliceValue(value: string): number | null {
  const v = Number(value);
  return value.trim() !== "" && Number.isFinite(v) && v >= 0 ? v : null;
}

/**
 * A value written as Mermaid's lexer takes it: digits and a decimal point.
 * It has no exponent and no sign, so `1e3` is written `1000`; a negative or
 * a non-number, which Mermaid refuses, is written 0.
 */
export function plainNumber(value: string): string {
  const text = value.trim();
  if (/^\d+(\.\d+)?$/.test(text)) return text;
  const v = sliceValue(text);
  if (v === null) return "0";
  return v.toFixed(10).replace(/\.?0+$/, "") || "0";
}

/**
 * A label as Mermaid will read it, quoted: in double quotes, or single when
 * it holds a double quote. Holding both, its double quotes become curly.
 */
function quote(label: string): string {
  const text = label.replace(/\n/g, " ").trim() || "Slice";
  if (!text.includes('"')) return `"${text}"`;
  if (!text.includes("'")) return `'${text}'`;
  return `"${text.replace(/"/g, "”")}"`;
}

export function sliceLine(slice: Pick<PieSlice, "label" | "value" | "indent">): string {
  return `${slice.indent}${quote(slice.label)} : ${plainNumber(slice.value)}`;
}

export function slices(lines: PieLine[]): Array<{ index: number; slice: PieSlice }> {
  return lines.flatMap((l, index) => (l.kind === "slice" ? [{ index, slice: l }] : []));
}

/** A slice changed: rewritten from its fields; untouched slices keep their line. */
export function withSlice(
  lines: PieLine[],
  index: number,
  patch: Partial<Pick<PieSlice, "label" | "value">>,
): PieLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "slice") return l;
    const next = { ...l, ...patch };
    return { ...next, raw: sliceLine(next) };
  });
}

/** A new slice after line `after`, or after the last line when it is past the end. */
export function addSlice(
  lines: PieLine[],
  after: number,
  label = "New slice",
  value = "10",
): PieLine[] {
  const indent = slices(lines)[0]?.slice.indent ?? "  ";
  const fields = { label, value, indent };
  const slice: PieSlice = { kind: "slice", ...fields, raw: sliceLine(fields) };
  const at = Math.min(after + 1, lines.length);
  return [...lines.slice(0, at), slice, ...lines.slice(at)];
}

export function removeLine(lines: PieLine[], index: number): PieLine[] {
  return lines.filter((_, i) => i !== index);
}

/** Swap a slice with the previous (-1) or next (+1) slice. */
export function moveSlice(lines: PieLine[], index: number, delta: -1 | 1): PieLine[] {
  const at = slices(lines).map((s) => s.index);
  const other = at[at.indexOf(index) + delta];
  if (other === undefined || !at.includes(index)) return lines;
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

/**
 * The slices largest first, in the places slices held — so a comment
 * between two of them stays where it was. Mermaid draws slices in the
 * order written, so this is also the order round the pie.
 */
export function sortSlices(lines: PieLine[]): PieLine[] {
  const found = slices(lines);
  const sorted = [...found]
    .map((s, order) => ({ ...s, order }))
    .sort(
      (a, b) =>
        (sliceValue(b.slice.value) ?? 0) - (sliceValue(a.slice.value) ?? 0) ||
        a.order - b.order,
    );
  const next = [...lines];
  found.forEach((s, k) => (next[s.index] = sorted[k].slice));
  return next;
}

/**
 * Rows pasted from a spreadsheet or a CSV — a label and a number on each,
 * split by a tab, a semicolon or a comma — as slices. A row whose last field
 * is not a number is left out, which is how a heading row goes.
 */
export function parseRows(text: string): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) continue;
    const sep = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
    const cut = line.lastIndexOf(sep);
    if (cut <= 0) continue;
    const label = line
      .slice(0, cut)
      .trim()
      .replace(/^"(.*)"$/, "$1");
    // A decimal comma, as a European spreadsheet copies it, when the
    // separator is not itself a comma.
    let value = line
      .slice(cut + 1)
      .trim()
      .replace(/^"(.*)"$/, "$1");
    if (sep !== ",") value = value.replace(/^(\d+),(\d+)$/, "$1.$2");
    if (label && sliceValue(value) !== null) rows.push({ label, value });
  }
  return rows;
}

/** Every slice replaced by `rows`, in the place of the first slice (else at the end). */
export function replaceSlices(
  lines: PieLine[],
  rows: Array<{ label: string; value: string }>,
): PieLine[] {
  const found = slices(lines);
  const indent = found[0]?.slice.indent ?? "  ";
  const fresh: PieLine[] = rows.map((r) => {
    const fields = { ...r, indent };
    return { kind: "slice", ...fields, raw: sliceLine(fields) };
  });
  const at = found[0]?.index ?? lines.length;
  const kept = lines.filter((l) => l.kind !== "slice");
  const before = lines.slice(0, at).filter((l) => l.kind !== "slice").length;
  return [...kept.slice(0, before), ...fresh, ...kept.slice(before)];
}

/* ---------- the header: title and showData ---------- */

function header(lines: PieLine[]): { index: number; indent: string; rest: string } | null {
  for (let i = 0; i < lines.length; i++) {
    const m = HEADER.exec(lines[i].raw);
    if (m) return { index: i, indent: m[1], rest: m[2] };
    if (lines[i].raw.trim() && !lines[i].raw.trim().startsWith("%%")) return null;
  }
  return null;
}

export function showsData(lines: PieLine[]): boolean {
  return /^\s*showData\b/.test(header(lines)?.rest ?? "");
}

export function title(lines: PieLine[]): string {
  const h = header(lines);
  const inHeader = /^\s*(?:showData\s+)?title\s+(.*)$/.exec(h?.rest ?? "");
  if (inHeader) return inHeader[1].trim();
  for (const l of lines) {
    const m = l.kind === "other" ? /^\s*title\s+(.*)$/.exec(l.raw) : null;
    if (m) return m[1].trim();
  }
  return "";
}

function writeHeader(h: { indent: string }, show: boolean, inlineTitle: string): string {
  return `${h.indent}pie${show ? " showData" : ""}${inlineTitle ? ` title ${inlineTitle}` : ""}`;
}

export function withShowData(lines: PieLine[], show: boolean): PieLine[] {
  const h = header(lines);
  if (!h) return lines;
  const inline = /^\s*(?:showData\s+)?title\s+(.*)$/.exec(h.rest)?.[1].trim() ?? "";
  const raw = writeHeader(h, show, inline);
  return lines.map((l, i) => (i === h.index ? { kind: "other", raw } : l));
}

/** Set the title where it is written (the header or its own line), else on a line of its own; empty removes it. */
export function withTitle(lines: PieLine[], value: string): PieLine[] {
  const v = value.replace(/\n/g, " ").trim();
  const h = header(lines);
  if (!h) return lines;
  if (/^\s*(?:showData\s+)?title\s+/.test(h.rest)) {
    const raw = writeHeader(h, showsData(lines), v);
    return lines.map((l, i) => (i === h.index ? { kind: "other", raw } : l));
  }
  const at = lines.findIndex((l) => l.kind === "other" && /^\s*title\b/.test(l.raw));
  if (at >= 0) {
    if (!v) return removeLine(lines, at);
    const indent = /^\s*/.exec(lines[at].raw)![0];
    return lines.map((l, i) => (i === at ? { kind: "other", raw: `${indent}title ${v}` } : l));
  }
  if (!v) return lines;
  const indent = slices(lines)[0]?.slice.indent ?? "  ";
  const line: PieOther = { kind: "other", raw: `${indent}title ${v}` };
  return [...lines.slice(0, h.index + 1), line, ...lines.slice(h.index + 1)];
}
