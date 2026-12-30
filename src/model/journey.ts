/**
 * A user journey's sections and tasks, as rows that can be edited one at a
 * time — and the actors who take part, each with the way the journey went
 * for them.
 *
 *     journey
 *       title My working day
 *       section Go to work
 *         Make tea: 5: Me
 *         Do work: 1: Me, Cat
 *
 * A task is `name: score: actor, actor`, the actors optional. Read from the
 * text, like a gantt chart's tasks (see `model/gantt.ts`): every line that is
 * not a task or a section is kept, and so is every task nobody touched.
 *
 * Mermaid reads up to the first colon as the name and a section heading
 * with one fails to parse, so a colon typed into either is written `∶`,
 * which looks the same and is not one; an actor's comma, which would make
 * two actors, is written as a space.
 */
import { carried, fillAt, FILLS, type Stood } from "./partColours";

export interface JourneyTask {
  kind: "task";
  name: string;
  /** As written; 1 to 5 draws a face, Mermaid takes others and draws less. */
  score: string;
  actors: string[];
  indent: string;
  raw: string;
}

export interface JourneySection extends Stood {
  kind: "section";
  name: string;
  indent: string;
  raw: string;
}

export interface JourneyOther {
  kind: "other";
  raw: string;
}

export type JourneyLine = JourneyTask | JourneySection | JourneyOther;

const KEYWORD = /^(journey|title|accTitle|accDescr|%%)\b/;

/**
 * The sections that have a colour, in turn: those with tasks. One that says
 * again the name of the one before it goes on with it.
 */
function coloured(lines: JourneyLine[]): JourneySection[] {
  const out: JourneySection[] = [];
  let section: JourneySection | undefined;
  for (const l of lines) {
    if (l.kind === "section") section = l;
    else if (l.kind === "task" && section && out.at(-1)?.name !== section.name) {
      out.push(section);
    }
  }
  return out;
}

export function readJourney(code: string): JourneyLine[] {
  // Settings above the header are written as tasks are, `name: value`.
  let above = /^\s*---\s*\n/.test(code);
  const lines = code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw, i): JourneyLine => {
      const indent = /^\s*/.exec(raw)![0];
      const text = raw.trim();
      if (above) {
        if (i > 0 && text === "---") above = false;
        return { kind: "other", raw };
      }
      const section = /^section\s+(.*)$/.exec(text);
      if (section) return { kind: "section", name: section[1].trim(), indent, raw };
      if (!text || KEYWORD.test(text) || !text.includes(":")) return { kind: "other", raw };
      const [name, score = "", ...rest] = text.split(":");
      const actors = rest
        .join(":")
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean);
      return { kind: "task", name: name.trim(), score: score.trim(), actors, indent, raw };
    });
  coloured(lines).forEach((s, place, all) => Object.assign(s, { place, among: all.length }));
  return lines;
}

export function writeJourney(lines: JourneyLine[]): string {
  // A section that moved, or lost its place to another, takes its colour along.
  return carried(lines.map((l) => l.raw).join("\n") + "\n", fillAt, coloured(lines), FILLS);
}

const noColon = (text: string) => text.replace(/\n/g, " ").replace(/:/g, "∶").trim();
const actorName = (text: string) =>
  noColon(text).replace(/,/g, " ").replace(/\s+/g, " ").trim();

export function taskLine(t: Omit<JourneyTask, "kind" | "raw">): string {
  const actors = t.actors.map(actorName).filter(Boolean);
  const score = /^\d+(\.\d+)?$/.test(t.score.trim()) ? t.score.trim() : "3";
  return `${t.indent}${noColon(t.name) || "Task"}: ${score}${actors.length ? `: ${actors.join(", ")}` : ""}`;
}

/** Indexes of the tasks in each section, the ones before the first section under -1. */
export function tasksBySection(
  lines: JourneyLine[],
): Array<{ section: number; tasks: number[] }> {
  const groups: Array<{ section: number; tasks: number[] }> = [{ section: -1, tasks: [] }];
  lines.forEach((l, i) => {
    if (l.kind === "section") groups.push({ section: i, tasks: [] });
    else if (l.kind === "task") groups[groups.length - 1].tasks.push(i);
  });
  return groups.filter((g) => g.section !== -1 || g.tasks.length > 0);
}

export function withTask(
  lines: JourneyLine[],
  index: number,
  patch: Partial<Pick<JourneyTask, "name" | "score" | "actors">>,
): JourneyLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "task") return l;
    const next = { ...l, ...patch };
    return { ...next, raw: taskLine(next) };
  });
}

