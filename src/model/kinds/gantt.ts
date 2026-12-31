/**
 * Gantt charts on the canvas: Mermaid's `gantt`, drawn from the dates
 * Mermaid works out (its `getTasks`), edited in the lines they were read
 * from (`model/gantt.ts`, which keeps how a date was written — `after a1`,
 * `3d` — rather than writing back what it came to).
 *
 * Laid out from the file every time (see `render/gantt.ts`); the canvas ids
 * are lines: `gn7` is the task written on line 7. A task is renamed,
 * re-tagged, given other dates, moved among its section's tasks, deleted,
 * or dragged along the time axis to start on another day.
 */
import type { AnyNode, FlowEdge, GnTaskData } from "../types";
import type { FamilyEdit } from "../families";
import {
  addSection,
  addTask,
  moveTask,
  readGantt,
  removeLine,
  setting,
  withTask,
  writeGantt,
  type GanttLine,
  type GanttTask,
} from "../gantt";
import { GN, ganttChart, type GnChart } from "../../render/gantt";
import { textMetrics } from "../../textMetrics";

export interface GnDoc {
  code: string;
}

interface MermaidTask {
  id: string;
  task: string;
  type: string;
  startTime: Date;
  endTime: Date;
  renderEndTime?: Date | null;
  milestone?: boolean;
  vert?: boolean;
  done?: boolean;
  active?: boolean;
  crit?: boolean;
}

interface GanttDb {
  getTasks(): MermaidTask[];
  getDiagramTitle?(): string;
  getAxisFormat?(): string;
  getDateFormat?(): string;
  getExcludes?(): string[];
  getIncludes?(): string[];
}

export const gnId = (line: number) => `gn${line}`;

const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/** A date written in a dayjs format — the common fields — or null for one this cannot write. */
export function formatDate(format: string, d: Date): string | null {
  const tokens: Record<string, () => string> = {
    YYYY: () => String(d.getFullYear()),
    YY: () => String(d.getFullYear() % 100).padStart(2, "0"),
    MM: () => String(d.getMonth() + 1).padStart(2, "0"),
    M: () => String(d.getMonth() + 1),
    DD: () => String(d.getDate()).padStart(2, "0"),
    D: () => String(d.getDate()),
    HH: () => String(d.getHours()).padStart(2, "0"),
    H: () => String(d.getHours()),
    mm: () => String(d.getMinutes()).padStart(2, "0"),
    ss: () => String(d.getSeconds()).padStart(2, "0"),
  };
  let bad = false;
  const fields = /\[([^\]]*)\]|MMM+|DDD+|YYYY|YY|MM|M|DD|D|HH|H|mm|ss|[A-Za-z]/g;
  const out = format.replace(fields, (m, lit) => {
    if (lit !== undefined) return lit;
    const f = tokens[m];
    if (!f) bad = true;
    return f ? f() : m;
  });
  return bad ? null : out;
}

