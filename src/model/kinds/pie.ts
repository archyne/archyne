/**
 * Pie charts on the canvas: Mermaid's `pie`, drawn as Mermaid draws it
 * (see `render/pie.ts`) and edited in its lines (`model/pie.ts`).
 *
 * Each slice is a node — its wedge — picked, renamed, given another value,
 * moved one place round the pie, added after or deleted. Canvas ids are
 * lines: `pi4` is the slice written on line 4.
 */
import type { AnyNode, FlowEdge, PiSliceData } from "../types";
import type { FamilyEdit } from "../families";
import {
  addSlice,
  moveSlice,
  readPie,
  removeLine,
  sliceValue,
  slices,
  withSlice,
  writePie,
} from "../pie";
import { colourAt, pieAt, withColourAt } from "../partColours";
import { PI, pieLegend, pieSlices } from "../../render/pie";

export interface PiDoc {
  code: string;
}

export const piId = (line: number) => `pi${line}`;

/** The id of the `k`th slice of a file: the colours written over it move its lines. */
const idAt = (code: string, k: number): string | null => {
  const found = slices(readPie(code))[k];
  return found ? piId(found.index) : null;
};

interface PieDb {
  getSections(): Map<string, number>;
  getShowData?(): boolean;
  getDiagramTitle?(): string;
  getConfig?(): { donutHole?: number };
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as PieDb;
  const sections = [...d.getSections().entries()];
  const written = slices(readPie(code));
  const editable =
    written.length === sections.length &&
    written.every((w, k) => w.slice.label === sections[k][0]);
  const doc: PiDoc = { code };
  const wedges = pieSlices(
    sections.map(([, v]) => v),
    d.getConfig?.().donutHole ?? 0,
  );
  const showData = Boolean(d.getShowData?.());
  const own = sections.map((_, k) => colourAt(code, pieAt, k));
  const nodes: AnyNode[] = [
    {
      id: "pi-picture",
      type: "pipicture",
      position: { x: 0, y: 0 },
      // The pie, and the legend to the right of it.
      width: PI.size + 270,
      height: PI.size,
      style: { width: PI.size + 270, height: PI.size },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: "",
        title: d.getDiagramTitle?.() ?? "",
        legend: pieLegend(sections.length).map((p, k) => ({
          ...p,
          text: showData ? `${sections[k][0]} [${sections[k][1]}]` : sections[k][0],
          own: own[k],
        })),
        doc,
      },
    } as AnyNode,
  ];
  sections.forEach(([label, value], k) => {
    const line = editable ? written[k].index : -1;
    const wedge = wedges[k];
    nodes.push({
      id: line >= 0 ? piId(line) : `pis${k}`,
      type: "pislice",
      position: { x: 0, y: 0 },
      width: PI.size,
      height: PI.size,
      style: { width: PI.size, height: PI.size },
      draggable: false,
      ...(line < 0 ? { deletable: false } : {}),
      data: {
        label,
        value,
        line,
        colour: k,
        own: own[k],
        path: wedge?.path ?? "",
        tx: wedge?.tx ?? 0,
        ty: wedge?.ty ?? 0,
        share: wedge?.share ?? "",
        editable: line >= 0,
        doc,
      } satisfies PiSliceData & { doc: PiDoc },
    } as AnyNode);
  });
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as PiDoc | undefined).find(Boolean);
  if (!doc) return { code: "pie\n", drop: new Set() };
  let lines = readPie(doc.code);
  if (nodes.some((n) => n.type === "pislice" && !n.data.editable)) {
    return { code: doc.code, drop: new Set() };
  }
  const byLine = new Map(
    nodes.flatMap((n) => (n.type === "pislice" ? [[Number(n.data.line), n] as const] : [])),
  );
  for (const { index, slice } of slices(lines)) {
    const n = byLine.get(index);
    const label =
      n &&
      String(n.data.label)
        .replace(/[\r\n]+/g, " ")
        .trim();
    if (label && label !== slice.label) lines = withSlice(lines, index, { label });
  }
  const drop = new Set(
    slices(lines)
      .filter((s) => !byLine.has(s.index))
      .map((s) => s.index),
  );
  let code = writePie(lines.filter((_, i) => !drop.has(i)));
  // The colours picked, each where its slice stands now.
  slices(lines)
    .filter((s) => !drop.has(s.index))
    .forEach((s, k) => {
      const own = byLine.get(s.index)!.data.own as string | undefined;
      if (own !== colourAt(code, pieAt, k)) code = withColourAt(code, pieAt, k, own ?? null);
    });
  return { code, drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as PiDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { code, drop } = written(nodes);
  const now = slices(readPie(code));
  slices(readPie(doc.code))
    .filter((s) => !drop.has(s.index))
    .forEach((s, k) => ids.set(piId(s.index), piId(now[k].index)));
  return ids;
}

/* ---------- edits ---------- */

const lineOf = (n: AnyNode | null) =>
  n?.type === "pislice" && n.data.editable ? Number(n.data.line) : null;

function fresh(code: string): string {
  const taken = new Set(slices(readPie(code)).map((s) => s.slice.label));
  if (!taken.has("New slice")) return "New slice";
  for (let i = 2; ; i++) if (!taken.has(`New slice ${i}`)) return `New slice ${i}`;
}

export function add(code: string, picked: AnyNode | null, _what: string): FamilyEdit | null {
  const lines = readPie(code);
  const at = lineOf(picked) ?? slices(lines).at(-1)?.index ?? lines.length - 1;
  const next = writePie(addSlice(lines, at, fresh(code)));
  return { code: next, select: idAt(next, slices(lines).filter((s) => s.index <= at).length) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const line = lineOf(picked);
  if (line === null) return null;
  const lines = readPie(code);
  const order = slices(lines).map((s) => s.index);
  const to = order.indexOf(line) + delta;
  if (order[to] === undefined) return null;
  const next = writePie(moveSlice(lines, line, delta));
  return { code: next, select: idAt(next, to) };
}

/** A slice's value, rewritten in its line. */
export function withValue(code: string, line: number, value: string): FamilyEdit | null {
  if (sliceValue(value) === null) return null;
  return { code: writePie(withSlice(readPie(code), line, { value })), select: piId(line) };
}

export function remove(code: string, line: number): string {
  return writePie(removeLine(readPie(code), line));
}
