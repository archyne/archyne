/**
 * Wardley maps on the canvas: Mermaid's `wardley-beta`, drawn from what
 * Mermaid reads (its `getWardleyData`) and edited in the lines it read.
 *
 *     wardley-beta
 *       anchor Customer [0.95, 0.60]
 *       component Cup of tea [0.80, 0.60]
 *       component Kettle [0.40, 0.35] inertia
 *       Customer -> Cup of tea
 *       evolve Kettle 0.62
 *
 * A component's place is in its line — `[visibility, evolution]` — so it
 * is where it is dragged to, written back in the style the file uses
 * (`0.42` or `42.0`). Links are connections drawn between components;
 * renaming one renames it wherever it is named. Canvas ids are lines:
 * `wl5` is what is written on line 5, `wle9` the link on line 9.
 */
import type { AnyNode, FlowEdge, WlLinkInfo, WlNodeData } from "../types";
import type { FamilyEdit } from "../families";
import {
  WL,
  WL_FONT,
  WL_STAGES,
  between,
  project,
  stagesOf,
  unproject,
  type WlFrame,
  type WlMap,
} from "../../render/wardley";
import { textMetrics } from "../../textMetrics";

export interface WlDoc {
  code: string;
}

const NUM = "[0-9]+(?:\\.[0-9]+)?";
const NAME = `"[^"]*"|'[^']*'|[^\\[\\]"']+?`;
const COORDS = `\\[\\s*(${NUM})\\s*,\\s*(${NUM})\\s*\\]`;

type Line =
  | {
      kind: "component" | "anchor";
      line: number;
      indent: string;
      name: string;
      v: string;
      e: string;
      rest: string;
    }
  | {
      kind: "pcomp";
      line: number;
      indent: string;
      name: string;
      e: string;
      rest: string;
      parent: string;
    }
  | {
      kind: "note";
      line: number;
      indent: string;
      text: string;
      v: string;
      e: string;
      rest: string;
    }
  | { kind: "evolve"; line: number; indent: string; name: string; target: string }
  | { kind: "pipeline"; line: number; end: number; name: string }
  | { kind: "link"; line: number; indent: string; link: LinkParts }
  | { kind: "other"; line: number };

export interface LinkParts {
  from: string;
  to: string;
  /** The ends as written, quotes and all, for a rename to replace and nothing else. */
  fromText?: string;
  toText?: string;
  dashed: boolean;
  flow: "" | "forward" | "backward" | "bidirectional";
  label: string;
}

/** A name as written, its quotes taken off. */
const unquote = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, "$2");

/** A name as a line holds it: bare where the grammar takes it bare, else quoted. */
export function nameText(name: string): string {
  const bare =
    /^[A-Za-z](?:[A-Za-z0-9_()&]|-(?!>))*(?:[ \t]+[A-Za-z(](?:[A-Za-z0-9_()&]|-(?!>))*)*$/;
  const keyword =
    /^(title|accTitle|accDescr|component|anchor|note|evolve|pipeline|evolution|size|annotations?|accelerator|deaccelerator|label|inertia)\b/;
  const clean = name.replace(/[\r\n]+/g, " ").trim();
  return bare.test(clean) && !keyword.test(clean) ? clean : `"${clean.replace(/"/g, "'")}"`;
}

const ARROWS = /-\.->|-->|->|\+'[^']*'(?:<>|<|>)|\+<>|\+>|\+<|>/y;

/** A link's ends, how it is drawn and its label, or null if the line is no link. */
export function splitLink(text: string): LinkParts | null {
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      continue;
    }
    ARROWS.lastIndex = i;
    const m = ARROWS.exec(text);
    if (!m || i === 0) continue;
    let rest = text.slice(i + m[0].length);
    let arrow = m[0];
    // A port then an arrow: `A +> -> B` is not written, but `A +>B` is.
    const after = /^\s*(-\.->|-->|->)/.exec(rest);
    if (after && arrow.startsWith("+")) {
      rest = rest.slice(after[0].length);
      arrow = after[1] + arrow;
    }
    let label = "";
    const semi = rest.indexOf(";");
    if (semi >= 0) {
      label = rest.slice(semi + 1).trim();
      rest = rest.slice(0, semi);
    }
    const to = rest.replace(/\s*\+(<>|>|<)\s*$/, "");
    const flowLabel = /^\+'([^']*)'/.exec(m[0])?.[1];
    const flow = arrow.includes("<>")
      ? "bidirectional"
      : arrow.includes("+<") || /'</.test(arrow)
        ? "backward"
        : arrow.includes("+>") || /'>/.test(arrow) || /\+>/.test(rest)
          ? "forward"
          : "";
    if (!text.slice(0, i).trim() || !to.trim()) return null;
    return {
      from: unquote(text.slice(0, i)),
      to: unquote(to),
      fromText: text.slice(0, i).trim(),
      toText: to.trim(),
      dashed: arrow.includes("-.->"),
      flow,
      label: flowLabel ?? label,
    };
  }
  return null;
}

