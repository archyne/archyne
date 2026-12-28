/**
 * A gantt chart's dates, worked out from what Mermaid 13 reads.
 *
 * Up to Mermaid 12 the parser's store answered with each task's start and
 * end as dates. Mermaid 13's model has them as they are written — `after a1`,
 * `3d`, `2024-01-07` — and works them out while drawing, where nothing else
 * can ask. So they are worked out here, by the rules both have always had:
 *
 * - a task with no start begins where the one written before it ends;
 * - `after a b` is the latest end of those named, `until a b` the earliest
 *   start, and an id nothing has is today;
 * - a day `excludes` names, inside a task whose end is a duration or `until`,
 *   makes it a day longer; an end written `YYYY-MM-DD` is left where it is.
 */
import type { MermaidRead } from "./fromMermaid";

interface Task {
  id: string;
  text: string;
  section?: number;
  tags: readonly string[];
  start?: string;
  end: string;
  prevId?: string;
}

interface Model {
  title?: string;
  dateFormat: string;
  axisFormat: string;
  includes: readonly string[];
  excludes: readonly string[];
  inclusiveEndDates: boolean;
  weekend: "friday" | "saturday";
  sections: ReadonlyArray<{ text: string }>;
  tasks: readonly Task[];
}

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
const DAYS = "sunday monday tuesday wednesday thursday friday saturday".split(" ");
const ISO = "YYYY-MM-DD";
/** Past this many days pushed, `excludes` leaves no day at all. */
const MOST_PUSHED = 10_000;

const TOKEN =
  /\[([^\]]+)\]|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|HH|H|hh|h|mm|m|SSS|ss|s|A|a|ZZ|Z|X|x/g;
const pad = (n: number, to = 2) => String(n).padStart(to, "0");
const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};
const offsetOf = (d: Date, colon: string) => {
  const m = -d.getTimezoneOffset();
  const abs = Math.abs(m);
  return `${m < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}${colon}${pad(abs % 60)}`;
};

/** A date written in a dayjs format. */
function format(d: Date, as: string): string {
  return as.replace(TOKEN, (token, literal?: string) => {
    if (literal !== undefined) return literal;
    switch (token) {
      case "YYYY":
        return pad(d.getFullYear(), 4);
      case "YY":
        return pad(d.getFullYear() % 100);
      case "MMMM":
        return MONTHS[d.getMonth()];
      case "MMM":
        return MONTHS[d.getMonth()].slice(0, 3);
      case "MM":
        return pad(d.getMonth() + 1);
      case "M":
        return String(d.getMonth() + 1);
      case "Do":
        return ordinal(d.getDate());
      case "DD":
        return pad(d.getDate());
      case "D":
        return String(d.getDate());
      case "HH":
        return pad(d.getHours());
      case "H":
        return String(d.getHours());
      case "hh":
        return pad(d.getHours() % 12 || 12);
      case "h":
        return String(d.getHours() % 12 || 12);
      case "mm":
        return pad(d.getMinutes());
      case "m":
        return String(d.getMinutes());
      case "SSS":
        return pad(d.getMilliseconds(), 3);
      case "ss":
        return pad(d.getSeconds());
      case "s":
        return String(d.getSeconds());
      case "A":
        return d.getHours() < 12 ? "AM" : "PM";
      case "a":
        return d.getHours() < 12 ? "am" : "pm";
      case "ZZ":
        return offsetOf(d, "");
      case "Z":
        return offsetOf(d, ":");
      case "X":
        return String(Math.floor(d.getTime() / 1000));
      default:
        return String(d.getTime());
    }
  });
}

const FIELD: Record<string, string> = {
  YYYY: "\\d{4}",
  YY: "\\d{2}",
  MMMM: MONTHS.join("|"),
  MMM: MONTHS.map((m) => m.slice(0, 3)).join("|"),
  Do: "\\d{1,2}(?:st|nd|rd|th)",
  SSS: "\\d{3}",
  A: "AM|PM",
  a: "am|pm",
  ZZ: "[+-]\\d{4}",
  Z: "[+-]\\d\\d:\\d\\d",
  X: "\\d+",
  x: "\\d+",
};

