/**
 * A gantt chart's picture, as data, for both drawings — the canvas adapts
 * it, `renderSvg` writes it — so they cannot disagree.
 *
 * Drawn as Mermaid draws one, from the dates Mermaid works out: a row per
 * task in the order written, each section's rows on a band of its colour
 * with the section's name at the left, a bar from each task's start to its
 * end on a time axis along the bottom, a milestone a diamond, excluded days
 * shaded. The one choice made differently is the width: Mermaid fills the
 * page it is put on; here a day has a width, so a plan of a week and one of
 * a year are both readable.
 */

import { mix } from "./mindmap";
import { isLight, themeOf, type Paint, inkOn } from "./paint";

export const GN = {
  barH: 20,
  gap: 4,
  top: 50,
  left: 75,
  right: 75,
  bottom: 50,
  titleY: 25,
  font: 11,
} as const;

const DAY = 864e5;

export interface GnTaskIn {
  id: string;
  start: number;
  /** Where the bar ends: Mermaid's render end, which leaves out excluded days at the end. */
  end: number;
  /** Which section it is in, by order. */
  section: number;
  milestone: boolean;
  vert: boolean;
}

export interface GnBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GnChart {
  w: number;
  h: number;
  bands: Array<{ y: number; h: number; style: number }>;
  sections: Array<{ label: string; y: number }>;
  ticks: Array<{ x: number; label: string }>;
  excluded: Array<{ x: number; w: number }>;
  /** Where the axis is, and how far the grid's lines reach up. */
  axisY: number;
  title: string;
  /** The scale, for reading a date back off a place: ms at `x0`, and ms per px. */
  t0: number;
  x0: number;
  msPerPx: number;
}

/** The tick spacings tried, smallest first, and how a tick falls on one. */
const STEPS: Array<[number, (d: Date) => boolean]> = [
  [3600e3, () => true],
  [6 * 3600e3, (d) => d.getHours() % 6 === 0],
  [DAY, () => true],
  [2 * DAY, (d) => d.getDate() % 2 === 1],
  [7 * DAY, (d) => d.getDay() === 0],
  [30 * DAY, (d) => d.getDate() === 1],
  [91 * DAY, (d) => d.getDate() === 1 && d.getMonth() % 3 === 0],
  [365 * DAY, (d) => d.getDate() === 1 && d.getMonth() === 0],
];

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const DAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");

/** A date in d3's `strftime` style, as Mermaid's `axisFormat` writes it — the common fields. */
export function strftime(format: string, d: Date): string {
  return format.replace(/%([YymdeHMSbBaAjI%])/g, (_, f: string) => {
    switch (f) {
      case "Y":
        return String(d.getFullYear());
      case "y":
        return pad(d.getFullYear() % 100);
      case "m":
        return pad(d.getMonth() + 1);
      case "d":
        return pad(d.getDate());
      case "e":
        return String(d.getDate()).padStart(2, " ");
      case "H":
        return pad(d.getHours());
      case "I":
        return pad(d.getHours() % 12 || 12);
      case "M":
        return pad(d.getMinutes());
      case "S":
        return pad(d.getSeconds());
      case "b":
        return MONTHS[d.getMonth()];
      case "a":
        return DAYS[d.getDay()];
      default:
        return f === "%" ? "%" : "";
    }
  });
}

/**
 * Everything's place: the chart behind, and a box for each task — its bar,
 * or for a milestone its diamond's square.
 */