const KEYWORD =
  /^\s*(wardley-beta|title|accTitle|accDescr|size|evolution|annotations?|accelerator|deaccelerator|%%)\b/i;

export function readWl(code: string): Line[] {
  const raw = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const out: Line[] = [];
  let pipeline: Extract<Line, { kind: "pipeline" }> | null = null;
  raw.forEach((text, line) => {
    const indent = /^\s*/.exec(text)![0];
    if (pipeline) {
      if (/^\s*\}/.test(text)) {
        pipeline.end = line;
        pipeline = null;
        out.push({ kind: "other", line });
        return;
      }
      const m = new RegExp(`^\\s*component\\s+(${NAME})\\s*\\[\\s*(${NUM})\\s*\\](.*)$`).exec(
        text,
      );
      if (m) {
        out.push({
          kind: "pcomp",
          line,
          indent,
          name: unquote(m[1]),
          e: m[2],
          rest: m[3],
          parent: pipeline.name,
        });
      } else out.push({ kind: "other", line });
      return;
    }
    const thing = new RegExp(`^\\s*(component|anchor)\\s+(${NAME})\\s*${COORDS}(.*)$`).exec(
      text,
    );
    if (thing) {
      out.push({
        kind: thing[1] as "component" | "anchor",
        line,
        indent,
        name: unquote(thing[2]),
        v: thing[3],
        e: thing[4],
        rest: thing[5],
      });
      return;
    }
    const note = new RegExp(`^\\s*note\\s+("[^"]*"|'[^']*')\\s*${COORDS}(.*)$`).exec(text);
    if (note) {
      out.push({
        kind: "note",
        line,
        indent,
        text: unquote(note[1]),
        v: note[2],
        e: note[3],
        rest: note[4],
      });
      return;
    }
    const evolve = new RegExp(`^\\s*evolve\\s+(${NAME})\\s+(${NUM})\\s*$`).exec(text);
    if (evolve) {
      out.push({ kind: "evolve", line, indent, name: unquote(evolve[1]), target: evolve[2] });
      return;
    }
    const pipe = new RegExp(`^\\s*pipeline\\s+(${NAME})\\s*\\{\\s*$`).exec(text);
    if (pipe) {
      pipeline = { kind: "pipeline", line, end: line, name: unquote(pipe[1]) };
      out.push(pipeline);
      return;
    }
    const link = !text.trim() || KEYWORD.test(text) ? null : splitLink(text.trim());
    out.push(link ? { kind: "link", line, indent, link } : { kind: "other", line });
  });
  return out;
}

export const wlId = (line: number) => `wl${line}`;
export const wleId = (line: number) => `wle${line}`;

