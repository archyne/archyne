/**
 * An XY chart — bars and lines over categories — as a table: a row per
 * category on the x axis, a column per series.
 *
 * Read from the text, like a pie chart's slices (see `model/pie.ts`): the
 * lines that hold what changed are rewritten, and every other line —
 * comments, the header's own spelling, a series nobody touched — is kept as
 * it was.
 *
 *     xychart-beta horizontal
 *       title "Sales"
 *       x-axis "Month" [jan, feb, mar]      (or a range: x-axis "Day" 1 --> 30)
 *       y-axis "Revenue" 0 --> 100
 *       bar "2025" [10, 20, 30]
 *       line [5, 25, 35]
 *
 * Mermaid's lexer is strict, and what it would refuse is written so it
 * accepts it: numbers as digits with an optional sign and point (no
 * exponent), text holding anything but letters, digits and a few marks
 * quoted, and a double quote inside quotes — which it has no escape for —
 * turned curly.
 */

import { xyColour } from "../render/xychart";
import { drawingOf } from "./drawingTheme";
import { safeColour, type Stood } from "./partColours";
import { setting, withSettingAt } from "./settings";
import { tableCells } from "./tableCells";

export type SeriesKind = "bar" | "line";

export interface XyOther {
  kind: "other";
  raw: string;
}

export interface XySeries extends Stood {
  kind: "series";
  type: SeriesKind;
  name: string;
  values: string[];
  indent: string;
  raw: string;
}

export type XyLine = XyOther | XySeries;

const SERIES = /^(\s*)(bar|line)\b\s*(?:"([^"]*)")?\s*\[(.*)\]\s*$/;

export function readXy(code: string): XyLine[] {
  let place = 0;
  const lines = code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): XyLine => {
      const m = SERIES.exec(raw);
      if (!m) return { kind: "other", raw };
      return {
        kind: "series",
        indent: m[1],
        type: m[2] as SeriesKind,
        name: m[3] ?? "",
        values: splitList(m[4]),
        raw,
        place: place++,
      };
    });
  return lines.map((l) => (l.kind === "series" ? { ...l, among: place } : l));
}

/** The file again. The series left have kept their colours. */
export function writeXy(lines: XyLine[]): string {
  const code = lines.map((l) => l.raw).join("\n") + "\n";
  const parts = series(lines).map((s) => s.series);
  const among = parts.find((p) => p.among)?.among;
  if (among === undefined || parts.every((p, k) => p.place === k || p.place === undefined)) {
    if (among === undefined || parts.length >= among) return code;
  }
  const had = coloursOf(code, among);
  return withColours(
    code,
    parts.map((p) => (p.place === undefined ? undefined : had[p.place])),
  );
}

/* ---------- its series' colours ---------- */

const PALETTE = ["themeVariables", "xyChart", "plotColorPalette"];

const palette = (code: string) =>
  code.includes("plotColorPalette")
    ? (setting(code, PALETTE) ?? "").split(",").map((c) => safeColour(c.trim()))
    : [];

/** The colour the `k`th series has when it was given none. */
const usual = (code: string, k: number) => xyColour(k, drawingOf(code)?.theme ?? "light");

/** The colour each of `count` series was given, where it was one of its own. */
export function coloursOf(code: string, count: number): Array<string | undefined> {
  const said = palette(code);
  return Array.from({ length: count }, (_, k) =>
    said[k] === usual(code, k) ? undefined : said[k],
  );
}

/** Mermaid has them in one list, so a series with none of its own is written too. */
export function withColours(code: string, own: Array<string | undefined>): string {
  const list = own.some(Boolean) ? own.map((c, k) => c ?? usual(code, k)).join(", ") : null;
  return withSettingAt(code, PALETTE, list);
}

/** The items of a `[…]` list, quotes taken off; commas inside quotes kept. */
function splitList(text: string): string[] {
  const items: string[] = [];
  const re = /\s*("([^"]*)"|[^,]*)\s*(,|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m[0] !== "") {
    items.push(m[2] ?? m[1].trim());
    if (!m[3]) break;
  }
  return text.trim() === "" ? [] : items;
}

