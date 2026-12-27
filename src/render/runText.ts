/**
 * Lines of a label whose pieces are not all drawn alike.
 *
 * `renderSvg` sets a plain line — and one with only bold and italic in it — as
 * one piece of text and lets the reader's font place the words. A line with an
 * icon in it, or a formula, or a smaller `<sub>`, has to be measured piece by
 * piece: SVG has nothing that flows a picture among words. Both the measuring
 * and the setting are here, so that they cannot disagree.
 */
import type { Run } from "../model/markdownLabel";
import { textMetrics, wrapText, type FontSpec, type TextMetrics } from "../textMetrics";
import { FONTS } from "./boxModel";
import { iconMarkup } from "./iconMarkup";
import { MATH_EM, mathBox } from "./mathBox";
import { esc, n } from "./svgText";

/** The sizes the stylesheet gives these, under `.label-…`, as a part of the label's. */
const SCRIPT = 0.75;
const SMALL = 0.85;
const CODE = 0.95;
/** How far a `<sup>` is raised and a `<sub>` lowered, in ems of the label. */
const RAISE = 0.38;
const LOWER = 0.18;
/** A `<mark>`'s ground and its words, the same in both themes, as in a browser. */
const MARK = { fill: "#ffe066", ink: "#1b1b1b" };
/** What an icon takes of its line, in ems: a square standing on the descenders. */
const ICON = 1;
const ICON_DROP = 0.14;

/** Whether a line has to be set piece by piece. */
export function isRich(runs: Run[]): boolean {
  return runs.some(
    (r) =>
      r.icon ||
      r.math ||
      r.script ||
      r.small ||
      r.code ||
      r.mark ||
      r.color ||
      r.underline ||
      r.strike,
  );
}

function runFont(run: Run, font: FontSpec): FontSpec {
  const scale = (run.script ? SCRIPT : 1) * (run.small ? SMALL : 1) * (run.code ? CODE : 1);
  return {
    family: run.code ? FONTS.mono.family : font.family,
    size: font.size * scale,
    // Measured as the 600 it is widest at; see `textStack`.
    ...(run.bold ? { weight: 600 } : font.weight ? { weight: font.weight } : {}),
  };
}

/** What is written for a run: a formula nobody could read, as it was typed. */
const wordsOf = (run: Run): string => (run.math ? `$$${run.math}$$` : run.text);

function runWidth(run: Run, font: FontSpec, metrics: TextMetrics): number {
  if (run.icon) return ICON * font.size;
  const box = run.math ? mathBox(run.math) : undefined;
  if (box) return box.width * font.size;
  return metrics.measure(wordsOf(run), runFont(run, font)).width;
}

/** A line's size, on one line however long it is. */
export function lineSize(
  runs: Run[],
  font: FontSpec,
  metrics: TextMetrics = textMetrics(),
): { width: number; height: number; ascent: number } {
  if (!isRich(runs)) {
    const words = runs.map((r) => r.text).join("");
    // As bold when any of it is: wider than it needs by a hair beats a box the
    // words spill out of.
    const wide = runs.some((r) => r.bold) ? { ...font, weight: 600 } : font;
    return { ...metrics.measure(words, font), width: metrics.measure(words, wide).width };
  }
  // The line keeps the height of its words; only a formula can need more.
  const line = metrics.measure("x", font);
  let width = 0;
  let above = line.ascent;
  let below = line.height - line.ascent;
  for (const run of runs) {
    width += runWidth(run, font, metrics);
    const box = run.math ? mathBox(run.math) : undefined;
    if (!box) continue;
    above = Math.max(above, box.ascent * font.size);
    below = Math.max(below, box.descent * font.size);
  }
  return { width, height: above + below, ascent: above };
}

/**
 * The runs between two offsets of the line they make up — the part of a line
 * that one wrapped line holds.
 */
export function sliceRuns(runs: Run[], start: number, end: number): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const run of runs) {
    const from = Math.max(start, at);
    const to = Math.min(end, at + run.text.length);
    if (to > from) out.push({ ...run, text: run.text.slice(from - at, to - at) });
    at += run.text.length;
  }
  return out;
}