interface WardleyData {
  nodes: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    className?: string;
    labelOffsetX?: number;
    labelOffsetY?: number;
    inertia?: boolean;
    sourceStrategy?: string;
    isPipelineParent?: boolean;
  }>;
  links: Array<{
    source: string;
    target: string;
    dashed?: boolean;
    label?: string;
    flow?: string;
  }>;
  trends: Array<{ nodeId: string; targetX: number; targetY: number }>;
  pipelines: Array<{ nodeId: string; componentIds: string[] }>;
  notes: Array<{ text: string; x: number; y: number }>;
  annotations: Array<{ number: number; coordinates: Array<{ x: number; y: number }> }>;
  accelerators: Array<{ name: string; x: number; y: number }>;
  deaccelerators: Array<{ name: string; x: number; y: number }>;
  axes: { stages?: string[]; stageBoundaries?: number[]; xLabel?: string; yLabel?: string };
  size?: { width: number; height: number };
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = (
    db as { getWardleyData(): WardleyData; getDiagramTitle?(): string }
  ).getWardleyData();
  const title = (db as { getDiagramTitle?(): string }).getDiagramTitle?.() ?? "";
  const frame: WlFrame = { w: d.size?.width ?? WL.width, h: d.size?.height ?? WL.height };
  const doc: WlDoc = { code };
  const lines = readWl(code);
  // Mermaid's nodes, matched to the lines that define them.
  const lineOf = (id: string): number | null => {
    for (const l of lines) {
      if ((l.kind === "component" || l.kind === "anchor") && l.name === id) return l.line;
      if (l.kind === "pcomp" && `${l.parent}_${l.name}` === id) return l.line;
    }
    return null;
  };
  const centre = new Map<string, { x: number; y: number }>();
  for (const n of d.nodes) centre.set(n.id, project(frame, n.x, n.y));
  const square = WL.r * 1.6;
  const pipelines: WlMap["pipelines"] = [];
  const steps: WlMap["steps"] = [];
  for (const p of d.pipelines) {
    const pts = p.componentIds
      .map((id) => ({ id, at: centre.get(id)!, x: d.nodes.find((n) => n.id === id)?.x ?? 0 }))
      .filter((c) => c.at)
      .sort((a, b) => a.x - b.x);
    if (!pts.length) continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      steps.push({
        x1: pts[i].at.x,
        y1: pts[i].at.y,
        x2: pts[i + 1].at.x,
        y2: pts[i + 1].at.y,
      });
    }
    const minX = Math.min(...pts.map((c) => c.at.x));
    const maxX = Math.max(...pts.map((c) => c.at.x));
    const h = WL.r * 4;
    const top = pts[0].at.y - h / 2;
    pipelines.push({ x: minX - 15, y: top, w: maxX - minX + 30, h });
    // The pipeline's component sits on the box, above the middle of what it holds.
    if (centre.has(p.nodeId))
      centre.set(p.nodeId, { x: (minX + maxX) / 2, y: top - square / 6 });
  }
  const trends = d.trends.flatMap((t) => {
    const from = centre.get(t.nodeId);
    if (!from) return [];
    const to = project(frame, t.targetX, t.targetY);
    const l = between(from, to, 0, WL.r + 2);
    return [{ x1: from.x, y1: from.y, x2: l.x2, y2: l.y2 }];
  });
  const stages = stagesOf(
    frame,
    d.axes.stages?.length ? d.axes.stages : WL_STAGES,
    d.axes.stageBoundaries ?? [],
  );
  const map: WlMap = {
    w: frame.w,
    h: frame.h,
    title,
    stages: stages.map((s) => ({ x: s.x, label: s.label })),
    bounds: stages.slice(1).map((s) => s.from),
    pipelines,
    steps,
    trends,
    annotations: d.annotations.flatMap((a) =>
      a.coordinates.map((c) => ({ ...project(frame, c.x, c.y), n: a.number })),
    ),
    accelerators: [
      ...d.accelerators.map((a) => ({ ...project(frame, a.x, a.y), de: false, label: a.name })),
      ...d.deaccelerators.map((a) => ({
        ...project(frame, a.x, a.y),
        de: true,
        label: a.name,
      })),
    ],
  };
  const nodes: AnyNode[] = [
    {
      id: "wl-map",
      type: "wlmap",
      position: { x: 0, y: 0 },
      width: frame.w,
      height: frame.h,
      style: { width: frame.w, height: frame.h },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: "",
        map,
        xLabel: d.axes.xLabel ?? "Evolution",
        yLabel: d.axes.yLabel ?? "Visibility",
        doc,
      },
    } as AnyNode,
  ];
  const metrics = textMetrics();
  const ids = new Map<string, string>();
  for (const n of d.nodes) {
    const line = lineOf(n.id);
    const at = centre.get(n.id)!;
    const id = line === null ? `wln:${n.id}` : wlId(line);
    ids.set(n.id, id);
    const role: WlNodeData["role"] =
      n.className === "anchor"
        ? "anchor"
        : n.isPipelineParent
          ? "pipeline"
          : n.className === "pipeline-component"
            ? "pcomp"
            : "component";
    const w =
      role === "anchor"
        ? Math.ceil(
            metrics.measure(n.label, { family: WL_FONT, size: WL.labelFont, weight: 700 })
              .width,
          ) + 8
        : 16;
    const h = 16;
    nodes.push({
      id,
      type: "wlnode",
      position: { x: at.x - w / 2, y: at.y - h / 2 },
      width: w,
      height: h,
      style: { width: w, height: h },
      ...(line === null ? { draggable: false, deletable: false } : {}),
      data: {
        label: n.label,
        role,
        line: line ?? -1,
        inertia: Boolean(n.inertia),
        strategy: n.sourceStrategy ?? "",
        evolve: d.trends.some((t) => t.nodeId === n.id),
        dx: n.labelOffsetX ?? WL.labelOffset + (n.sourceStrategy ? 10 : 0),
        dy: n.labelOffsetY ?? -WL.labelOffset - (n.sourceStrategy ? 10 : 0),
        editable: line !== null,
        doc,
      } satisfies WlNodeData & { doc: WlDoc },
    } as AnyNode);
  }
  const notes = lines.filter((l): l is Extract<Line, { kind: "note" }> => l.kind === "note");
  d.notes.forEach((n, k) => {
    const at = project(frame, n.x, n.y);
    const w =
      Math.ceil(
        metrics.measure(n.text, { family: WL_FONT, size: WL.noteFont, weight: 700 }).width,
      ) + 4;
    const line = notes[k]?.text === n.text ? notes[k].line : null;
    nodes.push({
      id: line === null ? `wlt${k}` : wlId(line),
      type: "wlnote",
      position: { x: at.x, y: at.y - 13 },
      width: w,
      height: 16,
      style: { width: w, height: 16 },
      ...(line === null ? { draggable: false, deletable: false } : {}),
      data: { label: n.text, line: line ?? -1, editable: line !== null, doc },
    } as AnyNode);
  });
  // Links, in the order written; Mermaid does not draw one into a pipeline from inside it.
  const links = lines.filter((l): l is Extract<Line, { kind: "link" }> => l.kind === "link");
  const resolve = (name: string) => {
    if (d.nodes.some((n) => n.id === name)) return name;
    return d.nodes.find((n) => n.label === name)?.id ?? name;
  };
  const edges: FlowEdge[] = [];
  d.links.forEach((l, k) => {
    const s = ids.get(l.source);
    const t = ids.get(l.target);
    if (!s || !t) return;
    if (d.pipelines.find((p) => p.nodeId === l.target)?.componentIds.includes(l.source)) return;
    const written = links[k];
    const ok =
      written &&
      resolve(written.link.from) === l.source &&
      resolve(written.link.to) === l.target;
    const info: WlLinkInfo = {
      dashed: Boolean(l.dashed),
      flow: (l.flow ?? "") as WlLinkInfo["flow"],
      label: l.label ?? "",
      line: ok ? written.line : -1,
    };
    edges.push({
      id: ok ? wleId(written.line) : `wlx${k}`,
      source: s,
      target: t,
      type: "wllink",
      sourceHandle: "c",
      targetHandle: "c",
      ...(ok ? {} : { selectable: false, deletable: false }),
      data: { label: "", wl: info },
    });
  });
  return { nodes, edges };
}

