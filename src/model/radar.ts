/**
 * A radar chart's axes and curves, as a table: a row per axis, a column per
 * curve.
 *
 *     radar-beta
 *       title Grades
 *       axis m["Math"], s["Science"], e["English"]
 *       curve a["Alice"]{85, 90, 80}
 *       curve b["Bob"]{ m: 70, s: 75, e: 85 }
 *       max 100
 *
 * An axis or a curve is `id` or `id["Label"]`, several to a line if the file
 * likes. A curve's values are in axis order, or keyed by axis id; each keeps
 * the form it was written in. Read from the text like the other charts'
 * editors (see `model/pie.ts`): a change rewrites the lines it touches, and
 * comments, options and every other line stay as they were.
 *
 * Mermaid's lexer takes no sign and no exponent, so a value is written as a
 * plain number of zero or more; a label's double quotes are made curly.
 */

import { carried, scaleAt, type Stood } from "./partColours";
import { tableCells } from "./tableCells";

export interface RadarAxis {
  id: string;
  label?: string;
}

export interface RadarCurve extends Stood {
  id: string;
  label?: string;
  /** In axis order; shorter than the axes when the file gave fewer. */
  values: string[];
  /** Written `{ m: 1, s: 2 }` rather than `{1, 2}`. */
  keyed: boolean;
}

export type RadarLine =
  | { kind: "axes"; indent: string; items: RadarAxis[]; raw: string }
  | { kind: "curves"; indent: string; items: RadarCurve[]; raw: string }
  | { kind: "other"; raw: string };

const ENTRY = /\s*([\w-]+)\s*(?:\[\s*"([^"]*)"\s*\])?\s*/y;

/** `id`, `id["Label"]`, comma-separated; null when the text is not that. */
function readAxes(text: string): RadarAxis[] | null {
  const items: RadarAxis[] = [];
  let at = 0;
  for (;;) {
    ENTRY.lastIndex = at;
    const m = ENTRY.exec(text);
    if (!m) return null;
    items.push({ id: m[1], ...(m[2] !== undefined ? { label: m[2] } : {}) });
    at = ENTRY.lastIndex;
    if (at >= text.length) return items;
    if (text[at] !== ",") return null;
    at++;
  }
}

/** Curves with their raw values (positional, or keyed by axis id); resolved once all axes are known. */
interface RawCurve {
  id: string;
  label?: string;
  values: string[];
  keys: string[] | null;
}

function readCurves(text: string): RawCurve[] | null {
  const items: RawCurve[] = [];
  let at = 0;
  for (;;) {
    ENTRY.lastIndex = at;
    const m = ENTRY.exec(text);
    if (!m || text[ENTRY.lastIndex] !== "{") return null;
    const close = text.indexOf("}", ENTRY.lastIndex);
    if (close < 0) return null;
    const body = text.slice(ENTRY.lastIndex + 1, close).trim();
    const parts = body ? body.split(",").map((p) => p.trim()) : [];
    const keyed = parts.length > 0 && parts.every((p) => p.includes(":"));
    items.push({
      id: m[1],
      ...(m[2] !== undefined ? { label: m[2] } : {}),
      values: parts.map((p) => (keyed ? p.slice(p.indexOf(":") + 1).trim() : p)),
      keys: keyed ? parts.map((p) => p.slice(0, p.indexOf(":")).trim()) : null,
    });
    at = close + 1;
    while (text[at] === " ") at++;
    if (at >= text.length) return items;
    if (text[at] !== ",") return null;
    at++;
  }
}

export function readRadar(code: string): RadarLine[] {
  const raws = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const pending: Array<{ at: number; indent: string; curves: RawCurve[] }> = [];
  const lines: RadarLine[] = raws.map((raw, at): RadarLine => {
    const m = /^(\s*)(axis|curve)\s+(.*?)\s*$/.exec(raw);
    if (!m) return { kind: "other", raw };
    if (m[2] === "axis") {
      const items = readAxes(m[3]);
      return items ? { kind: "axes", indent: m[1], items, raw } : { kind: "other", raw };
    }
    const curves = readCurves(m[3]);
    if (!curves) return { kind: "other", raw };
    pending.push({ at, indent: m[1], curves });
    return { kind: "other", raw };
  });
  const axisIds = axes(lines).map((a) => a.id);
  const among = pending.reduce((sum, p) => sum + p.curves.length, 0);
  let place = 0;
  for (const { at, indent, curves } of pending) {
    lines[at] = {
      kind: "curves",
      indent,
      raw: raws[at],
      items: curves.map((c) => ({
        id: c.id,
        ...(c.label !== undefined ? { label: c.label } : {}),
        place: place++,
        among,
        keyed: c.keys !== null,
        values: c.keys ? axisIds.map((id) => c.values[c.keys!.indexOf(id)] ?? "") : c.values,
      })),
    };
  }
  return lines;
}

