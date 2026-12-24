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
import { PI, pieLegend, pieSlices } from "../../render/pie";

export interface PiDoc {
  code: string;
}

export const piId = (line: number) => `pi${line}`;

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
  return { code: writePie(lines.filter((_, i) => !drop.has(i))), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as PiDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readPie(doc.code).forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(piId(i), piId(i - gone));
  });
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
  return { code: writePie(addSlice(lines, at, fresh(code))), select: piId(at + 1) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const line = lineOf(picked);
  if (line === null) return null;
  const lines = readPie(code);
  const order = slices(lines).map((s) => s.index);
  const other = order[order.indexOf(line) + delta];
  if (other === undefined) return null;
  return { code: writePie(moveSlice(lines, line, delta)), select: piId(other) };
}

/** A slice's value, rewritten in its line. */
export function withValue(code: string, line: number, value: string): FamilyEdit | null {
  if (sliceValue(value) === null) return null;
  return { code: writePie(withSlice(readPie(code), line, { value })), select: piId(line) };
}

export function remove(code: string, line: number): string {
  return writePie(removeLine(readPie(code), line));
}
