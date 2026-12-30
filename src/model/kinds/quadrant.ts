/**
 * Quadrant charts on the canvas: Mermaid's `quadrantChart`, drawn where
 * Mermaid's QuadrantBuilder puts everything (its `getQuadrantData`), its
 * points edited in their lines (`model/quadrant.ts`).
 *
 * A point is where it is dragged to: its coordinates are rewritten as
 * Mermaid's lexer takes them. Canvas ids are lines: `qd9` is the point
 * written on line 9. The title, the axes and the quadrants' labels are
 * the chart's, in the inspector with nothing picked.
 */
import type { AnyNode, FlowEdge, QdPointData } from "../types";
import type { FamilyEdit } from "../families";
import { safeColour } from "../partColours";
import {
  addPoint,
  coord,
  formatCoord,
  points,
  readQuadrant,
  removeLine,
  withPoint,
  writeQuadrant,
  pointColour,
  withPointColour,
} from "../quadrant";
import type { QdChart, QdText } from "../../render/quadrant";

export interface QdDoc {
  code: string;
}

interface Text {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  rotation: number;
}
interface QuadrantData {
  points: Array<{ x: number; y: number; fill: string; radius: number; text: Text }>;
  quadrants: Array<{ x: number; y: number; width: number; height: number; text: Text }>;
  axisLabels: Text[];
  borderLines: Array<{ x1: number; y1: number; x2: number; y2: number; strokeWidth: number }>;
  title?: Text;
}

export const qdId = (line: number) => `qd${line}`;

const text = (t: Text): QdText => ({
  text: t.text,
  x: t.x,
  y: t.y,
  size: t.fontSize,
  rotation: t.rotation,
});

