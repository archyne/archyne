/**
 * A sankey diagram's flows, as rows that can be edited one at a time, and
 * the nodes they connect.
 *
 * Mermaid's `sankey-beta` is CSV under a header: `source,target,value` on
 * each line, a field holding a comma or a quote in double quotes, a quote
 * inside doubled (`""`). Read from the text like a pie chart's slices (see
 * `model/pie.ts`): comments, blank lines and every flow nobody touched are
 * kept as they were.
 *
 * A node has no line of its own — it is its name, wherever it appears — so
 * renaming one rewrites every flow that names it. And the drawing is d3's,
 * which cannot draw a flow that comes back round to where it started: the
 * parser takes such a file, and the picture then fails. `cycles` finds the
 * flows that do, so the editor can say which before Mermaid does.
 */

export interface SankeyFlow {
  kind: "flow";
  source: string;
  target: string;
  value: string;
  indent: string;
  raw: string;
}

export interface SankeyOther {
  kind: "other";
  raw: string;
}

export type SankeyLine = SankeyFlow | SankeyOther;

/** The fields of one CSV line, quotes taken off and doubled quotes made single. */
function fields(line: string): string[] | null {
  const out: string[] = [];
  let i = 0;
  while (i <= line.length) {
    if (line[i] === '"') {
      let text = "";
      i++;
      for (;;) {
        if (i >= line.length) return null;
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            text += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        text += line[i++];
      }
      out.push(text);
      while (line[i] === " ") i++;
    } else {
      const end = line.indexOf(",", i);
      out.push(line.slice(i, end < 0 ? line.length : end).trim());
      i = end < 0 ? line.length : end;
    }
    if (i >= line.length) break;
    if (line[i] !== ",") return null;
    i++;
    if (i === line.length) out.push("");
  }
  return out;
}

export function readSankey(code: string): SankeyLine[] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): SankeyLine => {
      const text = raw.trim();
      if (!text || text.startsWith("%%") || /^sankey(-beta)?\b/.test(text)) {
        return { kind: "other", raw };
      }
      const f = fields(text);
      if (!f || f.length !== 3) return { kind: "other", raw };
      const indent = /^\s*/.exec(raw)![0];
      return { kind: "flow", source: f[0], target: f[1], value: f[2], indent, raw };
    });
}