/* ---------- writing ---------- */

const writeLines = (lines: string[]) => lines.join("\n") + "\n";
const rawLines = (code: string) => code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");

/** Every line that names `name` as a component, anchor, link end, evolve or pipeline, renamed. */
function renamed(code: string, from: string, to: string): string {
  const raw = rawLines(code);
  const text = nameText(to);
  for (const l of readWl(code)) {
    const r = raw[l.line];
    if (
      (l.kind === "component" || l.kind === "anchor" || l.kind === "pcomp") &&
      l.name === from
    ) {
      raw[l.line] = r.replace(
        new RegExp(`^(\\s*component|\\s*anchor)\\s+(${NAME})(?=\\s*\\[)`),
        `$1 ${text}`,
      );
    } else if (l.kind === "evolve" && l.name === from) {
      raw[l.line] = `${l.indent}evolve ${text} ${l.target}`;
    } else if (l.kind === "pipeline" && l.name === from) {
      raw[l.line] = r.replace(/^(\s*pipeline)\s+.*?(\s*\{\s*)$/, `$1 ${text}$2`);
    } else if (l.kind === "link" && (l.link.from === from || l.link.to === from)) {
      // The end renamed, in place; the other as it was written.
      let next = r;
      if (l.link.to === from && l.link.toText) {
        const at = next.lastIndexOf(l.link.toText);
        next = next.slice(0, at) + text + next.slice(at + l.link.toText.length);
      }
      if (l.link.from === from && l.link.fromText) {
        const at = next.indexOf(l.link.fromText);
        next = next.slice(0, at) + text + next.slice(at + l.link.fromText.length);
      }
      raw[l.line] = next;
    }
  }
  return writeLines(raw);
}

/** A link as a line: a flow as a port, else a plain or dashed arrow; its label after `;`. */
export function linkLine(indent: string, l: LinkParts): string {
  const from = nameText(l.from);
  const to = nameText(l.to);
  if (l.flow) {
    const sym = l.flow === "bidirectional" ? "<>" : l.flow === "backward" ? "<" : ">";
    const label = l.label ? `'${l.label.replace(/'/g, "")}'` : "";
    return `${indent}${from} +${label}${sym} ${to}`;
  }
  const label = l.label ? `; ${l.label.replace(/[\r\n]+/g, " ").trim()}` : "";
  return `${indent}${from} ${l.dashed ? "-.->" : "->"} ${to}${label}`;
}

function written(nodes: AnyNode[], edges: FlowEdge[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as WlDoc | undefined).find(Boolean);
  if (!doc) return { code: "wardley-beta\n", drop: new Set() };
  let code = doc.code;
  const lines = readWl(code);
  const byLine = new Map(
    nodes.flatMap((n) =>
      (n.type === "wlnode" || n.type === "wlnote") && Number(n.data.line) >= 0
        ? [[Number(n.data.line), n] as const]
        : [],
    ),
  );
  // Renames first, while every line is where it was read.
  for (const l of lines) {
    const n = byLine.get(l.line);
    if (!n) continue;
    const label = String(n.data.label)
      .replace(/[\r\n]+/g, " ")
      .trim();
    if (!label) continue;
    if (
      (l.kind === "component" || l.kind === "anchor" || l.kind === "pcomp") &&
      label !== l.name
    ) {
      code = renamed(code, l.name, label);
    } else if (l.kind === "note" && label !== l.text) {
      const raw = rawLines(code);
      raw[l.line] = `${l.indent}note "${label.replace(/"/g, "'")}" [${l.v}, ${l.e}]${l.rest}`;
      code = writeLines(raw);
    }
  }
  // Then what is gone: a node with everything that names it, a link alone.
  const drop = new Set<number>();
  const kept = new Set(edges.map((e) => (e.data?.wl ? e.data.wl.line : -1)));
  const gone = new Set<string>();
  for (const l of lines) {
    if (
      (l.kind === "component" ||
        l.kind === "anchor" ||
        l.kind === "pcomp" ||
        l.kind === "note") &&
      !byLine.has(l.line)
    ) {
      drop.add(l.line);
      if (l.kind !== "note") gone.add(l.name);
    }
    if (l.kind === "link" && !kept.has(l.line)) drop.add(l.line);
  }
  for (const l of readWl(code)) {
    if (l.kind === "link" && (gone.has(l.link.from) || gone.has(l.link.to))) drop.add(l.line);
    if (l.kind === "evolve" && gone.has(l.name)) drop.add(l.line);
    if (l.kind === "pipeline" && gone.has(l.name))
      for (let i = l.line; i <= l.end; i++) drop.add(i);
  }
  return { code: writeLines(rawLines(code).filter((_, i) => !drop.has(i))), drop };
}

export function serialize(nodes: AnyNode[], edges: FlowEdge[]): string {
  return written(nodes, edges).code;
}

/** Ids are lines: renames keep a line where it is, so each moves up by those dropped above it. */
export function canonicalIds(nodes: AnyNode[], edges: FlowEdge[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as WlDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes, edges);
  let gone = 0;
  rawLines(doc.code).forEach((_, i) => {
    if (drop.has(i)) {
      gone++;
      return;
    }
    ids.set(wlId(i), wlId(i - gone));
    ids.set(wleId(i), wleId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

/** Coordinates as the file writes them: fractions, or percentages if it uses those. */
function coord(v: number, percent: boolean): string {
  return percent ? (v * 100).toFixed(1) : v.toFixed(2);
}
const percentIn = (lines: Line[]) =>
  lines.some(
    (l) =>
      (l.kind === "component" || l.kind === "anchor" || l.kind === "note") &&
      (Number(l.v) > 1 || Number(l.e) > 1),
  );

/** A thing's place, rewritten in its line: visibility and evolution, each 0–1. */
export function placed(
  code: string,
  line: number,
  visibility: number,
  evolution: number,
): FamilyEdit | null {
  const lines = readWl(code);
  const l = lines.find((x) => x.line === line);
  if (!l) return null;
  const pc = percentIn(lines);
  const raw = rawLines(code);
  const v = coord(visibility, pc);
  const e = coord(evolution, pc);
  if (l.kind === "pcomp") raw[line] = raw[line].replace(/\[\s*[0-9.]+\s*\]/, `[${e}]`);
  else if (l.kind === "component" || l.kind === "anchor" || l.kind === "note") {
    raw[line] = raw[line].replace(new RegExp(COORDS), `[${v}, ${e}]`);
  } else return null;
  return { code: writeLines(raw), select: wlId(line) };
}

export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | null {
  const map = nodes.find((n) => n.type === "wlmap")?.data.map as WlMap | undefined;
  if (!map || !node.data.editable) return null;
  const w = Number(node.width ?? 16);
  const h = Number(node.height ?? 16);
  // A note is placed by where its words start; anything else by its middle.
  const p =
    node.type === "wlnote"
      ? unproject(map, at.x, at.y + 13)
      : unproject(map, at.x + w / 2, at.y + h / 2);
  const line = Number(node.data.line);
  const l = readWl(code).find((x) => x.line === line);
  if (!l) return null;
  if (l.kind === "pcomp") return placed(code, line, 0, p.evolution);
  return placed(code, line, p.visibility, p.evolution);
}

/** A name not yet taken, from `base`. */
function fresh(lines: Line[], base: string): string {
  const taken = new Set(
    lines.flatMap((l) =>
      l.kind === "component" || l.kind === "anchor" || l.kind === "pcomp" ? [l.name] : [],
    ),
  );
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

/** Where a new line of a kind goes: after the last of its kind, else at the end. */
function insertAt(lines: Line[], kinds: string[]): number {
  const last = lines.filter((l) => kinds.includes(l.kind)).at(-1);
  if (!last) return lines.length;
  return last.kind === "pipeline" ? last.end + 1 : last.line + 1;
}

const indentOf = (lines: Line[]) =>
  (
    lines.find((l) => l.kind === "component" || l.kind === "anchor") as
      { indent?: string } | undefined
  )?.indent ?? "  ";

function insert(code: string, at: number, text: string[]): string {
  const raw = rawLines(code);
  return writeLines([...raw.slice(0, at), ...text, ...raw.slice(at)]);
}

export function add(code: string, picked: AnyNode | null, what: string): FamilyEdit | null {
  const lines = readWl(code);
  const pc = percentIn(lines);
  const ind = indentOf(lines);
  const at2 = (v: number, e: number) => `[${coord(v, pc)}, ${coord(e, pc)}]`;
  if (what === "note") {
    const at = insertAt(lines, ["note", "component", "anchor", "link"]);
    return {
      code: insert(code, at, [`${ind}note "New note" ${at2(0.2, 0.2)}`]),
      select: wlId(at),
    };
  }
  if (what === "anchor") {
    const name = fresh(lines, "New anchor");
    const at = insertAt(lines, ["anchor"]);
    return {
      code: insert(code, at, [`${ind}anchor ${nameText(name)} ${at2(0.95, 0.5)}`]),
      select: wlId(at),
    };
  }
  const from = picked?.type === "wlnode" && picked.data.editable ? picked : null;
  const name = fresh(lines, "New component");
  if (what === "next" && from) {
    // Below the one picked — what it needs — and linked from it.
    const src = lines.find((l) => l.line === from.data.line);
    const v = src && "v" in src ? Number(src.v) / (pc ? 100 : 1) : 0.5;
    const e = src && "e" in src ? Number(src.e) / (pc ? 100 : 1) : 0.5;
    const at = insertAt(lines, ["component", "anchor", "pipeline"]);
    let next = insert(code, at, [
      `${ind}component ${nameText(name)} ${at2(Math.max(0, v - 0.15), e)}`,
    ]);
    const linkAt = insertAt(readWl(next), ["link"]);
    next = insert(next, linkAt, [
      linkLine(ind, {
        from: String(from.data.label),
        to: name,
        dashed: false,
        flow: "",
        label: "",
      }),
    ]);
    return { code: next, select: wlId(at) };
  }
  const at = insertAt(lines, ["component", "anchor", "pipeline"]);
  return {
    code: insert(code, at, [`${ind}component ${nameText(name)} ${at2(0.5, 0.5)}`]),
    select: wlId(at),
  };
}

export function connect(
  code: string,
  source: AnyNode,
  target: AnyNode,
): FamilyEdit | { refused: "wardley.linkSelf" | "wardley.linkExists" } | null {
  if (source.type !== "wlnode" || target.type !== "wlnode") return null;
  const from = String(source.data.label);
  const to = String(target.data.label);
  if (source.id === target.id) return { refused: "wardley.linkSelf" };
  const lines = readWl(code);
  if (lines.some((l) => l.kind === "link" && l.link.from === from && l.link.to === to)) {
    return { refused: "wardley.linkExists" };
  }
  const at = insertAt(lines, ["link"]);
  const text = linkLine(indentOf(lines), { from, to, dashed: false, flow: "", label: "" });
  return { code: insert(code, at, [text]), select: null };
}

/** A link's way of being drawn and its label, rewritten. */
export function withLink(
  code: string,
  line: number,
  patch: Partial<LinkParts>,
): FamilyEdit | null {
  const l = readWl(code).find((x) => x.line === line);
  if (l?.kind !== "link") return null;
  const raw = rawLines(code);
  raw[line] = linkLine(l.indent, { ...l.link, ...patch });
  return { code: writeLines(raw), select: wleId(line) };
}

/** A component's inertia and sourcing, rewritten after its place. */
export function withTraits(
  code: string,
  line: number,
  traits: { inertia?: boolean; strategy?: string },
): FamilyEdit | null {
  const l = readWl(code).find((x) => x.line === line);
  if (l?.kind !== "component") return null;
  const label = /label\s*\[[^\]]*\]/.exec(l.rest)?.[0];
  const strategy =
    traits.strategy ?? /\((build|buy|outsource|market)\)/.exec(l.rest)?.[1] ?? "";
  const inertia = traits.inertia ?? /\binertia\b/.test(l.rest);
  const raw = rawLines(code);
  raw[line] =
    `${l.indent}component ${nameText(l.name)} [${l.v}, ${l.e}]` +
    (label ? ` ${label}` : "") +
    (strategy ? ` (${strategy})` : "") +
    (inertia ? " inertia" : "");
  return { code: writeLines(raw), select: wlId(line) };
}

/** Where a component is evolving to (0–1), or not evolving at all. */
export function withEvolve(code: string, name: string, target: number | null): FamilyEdit {
  const lines = readWl(code);
  const raw = rawLines(code);
  const own = lines.find((l) => l.kind === "evolve" && l.name === name);
  const comp = lines.find(
    (l) => (l.kind === "component" || l.kind === "anchor") && l.name === name,
  );
  const select = comp ? wlId(comp.line) : null;
  if (target === null) {
    return { code: writeLines(raw.filter((_, i) => i !== own?.line)), select };
  }
  const text = `${indentOf(lines)}evolve ${nameText(name)} ${coord(target, percentIn(lines))}`;
  if (own) {
    raw[own.line] = text;
    return { code: writeLines(raw), select };
  }
  return { code: insert(code, insertAt(lines, ["evolve", "link"]), [text]), select };
}

/** What the inspector shows of a thing: its coordinates as written. */
export function coordsOf(
  code: string,
  line: number,
): { v: number; e: number; percent: boolean } | null {
  const lines = readWl(code);
  const l = lines.find((x) => x.line === line);
  const pc = percentIn(lines);
  const f = (s: string) => Number(s) / (pc ? 100 : 1);
  if (l?.kind === "pcomp") return { v: 0, e: f(l.e), percent: pc };
  if (l && "v" in l) return { v: f(l.v), e: f(l.e), percent: pc };
  return null;
}

/** The evolve target written for a component, 0–1, if it has one. */
export function evolveOf(code: string, name: string): number | null {
  const lines = readWl(code);
  const own = lines.find((l) => l.kind === "evolve" && l.name === name);
  return own && own.kind === "evolve"
    ? Number(own.target) / (percentIn(lines) ? 100 : 1)
    : null;
}