/** The date `text` is in the format, or null: strict, as a gantt reads it. */
function parse(text: string, as: string, now: Date): Date | null {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const names: string[] = [];
  let pattern = "";
  let done = 0;
  for (const m of as.matchAll(TOKEN)) {
    pattern += escape(as.slice(done, m.index));
    done = m.index + m[0].length;
    if (m[1] !== undefined) {
      pattern += escape(m[1]);
      continue;
    }
    names.push(m[0]);
    pattern += `(${FIELD[m[0]] ?? (m[0].length === 2 ? "\\d{2}" : "\\d{1,2}")})`;
  }
  const found = new RegExp(`^${pattern}${escape(as.slice(done))}$`).exec(text);
  if (!found) return null;
  const f: Record<string, number> = {};
  let after: boolean | undefined;
  let offset: number | undefined;
  for (const [i, name] of names.entries()) {
    const v = found[i + 1];
    if (name === "x") return new Date(Number(v));
    if (name === "X") return new Date(Number(v) * 1000);
    if (name === "YYYY") f.y = Number(v);
    else if (name === "YY") f.y = Number(v) + (Number(v) > 68 ? 1900 : 2000);
    else if (name === "MMMM") f.mo = MONTHS.indexOf(v);
    else if (name === "MMM") f.mo = MONTHS.findIndex((x) => x.startsWith(v));
    else if (name === "MM" || name === "M") f.mo = Number(v) - 1;
    else if (/^D/.test(name)) f.d = Number.parseInt(v, 10);
    else if (/^h/i.test(name)) f.h = Number(v);
    else if (/^m/.test(name)) f.mi = Number(v);
    else if (name === "SSS") f.ms = Number(v);
    else if (/^s/.test(name)) f.s = Number(v);
    else if (/^a$/i.test(name)) after = v.toLowerCase() === "pm";
    else {
      const [h, m] = [Number(v.slice(1, 3)), Number(v.slice(-2))];
      offset = (v[0] === "-" ? -1 : 1) * (h * 60 + m);
    }
  }
  if (after !== undefined && f.h !== undefined) f.h = (f.h % 12) + (after ? 12 : 0);
  // What the format leaves out: this year, and the first of whatever is
  // smaller than the largest thing it says.
  const y = f.y ?? now.getFullYear();
  const mo = f.mo ?? (f.y === undefined ? now.getMonth() : 0);
  const d = f.d ?? (f.y === undefined && f.mo === undefined ? now.getDate() : 1);
  const rest = [f.h ?? 0, f.mi ?? 0, f.s ?? 0, f.ms ?? 0] as const;
  const date =
    offset === undefined
      ? new Date(y, mo, d, ...rest)
      : new Date(Date.UTC(y, mo, d, ...rest) - offset * 60_000);
  // `2024-02-31` is a day no month has. With an offset the text is in
  // another zone, and does not come back as it was written.
  return offset !== undefined || format(date, as) === text ? date : null;
}

const addDays = (d: Date, n: number) => {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
};

/** `3d`, `1.5h`, `2M` later; null when it is not a length of time. */
function later(from: Date, text: string): Date | null {
  const m = /^(\d+(?:\.\d+)?)(ms|[Mdhmswy])$/.exec(text);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  const unit = m[2];
  if (unit === "d") return addDays(from, Math.round(n));
  if (unit === "w") return addDays(from, Math.round(n * 7));
  if (unit === "M" || unit === "y") {
    // The same day of that month, or the last it has.
    const next = new Date(from);
    next.setDate(1);
    next.setMonth(next.getMonth() + Math.trunc(unit === "y" ? n * 12 : n));
    const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(from.getDate(), last));
    return next;
  }
  const ms = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[unit as "ms" | "s" | "m" | "h"];
  return new Date(from.getTime() + n * ms);
}

interface Dated {
  start?: Date;
  end?: Date;
  drawnEnd?: Date;
}