export function writeSankey(lines: SankeyLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

/** A field as CSV wants it: bare unless a comma, a quote or edge spaces need quotes. */
function csv(text: string): string {
  const t = text.replace(/\n/g, " ");
  return /[",]|^\s|\s$/.test(t) || t === "" ? `"${t.replace(/"/g, '""')}"` : t;
}

export function valueOf(value: string): number | null {
  const v = Number(value.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2"));
  return value.trim() !== "" && Number.isFinite(v) ? v : null;
}

/** A value written as a plain number, a decimal comma read as a point; 0 when it is not one. */
export function plainValue(value: string): string {
  const text = value.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2");
  if (/^-?\d+(\.\d+)?$/.test(text)) return text;
  const v = valueOf(text);
  return v === null ? "0" : v.toFixed(10).replace(/\.?0+$/, "") || "0";
}

export function flowLine(f: Omit<SankeyFlow, "kind" | "raw">): string {
  const name = (s: string, fallback: string) => s.trim() || fallback;
  return `${f.indent}${csv(name(f.source, "Source"))},${csv(name(f.target, "Target"))},${plainValue(f.value)}`;
}

export function flows(lines: SankeyLine[]): Array<{ index: number; flow: SankeyFlow }> {
  return lines.flatMap((l, index) => (l.kind === "flow" ? [{ index, flow: l }] : []));
}

export function withFlow(
  lines: SankeyLine[],
  index: number,
  patch: Partial<Pick<SankeyFlow, "source" | "target" | "value">>,
): SankeyLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "flow") return l;
    const next = { ...l, ...patch };
    return { ...next, raw: flowLine(next) };
  });
}

/** A flow after the last one, or at the end. */
export function addFlow(
  lines: SankeyLine[],
  source: string,
  target: string,
  value: string,
): SankeyLine[] {
  const found = flows(lines);
  const fieldsOf = { source, target, value, indent: found[0]?.flow.indent ?? "" };
  const flow: SankeyFlow = { kind: "flow", ...fieldsOf, raw: flowLine(fieldsOf) };
  const at = (found.at(-1)?.index ?? lines.length - 1) + 1;
  return [...lines.slice(0, at), flow, ...lines.slice(at)];
}

export function removeLine(lines: SankeyLine[], index: number): SankeyLine[] {
  return lines.filter((_, i) => i !== index);
}

/** Swap a flow with the previous (-1) or next (+1) flow. */
export function moveFlow(lines: SankeyLine[], index: number, delta: -1 | 1): SankeyLine[] {
  const at = flows(lines).map((f) => f.index);
  const other = at[at.indexOf(index) + delta];
  if (other === undefined || !at.includes(index)) return lines;
  const next = [...lines];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
}

/* ---------- nodes ---------- */

export interface SankeyNode {
  name: string;
  /** What flows into it, and out of it. */
  in: number;
  out: number;
}

/** Every node, in the order it is first named, with what flows in and out. */
export function nodes(lines: SankeyLine[]): SankeyNode[] {
  const byName = new Map<string, SankeyNode>();
  const node = (name: string) => {
    let n = byName.get(name);
    if (!n) byName.set(name, (n = { name, in: 0, out: 0 }));
    return n;
  };
  for (const { flow } of flows(lines)) {
    const v = valueOf(flow.value) ?? 0;
    node(flow.source).out += v;
    node(flow.target).in += v;
  }
  return [...byName.values()];
}

/** A node renamed in every flow that names it, those lines alone rewritten. */
export function renameNode(lines: SankeyLine[], from: string, to: string): SankeyLine[] {
  const name = to.replace(/\n/g, " ").trim();
  if (!name || name === from) return lines;
  return lines.map((l) => {
    if (l.kind !== "flow" || (l.source !== from && l.target !== from)) return l;
    const next = {
      ...l,
      source: l.source === from ? name : l.source,
      target: l.target === from ? name : l.target,
    };
    return { ...next, raw: flowLine(next) };
  });
}

/**
 * The line indexes of the flows that come back round: a flow from a node to
 * itself, or one whose ends lie on a loop (the same strongly connected
 * component, found by Tarjan's algorithm).
 */
export function cycles(lines: SankeyLine[]): Set<number> {
  const found = flows(lines);
  const next = new Map<string, string[]>();
  for (const { flow } of found) {
    next.set(flow.source, [...(next.get(flow.source) ?? []), flow.target]);
    if (!next.has(flow.target)) next.set(flow.target, []);
  }
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const component = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  let counter = 0;
  let components = 0;
  const visit = (v: string) => {
    index.set(v, counter);
    low.set(v, counter++);
    stack.push(v);
    onStack.add(v);
    for (const w of next.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, index.get(w)!));
      }
    }
    if (low.get(v) === index.get(v)) {
      for (;;) {
        const w = stack.pop()!;
        onStack.delete(w);
        component.set(w, components);
        if (w === v) break;
      }
      components++;
    }
  };
  for (const v of next.keys()) if (!index.has(v)) visit(v);
  const looping = new Set<number>();
  for (const { index: i, flow } of found) {
    const loops = flow.source === flow.target;
    if (loops || component.get(flow.source) === component.get(flow.target)) looping.add(i);
  }
  return looping;
}

/* ---------- pasting ---------- */

/**
 * Rows copied from a spreadsheet or a CSV: a source, a target and a value on
 * each, split by tabs, else semicolons, else commas (quotes honoured). A row
 * whose value is not a number — a heading row — is left out.
 */
export function parseRows(
  text: string,
): Array<{ source: string; target: string; value: string }> {
  const rows: Array<{ source: string; target: string; value: string }> = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) continue;
    const cells = line.includes("\t")
      ? line.split("\t").map((c) => c.trim())
      : line.includes(";")
        ? line.split(";").map((c) => c.trim().replace(/^"(.*)"$/, "$1"))
        : fields(line.trim());
    if (!cells || cells.length < 3) continue;
    const [source, target, value] = cells;
    if (source && target && valueOf(value) !== null) {
      rows.push({ source, target, value: plainValue(value) });
    }
  }
  return rows;
}

/** Every flow replaced by `rows`, where the first flow was (else at the end). */
export function replaceFlows(
  lines: SankeyLine[],
  rows: Array<{ source: string; target: string; value: string }>,
): SankeyLine[] {
  const found = flows(lines);
  const indent = found[0]?.flow.indent ?? "";
  const fresh: SankeyLine[] = rows.map((r) => {
    const f = { ...r, indent };
    return { kind: "flow", ...f, raw: flowLine(f) };
  });
  const at = found[0]?.index ?? lines.length;
  const kept = lines.filter((l) => l.kind !== "flow");
  const before = lines.slice(0, at).filter((l) => l.kind !== "flow").length;
  return [...kept.slice(0, before), ...fresh, ...kept.slice(before)];
}
