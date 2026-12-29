/**
 * User journeys on the canvas: Mermaid's `journey`, laid out as Mermaid lays
 * it out (see `render/journey.ts`) and edited in its lines
 * (`model/journey.ts`).
 *
 * Each task is a node — its box, renamed, dragged to another place in the
 * journey, a task added after it, moved one along in its section, deleted —
 * and so is its face, dragged up or down for how it went. Each section is
 * its band over its tasks, renamed or deleted with them. Canvas ids are
 * lines: `jy4` is the task or section on line 4, `jyf4` that task's face.
 */
import type {
  AnyNode,
  FlowEdge,
  JyFaceData,
  JyPictureData,
  JySectionData,
  JyTaskData,
} from "../types";
import type { FamilyEdit } from "../families";
import {
  addSection,
  addTask,
  moveTask,
  readJourney,
  renameSection,
  tasksBySection,
  withTask,
  writeJourney,
  type JourneyLine,
  type JourneyTask,
} from "../journey";
import { colourAt, fillAt, FILLS, withColourAt } from "../partColours";
import {
  JY,
  jyExtent,
  jyFaceY,
  jyLeft,
  jyScoreAt,
  jyTaskX,
  jyWrap,
} from "../../render/journey";

export interface JyDoc {
  code: string;
}

export const jyId = (line: number) => `jy${line}`;
export const jyFaceId = (line: number) => `jyf${line}`;

interface JourneyDb {
  getTasks(): Array<{ section: string; task: string; score: number; people: string[] }>;
  getActors(): string[];
  getDiagramTitle?(): string;
}