/** The file again. The curves left have kept their colours. */
export function writeRadar(lines: RadarLine[]): string {
  return carried(lines.map((l) => l.raw).join("\n") + "\n", scaleAt, curves(lines));
}

export function axes(lines: RadarLine[]): RadarAxis[] {
  return lines.flatMap((l) => (l.kind === "axes" ? l.items : []));
}

export function curves(lines: RadarLine[]): RadarCurve[] {
  return lines.flatMap((l) => (l.kind === "curves" ? l.items : []));
}

/* ---------- writing ---------- */

export function valueOf(value: string): number | null {
  const v = Number(value.trim().replace(/^(\d+),(\d+)$/, "$1.$2"));
  return value.trim() !== "" && Number.isFinite(v) ? v : null;
}

/** A value as Mermaid's lexer takes it: digits and a point, never below zero. */
export function plainValue(value: string): string {
  const text = value.trim().replace(/^(\d+),(\d+)$/, "$1.$2");
  if (/^\d+(\.\d+)?$/.test(text)) return text;
  const v = valueOf(text);
  if (v === null || v <= 0) return "0";
  return v.toFixed(10).replace(/\.?0+$/, "") || "0";
}

function entry(item: { id: string; label?: string }): string {
  return item.label === undefined
    ? item.id
    : `${item.id}["${item.label.replace(/\n/g, " ").replace(/"/g, "”")}"]`;
}

function axesLine(indent: string, items: RadarAxis[]): string {
  return `${indent}axis ${items.map(entry).join(", ")}`;
}

function curvesLine(indent: string, items: RadarCurve[], axisIds: string[]): string {
  const body = (c: RadarCurve) => {
    const values = c.values.map(plainValue);
    return c.keyed
      ? `{ ${axisIds.map((id, i) => `${id}: ${values[i] ?? "0"}`).join(", ")} }`
      : `{${values.join(", ")}}`;
  };
  return `${indent}curve ${items.map((c) => entry(c) + body(c)).join(", ")}`;
}

/** Every line rewritten that `touched` says changed, from its items. */
function rewrite(lines: RadarLine[], touched: Set<RadarLine>): RadarLine[] {
  const ids = axes(lines).map((a) => a.id);
  return lines.flatMap((l): RadarLine[] => {
    if (!touched.has(l) || l.kind === "other") return [l];
    if (l.items.length === 0) return [];
    if (l.kind === "axes") return [{ ...l, raw: axesLine(l.indent, l.items) }];
    return [{ ...l, raw: curvesLine(l.indent, l.items, ids) }];
  });
}

