/**
 * Event models: Mermaid's `eventmodeling`, a system told as a timeline.
 *
 *     eventmodeling
 *       tf 01 ui CartScreen
 *       tf 02 cmd AddItem { "sku": "A-1" }
 *       tf 03 evt ItemAdded
 *       tf 04 rmo CartItems ->> 03
 *
 * Each `tf` line is a frame — a screen or automation, a command or read
 * model, an event — with its id, its name, the frames it follows from
 * (`->>`), and its data, written in line or named (`[[Item]]`, a `data`
 * block). `rf` starts afresh: a reset frame. Notes and given/when/then
 * scenarios hang off frames by id; Mermaid does not draw them, and the
 * canvas keeps them as written.
 *
 * Loaded on its own chunk the first time one is opened, and laid out from
 * its order every time (see `render/eventmodeling.ts`), so nothing is stored
 * and the canvas ids are lines: `em3` is the frame written on line 3. Every
 * frame carries the file it came from, and what the canvas changes is
 * written into its lines — the rest kept as written. A file whose frames
 * are not one to a line (the grammar allows a frame to run on) is drawn and
 * not edited, rather than edited in the wrong place.
 */
import type { AnyNode, EmFrameData, FlowEdge } from "../types";
import {
  EM_ENTITY,
  emLayout,
  frameSize,
  frameText,
  type EmEntity,
  type EmFrameIn,
} from "../../render/eventmodeling";
import { textMetrics } from "../../textMetrics";

export interface EmDoc {
  code: string;
}

interface FrameStmt {
  kind: "frame";
  line: number;
  indent: string;
  /** `tf`, `timeframe`, `rf` or `resetframe`, as written. */
  kw: string;
  reset: boolean;
  fid: string;
  /** The kind as written: `cmd`, `command`… */
  type: string;
  entity: EmEntity;
  name: string;
  refs: string[];
  dataRef?: string;
  /** What follows: a data type, inline data, a comment. */
  tail: string;
  /** The inline data between its braces or quotes, if any. */
  inline?: string;
}

type Stmt =
  | FrameStmt
  | { kind: "data"; line: number; end: number; name: string; body: string }
  | { kind: "note" | "gwt"; line: number; end: number; fid: string };

export interface EmRead {
  lines: string[];
  stmts: Stmt[];
  /** Whether every frame was read from a line of its own, so the file can be edited. */
  ok: boolean;
}

const HEADER = /^\s*eventmodeling\b/;
const KEYWORD =
  /^\s*(tf|timeframe|rf|resetframe|entity|data|note|gwt|title|accTitle|accDescr)\b/;
const ID = "[_a-zA-Z]\\w*";
const FRAME = new RegExp(
  `^(\\s*)(tf|timeframe|rf|resetframe)\\s+(\\d{1,3})\\s+(rmo|readmodel|ui|cmd|command|evt|event|pcr|processor)\\s+(${ID}(?:\\.${ID})*)((?:\\s*->>\\s*\\d{1,3})*)(?:\\s*\\[\\[\\s*(${ID})\\s*\\]\\])?(.*)$`,
);
const DATA_TYPE = "json|jsobj|figma|salt|uri|md|html|text";
const TAIL = new RegExp(
  `^\\s*(?:\`(?:${DATA_TYPE})\`\\s*)?(\\{.*\\}|".*"|'.*')?\\s*(?:(?://|%%).*)?$`,
);