const taskLines = (lines: JourneyLine[]) =>
  lines.flatMap((l, i) => (l.kind === "task" ? [i] : []));

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as JourneyDb;
  const tasks = d.getTasks();
  const actors = d.getActors();
  const lines = readJourney(code);
  const written = taskLines(lines);
  const editable =
    written.length === tasks.length &&
    written.every((i, k) => (lines[i] as JourneyTask).name === tasks[k].task.trim());
  const left = jyLeft(actors);
  const doc: JyDoc = { code };
  const { arrowEnd, width } = jyExtent(left, tasks.length);
  const known: number[] = [];
  const nodes: AnyNode[] = [
    {
      id: "jy-picture",
      type: "jypicture",
      position: { x: 0, y: 0 },
      width,
      height: JY.bottom + JY.faceR + 5,
      style: { width, height: JY.bottom + JY.faceR + 5 },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: "",
        title: d.getDiagramTitle?.() ?? "",
        left,
        actors,
        drops: tasks.map((_, i) => jyTaskX(i, left) + JY.width / 2),
        arrowEnd,
        editable,
        known,
        doc,
      } satisfies JyPictureData & { doc: JyDoc; known: number[] },
    } as AnyNode,
  ];
  const sectionLines = lines.flatMap((l, i) => (l.kind === "section" ? [i] : []));
  let from = 0;
  // Tasks before any section share the first one's colour, as in Mermaid.
  let fill = 0;
  let next = 0;
  let own: string | undefined;
  const faces: AnyNode[] = [];
  tasks.forEach((task, i) => {
    if (i === 0 || task.section !== tasks[i - 1].section) {
      fill = task.section ? next++ : 0;
      own = colourAt(code, fillAt, fill, FILLS);
      let count = 0;
      while (tasks[i + count]?.section === task.section) count++;
      // The section line this band is: the next one written with its name.
      const at = editable
        ? sectionLines.findIndex(
            (s, k) => k >= from && (lines[s] as { name: string }).name === task.section,
          )
        : -1;
      const line = at >= 0 ? sectionLines[at] : -1;
      if (at >= 0) from = at + 1;
      const w = JY.width * count + 50 * (count - 1);
      if (line >= 0) known.push(line);
      nodes.push({
        id: line >= 0 ? jyId(line) : `jys${i}`,
        type: "jysection",
        position: { x: jyTaskX(i, left), y: JY.sectionY },
        width: w,
        height: JY.height,
        style: { width: w, height: JY.height },
        draggable: false,
        ...(line < 0 ? { selectable: false, deletable: false } : {}),
        data: {
          label: task.section,
          line,
          fill,
          own,
          lines: jyWrap(task.section, w - 10),
          editable: line >= 0,
          doc,
        } satisfies JySectionData & { doc: JyDoc },
      } as AnyNode);
    }
    const line = editable ? written[i] : -1;
    if (line >= 0) known.push(line);
    const score = Number(task.score);
    nodes.push({
      id: line >= 0 ? jyId(line) : `jyt${i}`,
      type: "jytask",
      position: { x: jyTaskX(i, left), y: JY.taskY },
      width: JY.width,
      height: JY.height,
      style: { width: JY.width, height: JY.height },
      ...(line < 0 ? { draggable: false, deletable: false } : {}),
      data: {
        label: task.task,
        line,
        fill,
        own,
        score,
        people: task.people.map((name) => ({ name, colour: actors.indexOf(name) })),
        lines: jyWrap(task.task, JY.width - 10),
        order: i,
        editable: line >= 0,
        doc,
      } satisfies JyTaskData & { doc: JyDoc },
    } as AnyNode);
    if (!Number.isFinite(score)) return;
    faces.push({
      id: line >= 0 ? jyFaceId(line) : `jyft${i}`,
      type: "jyface",
      position: { x: jyTaskX(i, left) + JY.width / 2 - JY.faceR, y: jyFaceY(score) - JY.faceR },
      width: JY.faceR * 2,
      height: JY.faceR * 2,
      style: { width: JY.faceR * 2, height: JY.faceR * 2 },
      deletable: false,
      ...(line < 0 ? { draggable: false } : {}),
      data: { label: task.task, line, score, editable: line >= 0, doc } satisfies JyFaceData & {
        doc: JyDoc;
      },
    } as AnyNode);
  });
  return { nodes: [...nodes, ...faces], edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; drop: number[] } {
  const doc = nodes.map((n) => n.data.doc as JyDoc | undefined).find(Boolean);
  if (!doc) return { code: "journey\n", drop: [] };
  const picture = nodes.find((n) => n.type === "jypicture")?.data as
    (JyPictureData & { known?: number[] }) | undefined;
  if (!picture?.editable) return { code: doc.code, drop: [] };
  let lines = readJourney(doc.code);
  const present = new Set<number>();
  for (const n of nodes) {
    if (n.type !== "jytask" && n.type !== "jysection") continue;
    const d = n.data as JyTaskData | JySectionData;
    if (d.line < 0) continue;
    present.add(d.line);
    const l = lines[d.line];
    const name = d.label.replace(/[\r\n]+/g, " ").trim();
    if (!name || !l || l.kind === "other" || name === l.name) continue;
    lines =
      l.kind === "task"
        ? withTask(lines, d.line, { name })
        : renameSection(lines, d.line, name);
  }
  const drop = new Set<number>();
  const groups = tasksBySection(lines);
  for (const line of picture.known ?? []) {
    if (present.has(line)) continue;
    drop.add(line);
    // A section goes with its tasks.
    for (const t of groups.find((g) => g.section === line)?.tasks ?? []) drop.add(t);
  }
  let code = writeJourney(lines.filter((_, i) => !drop.has(i)));
  // A colour picked, on its own: nothing has moved.
  for (const n of drop.size ? [] : nodes) {
    if (n.type !== "jytask" && n.type !== "jysection") continue;
    const { fill, own } = n.data as JyTaskData | JySectionData;
    if (fill < FILLS && own !== colourAt(doc.code, fillAt, fill, FILLS)) {
      code = withColourAt(code, fillAt, fill, own ?? null);
    }
  }
  return {
    code,
    drop: [...drop].sort((a, b) => a - b),
  };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as JyDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { code, drop } = written(nodes);
  // By their place among the tasks and sections: the colours written over
  // them move their lines.
  const own = (from: string) =>
    readJourney(from).flatMap((l, i) => (l.kind === "other" ? [] : [i]));
  const now = own(code);
  own(doc.code)
    .filter((i) => !drop.includes(i))
    .forEach((i, k) => {
      ids.set(jyId(i), jyId(now[k]));
      ids.set(jyFaceId(i), jyFaceId(now[k]));
    });
  return ids;
}

