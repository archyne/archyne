/**
 * Venn diagrams on the canvas: Mermaid's `venn-beta`.
 *
 *     venn-beta
 *       set Design ["UX design"]: 20
 *         text t1 ["Figma"]
 *       set Code: 30
 *       union Design,Code ["Front-end"]: 8
 *       style Design fill:#ff0000
 *
 * Laid out as Mermaid lays it out — venn.js at Mermaid's size, the same
 * pairwise overlaps filled in when only a three-way one is written — and
 * edited in its lines. A set is a circle, an overlap a label where the
 * circles cross. Canvas ids are lines: `vn3` is the set or union on line 3.
 * A drag from one set to another writes their union.
 */
import * as venn from "@upsetjs/venn.js";
import type { AnyNode, FlowEdge, VnAreaData } from "../types";
import type { FamilyEdit } from "../families";
import { safeColour } from "../partColours";
import { VN, VN_FONT } from "../../render/venn";
import { textMetrics } from "../../textMetrics";

export interface VnDoc {
  code: string;
}

interface Stmt {
  kind: "set" | "union";
  line: number;
  /** The last line that belongs to it: its `text` lines under it. */
  end: number;
  indent: string;
  sets: string[];
  label: string | null;
  size: string | null;
}

const ID = `"[^"]*"|[A-Za-z_][A-Za-z0-9\\-_]*`;
const STMT = new RegExp(
  `^(\\s*)(set|union)\\s+((?:${ID})(?:\\s*,\\s*(?:${ID}))*)\\s*(?:\\[\\s*"?([^"\\]]*)"?\\s*\\])?\\s*(?::\\s*([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)))?\\s*$`,
  "i",
);

const unquote = (s: string) => s.trim().replace(/^"(.*)"$/, "$1");

export function readVenn(code: string): { raw: string[]; stmts: Stmt[]; styles: number[] } {
  const raw = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const stmts: Stmt[] = [];
  const styles: number[] = [];
  raw.forEach((text, line) => {
    const m = STMT.exec(text);
    if (m) {
      stmts.push({
        kind: m[2].toLowerCase() as "set" | "union",
        line,
        end: line,
        indent: m[1],
        sets: m[3].split(/\s*,\s*/).map(unquote),
        label: m[4] === undefined ? null : m[4].trim(),
        size: m[5] ?? null,
      });
      return;
    }
    if (/^\s*text\b/i.test(text) && stmts.length) stmts[stmts.length - 1].end = line;
    if (/^\s*style\b/i.test(text)) styles.push(line);
  });
  return { raw, stmts, styles };
}

const STYLE =
  /^(\s*style\s+)((?:"[^"]*"|[^\s,"]+)(?:\s*,\s*(?:"[^"]*"|[^\s,"]+))*)(\s+)(.*?)\s*$/i;
const FILL = /(^|,)\s*fill\s*:\s*[^,]*/;

/** The lines with an area's fill put to a colour, or taken out: null for one with nothing left. */
function withFill(
  raw: Array<string | null>,
  read: { stmts: Stmt[]; styles: number[] },
  sets: string[],
  colour: string | undefined,
): void {
  const mine = read.styles.filter((line) => {
    const targets = STYLE.exec(raw[line] ?? "")?.[2];
    return targets && key(targets.split(/\s*,\s*/).map(unquote)) === key(sets);
  });
  // The last word is the one that counts, and the only one left to say it.
  const at = mine.filter((line) => FILL.test(STYLE.exec(raw[line]!)![4])).pop() ?? mine.at(-1);
  for (const line of mine) {
    const [, head, targets, gap, said] = STYLE.exec(raw[line]!)!;
    const rest = said.replace(FILL, "").replace(/^\s*,\s*/, "");
    const next =
      colour && line === at
        ? FILL.test(said)
          ? said.replace(FILL, `$1fill:${colour}`)
          : `${said},fill:${colour}`
        : rest;
    raw[line] = next ? `${head}${targets}${gap}${next}` : null;
  }
  if (colour && at === undefined) {
    const indent = read.stmts[0]?.indent ?? "  ";
    raw.push(`${indent}style ${sets.map(idText).join(",")} fill:${colour}`);
  }
}