/** A colour Mermaid worked out from the theme, or none when it could not. */
const colour = (c: string) => (c && !/NaN/.test(c) ? c : "");

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = (db as { getQuadrantData(): QuadrantData }).getQuadrantData();
  const doc: QdDoc = { code };
  const plot = d.quadrants.reduce(
    (r, q) => ({
      x1: Math.min(r.x1, q.x),
      y1: Math.min(r.y1, q.y),
      x2: Math.max(r.x2, q.x + q.width),
      y2: Math.max(r.y2, q.y + q.height),
    }),
    { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity },
  );
  const far = Math.max(...d.borderLines.map((b) => Math.max(b.x2, b.y2)), 0);
  const chart: QdChart = {
    w: Math.max(500, Math.ceil(far + 5)),
    h: Math.max(500, Math.ceil(far + 5)),
    quadrants: d.quadrants.map((q) => ({
      x: q.x,
      y: q.y,
      w: q.width,
      h: q.height,
      text: text(q.text),
    })),
    axes: d.axisLabels.map(text),
    borders: d.borderLines.map((b) => ({
      x1: b.x1,
      y1: b.y1,
      x2: b.x2,
      y2: b.y2,
      width: b.strokeWidth,
    })),
    title: d.title?.text ? text(d.title) : null,
    plot: { x: plot.x1, y: plot.y1, w: plot.x2 - plot.x1, h: plot.y2 - plot.y1 },
  };
  const nodes: AnyNode[] = [
    {
      id: "qd-chart",
      type: "qdchart",
      position: { x: 0, y: 0 },
      width: chart.w,
      height: chart.h,
      style: { width: chart.w, height: chart.h },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: { label: "", chart, doc },
    } as AnyNode,
  ];
  // Mermaid hands its points back last first.
  const drawn = [...d.points].reverse();
  const written = points(readQuadrant(code));
  const editable =
    written.length === drawn.length &&
    written.every((w, k) => w.point.name === drawn[k].text.text);
  drawn.forEach((p, k) => {
    const line = editable ? written[k].index : -1;
    const r = p.radius;
    nodes.push({
      id: editable ? qdId(line) : `qdp${k}`,
      type: "qdpoint",
      position: { x: p.x - r, y: p.y - r },
      width: r * 2,
      height: r * 2,
      style: { width: r * 2, height: r * 2 },
      ...(editable ? {} : { draggable: false, deletable: false }),
      data: {
        label: p.text.text,
        line,
        fill: colour(p.fill),
        own: editable ? safeColour(pointColour(written[k].point.rest)) : undefined,
        radius: r,
        editable,
        doc,
      } satisfies QdPointData & { doc: QdDoc },
    } as AnyNode);
  });
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as QdDoc | undefined).find(Boolean);
  if (!doc) return { code: "quadrantChart\n", drop: new Set() };
  let lines = readQuadrant(doc.code);
  const all = points(lines);
  if (nodes.some((n) => n.type === "qdpoint" && !n.data.editable)) {
    return { code: doc.code, drop: new Set() };
  }
  const byLine = new Map(
    nodes.flatMap((n) => (n.type === "qdpoint" ? [[Number(n.data.line), n] as const] : [])),
  );
  for (const { index, point } of all) {
    const n = byLine.get(index);
    const name =
      n &&
      String(n.data.label)
        .replace(/[\r\n]+/g, " ")
        .trim();
    if (name && name !== point.name) lines = withPoint(lines, index, { name });
    const own = n?.data.own as string | undefined;
    if (n && own !== safeColour(pointColour(point.rest)))
      lines = withPoint(lines, index, { rest: withPointColour(point.rest, own ?? null) });
  }
  const drop = new Set(all.filter((p) => !byLine.has(p.index)).map((p) => p.index));
  let out = lines;
  for (const i of [...drop].sort((a, b) => b - a)) out = removeLine(out, i);
  return { code: writeQuadrant(out), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as QdDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readQuadrant(doc.code).forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(qdId(i), qdId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

/** A point's coordinates, each 0–1, rewritten in its line. */
export function placed(code: string, line: number, x: number, y: number): FamilyEdit | null {
  const lines = readQuadrant(code);
  if (lines[line]?.kind !== "point") return null;
  const next = withPoint(lines, line, { x: formatCoord(x), y: formatCoord(y) });
  return { code: writeQuadrant(next), select: qdId(line) };
}

/** A point renamed. */
export function renamedPoint(code: string, line: number, name: string): FamilyEdit | null {
  const lines = readQuadrant(code);
  if (lines[line]?.kind !== "point") return null;
  return { code: writeQuadrant(withPoint(lines, line, { name })), select: qdId(line) };
}

export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | null {
  const chart = nodes.find((n) => n.type === "qdchart")?.data.chart as QdChart | undefined;
  if (!chart || node.type !== "qdpoint" || !node.data.editable) return null;
  const r = Number(node.data.radius);
  const x = (at.x + r - chart.plot.x) / chart.plot.w;
  const y = 1 - (at.y + r - chart.plot.y) / chart.plot.h;
  return placed(code, Number(node.data.line), x, y);
}

/** A name not yet taken by a point. */
function fresh(code: string): string {
  const taken = new Set(points(readQuadrant(code)).map((p) => p.point.name));
  if (!taken.has("New point")) return "New point";
  for (let i = 2; ; i++) if (!taken.has(`New point ${i}`)) return `New point ${i}`;
}

export function add(code: string, picked: AnyNode | null, _what: string): FamilyEdit | null {
  const lines = readQuadrant(code);
  // Beside the one picked, else in the middle.
  let x = 0.5;
  let y = 0.5;
  if (picked?.type === "qdpoint" && picked.data.editable) {
    const p = lines[Number(picked.data.line)];
    if (p?.kind === "point") {
      x = Math.min(1, (coord(p.x) ?? 0.5) + 0.05);
      y = Math.max(0, (coord(p.y) ?? 0.5) - 0.05);
    }
  }
  const next = addPoint(lines, fresh(code), x, y);
  const at = (points(lines).at(-1)?.index ?? lines.length - 1) + 1;
  return { code: writeQuadrant(next), select: qdId(at) };
}