/** An id like the label, unused by any axis or curve. */
function freshId(lines: RadarLine[], label: string, fallback: string): string {
  const used = new Set([...axes(lines), ...curves(lines)].map((i) => i.id));
  const base =
    label
      .normalize("NFKD")
      .replace(/[^\w]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase()
      .replace(/^(\d)/, "_$1")
      .slice(0, 16) || fallback;
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}${n}`;
  return id;
}

export function withAxisLabel(lines: RadarLine[], index: number, label: string): RadarLine[] {
  let k = 0;
  const touched = new Set<RadarLine>();
  const next = lines.map((l) => {
    if (l.kind !== "axes") return l;
    const items = l.items.map((a) =>
      k++ === index ? { ...a, label: label.trim() || a.id } : a,
    );
    if (items.every((a, i) => a === l.items[i])) return l;
    const n = { ...l, items };
    touched.add(n);
    return n;
  });
  return rewrite(next, touched);
}

/** A new axis after the last, and a 0 for it in every curve. */
export function addAxis(lines: RadarLine[], label: string): RadarLine[] {
  const axis = { id: freshId(lines, label, "axis"), label };
  const lastAxes = lines.map((l) => l.kind).lastIndexOf("axes");
  const touched = new Set<RadarLine>();
  let next: RadarLine[];
  if (lastAxes >= 0) {
    const l = lines[lastAxes] as Extract<RadarLine, { kind: "axes" }>;
    const n = { ...l, items: [...l.items, axis] };
    touched.add(n);
    next = lines.map((x, i) => (i === lastAxes ? n : x));
  } else {
    const header = Math.max(
      0,
      lines.findIndex((l) => /^\s*radar-beta\b/.test(l.raw)),
    );
    const n: RadarLine = { kind: "axes", indent: "  ", items: [axis], raw: "" };
    touched.add(n);
    next = [...lines.slice(0, header + 1), n, ...lines.slice(header + 1)];
  }
  const count = axes(next).length;
  const padded = next.map((l) => {
    if (l.kind !== "curves") return l;
    const n = {
      ...l,
      items: l.items.map((c) => ({
        ...c,
        values: [...c.values, ...Array(Math.max(0, count - c.values.length)).fill("0")],
      })),
    };
    touched.add(n);
    return n;
  });
  return rewrite(padded, touched);
}

/** An axis gone, and its value from every curve. */
export function removeAxis(lines: RadarLine[], index: number): RadarLine[] {
  let k = 0;
  const touched = new Set<RadarLine>();
  const next = lines.map((l) => {
    if (l.kind === "axes") {
      const items = l.items.filter(() => k++ !== index);
      if (items.length === l.items.length) return l;
      const n = { ...l, items };
      touched.add(n);
      return n;
    }
    if (l.kind === "curves") {
      const n = {
        ...l,
        items: l.items.map((c) => ({ ...c, values: c.values.filter((_, i) => i !== index) })),
      };
      touched.add(n);
      return n;
    }
    return l;
  });
  return rewrite(next, touched);
}

/** A curve, by its place among all of them, changed. */
export function withCurve(
  lines: RadarLine[],
  index: number,
  patch: Partial<Pick<RadarCurve, "label" | "values">>,
): RadarLine[] {
  let k = 0;
  const touched = new Set<RadarLine>();
  const next = lines.map((l) => {
    if (l.kind !== "curves") return l;
    const items = l.items.map((c) => (k++ === index ? { ...c, ...patch } : c));
    if (items.every((c, i) => c === l.items[i])) return l;
    const n = { ...l, items };
    touched.add(n);
    return n;
  });
  return rewrite(next, touched);
}

export function withValue(
  lines: RadarLine[],
  curve: number,
  axis: number,
  value: string,
): RadarLine[] {
  const c = curves(lines)[curve];
  if (!c) return lines;
  const values = [...c.values];
  while (values.length <= axis) values.push("0");
  values[axis] = plainValue(value);
  return withCurve(lines, curve, { values });
}

/** A new curve on a line of its own after the last, 0 on every axis. */
export function addCurve(lines: RadarLine[], label: string): RadarLine[] {
  const ids = axes(lines).map((a) => a.id);
  const curve: RadarCurve = {
    id: freshId(lines, label, "curve"),
    label,
    values: ids.map(() => "0"),
    keyed: false,
  };
  const last = Math.max(
    lines.map((l) => l.kind).lastIndexOf("curves"),
    lines.map((l) => l.kind).lastIndexOf("axes"),
  );
  const indent =
    (lines.find((l) => l.kind === "curves" || l.kind === "axes") as { indent?: string })
      ?.indent ?? "  ";
  const line: RadarLine = {
    kind: "curves",
    indent,
    items: [curve],
    raw: curvesLine(indent, [curve], ids),
  };
  const at = last >= 0 ? last + 1 : lines.length;
  return [...lines.slice(0, at), line, ...lines.slice(at)];
}

/** Axis `index` swapped with the one before (-1) or after (+1), its value in every curve with it. */
export function moveAxis(lines: RadarLine[], index: number, delta: -1 | 1): RadarLine[] {
  const all = axes(lines);
  const other = index + delta;
  if (other < 0 || other >= all.length || !all[index]) return lines;
  let k = 0;
  const touched = new Set<RadarLine>();
  const next = lines.map((l) => {
    if (l.kind === "axes") {
      let changed = false;
      const items = l.items.map((a) => {
        const i = k++;
        if (i !== index && i !== other) return a;
        changed = true;
        return all[i === index ? other : index];
      });
      if (!changed) return l;
      const n = { ...l, items };
      touched.add(n);
      return n;
    }
    if (l.kind === "curves") {
      const n = {
        ...l,
        items: l.items.map((c) => {
          const values = [...c.values];
          while (values.length <= Math.max(index, other)) values.push("0");
          [values[index], values[other]] = [values[other], values[index]];
          return { ...c, values };
        }),
      };
      touched.add(n);
      return n;
    }
    return l;
  });
  return rewrite(next, touched);
}

/** A new axis right after axis `after`, a 0 for it in every curve. */
export function insertAxis(lines: RadarLine[], after: number, label: string): RadarLine[] {
  let next = addAxis(lines, label);
  for (let i = axes(next).length - 1; i > after + 1; i--) next = moveAxis(next, i, -1);
  return next;
}

export function removeCurve(lines: RadarLine[], index: number): RadarLine[] {
  let k = 0;
  const touched = new Set<RadarLine>();
  const next = lines.map((l) => {
    if (l.kind !== "curves") return l;
    const items = l.items.filter(() => k++ !== index);
    if (items.length === l.items.length) return l;
    const n = { ...l, items };
    touched.add(n);
    return n;
  });
  return rewrite(next, touched);
}

/* ---------- title and options ---------- */

type Option = "title" | "max" | "min" | "ticks" | "graticule" | "showLegend";
const ORDER: Option[] = ["title"];

export function option(lines: RadarLine[], key: Option): string {
  for (const l of lines) {
    const m = l.kind === "other" ? new RegExp(`^\\s*${key}\\s+(.*?)\\s*$`).exec(l.raw) : null;
    if (m) return m[1].replace(/^"(.*)"$/, "$1");
  }
  return "";
}

/** Set an option where it is written; a new title after the header, others at the end; empty removes. */
export function withOption(lines: RadarLine[], key: Option, value: string): RadarLine[] {
  const v = value.replace(/\n/g, " ").trim();
  const re = new RegExp(`^\\s*${key}\\b`);
  const at = lines.findIndex((l) => l.kind === "other" && re.test(l.raw));
  if (at >= 0) {
    if (!v) return lines.filter((_, i) => i !== at);
    const indent = /^\s*/.exec(lines[at].raw)![0];
    return lines.map((l, i) => (i === at ? { kind: "other", raw: `${indent}${key} ${v}` } : l));
  }
  if (!v) return lines;
  const indent =
    (lines.find((l) => l.kind === "curves" || l.kind === "axes") as { indent?: string })
      ?.indent ?? "  ";
  const line: RadarLine = { kind: "other", raw: `${indent}${key} ${v}` };
  if (ORDER.includes(key)) {
    const header = Math.max(
      0,
      lines.findIndex((l) => /^\s*radar-beta\b/.test(l.raw)),
    );
    return [...lines.slice(0, header + 1), line, ...lines.slice(header + 1)];
  }
  return [...lines, line];
}

/** The scale the chart is drawn on: its `min` and `max`, else 0 and the largest value. */
export function scale(lines: RadarLine[]): { min: number; max: number } {
  const min = valueOf(option(lines, "min")) ?? 0;
  const largest = Math.max(
    0,
    ...curves(lines).flatMap((c) => c.values.map((v) => valueOf(v) ?? 0)),
  );
  const max = valueOf(option(lines, "max")) ?? largest;
  return { min, max: max > min ? max : min + 1 };
}

/* ---------- pasting ---------- */

export interface PastedRadar {
  axes: string[];
  names: string[];
  columns: string[][];
}

/**
 * A table from a spreadsheet: the axes down the first column, a curve in
 * each other; a first row whose cells past the first are not numbers names
 * the curves.
 */
export function parseTable(text: string): PastedRadar | null {
  const cells = tableCells(text);
  if (cells.length === 0) return null;
  const width = Math.max(...cells.map((r) => r.length));
  if (width < 2) return null;
  // `valueOf` reads a decimal comma, which only a quoted CSV cell can hold.
  const num = (c: string | undefined) => valueOf(c ?? "") !== null;
  const header = cells[0].slice(1).some((c) => c !== "" && !num(c));
  const body = header ? cells.slice(1) : cells;
  if (body.length === 0) return null;
  const names = Array.from({ length: width - 1 }, (_, k) =>
    header ? cells[0][k + 1] || `Curve ${k + 1}` : `Curve ${k + 1}`,
  );
  return {
    axes: body.map((r) => r[0] || "Axis"),
    names,
    columns: names.map((_, k) => body.map((r) => plainValue(r[k + 1] ?? "0"))),
  };
}

/** The axes and curves replaced by a pasted table: one axis line, a curve per line. */
export function replaceTable(lines: RadarLine[], table: PastedRadar): RadarLine[] {
  const first = lines.findIndex((l) => l.kind === "axes" || l.kind === "curves");
  const indent = (lines[first] as { indent?: string } | undefined)?.indent ?? "  ";
  const kept = lines.filter((l) => l.kind === "other");
  const at =
    first >= 0
      ? lines.slice(0, first).length
      : Math.max(
          0,
          kept.findIndex((l) => /^\s*radar-beta\b/.test(l.raw)),
        ) + 1;
  let fresh: RadarLine[] = [];
  const blank: RadarLine[] = [{ kind: "other", raw: "radar-beta" }];
  for (const label of table.axes) fresh = addAxis([...blank, ...fresh], label).slice(1);
  const axisLine = fresh[0] as Extract<RadarLine, { kind: "axes" }>;
  fresh = [{ ...axisLine, indent, raw: axesLine(indent, axisLine.items) }];
  for (const [k, name] of table.names.entries()) {
    fresh = addCurve([...blank, ...fresh], name).slice(1);
    const last = fresh.length - 1;
    fresh = withCurve([...blank, ...fresh], k, { values: table.columns[k] }).slice(1);
    const line = fresh[last] as Extract<RadarLine, { kind: "curves" }>;
    fresh[last] = {
      ...line,
      indent,
      raw: curvesLine(
        indent,
        line.items,
        axisLine.items.map((a) => a.id),
      ),
    };
  }
  return [...kept.slice(0, at), ...fresh, ...kept.slice(at)];
}
