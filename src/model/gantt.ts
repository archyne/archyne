/**
 * A gantt chart's tasks, as rows that can be edited one field at a time.
 *
 * Read from the text, not from Mermaid's database: Mermaid works out dates
 * and forgets how they were written ("after a1", "3d"), and an editor that
 * wrote back computed dates would rewrite the whole plan the first time
 * anything changed. Every line that is not a task — the header, `title`,
 * `dateFormat`, `excludes`, comments, `click` — is kept exactly as it was,
 * and so is every task line nobody edited.
 *
 * A task is `name :meta`, the meta comma-separated: any of the tags `done`,
 * `active`, `crit`, `milestone` first, then by count, as Mermaid reads them —
 * one item is the end, two are the start and the end, three are the id, the
 * start and the end. The end is a duration (`3d`, `1w`), a date, or
 * `until b2`; the start a date or `after a1`.
 */
import type { NameProblem } from "./names";

export const GANTT_TAGS = ["done", "active", "crit", "milestone"] as const;
export type GanttTag = (typeof GANTT_TAGS)[number];

export interface GanttTask {
  kind: "task";
  name: string;
  tags: GanttTag[];
  id: string;
  start: string;
  end: string;
  /** The line as written, kept while the task is unchanged. */
  raw: string;
  indent: string;
}

export interface GanttSection {
  kind: "section";
  name: string;
  raw: string;
  indent: string;
}

export interface GanttOther {
  kind: "other";
  raw: string;
}

export type GanttLine = GanttTask | GanttSection | GanttOther;

/** Statements that are not tasks, though some carry a colon. */
const KEYWORD =
  /^(gantt|title|dateFormat|axisFormat|tickInterval|excludes|includes|todayMarker|weekday|weekend|displayMode|inclusiveEndDates|topAxis|accTitle|accDescr|click|%%)\b/;

export function readGantt(code: string): GanttLine[] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): GanttLine => {
      const indent = /^\s*/.exec(raw)![0];
      const text = raw.trim();
      const section = /^section\s+(.*)$/.exec(text);
      if (section) return { kind: "section", name: section[1].trim(), raw, indent };
      const colon = text.indexOf(":");
      if (!text || KEYWORD.test(text) || colon <= 0) return { kind: "other", raw };
      const name = text.slice(0, colon).trim();
      const parts = text
        .slice(colon + 1)
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const tags: GanttTag[] = [];
      while (parts.length && (GANTT_TAGS as readonly string[]).includes(parts[0])) {
        tags.push(parts.shift() as GanttTag);
      }
      let id = "";
      let start = "";
      let end = "";
      if (parts.length === 1) [end] = parts;
      else if (parts.length === 2) [start, end] = parts;
      else if (parts.length >= 3) [id, start, end] = parts;
      return { kind: "task", name, tags, id, start, end, raw, indent };
    });
}

/** A task as Mermaid wants it, fields left out from the front when empty. */
export function taskLine(task: Omit<GanttTask, "raw" | "kind">): string {
  const parts: string[] = [...task.tags];
  const id = task.id.trim();
  const start = task.start.trim();
  const end = task.end.trim() || "1d";
  if (id) parts.push(id, start || "after " + id, end);
  else if (start) parts.push(start, end);
  else parts.push(end);
  // A colon or comma in the name would be read as the start of the meta.
  const name = task.name.replace(/[:,]/g, " ").replace(/\s+/g, " ").trim() || "Task";
  return `${task.indent}${name} :${parts.join(", ")}`;
}

export function writeGantt(lines: GanttLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

/** A task changed: rewritten from its fields; untouched tasks keep their line. */
export function withTask(
  lines: GanttLine[],
  index: number,
  patch: Partial<GanttTask>,
): GanttLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "task") return l;
    const next = { ...l, ...patch };
    return { ...next, raw: taskLine(next) };
  });
}

/**
 * A task's id changed, or given or taken away, and with it every task that
 * starts after it or runs until it, and every click on it. An id needs a start
 * beside it, or it is read as one: `starts` is the day a task without has now.
 */