const unquote = (text: string) => text.trim().replace(/^"(.*)"$/, "$1");

/** A number as Mermaid's lexer takes it: an optional sign, digits, an optional point. */
export function plainNumber(value: string): string {
  const text = value.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2");
  if (/^-?\d+(\.\d+)?$/.test(text)) return text;
  const v = Number(text);
  if (text === "" || !Number.isFinite(v)) return "0";
  return v.toFixed(10).replace(/\.?0+$/, "") || "0";
}

export function numberOf(value: string): number | null {
  const v = Number(value.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2"));
  return value.trim() !== "" && Number.isFinite(v) ? v : null;
}

/** Text that may stand bare: letters, digits and a few marks, nothing that starts syntax. */
const BARE = /^[\p{L}\p{N}][\p{L}\p{N} _.&+/-]*$/u;

/** Text in quotes, its own double quotes — which Mermaid cannot escape — made curly. */
function quoted(text: string): string {
  return `"${text.replace(/\n/g, " ").trim().replace(/"/g, "”")}"`;
}

function item(text: string): string {
  const t = text.replace(/\n/g, " ").trim();
  return t && BARE.test(t) ? t : quoted(t || " ");
}

/* ---------- reading the settings ---------- */

function find(lines: XyLine[], re: RegExp): { index: number; m: RegExpExecArray } | null {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].kind === "other" ? re.exec(lines[i].raw) : null;
    if (m) return { index: i, m };
  }
  return null;
}

const HEADER = /^(\s*)(xychart(?:-beta)?)\b\s*(horizontal|vertical)?\s*$/;
const TITLE = /^\s*title\s+(.*)$/;
const AXIS = (which: "x" | "y") => new RegExp(`^\\s*${which}-axis\\b\\s*(.*)$`);

export function isHorizontal(lines: XyLine[]): boolean {
  return find(lines, HEADER)?.m[3] === "horizontal";
}

export function title(lines: XyLine[]): string {
  return unquote(find(lines, TITLE)?.m[1] ?? "");
}

export interface Axis {
  title: string;
  /** The x axis's categories, when it has them rather than a range. */
  categories: string[] | null;
  min: string;
  max: string;
}

function parseAxis(rest: string): Axis {
  const list = /^(.*?)\s*\[(.*)\]\s*$/.exec(rest);
  if (list)
    return { title: unquote(list[1]), categories: splitList(list[2]), min: "", max: "" };
  const range = /^(.*?)\s*(-?\d+(?:\.\d+)?)\s*-->\s*(-?\d+(?:\.\d+)?)\s*$/.exec(rest);
  if (range)
    return { title: unquote(range[1]), categories: null, min: range[2], max: range[3] };
  return { title: unquote(rest), categories: null, min: "", max: "" };
}

export function axis(lines: XyLine[], which: "x" | "y"): Axis {
  const at = find(lines, AXIS(which));
  return at ? parseAxis(at.m[1]) : { title: "", categories: null, min: "", max: "" };
}

export function series(lines: XyLine[]): Array<{ index: number; series: XySeries }> {
  return lines.flatMap((l, index) => (l.kind === "series" ? [{ index, series: l }] : []));
}

/* ---------- writing the settings ---------- */

function setLine(lines: XyLine[], re: RegExp, raw: string | null, order: number): XyLine[] {
  const at = find(lines, re);
  if (at) {
    if (raw === null) return lines.filter((_, i) => i !== at.index);
    const indent = /^\s*/.exec(lines[at.index].raw)![0];
    return lines.map((l, i) => (i === at.index ? { kind: "other", raw: indent + raw } : l));
  }
  if (raw === null) return lines;
  // After the header and whichever of title, x-axis, y-axis come before it.
  const before = [HEADER, TITLE, AXIS("x"), AXIS("y")]
    .slice(0, order)
    .map((r) => find(lines, r)?.index ?? -1)
    .reduce((a, b) => Math.max(a, b), -1);
  const indent = series(lines)[0]?.series.indent ?? "  ";
  const line: XyOther = { kind: "other", raw: indent + raw };
  return [...lines.slice(0, before + 1), line, ...lines.slice(before + 1)];
}

