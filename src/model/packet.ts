/**
 * A packet diagram's fields, in order, each so many bits wide.
 *
 *     packet-beta
 *       title UDP
 *       0-15: "Source port"
 *       16-31: "Destination port"
 *       +16: "Length"
 *
 * A field is written by its bits (`0-15`, or `0` for one bit) or by its
 * width after the one before (`+16`). Mermaid wants the fields contiguous
 * from bit 0, and refuses the whole file over a gap or an overlap — so what
 * is edited here is each field's width and place in the order, and the bit
 * numbers follow: a field written by its bits is renumbered when one before
 * it changes, a field written by its width needs nothing.
 *
 * Read from the text like the other charts' editors (see `model/pie.ts`):
 * comments, the title and every field whose line need not change are kept
 * as written.
 */

export interface PacketField {
  kind: "field";
  label: string;
  /** Bits, as written: `start` and `end` for `0-15`, `width` alone for `+16`. */
  start: number | null;
  end: number | null;
  width: number;
  indent: string;
  raw: string;
}

export interface PacketOther {
  kind: "other";
  raw: string;
}

export type PacketLine = PacketField | PacketOther;

const FIELD = /^(\s*)(?:(\d+)(?:\s*-\s*(\d+))?|\+(\d+))\s*:\s*"((?:[^"\\]|\\.)*)"\s*$/;

export function readPacket(code: string): PacketLine[] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): PacketLine => {
      const m = FIELD.exec(raw);
      if (!m) return { kind: "other", raw };
      const label = m[5].replace(/\\(.)/g, "$1");
      if (m[4] !== undefined) {
        return {
          kind: "field",
          label,
          start: null,
          end: null,
          width: Number(m[4]),
          indent: m[1],
          raw,
        };
      }
      const start = Number(m[2]);
      const end = m[3] !== undefined ? Number(m[3]) : start;
      return { kind: "field", label, start, end, width: end - start + 1, indent: m[1], raw };
    });
}

export function writePacket(lines: PacketLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

export function fields(lines: PacketLine[]): Array<{ index: number; field: PacketField }> {
  return lines.flatMap((l, index) => (l.kind === "field" ? [{ index, field: l }] : []));
}

function fieldLine(f: Omit<PacketField, "kind" | "raw">): string {
  const label = `"${f.label.replace(/\n/g, " ").replace(/"/g, "”").trim() || "Field"}"`;
  if (f.start === null) return `${f.indent}+${f.width}: ${label}`;
  const bits = f.width === 1 ? `${f.start}` : `${f.start}-${f.start + f.width - 1}`;
  return `${f.indent}${bits}: ${label}`;
}

/**
 * The bits each field covers once laid end to end from 0, which is where
 * Mermaid wants them, and what is wrong with the file as written: a field
 * that starts anywhere but where the last one ended, or ends before it
 * starts.
 */
export function layout(lines: PacketLine[]): Map<
  number,
  {
    from: number;
    to: number;
    problem?: { key: "packet.gap" | "packet.backwards"; from: number };
  }
> {
  const out = new Map<
    number,
    {
      from: number;
      to: number;
      problem?: { key: "packet.gap" | "packet.backwards"; from: number };
    }
  >();
  let next = 0;
  for (const { index, field } of fields(lines)) {
    const from = next;
    const to = from + Math.max(1, field.width) - 1;
    let problem: { key: "packet.gap" | "packet.backwards"; from: number } | undefined;
    if (field.start !== null && field.end !== null && field.end < field.start) {
      problem = { key: "packet.backwards", from };
    } else if (field.start !== null && field.start !== from) {
      problem = { key: "packet.gap", from };
    }
    out.set(index, { from, to, ...(problem ? { problem } : {}) });
    next = to + 1;
  }
  return out;
}

/** Every field written by its bits renumbered to lie end to end from 0; others untouched. */
function renumber(lines: PacketLine[]): PacketLine[] {
  const at = layout(lines);
  return lines.map((l, i) => {
    if (l.kind !== "field" || l.start === null) return l;
    const from = at.get(i)!.from;
    if (l.start === from && l.end === from + l.width - 1) return l;
    const next = { ...l, start: from, end: from + l.width - 1 };
    return { ...next, raw: fieldLine(next) };
  });
}

/** Gaps and overlaps closed: every field laid end to end from bit 0, at its own width. */
export function closeGaps(lines: PacketLine[]): PacketLine[] {
  return renumber(
    lines.map((l) =>
      l.kind === "field" && l.start !== null && l.end !== null && l.end < l.start
        ? { ...l, width: 1 }
        : l,
    ),
  );
}

export function withField(
  lines: PacketLine[],
  index: number,
  patch: Partial<Pick<PacketField, "label" | "width">>,
): PacketLine[] {
  const changed = lines.map((l, i) => {
    if (i !== index || l.kind !== "field") return l;
    const next = { ...l, ...patch, width: Math.max(1, Math.round(patch.width ?? l.width)) };
    if (next.start !== null) next.end = next.start + next.width - 1;
    return { ...next, raw: fieldLine(next) };
  });
  return patch.width !== undefined ? renumber(changed) : changed;
}

/** A new field after the last, written the way the fields before it are. */
export function addField(lines: PacketLine[], label: string, width: number): PacketLine[] {
  const found = fields(lines);
  const prev = found.at(-1)?.field;
  const at = layout(lines);
  const from = found.length ? at.get(found.at(-1)!.index)!.to + 1 : 0;
  const relative = prev ? prev.start === null : false;
  const fieldsOf = {
    label,
    width,
    start: relative ? null : from,
    end: relative ? null : from + width - 1,
    indent: prev?.indent ?? "  ",
  };
  const field: PacketField = { kind: "field", ...fieldsOf, raw: fieldLine(fieldsOf) };
  const after = (found.at(-1)?.index ?? lines.length - 1) + 1;
  return [...lines.slice(0, after), field, ...lines.slice(after)];
}

export function removeField(lines: PacketLine[], index: number): PacketLine[] {
  return renumber(lines.filter((_, i) => i !== index));
}

/** Swap a field with the previous (-1) or next (+1); the bits follow. */
export function moveField(lines: PacketLine[], index: number, delta: -1 | 1): PacketLine[] {
  const at = fields(lines).map((f) => f.index);
  const other = at[at.indexOf(index) + delta];
  if (other === undefined || !at.includes(index)) return lines;
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return renumber(next);
}

export function title(lines: PacketLine[]): string {
  for (const l of lines) {
    const m = l.kind === "other" ? /^\s*title\s+(.*)$/.exec(l.raw) : null;
    if (m) return m[1].trim();
  }
  return "";
}

export function withTitle(lines: PacketLine[], value: string): PacketLine[] {
  const v = value.replace(/\n/g, " ").trim();
  const at = lines.findIndex((l) => l.kind === "other" && /^\s*title\b/.test(l.raw));
  if (at >= 0) {
    if (!v) return lines.filter((_, i) => i !== at);
    const indent = /^\s*/.exec(lines[at].raw)![0];
    return lines.map((l, i) => (i === at ? { kind: "other", raw: `${indent}title ${v}` } : l));
  }
  if (!v) return lines;
  const header = lines.findIndex((l) => /^\s*packet(-beta)?\b/.test(l.raw));
  const line: PacketOther = { kind: "other", raw: `  title ${v}` };
  return [...lines.slice(0, header + 1), line, ...lines.slice(header + 1)];
}