/** A task straight after line `after` (a task or a section heading), with the actors of the one before. */
export function addTask(lines: JourneyLine[], after: number, name: string): JourneyLine[] {
  const ref = lines[after];
  const indent =
    ref?.kind === "task" ? ref.indent : ref?.kind === "section" ? ref.indent + "  " : "  ";
  const fields = { name, score: "3", actors: ref?.kind === "task" ? ref.actors : [], indent };
  const task: JourneyTask = { kind: "task", ...fields, raw: taskLine(fields) };
  return [...lines.slice(0, after + 1), task, ...lines.slice(after + 1)];
}

/** A section at the end, with one task in it. */
export function addSection(lines: JourneyLine[], name: string, task: string): JourneyLine[] {
  const indent =
    (lines.find((l) => l.kind === "section") as JourneySection | undefined)?.indent ?? "  ";
  const actors =
    (lines.findLast((l) => l.kind === "task") as JourneyTask | undefined)?.actors ?? [];
  const section: JourneySection = {
    kind: "section",
    name,
    indent,
    raw: `${indent}section ${noColon(name)}`,
  };
  const withSection = [...lines, section];
  const added = addTask(withSection, withSection.length - 1, task);
  return withTask(added, added.length - 1, { actors });
}

export function renameSection(
  lines: JourneyLine[],
  index: number,
  name: string,
): JourneyLine[] {
  return lines.map((l, i) =>
    i === index && l.kind === "section"
      ? { ...l, name: noColon(name), raw: `${l.indent}section ${noColon(name) || "Section"}` }
      : l,
  );
}

export function removeLine(lines: JourneyLine[], index: number): JourneyLine[] {
  return lines.filter((_, i) => i !== index);
}

/** A section heading and every task under it. */
export function removeSection(lines: JourneyLine[], index: number): JourneyLine[] {
  const group = tasksBySection(lines).find((g) => g.section === index);
  const gone = new Set([index, ...(group?.tasks ?? [])]);
  return lines.filter((_, i) => !gone.has(i));
}

/** Swap a task with the previous (-1) or next (+1) task in its section. */
export function moveTask(lines: JourneyLine[], index: number, delta: -1 | 1): JourneyLine[] {
  const group = tasksBySection(lines).find((g) => g.tasks.includes(index));
  const other = group?.tasks[group.tasks.indexOf(index) + delta];
  if (other === undefined) return lines;
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

export function title(lines: JourneyLine[]): string {
  for (const l of lines) {
    const m = l.kind === "other" ? /^\s*title\s+(.*)$/.exec(l.raw) : null;
    if (m) return m[1].trim();
  }
  return "";
}

export function withTitle(lines: JourneyLine[], value: string): JourneyLine[] {
  const v = value.replace(/\n/g, " ").trim();
  const at = lines.findIndex((l) => l.kind === "other" && /^\s*title\b/.test(l.raw));
  if (at >= 0) {
    if (!v) return removeLine(lines, at);
    const indent = /^\s*/.exec(lines[at].raw)![0];
    return lines.map((l, i) => (i === at ? { kind: "other", raw: `${indent}title ${v}` } : l));
  }
  if (!v) return lines;
  const header = lines.findIndex((l) => /^\s*journey\b/.test(l.raw));
  const line: JourneyOther = { kind: "other", raw: `  title ${v}` };
  return [...lines.slice(0, header + 1), line, ...lines.slice(header + 1)];
}

/* ---------- actors ---------- */

/** Every actor, in the order first named. */
export function actors(lines: JourneyLine[]): string[] {
  return [...new Set(lines.flatMap((l) => (l.kind === "task" ? l.actors : [])))];
}

/** An actor renamed in every task that names them, those lines alone rewritten. */
export function renameActor(lines: JourneyLine[], from: string, to: string): JourneyLine[] {
  const name = actorName(to);
  if (!name || name === from) return lines;
  return lines.map((l) => {
    if (l.kind !== "task" || !l.actors.includes(from)) return l;
    // Renamed onto an actor the task already has: once, not twice.
    const next = { ...l, actors: [...new Set(l.actors.map((a) => (a === from ? name : a)))] };
    return { ...next, raw: taskLine(next) };
  });
}

/** How the journey went for one actor: the tasks they are in, in order, and their average score. */
export function journeyOf(
  lines: JourneyLine[],
  actor: string,
): { tasks: Array<{ name: string; score: number }>; average: number | null } {
  const tasks = lines.flatMap((l) =>
    l.kind === "task" && l.actors.includes(actor) && Number.isFinite(Number(l.score))
      ? [{ name: l.name, score: Number(l.score) }]
      : [],
  );
  const average = tasks.length
    ? Math.round((tasks.reduce((s, t) => s + t.score, 0) / tasks.length) * 10) / 10
    : null;
  return { tasks, average };
}
