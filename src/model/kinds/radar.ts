/**
 * Radar charts on the canvas: Mermaid's `radar-beta`, drawn as Mermaid draws
 * it (see `render/radar.ts`) and edited in its lines (`model/radar.ts`).
 *
 * Each curve is a node — its shape, picked by its area, renamed or deleted —
 * and so is each of its values: the point it passes through on an axis,
 * dragged along that axis for another value, the axis renamed, an axis added
 * after it, moved one place round or deleted with its value in every curve.
 * Canvas ids are places: `rd1-3` is the second curve's value on the fourth
 * axis, `rdc1` the second curve.
 */
import type { AnyNode, FlowEdge, RdCurveData, RdPictureData, RdPointData } from "../types";
import type { FamilyEdit } from "../families";
import {
  addAxis,
  addCurve,
  axes,
  curves,
  insertAxis,
  moveAxis,
  option,
  plainValue,
  readRadar,
  removeAxis,
  removeCurve,
  valueOf,
  withAxisLabel,
  withCurve,
  withValue as setValue,
  writeRadar,
} from "../radar";
import { colourAt, scaleAt, withColourAt } from "../partColours";
import { RD_DOT, RD_SIZE, rdCurvePath, rdPoint, rdValueAt } from "../../render/radar";

export interface RdDoc {
  code: string;
}

export const rdId = (curve: number, axis: number) => `rd${curve}-${axis}`;
export const rdCurveId = (curve: number) => `rdc${curve}`;

interface RadarDb {
  getAxes(): Array<{ name: string; label: string }>;
  getCurves(): Array<{ name: string; label: string; entries: number[] }>;
  getOptions(): {
    showLegend: boolean;
    ticks: number;
    max: number | null;
    min: number;
    graticule: string;
  };
  getDiagramTitle?(): string;
}

const whole = { width: RD_SIZE, height: RD_SIZE, style: { width: RD_SIZE, height: RD_SIZE } };

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as RadarDb;
  const dbAxes = d.getAxes();
  const dbCurves = d.getCurves();
  const options = d.getOptions();
  const lines = readRadar(code);
  const editable =
    axes(lines).length === dbAxes.length &&
    curves(lines).length === dbCurves.length &&
    curves(lines).every((c, k) => c.id === dbCurves[k].name);
  const n = dbAxes.length;
  const min = options.min;
  const max = options.max ?? Math.max(...dbCurves.flatMap((c) => c.entries), min + 1);
  const polygon = options.graticule === "polygon";
  const drawn = dbCurves.map((c) => n > 0 && c.entries.length === n);
  const own = dbCurves.map((_, k) => colourAt(code, scaleAt, k));
  const doc: RdDoc = { code };
  const nodes: AnyNode[] = [
    {
      id: "rd-picture",
      type: "rdpicture",
      position: { x: 0, y: 0 },
      ...whole,
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: "",
        title: d.getDiagramTitle?.() ?? "",
        axes: dbAxes.map((a) => a.label),
        own,
        ticks: options.ticks,
        polygon,
        legend: options.showLegend ? dbCurves.map((c) => c.label) : [],
        min,
        max,
        drawn,
        editable,
        doc,
      } satisfies RdPictureData & { doc: RdDoc },
    } as AnyNode,
  ];
  const points: AnyNode[] = [];
  dbCurves.forEach((c, k) => {
    const at = drawn[k] ? c.entries.map((v, i) => rdPoint(v, i, n, min, max)) : [];
    nodes.push({
      id: rdCurveId(k),
      type: "rdcurve",
      position: { x: 0, y: 0 },
      ...whole,
      draggable: false,
      ...(editable ? {} : { deletable: false }),
      data: {
        label: c.label,
        curve: k,
        own: own[k],
        path: rdCurvePath(at, polygon),
        editable,
        doc,
      } satisfies RdCurveData & { doc: RdDoc },
    } as AnyNode);
    at.forEach((p, i) => {
      points.push({
        id: rdId(k, i),
        type: "rdpoint",
        position: { x: p.x - RD_DOT, y: p.y - RD_DOT },
        width: RD_DOT * 2,
        height: RD_DOT * 2,
        style: { width: RD_DOT * 2, height: RD_DOT * 2 },
        ...(editable ? {} : { draggable: false, deletable: false }),
        data: {
          label: dbAxes[i].label,
          curve: k,
          own: own[k],
          curveLabel: c.label,
          axis: i,
          value: c.entries[i],
          editable,
          doc,
        } satisfies RdPointData & { doc: RdDoc },
      } as AnyNode);
    });
  });
  // Every point over every curve, so a curve on top hides none of them.
  return { nodes: [...nodes, ...points], edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; axes: number[]; curves: number[] } {
  const doc = nodes.map((n) => n.data.doc as RdDoc | undefined).find(Boolean);
  if (!doc) return { code: "radar-beta\n", axes: [], curves: [] };
  const picture = nodes.find((n) => n.type === "rdpicture")?.data as RdPictureData | undefined;
  if (!picture?.editable) return { code: doc.code, axes: [], curves: [] };
  let lines = readRadar(doc.code);
  const allAxes = axes(lines);
  const allCurves = curves(lines);
  const kept = new Set<number>();
  for (const n of nodes) {
    if (n.type !== "rdcurve") continue;
    const d = n.data as RdCurveData;
    kept.add(d.curve);
    const c = allCurves[d.curve];
    const label = d.label.replace(/[\r\n]+/g, " ").trim();
    if (c && label && label !== (c.label ?? c.id)) lines = withCurve(lines, d.curve, { label });
  }
  const seen = new Set<string>();
  for (const n of nodes) {
    if (n.type !== "rdpoint") continue;
    const d = n.data as RdPointData;
    seen.add(rdId(d.curve, d.axis));
    const a = allAxes[d.axis];
    const label = d.label.replace(/[\r\n]+/g, " ").trim();
    if (a && label && label !== (a.label ?? a.id)) lines = withAxisLabel(lines, d.axis, label);
  }
  // An axis is gone when a point on it is, of a curve that is still there.
  const goneAxes = allAxes.flatMap((_, a) =>
    allCurves.some((_, k) => kept.has(k) && picture.drawn[k] && !seen.has(rdId(k, a)))
      ? [a]
      : [],
  );
  const goneCurves = allCurves.flatMap((_, k) => (kept.has(k) ? [] : [k]));
  for (const a of [...goneAxes].reverse()) lines = removeAxis(lines, a);
  for (const k of [...goneCurves].reverse()) lines = removeCurve(lines, k);
  let code = writeRadar(lines);
  // The colours picked, each where its curve stands now.
  for (const n of nodes) {
    if (n.type !== "rdcurve") continue;
    const { curve, own } = n.data as RdCurveData;
    const k = curve - goneCurves.filter((g) => g < curve).length;
    if (own !== colourAt(code, scaleAt, k)) code = withColourAt(code, scaleAt, k, own ?? null);
  }
  return { code, axes: goneAxes, curves: goneCurves };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as RdDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const gone = written(nodes);
  const lines = readRadar(doc.code);
  const shift = (list: number[], i: number) => i - list.filter((g) => g < i).length;
  curves(lines).forEach((_, k) => {
    if (gone.curves.includes(k)) return;
    const k2 = shift(gone.curves, k);
    ids.set(rdCurveId(k), rdCurveId(k2));
    axes(lines).forEach((_, a) => {
      if (!gone.axes.includes(a)) ids.set(rdId(k, a), rdId(k2, shift(gone.axes, a)));
    });
  });
  return ids;
}