export function ganttChart(
  tasks: GnTaskIn[],
  opts: {
    sections: string[];
    title: string;
    axisFormat: string;
    excluded: (d: Date) => boolean;
  },
): { chart: GnChart; boxes: Map<string, GnBox> } {
  const rows = tasks.filter((t) => !t.vert);
  const t0 = Math.min(...tasks.map((t) => t.start));
  const t1 = Math.max(...tasks.map((t) => t.end), t0 + DAY);
  const span = t1 - t0;
  // Thirty pixels a day, the chart between 600 and 1500 wide.
  const width = Math.max(600, Math.min(1500, (span / DAY) * 30));
  const msPerPx = span / width;
  const x = (t: number) => GN.left + (t - t0) / msPerPx;
  const row = GN.barH + GN.gap;
  const h = GN.top * 2 + rows.length * row;
  const w = width + GN.left + GN.right;
  const boxes = new Map<string, GnBox>();
  rows.forEach((t, i) => {
    const y = GN.top + i * row;
    if (t.milestone) {
      const mid = (x(t.start) + x(t.end)) / 2;
      boxes.set(t.id, { x: mid - GN.barH / 2, y, w: GN.barH, h: GN.barH });
    } else
      boxes.set(t.id, { x: x(t.start), y, w: Math.max(4, x(t.end) - x(t.start)), h: GN.barH });
  });
  for (const t of tasks) {
    if (t.vert)
      boxes.set(t.id, { x: x(t.start) - 4, y: GN.top - 15, w: 8, h: h - GN.top - 20 });
  }
  const bands = rows.map((t, i) => ({
    y: GN.top + i * row - GN.gap / 2,
    h: row,
    style: t.section % 4,
  }));
  const sections = opts.sections.flatMap((label, s) => {
    const mine = rows.map((t, i) => (t.section === s ? i : -1)).filter((i) => i >= 0);
    return mine.length
      ? [{ label, y: GN.top + ((mine[0] + mine[mine.length - 1] + 1) / 2) * row - GN.gap / 2 }]
      : [];
  });
  // Ticks: the finest spacing that leaves ninety pixels between them.
  const [step, falls] = STEPS.find(([s]) => s / msPerPx >= 90) ?? STEPS[STEPS.length - 1];
  const fine = step < DAY ? 3600e3 : DAY;
  const ticks: GnChart["ticks"] = [];
  const first = new Date(t0);
  if (fine === DAY) first.setHours(0, 0, 0, 0);
  else first.setMinutes(0, 0, 0);
  for (let d = first; d.getTime() <= t1;) {
    if (d.getTime() >= t0 && falls(d)) {
      ticks.push({ x: x(d.getTime()), label: strftime(opts.axisFormat, d) });
    }
    // Days are stepped by date: the one the clocks go back on is 25 hours
    // long, and a day's worth of hours from its midnight is still that day.
    const next = new Date(d.getTime() + fine);
    if (fine === DAY) next.setTime(new Date(d).setDate(d.getDate() + 1));
    d = next;
  }
  const excluded: GnChart["excluded"] = [];
  if (span / DAY <= 2000) {
    for (let d = new Date(new Date(t0).setHours(0, 0, 0, 0)); d.getTime() < t1;) {
      const next = new Date(d);
      next.setDate(d.getDate() + 1);
      if (opts.excluded(d)) {
        const a = Math.max(x(d.getTime()), GN.left);
        excluded.push({ x: a, w: Math.min(x(next.getTime()), x(t1)) - a });
      }
      d = next;
    }
  }
  return {
    chart: {
      w,
      h,
      bands,
      sections,
      ticks,
      excluded,
      axisY: h - GN.bottom,
      title: opts.title,
      t0,
      x0: GN.left,
      msPerPx,
    },
    boxes,
  };
}

/** Mermaid's task colours, by state: fill, stroke, and the colour of words inside. */
export function taskColours(
  tags: { done?: boolean; active?: boolean; crit?: boolean },
  paint: Paint,
): {
  fill: string;
  stroke: string;
  ink: string;
} {
  const own = themeOf(paint)?.tasks;
  if (own) {
    const state = tags.done ? "done" : tags.active ? "active" : tags.crit ? "crit" : "plain";
    const [fill, stroke] = own[state];
    return { fill, stroke: tags.crit ? own.crit[1] : stroke, ink: inkOn(fill) };
  }
  const fill = tags.done
    ? "#d3d3d3"
    : tags.active
      ? "#bfc7ff"
      : tags.crit
        ? "#ff0000"
        : "#8a90dd";
  const stroke = tags.crit ? "#ff8888" : tags.done ? "#808080" : "#534fbc";
  return { fill, stroke, ink: tags.done || tags.active ? "#000000" : "#ffffff" };
}

/** A section band's colour, for its style (0–3) and the theme. */
export function bandColour(style: number, paint: Paint): string {
  const own = themeOf(paint);
  if (own) return style % 2 ? "transparent" : mix(own.tasks.band, own.colours.bg, 0.2);
  const light = ["rgba(102,102,255,0.49)", "#ffffff", "#fff400", "#ffffff"];
  const dark = ["rgba(102,102,255,0.22)", "transparent", "rgba(255,244,0,0.16)", "transparent"];
  return (isLight(paint) ? light : dark)[style];
}