/** The file, statement by statement, with where each is written. */
export function readEm(code: string): EmRead {
  const lines = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const stmts: Stmt[] = [];
  let ok = true;
  let header = false;
  let front = false;
  let comment = false;
  let open: Extract<Stmt, { end: number }> | null = null;
  let block: { stmt: Extract<Stmt, { end: number }>; from: number } | null = null;
  lines.forEach((raw, i) => {
    if (block) {
      // Its data runs to a `}` at the start of a line, as Mermaid's block does.
      block.stmt.end = i;
      if (/^\}/.test(raw)) {
        if (block.stmt.kind === "data") block.stmt.body = lines.slice(block.from, i).join("\n");
        block = null;
      }
      return;
    }
    if (comment) {
      if (raw.includes("*/")) comment = false;
      return;
    }
    if (!header) {
      if (/^---\s*$/.test(raw)) front = !front;
      else if (!front && HEADER.test(raw)) {
        header = true;
        if (!/^\s*eventmodeling\s*((%%|\/\/).*)?$/.test(raw)) ok = false;
      }
      return;
    }
    const t = raw.trim();
    if (!t || /^(%%|\/\/)/.test(t)) return;
    if (t.startsWith("/*")) {
      if (!t.includes("*/")) comment = true;
      return;
    }
    if (!KEYWORD.test(raw)) {
      // A gwt runs on over lines; anything else that does cannot be edited by line.
      if (open?.kind === "gwt") open.end = i;
      else ok = false;
      return;
    }
    open = null;
    const m = FRAME.exec(raw);
    if (m) {
      const tail = m[8];
      const rest = TAIL.exec(tail);
      if (!rest) ok = false;
      const quoted = rest?.[1];
      stmts.push({
        kind: "frame",
        line: i,
        indent: m[1],
        kw: m[2],
        reset: m[2].startsWith("r"),
        fid: m[3],
        type: m[4],
        entity: EM_ENTITY[m[4]],
        name: m[5],
        refs: [...m[6].matchAll(/\d{1,3}/g)].map((r) => r[0]),
        ...(m[7] ? { dataRef: m[7] } : {}),
        tail,
        ...(quoted ? { inline: quoted.slice(1, -1).trim() } : {}),
      });
      return;
    }
    const data = new RegExp(
      `^\\s*data\\s+(${ID})\\s*(?:\`(?:${DATA_TYPE})\`\\s*)?\\{\\s*$`,
    ).exec(raw);
    if (data) {
      const stmt = { kind: "data" as const, line: i, end: i, name: data[1], body: "" };
      stmts.push(stmt);
      block = { stmt, from: i + 1 };
      return;
    }
    const note = /^\s*note\s+(\d{1,3})\b.*\{\s*$/.exec(raw);
    if (note) {
      const stmt = { kind: "note" as const, line: i, end: i, fid: note[1] };
      stmts.push(stmt);
      block = { stmt, from: i + 1 };
      return;
    }
    const gwt = /^\s*gwt\s+(\d{1,3})\b/.exec(raw);
    if (gwt) {
      const stmt = { kind: "gwt" as const, line: i, end: i, fid: gwt[1] };
      stmts.push(stmt);
      open = stmt;
      return;
    }
    if (/^\s*(tf|timeframe|rf|resetframe)\b/.test(raw)) ok = false;
  });
  return { lines, stmts, ok };
}

const frames = (read: EmRead) => read.stmts.filter((s): s is FrameStmt => s.kind === "frame");

export const emId = (line: number) => `em${line}`;

/** A block's data as shown: its lines, the indent they share taken off. */
function dataBody(body: string): string {
  const lines = body.split("\n");
  const indent = Math.min(
    ...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length),
  );
  return lines
    .map((l) => l.slice(Number.isFinite(indent) ? indent : 0).trimEnd())
    .join("\n")
    .trim();
}

/** The inline data as shown: between its braces. */
const inlineShown = (s: string) => s.replace(/^\{\s*|\s*\}$/g, "").trim();

/** Each frame as the layout reads it, its `->>` as the ids of the frames they name. */
function layoutInput(read: EmRead): Array<EmFrameIn & { stmt: FrameStmt }> {
  const fs = frames(read);
  const byFid = new Map(fs.map((f) => [f.fid, emId(f.line)]));
  const blocks = new Map(
    read.stmts.flatMap((s) => (s.kind === "data" ? [[s.name, dataBody(s.body)] as const] : [])),
  );
  return fs.map((f) => {
    const inline = /^\s*(?:`\w+`\s*)?(\{.*\}|".*"|'.*')/.exec(f.tail)?.[1];
    const data = f.dataRef
      ? (blocks.get(f.dataRef) ?? (inline ? inlineShown(inline) : undefined))
      : inline
        ? inlineShown(inline)
        : undefined;
    return {
      id: emId(f.line),
      entity: f.entity,
      name: f.name,
      reset: f.reset,
      // One not written is still a `->>`: it keeps the frame from a relation drawn from order.
      sources: f.refs.length ? f.refs.map((r) => byFid.get(r) ?? `?${r}`) : null,
      ...(data ? { data } : {}),
      stmt: f,
    };
  });
}

