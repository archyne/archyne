/**
 * XY charts on the canvas: Mermaid's `xychart`, laid out by Mermaid's own
 * chart builder (see `render/xychart.ts`) and edited in its lines
 * (`model/xychart.ts`).
 *
 * Each value is a node — a bar, or a point on a line — picked, given
 * another value (typed, or dragged along the value axis), its category
 * renamed, a category added after it, moved one place along the axis or
 * deleted with its values in every series. Canvas ids are the series' line
 * and the row: `xy5-2` is the third value of the series written on line 5.
 */
import type { AnyNode, FlowEdge, XyPictureData, XyPointData } from "../types";
import type { FamilyEdit } from "../families";
import {
  addRow,
  addSeries,
  axis,
  coloursOf,
  moveRow,
  numberOf,
  plainNumber,
  readXy,
  removeRow,
  rowCount,
  series,
  withCategory,
  withCell,
  withColours,
  writeXy,
  type SeriesKind,
} from "../xychart";
import { XY_DOT, xyLaid, xyValueAt, type XyPlotIn } from "../../render/xychart";

export interface XyDoc {
  code: string;
}

export const xyId = (line: number, row: number) => `xy${line}-${row}`;

interface XyDb {
  setTmpSVGG?(g: unknown): void;
  getDrawableElem(): Parameters<typeof xyLaid>[0];
  getXYChartData(): {
    plots: Array<XyPlotIn & { title: string; data: Array<[string | number, number]> }>;
  };
  getChartConfig(): { width: number; height: number; chartOrientation: string };
}

/** The smallest a bar's box is, so a bar at nought can still be picked. */
const THIN = 6;

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as XyDb;
  // Text measured by character count, not by a drawing surface: the same
  // layout in the browser, in tests and in the renderer.
  d.setTmpSVGG?.(undefined);
  const data = d.getXYChartData();
  const config = d.getChartConfig();
  const horizontal = config.chartOrientation === "horizontal";
  const laid = xyLaid(d.getDrawableElem(), data.plots, horizontal);
  const lines = readXy(code);
  const written = series(lines);
  const editable =
    written.length === data.plots.length &&
    written.every((w, k) => w.series.type === data.plots[k].type);
  const named = axis(lines, "x").categories !== null;
  const own = coloursOf(code, data.plots.length);
  const doc: XyDoc = { code };
  // How many values each row has drawn, to know a row deleted from one missing.
  const drawn: number[] = [];
  data.plots.forEach((_, k) => {
    const count = Math.max(laid.plots[k].rects.length, laid.plots[k].points.length);
    for (let r = 0; r < count; r++) drawn[r] = (drawn[r] ?? 0) + 1;
  });
  const nodes: AnyNode[] = [
    {
      id: "xy-picture",
      type: "xypicture",
      position: { x: 0, y: 0 },
      width: config.width,
      height: config.height,
      style: { width: config.width, height: config.height },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: "",
        back: laid.back,
        scale: laid.scale,
        horizontal,
        editable,
        drawn,
        own,
        doc,
      } satisfies XyPictureData & { doc: XyDoc },
    } as AnyNode,
  ];
  data.plots.forEach((plot, k) => {
    const line = editable ? written[k].index : -1;
    const at = laid.plots[k];
    const point = (row: number): XyPointData & { doc: XyDoc } => ({
      label: String(plot.data[row]?.[0] ?? row + 1),
      value: plot.data[row]?.[1] ?? 0,
      line,
      row,
      series: plot.title,
      plot: k,
      own: own[k],
      horizontal,
      pin: 0,
      rx: 0,
      ry: 0,
      rw: 0,
      rh: 0,
      named,
      editable: editable && Boolean(laid.scale),
      doc,
    });
    const id = (row: number) => (line >= 0 ? xyId(line, row) : `xys${k}-${row}`);
    if (plot.type === "bar") {
      at.rects.forEach((r, row) => {
        // The box round the bar: as the bar, never thinner than THIN, grown
        // away from the value's end so that end stays where it is.
        const w = horizontal ? Math.max(r.w, THIN) : r.w;
        const h = horizontal ? r.h : Math.max(r.h, THIN);
        const x = r.x;
        const y = horizontal ? r.y : r.y + r.h - h;
        nodes.push({
          id: id(row),
          type: "xybar",
          position: { x, y },
          width: w,
          height: h,
          style: { width: w, height: h },
          ...(line < 0 ? { draggable: false, deletable: false } : {}),
          data: {
            ...point(row),
            pin: horizontal ? r.x + r.w - x : r.y - y,
            rx: r.x - x,
            ry: r.y - y,
            rw: r.w,
            rh: r.h,
          },
        } as AnyNode);
      });
      return;
    }
    nodes.push({
      id: `xy-line-${k}`,
      type: "xyline",
      position: { x: 0, y: 0 },
      width: config.width,
      height: config.height,
      style: { width: config.width, height: config.height },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: { label: "", path: at.path, plot: k, own: own[k] },
    } as AnyNode);
    at.points.forEach(([px, py], row) => {
      nodes.push({
        id: id(row),
        type: "xypoint",
        position: { x: px - XY_DOT, y: py - XY_DOT },
        width: XY_DOT * 2,
        height: XY_DOT * 2,
        style: { width: XY_DOT * 2, height: XY_DOT * 2 },
        ...(line < 0 ? { draggable: false, deletable: false } : {}),
        data: { ...point(row), pin: XY_DOT },
      } as AnyNode);
    });
  });
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