/** The lines one line of a label takes in `width`, each with its own runs. */
export function wrapRuns(
  runs: Run[],
  font: FontSpec,
  width: number,
  metrics: TextMetrics = textMetrics(),
): { text: string; runs: Run[] }[] {
  const raw = runs.map((r) => r.text).join("");
  if (!isRich(runs)) {
    // Wrapped as bold when any of it is, so a bold word never runs past the
    // edge it was measured against.
    const wide = runs.some((r) => r.bold) ? { ...font, weight: 600 } : font;
    let cursor = 0;
    return wrapText(raw, wide, width, metrics).map((text) => {
      const found = raw.indexOf(text, cursor);
      const start = found < 0 ? cursor : found;
      cursor = start + text.length;
      return { text, runs: sliceRuns(runs, start, cursor) };
    });
  }
  const lines: [number, number][] = [];
  for (const word of raw.matchAll(/\S+/g)) {
    const end = word.index + word[0].length;
    const last = lines[lines.length - 1];
    if (last && lineSize(sliceRuns(runs, last[0], end), font, metrics).width <= width) {
      last[1] = end;
    } else lines.push([word.index, end]);
  }
  return lines.map(([a, b]) => ({ text: raw.slice(a, b), runs: sliceRuns(runs, a, b) }));
}

/** One styled piece of a line whose words flow, as a tspan — or bare text when it is plain. */
export function runMarkup(run: Run): string {
  if (!run.bold && !run.italic) return esc(run.text);
  const weight = run.bold ? ` font-weight="700"` : "";
  const style = run.italic ? ` font-style="italic"` : "";
  return `<tspan${weight}${style}>${esc(run.text)}</tspan>`;
}

/**
 * A rich line, each piece at its own place.
 *
 * In three, for the caller to put in order: the marks behind the words, the
 * words — tspans for its `<text>` — and the drawings beside them, which take
 * the colour of whatever they are put in.
 */
export function placeRuns(
  runs: Run[],
  opts: {
    x: number;
    baseline: number;
    align: "start" | "middle" | "end";
    font: FontSpec;
    icons: Record<string, string>;
    metrics?: TextMetrics;
  },
): { behind: string; words: string; drawn: string } {
  const { font, baseline, icons } = opts;
  const metrics = opts.metrics ?? textMetrics();
  const { width } = lineSize(runs, font, metrics);
  let x = opts.x - (opts.align === "middle" ? width / 2 : opts.align === "end" ? width : 0);
  let behind = "";
  let words = "";
  let drawn = "";
  for (const run of runs) {
    const w = runWidth(run, font, metrics);
    const colour = run.color ?? (run.mark ? MARK.ink : undefined);
    const paint = colour ? ` style="fill:${esc(colour)}"` : "";
    const box = run.math ? mathBox(run.math) : undefined;
    if (run.mark) {
      const line = metrics.measure("x", font);
      behind += `<rect style="fill:${MARK.fill}" x="${n(x)}" y="${n(baseline - line.ascent)}" width="${n(w)}" height="${n(line.height)}"/>`;
    }
    if (run.icon) {
      const size = font.size * ICON;
      // Filled as the words are, not in a `currentColor` the file never sets.
      const icon = (icons[run.icon] ?? "").replace(/ fill="currentColor"/g, "");
      if (icon) {
        const at = iconMarkup(icon, x, baseline - size * (1 - ICON_DROP), size);
        drawn += paint ? `<g${paint}>${at}</g>` : at;
      }
    } else if (box) {
      drawn += `<g transform="translate(${n(x)},${n(baseline)}) scale(${(font.size / MATH_EM).toFixed(4)})"${paint}>${box.markup}</g>`;
    } else {
      const own = runFont(run, font);
      const text = wordsOf(run);
      // A space at the start of a stretch of text with a place of its own is
      // not always kept, so it is stepped over instead.
      const lead = /^\s*/.exec(text)![0];
      const dx = lead && lead !== text ? metrics.measure(lead, own).width : 0;
      const dy =
        run.script === "sup"
          ? -RAISE * font.size
          : run.script === "sub"
            ? LOWER * font.size
            : 0;
      const lines = [
        ...(run.underline ? ["underline"] : []),
        ...(run.strike ? ["line-through"] : []),
      ];
      words +=
        `<tspan x="${n(x + dx)}" y="${n(baseline + dy)}" text-anchor="start"` +
        (own.size !== font.size ? ` font-size="${n(own.size)}"` : "") +
        (run.code ? ` font-family="${esc(own.family)}"` : "") +
        (run.bold ? ` font-weight="700"` : "") +
        (run.italic ? ` font-style="italic"` : "") +
        (lines.length ? ` text-decoration="${lines.join(" ")}"` : "") +
        `${paint}>${esc(text.trim())}</tspan>`;
    }
    x += w;
  }
  return { behind, words, drawn };
}