/** The frames, laid out, the lanes behind them, and the relations between. */
export function parseEventModeling(code: string): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const read = readEm(code);
  const doc: EmDoc = { code };
  const input = layoutInput(read);
  const metrics = textMetrics();
  const { boxes, lanes, relations, width } = emLayout(input, (f) =>
    frameSize(frameText(f, metrics)),
  );
  const nodes: AnyNode[] = [];
  if (lanes.length) {
    const height = lanes[lanes.length - 1].y + lanes[lanes.length - 1].height;
    nodes.push({
      id: "em-lanes",
      type: "emlanes",
      position: { x: 0, y: 0 },
      width,
      height,
      style: { width, height },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: {
        label: "",
        lanes: lanes.map((l) => ({ y: l.y, height: l.height, label: l.label })),
        width,
        doc,
      },
    } as AnyNode);
  }
  for (const f of input) {
    const b = boxes.get(f.id)!;
    const data: EmFrameData & { doc: EmDoc; editable: boolean } = {
      label: f.name,
      entity: f.entity,
      reset: f.reset,
      fid: f.stmt.fid,
      line: f.stmt.line,
      ...(f.data ? { data: f.data } : {}),
      ...(f.stmt.inline !== undefined && !f.stmt.dataRef ? { inline: f.stmt.inline } : {}),
      ...(f.stmt.dataRef ? { dataRef: f.stmt.dataRef } : {}),
      doc,
      editable: read.ok,
    };
    nodes.push({
      id: f.id,
      type: "emframe",
      position: { x: b.x, y: b.y },
      width: b.w,
      height: b.h,
      style: { width: b.w, height: b.h },
      draggable: false,
      ...(read.ok ? {} : { deletable: false }),
      data,
    } as AnyNode);
  }
  const edges: FlowEdge[] = relations.map((r) => ({
    id: `${r.explicit ? "em" : "emi"}:${r.source}>${r.target}`,
    source: r.source,
    target: r.target,
    data: { label: "", em: { explicit: r.explicit } },
  }));
  return { nodes, edges };
}

/** Where each node goes, and how big it is, for `placeNodes`. */
export function layoutEventModeling(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const n of nodes) {
    out[n.id] = { ...n.position, w: Number(n.width ?? 0), h: Number(n.height ?? 0) };
  }
  return out;
}

/* ---------- writing ---------- */

/**
 * A name as the grammar takes one: words run together (`Add item` is
 * `AddItem`), a namespace kept before its dot; null if nothing is left.
 */
export function toName(text: string): string | null {
  const parts = text
    .split(".")
    .map((part) => {
      const words = part.split(/[^A-Za-z0-9_]+/).filter(Boolean);
      if (!words.length) return "";
      const joined =
        words.length === 1
          ? words[0]
          : words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
      return /^\d/.test(joined) ? `_${joined}` : joined;
    })
    .filter(Boolean);
  return parts.length ? parts.join(".") : null;
}

/** Inline data as a line holds it. */
const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ").trim();

/** A frame's line, written afresh from its parts. */
function frameLine(f: FrameStmt): string {
  return (
    `${f.indent}${f.kw} ${f.fid} ${f.type} ${f.name}` +
    f.refs.map((r) => ` ->> ${r}`).join("") +
    (f.dataRef ? ` [[${f.dataRef}]]` : "") +
    f.tail
  );
}