const isValue = (n: AnyNode) => n.type === "xybar" || n.type === "xypoint";

function written(nodes: AnyNode[]): { code: string; drop: number[] } {
  const doc = nodes.map((n) => n.data.doc as XyDoc | undefined).find(Boolean);
  if (!doc) return { code: "xychart-beta\n", drop: [] };
  const picture = nodes.find((n) => n.type === "xypicture")?.data as XyPictureData | undefined;
  if (!picture?.editable) return { code: doc.code, drop: [] };
  let lines = readXy(doc.code);
  const values = nodes.filter(isValue).map((n) => n.data as XyPointData);
  const cats = axis(lines, "x").categories;
  if (cats) {
    for (const v of values) {
      const label = v.label.replace(/[\r\n]+/g, " ").trim();
      if (label && cats[v.row] !== undefined && label !== cats[v.row])
        lines = withCategory(lines, v.row, label);
    }
  }
  // A row is gone when one of its values is: a category goes with its value
  // in every series.
  const kept = new Map<number, number>();
  for (const v of values) kept.set(v.row, (kept.get(v.row) ?? 0) + 1);
  const drop = picture.drawn.flatMap((count, r) => ((kept.get(r) ?? 0) < count ? [r] : []));
  for (const r of [...drop].reverse()) lines = removeRow(lines, r);
  const code = writeXy(lines);
  const own = picture.own ?? [];
  const had = coloursOf(code, own.length);
  const same = own.every((c, k) => c === had[k]);
  return { code: same ? code : withColours(code, own), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as XyDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { code, drop } = written(nodes);
  const lines = readXy(doc.code);
  const now = series(readXy(code));
  const rows = rowCount(lines);
  series(lines).forEach(({ index }, k) => {
    let gone = 0;
    for (let r = 0; r < rows; r++) {
      if (drop.includes(r)) gone++;
      else ids.set(xyId(index, r), xyId(now[k].index, r - gone));
    }
  });
  return ids;
}

/* ---------- edits ---------- */

const picked_ = (n: AnyNode | null) =>
  n && isValue(n) && (n.data as XyPointData).editable ? (n.data as XyPointData) : null;

function fresh(code: string): string {
  const taken = new Set(axis(readXy(code), "x").categories ?? []);
  if (!taken.has("New")) return "New";
  for (let i = 2; ; i++) if (!taken.has(`New ${i}`)) return `New ${i}`;
}

/** A category after the value picked (else last), or a new series of bars or a line. */
export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const lines = readXy(code);
  const found = series(lines);
  if (what === "bar" || what === "line") {
    const next = addSeries(lines, what as SeriesKind);
    const at = (found.at(-1)?.index ?? lines.length - 1) + 1;
    return { code: writeXy(next), select: xyId(at, 0) };
  }
  const p = picked_(picked);
  const after = p ? p.row : rowCount(lines) - 1;
  const line = p ? p.line : found[0]?.index;
  if (line === undefined) return null;
  return { code: writeXy(addRow(lines, after, fresh(code))), select: xyId(line, after + 1) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const p = picked_(picked);
  if (!p) return null;
  const lines = readXy(code);
  const other = p.row + delta;
  if (other < 0 || other >= rowCount(lines)) return null;
  return { code: writeXy(moveRow(lines, p.row, delta)), select: xyId(p.line, other) };
}

/** A value, rewritten in its series' line. */
export function withValue(
  code: string,
  line: number,
  row: number,
  value: string,
): FamilyEdit | null {
  if (numberOf(value) === null) return null;
  return { code: writeXy(withCell(readXy(code), line, row, value)), select: xyId(line, row) };
}

/** Dragged along the value axis: the value where its end (or middle) came to rest. */
export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | null {
  const p = picked_(node);
  const picture = nodes.find((n) => n.type === "xypicture")?.data as XyPictureData | undefined;
  const scale = picture?.scale;
  if (!p || !scale) return null;
  const raw = xyValueAt(scale, (p.horizontal ? at.x : at.y) + p.pin);
  const lines = readXy(code);
  const s = lines[p.line];
  if (s?.kind !== "series") return null;
  // As fine as the values written, and no finer than a tenth of a tick.
  const whole = s.values.every((v) => /^-?\d+$/.test(v.trim())) && scale.step >= 1;
  const unit = whole ? 1 : scale.step / 10 || 0.1;
  const places = Math.max(0, -Math.floor(Math.log10(unit) + 1e-9));
  let value = Math.round(raw / unit) * unit;
  const y = axis(lines, "y");
  const lo = numberOf(y.min);
  const hi = numberOf(y.max);
  if (lo !== null && hi !== null)
    value = Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), value));
  const text = plainNumber(value.toFixed(places));
  if (numberOf(text) === numberOf(s.values[p.row] ?? "")) return null;
  return withValue(code, p.line, p.row, text);
}