export function withHorizontal(lines: XyLine[], horizontal: boolean): XyLine[] {
  const at = find(lines, HEADER);
  if (!at) return lines;
  const raw = `${at.m[1]}${at.m[2]}${horizontal ? " horizontal" : ""}`;
  return lines.map((l, i) => (i === at.index ? { kind: "other", raw } : l));
}

export function withTitle(lines: XyLine[], text: string): XyLine[] {
  const t = text.replace(/\n/g, " ").trim();
  return setLine(lines, TITLE, t ? `title ${item(t)}` : null, 1);
}

function axisLine(which: "x" | "y", a: Axis): string | null {
  const name = a.title.trim() ? ` ${quoted(a.title)}` : "";
  if (a.categories) return `${which}-axis${name} [${a.categories.map(item).join(", ")}]`;
  const range =
    a.min.trim() !== "" && a.max.trim() !== ""
      ? ` ${plainNumber(a.min)} --> ${plainNumber(a.max)}`
      : "";
  return name || range ? `${which}-axis${name}${range}` : null;
}

export function withAxis(lines: XyLine[], which: "x" | "y", patch: Partial<Axis>): XyLine[] {
  const next = { ...axis(lines, which), ...patch };
  return setLine(lines, AXIS(which), axisLine(which, next), which === "x" ? 2 : 3);
}

function seriesLine(s: Omit<XySeries, "kind" | "raw">): string {
  const name = s.name.trim() ? ` ${quoted(s.name)}` : "";
  return `${s.indent}${s.type}${name} [${s.values.map(plainNumber).join(", ")}]`;
}

export function withSeries(
  lines: XyLine[],
  index: number,
  patch: Partial<Pick<XySeries, "type" | "name" | "values">>,
): XyLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "series") return l;
    const next = { ...l, ...patch };
    return { ...next, raw: seriesLine(next) };
  });
}

/* ---------- the table ---------- */

/** How many rows the table has: the categories, else the longest series. */
export function rowCount(lines: XyLine[]): number {
  const cats = axis(lines, "x").categories;
  return cats ? cats.length : Math.max(0, ...series(lines).map((s) => s.series.values.length));
}

/** A new series at the end, one value per row. */
export function addSeries(lines: XyLine[], type: SeriesKind, name = ""): XyLine[] {
  const found = series(lines);
  const indent = found[0]?.series.indent ?? "  ";
  const fields = { type, name, values: Array(Math.max(1, rowCount(lines))).fill("0"), indent };
  const line: XySeries = { kind: "series", ...fields, raw: seriesLine(fields) };
  const at = (found.at(-1)?.index ?? lines.length - 1) + 1;
  return [...lines.slice(0, at), line, ...lines.slice(at)];
}

export function removeSeries(lines: XyLine[], index: number): XyLine[] {
  return lines.filter((_, i) => i !== index);
}

/** Every series with its values changed by `edit`, the rest of its line rewritten to match. */
function eachSeries(lines: XyLine[], edit: (values: string[]) => string[]): XyLine[] {
  return lines.map((l) =>
    l.kind === "series"
      ? { ...l, values: edit(l.values), raw: seriesLine({ ...l, values: edit(l.values) }) }
      : l,
  );
}

/** A row after `after` (-1 for the first): a category, and a 0 in every series. */
export function addRow(lines: XyLine[], after: number, category: string): XyLine[] {
  const at = after + 1;
  const insert = <T>(list: T[], v: T) => [...list.slice(0, at), v, ...list.slice(at)];
  const x = axis(lines, "x");
  const withCats = x.categories
    ? withAxis(lines, "x", { categories: insert(x.categories, category) })
    : lines;
  return eachSeries(withCats, (values) => insert(values, "0"));
}