/** The tail with its inline data replaced (or taken out), its comment kept. */
function withInline(tail: string, inline: string | undefined): string {
  const m = /^\s*(`\w+`\s*)?(\{.*\}|".*"|'.*')?\s*((?:\/\/|%%).*)?$/.exec(tail);
  if (!m) return tail;
  const comment = m[3] ? ` ${m[3]}` : "";
  if (!inline) return comment;
  return ` ${m[1] ? m[1].trim() + " " : ""}{ ${inline} }${comment}`;
}

/**
 * The file, with what the canvas changed: frames renamed, retyped, reset or
 * not, their data and their `->>` rewritten in their lines; frames deleted
 * with their notes and scenarios, and the `->>` that named them. The rest
 * as it was.
 */
export function serializeEventModeling(nodes: AnyNode[], edges: FlowEdge[]): string {
  return written(nodes, edges).code;
}

function written(nodes: AnyNode[], edges: FlowEdge[]): { code: string; kept: number[] } {
  const doc = nodes.map((n) => n.data.doc as EmDoc | undefined).find(Boolean);
  if (!doc) return { code: "eventmodeling\n", kept: [] };
  const read = readEm(doc.code);
  const fs = frames(read);
  if (!read.ok) return { code: doc.code, kept: fs.map((f) => f.line) };
  const byLine = new Map(
    nodes.flatMap((n) =>
      n.type === "emframe"
        ? [[(n.data as EmFrameData).line, n.data as EmFrameData] as const]
        : [],
    ),
  );
  const idToFid = new Map(fs.map((f) => [emId(f.line), f.fid]));
  const gone = new Set(fs.filter((f) => !byLine.has(f.line)).map((f) => f.fid));
  const index = new Map(fs.map((f, k) => [f.fid, k]));
  const lines = [...read.lines];
  const drop = new Set<number>();
  fs.forEach((f, k) => {
    const d = byLine.get(f.line);
    if (!d) {
      drop.add(f.line);
      return;
    }
    // Its `->>`: those drawn stay while their relation does; those not drawn
    // (to frames after it, or to none) stay as written; new ones go last.
    const into = new Set(
      edges
        .filter((e) => e.target === emId(f.line) && e.data?.em?.explicit !== false)
        .map((e) => idToFid.get(e.source))
        .filter((fid): fid is string => Boolean(fid)),
    );
    const refs = f.refs.filter((r) => {
      if (gone.has(r)) return false;
      const drawn = index.has(r) && index.get(r)! <= k;
      return drawn ? into.has(r) : true;
    });
    for (const r of into) if (!refs.includes(r)) refs.push(r);
    const name = toName(d.label) ?? f.name;
    const entity = d.entity;
    const type = EM_ENTITY[f.type] === entity ? f.type : entity;
    const kw = f.reset === Boolean(d.reset) ? f.kw : d.reset ? "rf" : "tf";
    const inline = d.dataRef
      ? f.inline
      : d.inline === undefined
        ? undefined
        : oneLine(d.inline);
    const tail = inline === f.inline ? f.tail : withInline(f.tail, inline);
    const next: FrameStmt = { ...f, refs, name, type, kw, tail };
    const changed =
      name !== f.name ||
      type !== f.type ||
      kw !== f.kw ||
      tail !== f.tail ||
      refs.join(" ") !== f.refs.join(" ");
    if (changed) lines[f.line] = frameLine(next);
  });
  for (const s of read.stmts) {
    if ((s.kind === "note" || s.kind === "gwt") && gone.has(s.fid)) {
      for (let i = s.line; i <= s.end; i++) drop.add(i);
    }
  }
  return {
    code: lines.filter((_, i) => !drop.has(i)).join("\n") + "\n",
    kept: fs.filter((f) => !drop.has(f.line)).map((f) => f.line),
  };
}

/** The id each frame will have once written and read back: by order. */
export function canonicalIds(nodes: AnyNode[], edges: FlowEdge[]): Map<string, string> {
  const { code, kept } = written(nodes, edges);
  const back = frames(readEm(code));
  const ids = new Map<string, string>();
  kept.forEach((line, k) => back[k] && ids.set(emId(line), emId(back[k].line)));
  return ids;
}

