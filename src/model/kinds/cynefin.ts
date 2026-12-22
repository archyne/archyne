/**
 * Cynefin frameworks on the canvas: Mermaid's `cynefin-beta`.
 *
 *     cynefin-beta
 *       complex
 *         "New market"
 *       clear
 *         "Payroll"
 *       complex --> complicated : "Learnt enough"
 *
 * A domain's name starts its block; the quoted lines under it are its
 * items; `a --> b` is a transition. Drawn as Mermaid draws it (see
 * `render/cynefin.ts`), edited in its lines: an item is a badge that is
 * renamed, moved among its domain's items, deleted, or dragged into
 * another domain. Canvas ids are lines: `cf4` is the item on line 4.
 */
import type { AnyNode, CfItemData, FlowEdge } from "../types";
import type { FamilyEdit } from "../families";
import {
  CF,
  CF_DOMAINS,
  CF_FONT,
  cfArrow,
  cfDomainAt,
  cfLayout,
  cfPaths,
  type CfDomain,
} from "../../render/cynefin";
import { textMetrics } from "../../textMetrics";

export interface CfDoc {
  code: string;
}

type Line =
  | { kind: "domain"; line: number; indent: string; domain: CfDomain }
  | { kind: "item"; line: number; indent: string; label: string; domain: CfDomain | null }
  | { kind: "transition"; line: number; from: CfDomain; to: CfDomain; label: string }
  | { kind: "other"; line: number };

const DOMAIN = "complex|complicated|clear|chaotic|confusion";
const STRING = `"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'`;
const unquote = (s: string) => s.slice(1, -1).replace(/\\(.)/g, "$1");

export function readCf(code: string): { raw: string[]; lines: Line[] } {
  const raw = code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  let current: CfDomain | null = null;
  const lines = raw.map((text, line): Line => {
    const d = new RegExp(`^(\\s*)(${DOMAIN})\\s*$`).exec(text);
    if (d) {
      current = d[2] as CfDomain;
      return { kind: "domain", line, indent: d[1], domain: current };
    }
    const t = new RegExp(
      `^\\s*(${DOMAIN})\\s*-->\\s*(${DOMAIN})\\s*(?::\\s*(${STRING}))?\\s*$`,
    ).exec(text);
    if (t) {
      return {
        kind: "transition",
        line,
        from: t[1] as CfDomain,
        to: t[2] as CfDomain,
        label: t[3] ? unquote(t[3]) : "",
      };
    }
    const i = new RegExp(`^(\\s*)(${STRING})\\s*$`).exec(text);
    if (i) return { kind: "item", line, indent: i[1], label: unquote(i[2]), domain: current };
    return { kind: "other", line };
  });
  return { raw, lines };
}

export const cfId = (line: number) => `cf${line}`;