/** Whether a day is left out, as the file's `excludes`, `includes` and `weekend` say. */
function excludedBy(code: string, dateFormat: string) {
  const lines = readGantt(code);
  const list = (key: string) =>
    setting(lines, key)
      .split(/[\s,]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  const ex = list("excludes");
  const inc = new Set(list("includes"));
  const friday = /^friday$/i.test(setting(lines, "weekend"));
  return (d: Date) => {
    const written = (formatDate(dateFormat, d) ?? "").toLowerCase();
    if (inc.has(written)) return false;
    const day = d.getDay();
    if (ex.includes("weekends") && (friday ? day === 5 || day === 6 : day === 0 || day === 6)) {
      return true;
    }
    return ex.includes(DAY_NAMES[day]) || ex.includes(written);
  };
}

const tasksOf = (lines: GanttLine[]) =>
  lines.flatMap((l, i) => (l.kind === "task" ? [{ task: l, line: i }] : []));

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const g = db as GanttDb;
  const mermaid = g.getTasks();
  const doc: GnDoc = { code };
  if (!mermaid.length) return { nodes: [], edges: [] };
  const written = tasksOf(readGantt(code));
  // Mermaid's tasks come in the order written; the lines are matched to them
  // by that order, and a file where the two do not agree is drawn, not edited.
  const editable = written.length === mermaid.length;
  const sections: string[] = [];
  for (const t of mermaid) if (!sections.includes(t.type)) sections.push(t.type);
  const dateFormat = g.getDateFormat?.() || "YYYY-MM-DD";
  const ids = mermaid.map((_, k) => (editable ? gnId(written[k].line) : `gnt${k}`));
  const { chart, boxes } = ganttChart(
    mermaid.map((t, k) => ({
      id: ids[k],
      start: t.startTime.getTime(),
      end: (t.renderEndTime ?? t.endTime).getTime(),
      section: sections.indexOf(t.type),
      milestone: Boolean(t.milestone),
      vert: Boolean(t.vert),
    })),
    {
      sections,
      title: g.getDiagramTitle?.() ?? "",
      axisFormat: g.getAxisFormat?.() || "%Y-%m-%d",
      excluded: excludedBy(code, dateFormat),
    },
  );
  const nodes: AnyNode[] = [
    {
      id: "gn-chart",
      type: "gnchart",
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
  const metrics = textMetrics();
  const font = { family: '"Segoe UI", system-ui, sans-serif', size: GN.font };
  mermaid.forEach((t, k) => {
    const b = boxes.get(ids[k])!;
    const label = t.task.trim();
    const w = metrics.measure(label, font).width;
    // Inside the bar if it fits; else beside it, on the side with room.
    const at: GnTaskData["labelAt"] =
      t.milestone || t.vert || w + 10 > b.w
        ? b.x + b.w + w + 10 > chart.w
          ? "left"
          : "right"
        : "in";
    const line = editable ? written[k] : null;
    nodes.push({
      id: ids[k],
      type: "gntask",
      position: { x: b.x, y: b.y },
      width: b.w,
      height: b.h,
      style: { width: b.w, height: b.h },
      ...(editable ? {} : { draggable: false, deletable: false }),
      data: {
        label,
        line: line?.line ?? -1,
        tid: line?.task.id ?? "",
        start: line?.task.start ?? "",
        startsOn: formatDate(dateFormat, t.startTime) ?? "",
        end: line?.task.end ?? "",
        tags: line?.task.tags ?? [],
        milestone: Boolean(t.milestone),
        vert: Boolean(t.vert),
        done: Boolean(t.done),
        active: Boolean(t.active),
        crit: Boolean(t.crit),
        section: sections.indexOf(t.type),
        labelAt: at,
        x: b.x,
        editable,
        doc,
      },
    } as AnyNode);
  });
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; kept: number[] } {
  const doc = nodes.map((n) => n.data.doc as GnDoc | undefined).find(Boolean);
  if (!doc) return { code: "gantt\n", kept: [] };
  let lines = readGantt(doc.code);
  const tasks = tasksOf(lines);
  const byLine = new Map(
    nodes.flatMap((n) => (n.type === "gntask" ? [[n.data.line, n.data] as const] : [])),
  );
  if (nodes.some((n) => n.type === "gntask" && !n.data.editable)) {
    return { code: doc.code, kept: tasks.map((t) => t.line) };
  }
  for (const { task, line } of tasks) {
    const d = byLine.get(line);
    const name = d && String(d.label).replace(/[:,]/g, " ").replace(/\s+/g, " ").trim();
    if (d && name && name !== task.name) lines = withTask(lines, line, { name });
  }
  const gone = new Set(tasks.filter((t) => !byLine.has(t.line)).map((t) => t.line));
  return {
    code: writeGantt(lines.filter((_, i) => !gone.has(i))),
    kept: tasks.filter((t) => !gone.has(t.line)).map((t) => t.line),
  };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const { code, kept } = written(nodes);
  const back = tasksOf(readGantt(code));
  const ids = new Map<string, string>();
  kept.forEach((line, k) => back[k] && ids.set(gnId(line), gnId(back[k].line)));
  return ids;
}

/* ---------- edits ---------- */

/** The line of the task a node is, if it is one that can be edited. */
const lineOf = (n: AnyNode | null) =>
  n?.type === "gntask" && n.data.editable ? Number(n.data.line) : null;

export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const lines = readGantt(code);
  if (what === "section") {
    const next = addSection(lines);
    return { code: writeGantt(next), select: gnId(next.length - 1) };
  }
  const tasks = tasksOf(lines);
  const at =
    lineOf(picked) ??
    tasks.at(-1)?.line ??
    lines.findLastIndex((l) => l.kind === "section" || /^\s*gantt\b/.test(l.raw));
  let next = addTask(lines, at);
  if (what === "milestone") {
    next = withTask(next, at + 1, { name: "Milestone", tags: ["milestone"], end: "0d" });
  }
  return { code: writeGantt(next), select: gnId(at + 1) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const line = lineOf(picked);
  if (line === null) return null;
  const lines = readGantt(code);
  const next = moveTask(lines, line, delta);
  if (next === lines) return null;
  const to = next.findIndex((l) => l === lines[line]);
  return { code: writeGantt(next), select: gnId(to) };
}

/** A task's start and end, rewritten as a task line holds them. */
export function withDates(
  code: string,
  line: number,
  patch: Partial<Pick<GanttTask, "start" | "end" | "id" | "tags" | "name">>,
): FamilyEdit {
  return { code: writeGantt(withTask(readGantt(code), line, patch)), select: gnId(line) };
}

export function remove(code: string, line: number): string {
  return writeGantt(removeLine(readGantt(code), line));
}

/**
 * A task dragged along the axis: it starts on the day (or hour) it was let
 * go at, as long as it lasts. One that starts after another is not
 * moved: that is what its start says, and a drag would not undo it.
 */
export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | { refused: "gantt.dropAfter" | "gantt.dropFormat" } | null {
  const line = lineOf(node);
  const chart = nodes.find((n) => n.type === "gnchart")?.data.chart as GnChart | undefined;
  if (line === null || !chart || node.type !== "gntask") return null;
  const lines = readGantt(code);
  const task = lines[line];
  if (task?.kind !== "task") return null;
  if (/^after\b/i.test(task.start)) return { refused: "gantt.dropAfter" };
  const format = setting(lines, "dateFormat") || "YYYY-MM-DD";
  const hourly = /H/.test(format);
  const step = hourly ? 3600e3 : 864e5;
  // Where it began and where it was let go, along the axis; a milestone by its middle.
  const middle = node.data.milestone ? GN.barH / 2 : 0;
  const shift = Math.round(((at.x - node.data.x) * chart.msPerPx) / step);
  if (!shift) return null;
  const start = new Date(chart.t0 + (node.data.x + middle - chart.x0) * chart.msPerPx);
  // Read off a place, the start is a few milliseconds either side of its hour or day.
  if (hourly) start.setMinutes(start.getMinutes() + 30, 0, 0);
  else start.setHours(start.getHours() + 12);
  if (hourly) start.setMinutes(0, 0, 0);
  else start.setHours(0, 0, 0, 0);
  const moveBy = (d: Date) => {
    const out = new Date(d);
    if (hourly) out.setHours(out.getHours() + shift);
    else out.setDate(out.getDate() + shift);
    return out;
  };
  const from = formatDate(format, moveBy(start));
  if (from === null) return { refused: "gantt.dropFormat" };
  // An end written as a date moves with it; a length, or `until`, stays.
  let end = task.end;
  if (/^\d/.test(end) && !/^\d+(\.\d+)?(ms|s|m|h|d|w|M|y)$/.test(end)) {
    const parsed = parseDate(format, end);
    const moved = parsed && formatDate(format, moveBy(parsed));
    if (!moved) return { refused: "gantt.dropFormat" };
    end = moved;
  }
  return withDates(code, line, { start: from, end });
}

/** A date written in a dayjs format, read back — the same fields `formatDate` writes. */
export function parseDate(format: string, text: string): Date | null {
  const order: string[] = [];
  const re = format.replace(
    /\[([^\]]*)\]|YYYY|YY|MM|M|DD|D|HH|H|mm|ss|[.*+?^${}()|\\]/g,
    (m: string, lit?: string) => {
      if (lit !== undefined) return lit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (/^[.*+?^${}()|\\]$/.test(m)) return `\\${m}`;
      order.push(m);
      return m.length === 4 ? "(\\d{4})" : m.length === 2 ? "(\\d{2})" : "(\\d{1,2})";
    },
  );
  const m = new RegExp(`^${re}$`).exec(text.trim());
  if (!m) return null;
  const f: Record<string, number> = {};
  order.forEach((k, i) => (f[k[0]] = Number(m[i + 1])));
  const year = f.Y !== undefined ? (order.includes("YY") ? 2000 + f.Y : f.Y) : 1970;
  return new Date(year, (f.M ?? 1) - 1, f.D ?? 1, f.H ?? 0, f.m ?? 0, f.s ?? 0);
}