export const vnId = (line: number) => `vn${line}`;
const key = (sets: string[]) => [...sets].sort().join("|");

interface Subset {
  sets: string[];
  size: number;
  label?: string;
}

/** Mermaid's `ensurePairwiseSubsets`: every pair in a three-way overlap, made up if not written. */
function pairwise(subsets: Subset[]): Subset[] {
  const known = new Set(subsets.map((s) => key(s.sets)));
  const sizes = new Map(
    subsets.filter((s) => s.sets.length === 1).map((s) => [s.sets[0], s.size]),
  );
  const extra: Subset[] = [];
  for (const s of subsets) {
    if (s.sets.length < 3) continue;
    const m = [...s.sets].sort();
    for (let i = 0; i < m.length - 1; i++) {
      for (let j = i + 1; j < m.length; j++) {
        const k = `${m[i]}|${m[j]}`;
        if (known.has(k)) continue;
        known.add(k);
        const a = sizes.get(m[i]);
        const b = sizes.get(m[j]);
        extra.push({
          sets: [m[i], m[j]],
          size: a !== undefined && b !== undefined ? Math.min(a, b) / 4 : 2.5,
          label: "",
        });
      }
    }
  }
  return [...subsets, ...extra];
}

interface VennDb {
  getSubsetData(): Subset[];
  getTextData(): Array<{ sets: string[]; id: string; label?: string }>;
  getStyleData(): Array<{ targets: string[]; styles: Record<string, string> }>;
  getConfig?(): { width?: number; height?: number; padding?: number };
  getDiagramTitle?(): string;
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as VennDb;
  const cfg = d.getConfig?.() ?? {};
  const width = cfg.width ?? VN.width;
  const height = cfg.height ?? VN.height;
  const title = d.getDiagramTitle?.() ?? "";
  const top = title ? 24 : 0;
  const doc: VnDoc = { code };
  const subsets = d.getSubsetData();
  const areas = venn.layout(pairwise(subsets), {
    width,
    height: height - top,
    padding: cfg.padding ?? 15,
  });
  const byKey = new Map(areas.map((a) => [key(a.data.sets as string[]), a]));
  const styles = new Map<string, Record<string, string>>();
  for (const s of d.getStyleData())
    styles.set(key(s.targets), { ...styles.get(key(s.targets)), ...s.styles });
  const read = readVenn(code);
  const lineOf = (sets: string[]) =>
    read.stmts.find((s) => key(s.sets) === key(sets))?.line ?? -1;
  const metrics = textMetrics();
  // The text nodes, in a grid in their area, as Mermaid places them.
  const texts: Array<{ x: number; y: number; text: string }> = [];
  const groups = new Map<string, string[]>();
  for (const t of d.getTextData())
    groups.set(key(t.sets), [...(groups.get(key(t.sets)) ?? []), t.label ?? t.id]);
  for (const [k, list] of groups) {
    const a = byKey.get(k);
    if (!a?.text || (a.text as { disjoint?: boolean }).disjoint) continue;
    const cx = a.text.x;
    const cy = a.text.y + top;
    const inner =
      Math.max(
        0,
        Math.min(
          ...a.circles.map((c) => c.radius - Math.hypot(a.text.x - c.x, a.text.y - c.y)),
        ),
      ) || Math.min(...a.circles.map((c) => c.radius)) * 0.6;
    const w = Math.max(40, inner * 2 * 0.95);
    const h = Math.max(30, inner * 2 * 0.95);
    const labelled = Boolean(a.data.label);
    const offset = (labelled ? Math.min(16, inner * 0.25) : 0) + (list.length <= 2 ? 15 : 0);
    const cols = Math.max(1, Math.ceil(Math.sqrt(list.length)));
    const rows = Math.max(1, Math.ceil(list.length / cols));
    list.forEach((text, i) => {
      texts.push({
        x: cx - w / 2 + (w / cols) * ((i % cols) + 0.5),
        y: cy - h / 2 + offset + (h / rows) * (Math.floor(i / cols) + 0.5),
        text,
      });
    });
  }
  const nodes: AnyNode[] = [
    {
      id: "vn-picture",
      type: "vnpicture",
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
        title,
        w: width,
        // An overlap styled with a fill is painted in its own shape.
        fills: areas.flatMap((a) => {
          const style = styles.get(key(a.data.sets as string[]));
          return a.data.sets.length > 1 && style?.fill && a.path
            ? [{ path: a.path, fill: style.fill, dy: top }]
            : [];
        }),
        texts,
        doc,
      },
    } as AnyNode,
  ];
  let k = 0;
  for (const s of subsets) {
    const a = byKey.get(key(s.sets));
    if (!a) continue;
    const style = styles.get(key(s.sets)) ?? {};
    const line = lineOf(s.sets);
    const label = s.label ?? (s.sets.length === 1 ? s.sets[0] : "");
    if (s.sets.length === 1) {
      const c = a.circles[0];
      nodes.push({
        id: line >= 0 ? vnId(line) : `vns${k}`,
        type: "vnset",
        position: { x: c.x - c.radius, y: c.y - c.radius + top },
        width: c.radius * 2,
        height: c.radius * 2,
        style: { width: c.radius * 2, height: c.radius * 2 },
        draggable: false,
        ...(line < 0 ? { deletable: false } : {}),
        data: {
          label,
          sets: s.sets,
          line,
          size: s.size,
          colour: style.fill || "",
          own: safeColour(style.fill),
          hue: k,
          stroke: style.stroke || "",
          opacity: Number(style["fill-opacity"] ?? VN.fillOpacity),
          ink: style.color || "",
          // Where its name goes, from the circle's corner.
          tx: a.text.x - (c.x - c.radius),
          ty: a.text.y - (c.y - c.radius),
          doc,
        } satisfies VnAreaData & { doc: VnDoc },
      } as AnyNode);
      k++;
      continue;
    }
    if ((a.text as { disjoint?: boolean }).disjoint) continue;
    const w = Math.max(
      36,
      metrics.measure(label || "∩", { family: VN_FONT, size: VN.label }).width + 12,
    );
    const h = VN.label + 10;
    nodes.push({
      id: line >= 0 ? vnId(line) : `vnu${key(s.sets)}`,
      type: "vnunion",
      position: { x: a.text.x - w / 2, y: a.text.y - h / 2 + top },
      width: w,
      height: h,
      style: { width: w, height: h },
      draggable: false,
      ...(line < 0 ? { deletable: false, selectable: false } : {}),
      data: {
        label,
        sets: s.sets,
        line,
        size: s.size,
        colour: style.fill || "",
        own: safeColour(style.fill),
        hue: 0,
        stroke: "",
        opacity: 1,
        ink: style.color || "",
        tx: w / 2,
        ty: h / 2,
        doc,
      } satisfies VnAreaData & { doc: VnDoc },
    } as AnyNode);
  }
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