export function withId(
  lines: GanttLine[],
  index: number,
  to: string,
  starts: string,
): GanttLine[] | NameProblem {
  const task = lines[index];
  if (task?.kind !== "task") return lines;
  if (/[\s,:;#%]/.test(to) || [...GANTT_TAGS, "vert"].includes(to)) return "refused";
  if (to && lines.some((l, i) => i !== index && l.kind === "task" && l.id === to))
    return "taken";
  if (to && !task.start && !starts) return "refused";
  const was = task.id;
  const next = withTask(lines, index, { id: to, start: task.start || (to ? starts : "") });
  if (!was || !to) return next;
  const named = (when: string) =>
    /^(?:after|until)\s/.test(when)
      ? when.replace(/\S+/g, (word, at: number) => (at && word === was ? to : word))
      : when;
  return next.map((l, i) => {
    if (l.kind === "task") {
      const [start, end] = [named(l.start), named(l.end)];
      return start === l.start && end === l.end ? l : withTask(next, i, { start, end })[i];
    }
    const click = l.kind === "other" && /^(\s*click\s+)(\S+)([\s\S]*)$/.exec(l.raw);
    if (!click) return l;
    const ids = click[2].split(",").map((id) => (id === was ? to : id));
    return { ...l, raw: click[1] + ids.join(",") + click[3] };
  });
}

/** Indexes of the tasks in each section, the ones before the first section under -1. */
export function tasksBySection(
  lines: GanttLine[],
): Array<{ section: number; tasks: number[] }> {
  const groups: Array<{ section: number; tasks: number[] }> = [{ section: -1, tasks: [] }];
  lines.forEach((l, i) => {
    if (l.kind === "section") groups.push({ section: i, tasks: [] });
    else if (l.kind === "task") groups[groups.length - 1].tasks.push(i);
  });
  return groups.filter((g) => g.section !== -1 || g.tasks.length > 0);
}

/** A new task straight after line `after` (a task or a section heading). */
export function addTask(lines: GanttLine[], after: number): GanttLine[] {
  const ref = lines[after];
  const indent =
    ref?.kind === "task" ? ref.indent : ref?.kind === "section" ? ref.indent + "  " : "  ";
  const fields = { name: "New task", tags: [], id: "", start: "", end: "1d", indent };
  const task: GanttTask = { kind: "task", ...fields, raw: taskLine(fields) };
  return [...lines.slice(0, after + 1), task, ...lines.slice(after + 1)];
}

/** A new section at the end, with one task in it. */
export function addSection(lines: GanttLine[]): GanttLine[] {
  const indent =
    (lines.find((l) => l.kind === "section") as GanttSection | undefined)?.indent ?? "  ";
  const section: GanttSection = {
    kind: "section",
    name: "New section",
    raw: `${indent}section New section`,
    indent,
  };
  return addTask([...lines, section], lines.length);
}

export function renameSection(lines: GanttLine[], index: number, name: string): GanttLine[] {
  return lines.map((l, i) =>
    i === index && l.kind === "section"
      ? {
          ...l,
          name,
          raw: `${l.indent}section ${name.replace(/\n/g, " ").trim() || "Section"}`,
        }
      : l,
  );
}

export function removeLine(lines: GanttLine[], index: number): GanttLine[] {
  return lines.filter((_, i) => i !== index);
}

/** Swap a task with the previous (-1) or next (+1) task in its section. */
export function moveTask(lines: GanttLine[], index: number, delta: -1 | 1): GanttLine[] {
  const group = tasksBySection(lines).find((g) => g.tasks.includes(index));
  if (!group) return lines;
  const at = group.tasks.indexOf(index);
  const other = group.tasks[at + delta];
  if (other === undefined) return lines;
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

/** The value of a single-line setting (`title`, `dateFormat`), or "". */
export function setting(lines: GanttLine[], key: string): string {
  for (const l of lines) {
    const m = new RegExp(`^\\s*${key}\\s+(.*)$`).exec(l.raw);
    if (m) return m[1].trim();
  }
  return "";
}

/** Set (or add, after the header) a single-line setting; empty removes it. */
export function withSetting(lines: GanttLine[], key: string, value: string): GanttLine[] {
  const v = value.replace(/\n/g, " ").trim();
  const at = lines.findIndex((l) => new RegExp(`^\\s*${key}\\b`).test(l.raw));
  if (at >= 0) {
    if (!v) return removeLine(lines, at);
    const indent = /^\s*/.exec(lines[at].raw)![0];
    return lines.map((l, i) => (i === at ? { kind: "other", raw: `${indent}${key} ${v}` } : l));
  }
  if (!v) return lines;
  const header = lines.findIndex((l) => /^\s*gantt\b/.test(l.raw));
  const line: GanttOther = { kind: "other", raw: `  ${key} ${v}` };
  return [...lines.slice(0, header + 1), line, ...lines.slice(header + 1)];
}
