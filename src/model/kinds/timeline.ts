/**
 * Timelines: Mermaid's `timeline`, as periods on an axis.
 *
 * Loaded on its own chunk the first time a timeline is opened (`diagram.ts`),
 * like the mindmap. Laid out from its order every time — a timeline's
 * geometry is its sequence, and Mermaid draws it the same way — so there are
 * no stored positions, and the canvas ids are places in that order (`p0`,
 * `s1`), kept by renaming, the commonest edit.
 *
 * Two facts of the format decide the writing. A section runs until the next
 * one, so periods before the first section are written before it and every
 * other period under its own. And `:` followed by a space separates events,
 * so an event that says "Note: x" is written `Note#58; x` and read back as it
 * was typed; a colon with no space after it (`10:30`) needs nothing.
 */
import type {
  AnyNode,
  Direction,
  FlowEdge,
  TimelinePeriodNode,
  TimelineSectionNode,
  TimelineTitleNode,
} from "../types";
import { unplaceholder } from "./shared";
import { textMetrics } from "../../textMetrics";
import { colourAt, laidColours, scaleAt } from "../partColours";
import { setting } from "../settings";
import { eventsHeight, horizontal, TL, TL_FONTS } from "../../render/timeline";

/** Read: Mermaid's placeholder for an escaped colon, back to the colon. */
function readText(raw: unknown): string {
  return unplaceholder(String(raw ?? ""))
    .replace(/#58;/g, ":")
    .trim();
}

/** Write: a colon that would split the line is escaped. */
function writeText(text: string): string {
  return text
    .replace(/\n/g, " ")
    .replace(/:(?=\s|$)/g, "#58;")
    .trim();
}

function width(text: string, font: { family: string; size: number; weight: number }): number {
  return textMetrics().measure(text, font).width;
}

export function parseTimeline(
  db: Record<string, (...a: unknown[]) => unknown>,
  code: string,
): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  title: string;
} {
  const common = db.getCommonDb?.() as { getDiagramTitle?: () => string } | undefined;
  const title = readText(common?.getDiagramTitle?.());
  const sectionNames = ((db.getSections?.() as unknown[]) ?? []).map(readText);
  const tasks =
    (db.getTasks?.() as Array<{ task?: unknown; section?: unknown; events?: unknown[] }>) ?? [];

  // With no sections every period has a colour of its own, unless told not to.
  const each =
    !sectionNames.length && setting(code, ["timeline", "disableMulticolor"]) !== "true";
  const among = each ? tasks.length : sectionNames.length;
  const own = (k: number) => (k < 0 ? {} : { own: colourAt(code, scaleAt, k), among });

  const nodes: AnyNode[] = [];
  if (title) {
    nodes.push({
      id: "title",
      type: "tltitle",
      position: { x: 0, y: 0 },
      selectable: false,
      data: { label: title },
    } satisfies TimelineTitleNode);
  }
  sectionNames.forEach((label, i) =>
    nodes.push({
      id: `s${i}`,
      type: "tlsection",
      position: { x: 0, y: 0 },
      data: { label, sectionIndex: i, ...own(i) },
    } satisfies TimelineSectionNode),
  );
  // A task names its section by text; the first section of that name is it.
  tasks.forEach((task, i) => {
    const name = readText(task.section);
    const index = name ? sectionNames.indexOf(name) : -1;
    const sectionIndex = each ? i : index;
    nodes.push({
      id: `p${i}`,
      type: "tlperiod",
      position: { x: 0, y: 0 },
      data: {
        label: readText(task.task),
        events: (task.events ?? []).map(readText).filter(Boolean),
        section: index >= 0 ? `s${index}` : null,
        sectionIndex,
        ...own(sectionIndex),
      },
    } satisfies TimelinePeriodNode);
  });
  const headerW = headerWidth(nodes);
  for (const n of nodes) if (n.type === "tlperiod") n.data.headerW = headerW;
  return { nodes, edges: [], title };
}

/** Periods in the order they are written: unsectioned first, then section by section. */
function writtenOrder(nodes: AnyNode[]): {
  loose: TimelinePeriodNode[];
  sections: Array<{ section: TimelineSectionNode; periods: TimelinePeriodNode[] }>;
} {
  const periods = nodes.filter((n): n is TimelinePeriodNode => n.type === "tlperiod");
  const sections = nodes.filter((n): n is TimelineSectionNode => n.type === "tlsection");
  const known = new Set(sections.map((s) => s.id));
  return {
    loose: periods.filter((p) => !p.data.section || !known.has(p.data.section)),
    sections: sections.map((section) => ({
      section,
      periods: periods.filter((p) => p.data.section === section.id),
    })),
  };
}