export function ganttDates(model: Model, now = new Date()): Dated[] {
  const as = model.dateFormat.trim();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const at = new Map(model.tasks.map((t, i) => [t.id, i]));
  const out: Dated[] = model.tasks.map(() => ({}));
  const includes = new Set(model.includes);
  const excludes = new Set(model.excludes);

  const left = (d: Date) => {
    const written = [format(d, as), format(d, ISO)];
    if (written.some((w) => includes.has(w))) return false;
    const day = d.getDay();
    const weekend = model.weekend === "friday" ? [5, 6] : [6, 0];
    return (
      (excludes.has("weekends") && weekend.includes(day)) ||
      excludes.has(DAYS[day]) ||
      written.some((w) => excludes.has(w))
    );
  };

  /** What `after`/`until` comes to; undefined while a task it names has no date yet. */
  const named = (ids: string, side: "start" | "end"): Date | undefined => {
    const known = ids.split(/\s+/).flatMap((id) => (at.has(id) ? [at.get(id)!] : []));
    if (!known.length) return today;
    const dates = known.map((i) => out[i][side]);
    if (dates.some((d) => !d)) return undefined;
    const times = dates.map((d) => d!.getTime());
    return new Date(side === "end" ? Math.max(...times) : Math.min(...times));
  };

  const startOf = (t: Task): Date | undefined => {
    if (t.start === undefined) {
      const before = t.prevId === undefined ? undefined : at.get(t.prevId);
      if (before === undefined) throw new Error(`Task "${t.text.trim()}" has no start date`);
      return out[before].end;
    }
    const text = t.start.trim();
    const after = /^after\s+([\d\w- ]+)/.exec(text);
    if (after) return named(after[1].trim(), "end");
    if (/^x$/i.test(as) && /^\d+$/.test(text)) return new Date(Number(text));
    const date = parse(text, as, now) ?? new Date(text);
    const year = date.getFullYear();
    if (Number.isNaN(year) || Math.abs(year) > 10_000) throw new Error(`Invalid date:${text}`);
    return date;
  };

  const resolve = (i: number): boolean => {
    const t = model.tasks[i];
    const o = out[i];
    o.start ??= startOf(t);
    if (!o.start) return false;
    const text = t.end.trim();
    const until = /^until\s+([\d\w- ]+)/.exec(text);
    const date = parse(text, as, now);
    let end = until
      ? named(until[1].trim(), "start")
      : date
        ? model.inclusiveEndDates
          ? addDays(date, 1)
          : date
        : (later(o.start, text) ?? o.start);
    if (!end) return false;
    // An end written as a day is that day, whatever is left out before it.
    if (excludes.size && !parse(text, ISO, now)) {
      const most = addDays(end, MOST_PUSHED);
      let out = false;
      for (let day = addDays(o.start, 1); day <= end; day = addDays(day, 1)) {
        if (!out) o.drawnEnd = end;
        out = left(day);
        if (out) end = addDays(end, 1);
        if (end > most) throw new Error(`Every day of "${t.text.trim()}" is excluded`);
      }
    }
    o.end = end;
    return true;
  };

  // A task can wait for one written below it: again until nothing more is known.
  let waiting = model.tasks.map((_, i) => i);
  for (;;) {
    const still = waiting.filter((i) => !resolve(i));
    if (!still.length || still.length === waiting.length) break;
    waiting = still;
  }
  return out;
}

export function ganttStore(model: Model): MermaidRead["db"] {
  const dates = ganttDates(model);
  const tasks = model.tasks.map((t, i) => {
    // Two that wait for each other never get a date; they stand at today.
    const start = dates[i].start ?? new Date(new Date().setHours(0, 0, 0, 0));
    return {
      id: t.id,
      task: t.text,
      type: t.section === undefined ? "" : (model.sections[t.section]?.text ?? ""),
      startTime: start,
      endTime: dates[i].end ?? start,
      renderEndTime: dates[i].drawnEnd ?? null,
      ...Object.fromEntries(
        ["active", "done", "crit", "milestone", "vert"].map((k) => [k, t.tags.includes(k)]),
      ),
    };
  });
  return {
    getTasks: () => tasks,
    getDateFormat: () => model.dateFormat,
    getAxisFormat: () => model.axisFormat,
    getIncludes: () => [...model.includes],
    getExcludes: () => [...model.excludes],
  };
}