interface CfDb {
  getDomains(): Map<string, { name: string; items: Array<{ label: string }> }>;
  getTransitions(): Array<{ from: string; to: string; label?: string }>;
  getConfig?(): {
    width?: number;
    height?: number;
    padding?: number;
    showDomainDescriptions?: boolean;
    boundaryAmplitude?: number;
    seed?: number;
  };
  getDiagramTitle?(): string;
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const d = db as CfDb;
  const cfg = d.getConfig?.() ?? {};
  const w = cfg.width ?? CF.width;
  const h = cfg.height ?? CF.height;
  const pad = cfg.padding ?? CF.pad;
  const described = cfg.showDomainDescriptions ?? true;
  const layout = cfLayout(w, h);
  const doc: CfDoc = { code };
  const read = readCf(code);
  const metrics = textMetrics();
  // The items Mermaid keeps — a domain written twice keeps its last block —
  // matched to the lines they are written on.
  const lastBlock = new Map<CfDomain, number>();
  for (const l of read.lines) if (l.kind === "domain") lastBlock.set(l.domain, l.line);
  const itemLines = new Map<CfDomain, number[]>();
  let block = -1;
  for (const l of read.lines) {
    if (l.kind === "domain") block = l.line;
    if (l.kind === "item" && l.domain && lastBlock.get(l.domain) === block) {
      itemLines.set(l.domain, [...(itemLines.get(l.domain) ?? []), l.line]);
    }
  }
  const nodes: AnyNode[] = [];
  const overflow: Array<{ x: number; y: number; w: number; text: string; domain: CfDomain }> =
    [];
  for (const domain of CF_DOMAINS) {
    const items = d.getDomains().get(domain)?.items ?? [];
    const lines = itemLines.get(domain) ?? [];
    const conf = domain === "confusion";
    const shown = conf ? items.slice(0, CF.maxConfusion) : items;
    const at = layout[domain];
    const start = at.cy + (conf ? (described ? 22 : 14) : described ? 25 : 15);
    shown.forEach((item, k) => {
      const bw =
        metrics.measure(item.label, { family: CF_FONT, size: CF.itemFont }).width +
        CF.itemPadX * 2;
      const line = lines[k] ?? -1;
      nodes.push({
        id: line >= 0 ? cfId(line) : `cfi${domain}${k}`,
        type: "cfitem",
        position: { x: pad + at.cx - bw / 2, y: pad + start + k * (CF.itemH + CF.itemGap) },
        width: bw,
        height: CF.itemH,
        style: { width: bw, height: CF.itemH },
        ...(line < 0 ? { draggable: false, deletable: false } : {}),
        data: {
          label: item.label,
          domain,
          line,
          editable: line >= 0,
          doc,
        } satisfies CfItemData & { doc: CfDoc },
      } as AnyNode);
    });
    if (items.length > shown.length) {
      const text = `+${items.length - shown.length} more`;
      const bw =
        metrics.measure(text, { family: CF_FONT, size: CF.itemFont }).width + CF.itemPadX * 2;
      overflow.push({
        x: at.cx - bw / 2,
        y: start + shown.length * (CF.itemH + CF.itemGap),
        w: bw,
        text,
        domain,
      });
    }
  }
  const arrows = d
    .getTransitions()
    .filter((t) => t.from !== t.to && t.from in layout && t.to in layout)
    .map((t) => ({
      ...cfArrow(layout[t.from as CfDomain], layout[t.to as CfDomain]),
      label: t.label ?? "",
    }));
  nodes.unshift({
    id: "cf-picture",
    type: "cfpicture",
    position: { x: 0, y: 0 },
    width: w + pad * 2,
    height: h + pad * 2,
    style: { width: w + pad * 2, height: h + pad * 2 },
    draggable: false,
    selectable: false,
    deletable: false,
    focusable: false,
    data: {
      label: "",
      w,
      h,
      pad,
      title: d.getDiagramTitle?.() ?? "",
      described,
      paths: cfPaths(w, h, cfg.seed || 1, cfg.boundaryAmplitude ?? CF.amplitude),
      arrows,
      overflow,
      drawn: nodes.flatMap((n) =>
        n.type === "cfitem" && n.data.editable ? [Number(n.data.line)] : [],
      ),
      doc,
    },
  } as AnyNode);
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

const itemText = (indent: string, label: string) => {
  const clean = label.replace(/[\r\n]+/g, " ").trim() || "Item";
  return clean.includes('"') && !clean.includes("'")
    ? `${indent}'${clean}'`
    : `${indent}"${clean.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
};

const write = (raw: string[]) => raw.join("\n") + "\n";

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as CfDoc | undefined).find(Boolean);
  if (!doc) return { code: "cynefin-beta\n", drop: new Set() };
  const read = readCf(doc.code);
  const raw = [...read.raw];
  const shown = new Map(
    nodes.flatMap((n) =>
      n.type === "cfitem" && n.data.editable ? [[Number(n.data.line), n] as const] : [],
    ),
  );
  // Only the items drawn can go: Confusion's beyond three are not on the canvas.
  const drawn = new Set(
    (nodes.find((n) => n.type === "cfpicture")?.data.drawn as number[] | undefined) ?? [],
  );
  const drop = new Set<number>();
  for (const l of read.lines) {
    if (l.kind !== "item") continue;
    const n = shown.get(l.line);
    if (n) {
      const label = String(n.data.label)
        .replace(/[\r\n]+/g, " ")
        .trim();
      if (label && label !== l.label) raw[l.line] = itemText(l.indent, label);
    } else if (drawn.has(l.line)) drop.add(l.line);
  }
  return { code: write(raw.filter((_, i) => !drop.has(i))), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as CfDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readCf(doc.code).raw.forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(cfId(i), cfId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

/** Where a new item goes in a domain: after its last item, the block written if there is none. */
function placeIn(
  read: ReturnType<typeof readCf>,
  domain: CfDomain,
): { raw: string[]; at: number; indent: string } {
  const raw = [...read.raw];
  const blocks = read.lines.filter(
    (l): l is Extract<Line, { kind: "domain" }> => l.kind === "domain",
  );
  const block = blocks.filter((b) => b.domain === domain).at(-1);
  const anyItem = read.lines.find(
    (l): l is Extract<Line, { kind: "item" }> => l.kind === "item",
  );
  const step = anyItem ? anyItem.indent : "    ";
  if (block) {
    const items = read.lines.filter(
      (l): l is Extract<Line, { kind: "item" }> =>
        l.kind === "item" && l.line > block.line && l.domain === domain,
    );
    const next = read.lines.find(
      (l) => l.line > block.line && l.kind !== "item" && l.kind !== "other",
    );
    const own = items.filter((i) => !next || i.line < next.line);
    const at = (own.at(-1)?.line ?? block.line) + 1;
    return { raw, at, indent: own[0]?.indent ?? step };
  }
  // A new block: after the last block's items, before the transitions.
  const firstTransition = read.lines.find((l) => l.kind === "transition");
  const at = firstTransition ? firstTransition.line : raw.length;
  const indent = blocks[0]?.indent ?? "  ";
  raw.splice(at, 0, `${indent}${domain}`);
  return { raw, at: at + 1, indent: step };
}

export function add(code: string, picked: AnyNode | null, _what: string): FamilyEdit | null {
  const read = readCf(code);
  if (picked?.type === "cfitem" && picked.data.editable) {
    const l = read.lines[Number(picked.data.line)];
    if (l?.kind === "item") {
      const raw = [...read.raw];
      raw.splice(l.line + 1, 0, itemText(l.indent, "New item"));
      return { code: write(raw), select: cfId(l.line + 1) };
    }
  }
  const first = read.lines.find((l) => l.kind === "domain") as { domain: CfDomain } | undefined;
  const { raw, at, indent } = placeIn(read, first?.domain ?? "complex");
  raw.splice(at, 0, itemText(indent, "New item"));
  return { code: write(raw), select: cfId(at) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  if (picked.type !== "cfitem" || !picked.data.editable) return null;
  const read = readCf(code);
  const line = Number(picked.data.line);
  const other = read.lines[line + delta];
  if (other?.kind !== "item") return null;
  const raw = [...read.raw];
  [raw[line], raw[line + delta]] = [raw[line + delta], raw[line]];
  return { code: write(raw), select: cfId(line + delta) };
}

/** An item dragged into another domain: its line moved to the end of that domain's items. */
export function dropped(
  code: string,
  node: AnyNode,
  at: { x: number; y: number },
  nodes: AnyNode[],
): FamilyEdit | null {
  const pic = nodes.find((n) => n.type === "cfpicture")?.data as
    { w: number; h: number; pad: number } | undefined;
  if (!pic || node.type !== "cfitem" || !node.data.editable) return null;
  const cx = at.x + Number(node.width ?? 0) / 2 - pic.pad;
  const cy = at.y + Number(node.height ?? 0) / 2 - pic.pad;
  const to = cfDomainAt(pic.w, pic.h, cx, cy);
  if (to === node.data.domain) return null;
  const read = readCf(code);
  const line = Number(node.data.line);
  const l = read.lines[line];
  if (l?.kind !== "item") return null;
  // Out of where it was, then into where it goes, counted on what is left.
  const without = write(read.raw.filter((_, i) => i !== line));
  const place = placeIn(readCf(without), to);
  place.raw.splice(place.at, 0, itemText(place.indent, l.label));
  return { code: write(place.raw), select: cfId(place.at) };
}

/* ---------- transitions, for the inspector ---------- */

export function transitionsOf(
  code: string,
): Array<{ line: number; from: CfDomain; to: CfDomain; label: string }> {
  return readCf(code).lines.flatMap((l) => (l.kind === "transition" ? [l] : []));
}

export function addTransition(
  code: string,
  from: CfDomain,
  to: CfDomain,
  label: string,
): string {
  const read = readCf(code);
  const indent =
    (read.lines.find((l) => l.kind === "domain") as { indent: string } | undefined)?.indent ??
    "  ";
  const text = `${indent}${from} --> ${to}${label.trim() ? ` : ${itemText("", label).trim()}` : ""}`;
  return write([...read.raw, text]);
}

export function removeLine(code: string, line: number): string {
  return write(readCf(code).raw.filter((_, i) => i !== line));
}