export function serializeTimeline(
  nodes: AnyNode[],
  title: string | undefined,
  direction: Direction,
): string {
  const lines = [horizontal(direction) ? "timeline" : "timeline TD"];
  if (title?.trim()) lines.push(`  title ${title.trim().replace(/\n/g, " ")}`);
  const period = (p: TimelinePeriodNode, indent: string) => {
    const name = writeText(p.data.label) || " ";
    const events = p.data.events.map(writeText).filter(Boolean);
    lines.push(`${indent}${[name, ...events].join(" : ")}`);
  };
  const order = writtenOrder(nodes);
  for (const p of order.loose) period(p, "  ");
  for (const { section, periods } of order.sections) {
    lines.push(`  section ${writeText(section.data.label) || "Section"}`);
    for (const p of periods) period(p, "    ");
  }
  return lines.join("\n") + "\n";
}

/** The file with the colours given to its sections, or to its periods where it has none. */
export function withColours(code: string, nodes: AnyNode[]): string {
  const { loose, sections } = writtenOrder(nodes);
  const parts = sections.length ? sections.map((s) => s.section) : loose;
  return laidColours(
    code,
    scaleAt,
    parts.map((p) => p.data.own),
    Math.max(0, ...parts.map((p) => p.data.among ?? 0)),
  );
}

/** The id each node will have once written and read back; see the mindmap's. */
export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const out = new Map<string, string>();
  const order = writtenOrder(nodes);
  let p = 0;
  for (const period of order.loose) out.set(period.id, `p${p++}`);
  order.sections.forEach(({ section, periods }, s) => {
    out.set(section.id, `s${s}`);
    for (const period of periods) out.set(period.id, `p${p++}`);
  });
  for (const n of nodes) if (n.type === "tltitle") out.set(n.id, "title");
  return out;
}

/** The width of the name column (top-to-bottom) — the widest name, for one straight axis. */
export function headerWidth(nodes: AnyNode[]): number {
  const names = nodes
    .filter((n): n is TimelinePeriodNode => n.type === "tlperiod")
    .map((n) => width(n.data.label, TL_FONTS.period));
  return Math.ceil(Math.max(TL.minWidth - 40, ...names) + TL.padX * 2);
}

/**
 * Where everything goes, top-left corners with sizes. Left to right: the
 * title, then each section's band over its periods, then the periods side by
 * side. Top to bottom: the title, then each section's band, then its periods
 * one under the other, every name the same width so the axis runs straight.
 */
export function layoutTimeline(
  nodes: AnyNode[],
  direction: Direction,
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const order = writtenOrder(nodes);
  const titleNode = nodes.find((n): n is TimelineTitleNode => n.type === "tltitle");
  const across = horizontal(direction);
  const top = titleNode ? TL.titleH + TL.sectionGap : 0;
  const eventWidth = (p: TimelinePeriodNode) =>
    Math.max(0, ...p.data.events.map((e) => width(e, TL_FONTS.event)));

  if (across) {
    const columnW = (p: TimelinePeriodNode) =>
      Math.ceil(
        Math.max(
          TL.minWidth,
          width(p.data.label, TL_FONTS.period) + TL.padX * 2,
          eventWidth(p) + TL.padX * 2,
        ),
      );
    const periodsY = top + TL.sectionH + TL.sectionGap;
    let x = 0;
    const place = (p: TimelinePeriodNode) => {
      const w = columnW(p);
      out[p.id] = {
        x,
        y: periodsY,
        w,
        h: TL.headerH + TL.axisGap + eventsHeight(p.data.events.length),
      };
      x += w + TL.colGap;
    };
    for (const p of order.loose) place(p);
    for (const { section, periods } of order.sections) {
      const start = x;
      for (const p of periods) place(p);
      const end = periods.length ? x - TL.colGap : start + TL.minWidth;
      if (!periods.length) x += TL.minWidth + TL.colGap;
      out[section.id] = { x: start, y: top, w: end - start, h: TL.sectionH };
    }
    if (titleNode) {
      const total = Math.max(TL.minWidth, x - TL.colGap);
      const w = Math.ceil(
        Math.max(width(titleNode.data.label, TL_FONTS.title) + TL.padX * 2, 120),
      );
      out[titleNode.id] = { x: (total - w) / 2, y: 0, w, h: TL.titleH };
    }
    return out;
  }

  const headerW = headerWidth(nodes);
  const eventsW = Math.ceil(
    Math.max(
      TL.minWidth,
      ...nodes
        .filter((n): n is TimelinePeriodNode => n.type === "tlperiod")
        .map((p) => eventWidth(p) + TL.padX * 2),
    ),
  );
  const rowW = headerW + TL.axisGap + eventsW;
  let y = top;
  const place = (p: TimelinePeriodNode) => {
    const h = Math.max(TL.headerH, eventsHeight(p.data.events.length));
    out[p.id] = { x: 0, y, w: rowW, h };
    y += h + TL.colGap;
  };
  for (const p of order.loose) place(p);
  for (const { section, periods } of order.sections) {
    out[section.id] = { x: 0, y, w: rowW, h: TL.sectionH };
    y += TL.sectionH + TL.sectionGap;
    for (const p of periods) place(p);
  }
  if (titleNode) {
    const w = Math.ceil(
      Math.max(width(titleNode.data.label, TL_FONTS.title) + TL.padX * 2, 120),
    );
    out[titleNode.id] = { x: 0, y: 0, w, h: TL.titleH };
  }
  return out;
}