const idText = (id: string) =>
  /^[A-Za-z_][A-Za-z0-9\-_]*$/.test(id) ? id : `"${id.replace(/"/g, "'")}"`;

function stmtText(s: Stmt): string {
  return (
    `${s.indent}${s.kind} ${s.sets.map(idText).join(",")}` +
    (s.label !== null && s.label !== "" ? ` ["${s.label.replace(/["\]]/g, "'")}"]` : "") +
    (s.size !== null ? `: ${s.size}` : "")
  );
}

const write = (raw: string[]) => raw.join("\n") + "\n";

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as VnDoc | undefined).find(Boolean);
  if (!doc) return { code: "venn-beta\n", drop: new Set() };
  const read = readVenn(doc.code);
  const raw: Array<string | null> = [...read.raw];
  const byLine = new Map(
    nodes.flatMap((n) =>
      (n.type === "vnset" || n.type === "vnunion") && Number(n.data.line) >= 0
        ? [[Number(n.data.line), n] as const]
        : [],
    ),
  );
  // Renames: the label written, or written anew where it was the set's id.
  for (const s of read.stmts) {
    const n = byLine.get(s.line);
    if (!n) continue;
    const label = String(n.data.label)
      .replace(/[\r\n]+/g, " ")
      .trim();
    const shown = s.label ?? (s.kind === "set" ? s.sets[0] : "");
    if (label && label !== shown) raw[s.line] = stmtText({ ...s, label });
  }
  for (const n of byLine.values()) {
    const { sets, own, colour } = n.data as VnAreaData;
    if (own !== safeColour(colour)) withFill(raw, read, sets, own);
  }
  const drop = new Set(raw.flatMap((text, i) => (text === null ? [i] : [])));
  const goneSets = new Set<string>();
  for (const s of read.stmts) {
    if (byLine.has(s.line)) continue;
    for (let i = s.line; i <= s.end; i++) drop.add(i);
    if (s.kind === "set") goneSets.add(s.sets[0]);
  }
  // A set gone takes every union and style that names it.
  for (const s of read.stmts) {
    if (s.kind === "union" && s.sets.some((x) => goneSets.has(x))) {
      for (let i = s.line; i <= s.end; i++) drop.add(i);
    }
  }
  for (const line of read.styles) {
    const targets = /^\s*style\s+([^\s]+(?:\s*,\s*[^\s,]+)*)/i.exec(raw[line] ?? "")?.[1] ?? "";
    if (
      targets
        .split(/\s*,\s*/)
        .map(unquote)
        .some((x) => goneSets.has(x))
    )
      drop.add(line);
  }
  return {
    code: write(raw.filter((text, i) => text !== null && !drop.has(i)) as string[]),
    drop,
  };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as VnDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readVenn(doc.code).raw.forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(vnId(i), vnId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

function fresh(read: ReturnType<typeof readVenn>): string {
  const taken = new Set(read.stmts.filter((s) => s.kind === "set").map((s) => s.sets[0]));
  for (let i = 1; ; i++) if (!taken.has(`Set${i}`)) return `Set${i}`;
}

function insert(read: ReturnType<typeof readVenn>, at: number, text: string): string {
  const raw = [...read.raw];
  raw.splice(at, 0, text);
  return write(raw);
}

export function add(code: string, _picked: AnyNode | null, _what: string): FamilyEdit | null {
  const read = readVenn(code);
  const sets = read.stmts.filter((s) => s.kind === "set");
  const last = sets.at(-1);
  const at = last ? last.end + 1 : read.raw.length;
  const indent = last?.indent ?? "  ";
  return { code: insert(read, at, `${indent}set ${fresh(read)}`), select: vnId(at) };
}

export function connect(
  code: string,
  source: AnyNode,
  target: AnyNode,
): FamilyEdit | { refused: "venn.unionSelf" | "venn.unionExists" } | null {
  if (source.type !== "vnset" || target.type !== "vnset") return null;
  const a = (source.data as VnAreaData).sets[0];
  const b = (target.data as VnAreaData).sets[0];
  if (a === b) return { refused: "venn.unionSelf" };
  const read = readVenn(code);
  if (read.stmts.some((s) => key(s.sets) === key([a, b])))
    return { refused: "venn.unionExists" };
  const last = read.stmts.at(-1);
  const at = last ? last.end + 1 : read.raw.length;
  const text = `${last?.indent ?? "  "}union ${idText(a)},${idText(b)}`;
  return { code: insert(read, at, text), select: vnId(at) };
}

/** A set's or union's size and label, rewritten. */
export function withArea(
  code: string,
  line: number,
  patch: { size?: string | null; label?: string | null },
): FamilyEdit | null {
  const read = readVenn(code);
  const s = read.stmts.find((x) => x.line === line);
  if (!s) return null;
  const raw = [...read.raw];
  raw[line] = stmtText({ ...s, ...patch });
  return { code: write(raw), select: vnId(line) };
}

/** What the inspector shows: the size as written, or null when it is Mermaid's default. */
export function sizeOf(code: string, line: number): string | null {
  return readVenn(code).stmts.find((x) => x.line === line)?.size ?? null;
}