/* ---------- edits ---------- */

const taskOf = (n: AnyNode | null) =>
  (n?.type === "jytask" || n?.type === "jyface") && n.data.editable
    ? Number(n.data.line)
    : null;

function fresh(taken: string[], base: string): string {
  if (!taken.includes(base)) return base;
  for (let i = 2; ; i++) if (!taken.includes(`${base} ${i}`)) return `${base} ${i}`;
}

const names = (lines: JourneyLine[], kind: "task" | "section") =>
  lines.flatMap((l) => (l.kind === kind ? [l.name] : []));

/** A task after the one picked (first in a section picked, else last), or a new section. */
export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const lines = readJourney(code);
  const tasks = taskLines(lines);
  const last = Math.max(
    tasks.at(-1) ?? -1,
    lines.findLastIndex((l) => l.kind === "section"),
  );
  if (what === "section" || last < 0) {
    const next = addSection(
      lines,
      fresh(names(lines, "section"), "New section"),
      fresh(names(lines, "task"), "New task"),
    );
    return { code: writeJourney(next), select: jyId(lines.length + 1) };
  }
  const section =
    picked?.type === "jysection" && picked.data.editable ? Number(picked.data.line) : null;
  const after = taskOf(picked) ?? section ?? last;
  return {
    code: writeJourney(addTask(lines, after, fresh(names(lines, "task"), "New task"))),
    select: jyId(after + 1),
  };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const line = taskOf(picked);
  if (line === null) return null;
  const lines = readJourney(code);
  const group = tasksBySection(lines).find((g) => g.tasks.includes(line));
  const other = group?.tasks[group.tasks.indexOf(line) + delta];
  if (other === undefined) return null;
  return { code: writeJourney(moveTask(lines, line, delta)), select: jyId(other) };
}

/** How a task went, rewritten in its line. */
export function withScore(code: string, line: number, score: string): FamilyEdit | null {
  const lines = readJourney(code);
  if (lines[line]?.kind !== "task" || !/^\d+(\.\d+)?$/.test(score.trim())) return null;
  return {
    code: writeJourney(withTask(lines, line, { score: score.trim() })),
    select: jyId(line),
  };
}

/**
 * A face dropped: the score its height stands for. A task dropped: to the
 * place in the journey it came to rest at, in that place's section.
 */
export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | null {
  const line = taskOf(node);
  const picture = nodes.find((n) => n.type === "jypicture")?.data as JyPictureData | undefined;
  if (line === null || !picture) return null;
  const lines = readJourney(code);
  const own = lines[line];
  if (own?.kind !== "task") return null;
  if (node.type === "jyface") {
    const score = jyScoreAt(at.y + JY.faceR);
    if (Number(own.score) === score) return null;
    const edit = withScore(code, line, String(score));
    return edit && { ...edit, select: jyFaceId(line) };
  }
  const tasks = taskLines(lines);
  const order = tasks.indexOf(line);
  const to = Math.min(
    tasks.length - 1,
    Math.max(0, Math.round((at.x - picture.left) / JY.step)),
  );
  if (to === order) return null;
  const target = lines[tasks[to]] as JourneyTask;
  const moved: JourneyTask = {
    ...own,
    indent: target.indent,
    raw: target.indent + own.raw.trim(),
  };
  const rest = lines.filter((_, i) => i !== line);
  const place = rest.indexOf(target) + (to > order ? 1 : 0);
  const next = [...rest.slice(0, place), moved, ...rest.slice(place)];
  return { code: writeJourney(next), select: jyId(place) };
}
