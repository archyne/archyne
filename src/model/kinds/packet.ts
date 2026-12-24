/**
 * Packet diagrams on the canvas: Mermaid's `packet-beta`, drawn from the
 * rows Mermaid breaks the fields into (its `getPacket`), edited in the
 * lines the fields are written on (`model/packet.ts`, which keeps the bit
 * numbers contiguous from 0 whatever changes).
 *
 * A field is a box as wide as its bits; one that runs past the end of a
 * row is a box in each row it reaches, the first of them the field. Canvas
 * ids are lines: `pk4` is the field written on line 4, `pk4~1` its second
 * box. A field is renamed, given another width, moved one place earlier or
 * later (Alt and an arrow), added after the one picked, or deleted.
 */
import type { AnyNode, FlowEdge, PkBlockData } from "../types";
import type { FamilyEdit } from "../families";
import {
  addField,
  closeGaps,
  fields,
  moveField,
  readPacket,
  removeField,
  withField,
  writePacket,
} from "../packet";
import { packetLayout, type PkConfig } from "../../render/packet";

export interface PkDoc {
  code: string;
}

export const pkId = (line: number, part = 0) => (part ? `pk${line}~${part}` : `pk${line}`);

interface PacketDb {
  getPacket(): Array<Array<{ start: number; end: number; label: string }>>;
  getConfig(): Partial<PkConfig> & { bitOrder?: string };
  getDiagramTitle?(): string;
}

export function parse(code: string, db: unknown): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const p = db as PacketDb;
  const cfg = p.getConfig();
  const config: PkConfig = {
    rowHeight: cfg.rowHeight ?? 32,
    paddingX: cfg.paddingX ?? 5,
    paddingY: cfg.paddingY ?? 15,
    bitWidth: cfg.bitWidth ?? 32,
    bitsPerRow: cfg.bitsPerRow ?? 32,
    showBits: cfg.showBits ?? true,
    descending: cfg.bitOrder === "descending",
  };
  const rows = p.getPacket();
  const title = p.getDiagramTitle?.() ?? "";
  const { boxes, w, h, titleY } = packetLayout(rows, config, Boolean(title));
  const doc: PkDoc = { code };
  const written = fields(readPacket(code));
  // Mermaid's blocks, in order, are the fields' segments in order: a block
  // that starts where the next field starts begins it, any other carries on
  // the one before into another row.
  const starts: number[] = [];
  let next = 0;
  for (const f of written) {
    starts.push(next);
    next += Math.max(1, f.field.width);
  }
  let k = -1;
  let part = 0;
  const nodes: AnyNode[] = [
    {
      id: "pk-chart",
      type: "pkchart",
      position: { x: 0, y: 0 },
      width: w,
      height: h,
      style: { width: w, height: h },
      draggable: false,
      selectable: false,
      deletable: false,
      focusable: false,
      data: { label: "", title, titleY, w, doc },
    } as AnyNode,
  ];
  rows.forEach((row, r) =>
    row.forEach((b, i) => {
      const box = boxes[r][i];
      if (starts[k + 1] === b.start) {
        k++;
        part = 0;
      } else part++;
      const f = written[k];
      const editable = Boolean(f);
      const line = f?.index ?? -1;
      nodes.push({
        id: editable ? pkId(line, part) : `pkb${r}.${i}`,
        type: "pkblock",
        position: { x: box.x, y: box.y },
        width: box.w,
        height: box.h,
        style: { width: box.w, height: box.h },
        draggable: false,
        ...(editable && part === 0 ? {} : { deletable: false }),
        data: {
          label: b.label,
          line,
          part,
          lead: box.lead,
          trail: box.trail,
          showBits: config.showBits,
          bits: f ? Math.max(1, f.field.width) : b.end - b.start + 1,
          editable,
          doc,
        } satisfies PkBlockData & { doc: PkDoc },
      } as AnyNode);
    }),
  );
  return { nodes, edges: [] };
}

/* ---------- writing ---------- */

function written(nodes: AnyNode[]): { code: string; drop: Set<number> } {
  const doc = nodes.map((n) => n.data.doc as PkDoc | undefined).find(Boolean);
  if (!doc) return { code: "packet-beta\n", drop: new Set() };
  let lines = readPacket(doc.code);
  if (nodes.some((n) => n.type === "pkblock" && !n.data.editable)) {
    return { code: doc.code, drop: new Set() };
  }
  const first = new Map(
    nodes.flatMap((n) =>
      n.type === "pkblock" && n.data.part === 0 ? [[Number(n.data.line), n] as const] : [],
    ),
  );
  for (const { index, field } of fields(lines)) {
    const n = first.get(index);
    const label =
      n &&
      String(n.data.label)
        .replace(/[\r\n]+/g, " ")
        .trim();
    if (label && label !== field.label) lines = withField(lines, index, { label });
  }
  const drop = new Set(
    fields(lines)
      .filter((f) => !first.has(f.index))
      .map((f) => f.index),
  );
  for (const i of [...drop].sort((a, b) => b - a)) lines = removeField(lines, i);
  return { code: writePacket(lines), drop };
}

export function serialize(nodes: AnyNode[]): string {
  return written(nodes).code;
}

export function canonicalIds(nodes: AnyNode[]): Map<string, string> {
  const doc = nodes.map((n) => n.data.doc as PkDoc | undefined).find(Boolean);
  const ids = new Map<string, string>();
  if (!doc) return ids;
  const { drop } = written(nodes);
  let gone = 0;
  readPacket(doc.code).forEach((_, i) => {
    if (drop.has(i)) gone++;
    else ids.set(pkId(i), pkId(i - gone));
  });
  return ids;
}

/* ---------- edits ---------- */

const lineOf = (n: AnyNode | null) =>
  n?.type === "pkblock" && n.data.editable ? Number(n.data.line) : null;

/** A field's label and width (bits), rewritten; the bits after it renumbered. */
export function withFieldEdit(
  code: string,
  line: number,
  patch: { label?: string; width?: number },
): FamilyEdit {
  return { code: writePacket(withField(readPacket(code), line, patch)), select: pkId(line) };
}

export function add(code: string, picked: AnyNode | null, _what: string): FamilyEdit | null {
  const lines = readPacket(code);
  const after = lineOf(picked);
  const prev = after === null ? null : lines[after];
  if (after === null || prev?.kind !== "field") {
    const next = addField(lines, "New field", 8);
    return { code: writePacket(next), select: pkId(fields(next).at(-1)!.index) };
  }
  // Right after the one picked, written as it is — by its bits, or by its
  // width — and every field after it renumbered.
  const field = {
    kind: "field" as const,
    label: "New field",
    width: 8,
    start: prev.start === null ? null : -1,
    end: prev.start === null ? null : -1,
    indent: prev.indent,
    raw: `${prev.indent}+8: "New field"`,
  };
  const next = closeGaps([...lines.slice(0, after + 1), field, ...lines.slice(after + 1)]);
  return { code: writePacket(next), select: pkId(after + 1) };
}

export function move(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null {
  const line = lineOf(picked);
  if (line === null) return null;
  const lines = readPacket(code);
  const order = fields(lines).map((f) => f.index);
  const other = order[order.indexOf(line) + delta];
  if (other === undefined) return null;
  return { code: writePacket(moveField(lines, line, delta)), select: pkId(other) };
}