/* ---------- edits of the lines ---------- */

export interface EmEdit {
  code: string;
  line: number;
}

const DEFAULT_NAME: Record<EmEntity, string> = {
  ui: "NewScreen",
  pcr: "NewAutomation",
  cmd: "NewCommand",
  rmo: "NewReadModel",
  evt: "NewEvent",
};

/** What usually comes next on a timeline: a screen's command, its event, the view of it… */
export const NEXT_ENTITY: Record<EmEntity, EmEntity> = {
  ui: "cmd",
  pcr: "cmd",
  cmd: "evt",
  evt: "rmo",
  rmo: "ui",
};

/** A frame id not taken: one past the highest, as wide as the widest written. */
function freshFid(fs: FrameStmt[]): string {
  const taken = new Set(fs.map((f) => Number(f.fid)));
  const width = Math.max(2, ...fs.map((f) => f.fid.length));
  let n = Math.max(0, ...taken) + 1;
  if (n > 999) for (n = 1; taken.has(n); n++);
  return String(n).padStart(Math.min(width, 3), "0");
}

const write = (lines: string[]) => lines.join("\n") + "\n";

/** A frame of this kind after the one on `line` — or, with none, after the last. */
export function addFrame(code: string, line: number | null, entity: EmEntity): EmEdit | null {
  const read = readEm(code);
  if (!read.ok) return null;
  const fs = frames(read);
  const after = fs.find((f) => f.line === line) ?? fs[fs.length - 1];
  const header = read.lines.findIndex((l) => HEADER.test(l));
  if (header < 0) return null;
  const at = after ? after.line + 1 : header + 1;
  const indent = after?.indent ?? "  ";
  const text = `${indent}tf ${freshFid(fs)} ${entity} ${DEFAULT_NAME[entity]}`;
  const lines = [...read.lines.slice(0, at), text, ...read.lines.slice(at)];
  return { code: write(lines), line: at };
}

/** The frame on `line` past the frame before (-1) or after (+1) it on the timeline. */
export function moveFrame(code: string, line: number, delta: -1 | 1): EmEdit | null {
  const read = readEm(code);
  if (!read.ok) return null;
  const fs = frames(read);
  const k = fs.findIndex((f) => f.line === line);
  const other = fs[k + delta];
  if (k < 0 || !other) return null;
  const lines = [...read.lines];
  [lines[line], lines[other.line]] = [lines[other.line], lines[line]];
  return { code: write(lines), line: other.line };
}

/**
 * A `->>` from the frame on `from` into the frame on `to`. Mermaid draws
 * one only from a frame written earlier: anything else is refused, with why.
 */
export function connectFrames(
  code: string,
  from: number,
  to: number,
): EmEdit | { refused: "self" | "later" | "already" } | null {
  const read = readEm(code);
  if (!read.ok) return null;
  const fs = frames(read);
  const s = fs.find((f) => f.line === from);
  const t = fs.find((f) => f.line === to);
  if (!s || !t) return null;
  if (s === t) return { refused: "self" };
  if (s.line > t.line) return { refused: "later" };
  if (t.refs.includes(s.fid)) return { refused: "already" };
  const lines = [...read.lines];
  lines[t.line] = frameLine({ ...t, refs: [...t.refs, s.fid] });
  return { code: write(lines), line: t.line };
}

/** The data blocks written, by name, for the inspector. */
export function dataBlocks(code: string): string[] {
  return readEm(code).stmts.flatMap((s) => (s.kind === "data" ? [s.name] : []));
}

/** How many notes and scenarios hang off the frame `fid`. */
export function attached(code: string, fid: string): { notes: number; scenarios: number } {
  const stmts = readEm(code).stmts;
  return {
    notes: stmts.filter((s) => s.kind === "note" && s.fid === fid).length,
    scenarios: stmts.filter((s) => s.kind === "gwt" && s.fid === fid).length,
  };
}

/** Whether the file can be edited by line (see the top of this file). */
export function editable(code: string): boolean {
  return readEm(code).ok;
}