/* ---------- edits ---------- */

const point = (n: AnyNode | null) =>
  n?.type === "rdpoint" && n.data.editable ? (n.data as RdPointData) : null;

function fresh(taken: string[], base: string): string {
  if (!taken.includes(base)) return base;
  for (let i = 2; ; i++) if (!taken.includes(`${base} ${i}`)) return `${base} ${i}`;
}

/** An axis after the point picked's (else last), or a new curve. */
export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const lines = readRadar(code);
  const allAxes = axes(lines);
  const allCurves = curves(lines);
  if (what === "curve" || (what === "next" && picked?.type === "rdcurve")) {
    const label = fresh(
      allCurves.map((c) => c.label ?? c.id),
      "New curve",
    );
    return { code: writeRadar(addCurve(lines, label)), select: rdCurveId(allCurves.length) };
  }
  const label = fresh(
    allAxes.map((a) => a.label ?? a.id),
    "New axis",
  );
  const p = point(picked);
  if (p) {
    return {
      code: writeRadar(insertAxis(lines, p.axis, label)),
      select: rdId(p.curve, p.axis + 1),
    };
  }
  return { code: writeRadar(addAxis(lines, label)), select: rdId(0, allAxes.length) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const p = point(picked);
  if (!p) return null;
  const lines = readRadar(code);
  const other = p.axis + delta;
  if (other < 0 || other >= axes(lines).length) return null;
  return { code: writeRadar(moveAxis(lines, p.axis, delta)), select: rdId(p.curve, other) };
}

/** A curve's value on an axis, rewritten in its line. */
export function withValue(
  code: string,
  curve: number,
  axis: number,
  value: string,
): FamilyEdit | null {
  const v = valueOf(value);
  if (v === null || v < 0) return null;
  return {
    code: writeRadar(setValue(readRadar(code), curve, axis, value)),
    select: rdId(curve, axis),
  };
}

/** A point dragged: the value where it came to rest, along its own axis. */
export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | null {
  const p = point(node);
  const picture = nodes.find((n) => n.type === "rdpicture")?.data as RdPictureData | undefined;
  if (!p || !picture) return null;
  const lines = readRadar(code);
  const c = curves(lines)[p.curve];
  if (!c) return null;
  const { min, max } = picture;
  const raw = rdValueAt(at.x + RD_DOT, at.y + RD_DOT, p.axis, picture.axes.length, min, max);
  // Whole numbers while the values are, else a hundredth of the scale or so.
  const ints = c.values.every((v) => /^\d+$/.test(v.trim())) && max - min >= 5;
  const unit = ints ? 1 : 10 ** (Math.floor(Math.log10(max - min)) - 2);
  const places = Math.max(0, -Math.floor(Math.log10(unit) + 1e-9));
  let value = Math.max(min, 0, Math.round(raw / unit) * unit);
  const top = valueOf(option(lines, "max"));
  if (top !== null) value = Math.min(top, value);
  const text = plainValue(value.toFixed(places));
  if (valueOf(text) === valueOf(c.values[p.axis] ?? "")) return null;
  return withValue(code, p.curve, p.axis, text);
}