export function removeRow(lines: XyLine[], row: number): XyLine[] {
  const x = axis(lines, "x");
  const drop = <T>(list: T[]) => list.filter((_, i) => i !== row);
  const withCats = x.categories
    ? withAxis(lines, "x", { categories: drop(x.categories) })
    : lines;
  return eachSeries(withCats, drop);
}

/** Swap row `row` with the one before (-1) or after (+1), across the categories and every series. */
export function moveRow(lines: XyLine[], row: number, delta: -1 | 1): XyLine[] {
  const other = row + delta;
  if (other < 0 || other >= rowCount(lines)) return lines;
  const swap = <T>(list: T[]) => {
    const next = [...list];
    [next[row], next[other]] = [next[other], next[row]];
    return next;
  };
  const x = axis(lines, "x");
  const withCats = x.categories
    ? withAxis(lines, "x", { categories: swap(x.categories) })
    : lines;
  return eachSeries(withCats, swap);
}

export function withCategory(lines: XyLine[], row: number, name: string): XyLine[] {
  const cats = axis(lines, "x").categories ?? [];
  return withAxis(lines, "x", { categories: cats.map((c, i) => (i === row ? name : c)) });
}

export function withCell(lines: XyLine[], index: number, row: number, value: string): XyLine[] {
  const s = lines[index];
  if (s?.kind !== "series") return lines;
  const values = [...s.values];
  while (values.length <= row) values.push("0");
  values[row] = plainNumber(value);
  return withSeries(lines, index, { values });
}

/* ---------- pasting a table ---------- */

export interface PastedTable {
  categories: string[];
  names: string[];
  columns: string[][];
}

/**
 * A table copied from a spreadsheet or a CSV: the first column the
 * categories, the others series; a first row whose cells past the first are
 * not numbers is their names. Cells split by tabs, else semicolons, else
 * commas; a decimal comma is read as a point where commas do not split.
 */
export function parseTable(text: string): PastedTable | null {
  const cells = tableCells(text);
  if (cells.length === 0) return null;
  const width = Math.max(...cells.map((r) => r.length));
  if (width < 2) return null;
  // `numberOf` reads a decimal comma, which a CSV cell holds only when quoted.
  const num = (c: string | undefined) => numberOf(c ?? "") !== null;
  const header = cells[0].slice(1).some((c) => c !== "" && !num(c));
  const body = header ? cells.slice(1) : cells;
  if (body.length === 0) return null;
  const names = Array.from({ length: width - 1 }, (_, k) =>
    header ? (cells[0][k + 1] ?? "") : "",
  );
  return {
    categories: body.map((r) => r[0] ?? ""),
    names,
    columns: names.map((_, k) =>
      body.map((r) => (num(r[k + 1]) ? plainNumber(r[k + 1] ?? "0") : "0")),
    ),
  };
}

/**
 * The chart's categories and series replaced by a pasted table. A series
 * keeps the kind of the one it replaces — bars stay bars — and new ones are
 * bars first, then lines.
 */
export function replaceTable(lines: XyLine[], table: PastedTable): XyLine[] {
  const old = series(lines).map((s) => s.series);
  const indent = old[0]?.indent ?? "  ";
  let next = withAxis(lines, "x", { categories: table.categories, min: "", max: "" });
  const at = series(next)[0]?.index ?? next.length;
  const before = next.slice(0, at).filter((l) => l.kind !== "series");
  const after = next.slice(at).filter((l) => l.kind !== "series");
  const fresh: XySeries[] = table.columns.map((values, k) => {
    const fields = {
      type: old[k]?.type ?? (k === 0 ? "bar" : "line"),
      name: table.names[k] ?? "",
      values,
      indent,
    };
    return { kind: "series", ...fields, raw: seriesLine(fields) };
  });
  next = [...before, ...fresh, ...after];
  return next;
}
