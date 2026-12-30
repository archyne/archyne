/**
 * Sankey diagrams: Mermaid's `sankey-beta`, as nodes and the flows between
 * them.
 *
 * Loaded on its own chunk the first time one is opened, like the mindmap and
 * the board, and laid out from its flows every time — the way d3-sankey lays
 * out Mermaid's drawing: a column per step from the sources, the last holding
 * the ends; each bar as tall as what passes through it; bars in a column
 * nudged toward what they connect to. So nothing is stored but the flows,
 * and the canvas ids are places (`s0` for the first name, `f2` for the third
 * flow).
 *
 * The file is CSV, read and written by `model/sankey.ts`. A flow carries the
 * line it was read from and the comments and blank lines before it, so a
 * file written back from the canvas is the same text but for the flows that
 * changed. A node is its name: renamed, every flow that names it follows.
 *
 * Mermaid takes a file whose flows come back round, and then fails to draw
 * it. Such flows are left out of the layout — so it still ends — and marked,
 * with the nodes on the loop, for the canvas to show.
 */
import {
  cycles,
  flowLine,
  readSankey,
  valueOf,
  type SankeyFlow,
  type SankeyLine,
} from "../sankey";
import type { AnyNode, FlowEdge, SankeyNodeNode } from "../types";
import { SK } from "../../render/sankey";
import { safeColour } from "../partColours";
import { setting, withSettingAt } from "../settings";

export const HEADER = "sankey-beta";

/** Where Mermaid has a node's own colour: by its name. */
const colourAt = (name: string) => ["sankey", "nodeColors", name];
const ownColour = (code: string, name: string) =>
  code.includes("nodeColors") ? safeColour(setting(code, colourAt(name))) : undefined;

interface Laid {
  nodes: SankeyNodeNode[];
  edges: FlowEdge[];
}

/** A flow's value as a number to draw by: nothing for what is not one, or is below zero. */
const amount = (value: string) => Math.max(0, valueOf(value) ?? 0);

/** Nodes and flows, read from the source and laid out. */
export function parseSankey(code: string): { nodes: AnyNode[]; edges: FlowEdge[] } {
  const lines = readSankey(code);
  const looped = cycles(lines);
  const names: string[] = [];
  const id = new Map<string, string>();
  const named = (name: string) => {
    if (!id.has(name)) {
      id.set(name, `s${names.length}`);
      names.push(name);
    }
    return id.get(name)!;
  };
  // The header and what comes before it — front matter, a comment — ride
  // on the first flow, as `pre`, so they are written back as they were.
  const header = headerAt(lines);
  const pre = lines.slice(0, header + 1).map((l) => l.raw);
  let lead: string[] = [];
  const edges: FlowEdge[] = [];
  lines.forEach((l, i) => {
    if (i <= header) return;
    if (l.kind === "other") {
      lead.push(l.raw);
      return;
    }
    const source = named(l.source);
    const target = named(l.target);
    edges.push({
      id: `f${edges.length}`,
      source,
      target,
      type: "skflow",
      data: {
        label: "",
        sk: { value: l.value, raw: l.raw, lead, ...(looped.has(i) ? { looped: true } : {}) },
      },
    });
    lead = [];
  });
  // Lines after the last flow ride on it, as `tail` in its lead's place after.
  if (lead.length && edges.length) {
    edges[edges.length - 1].data!.sk!.tail = lead;
  }
  if (edges.length) edges[0].data!.sk!.pre = pre;
  const nodes: SankeyNodeNode[] = names.map((label, k) => ({
    id: `s${k}`,
    type: "sknode",
    position: { x: 0, y: 0 },
    draggable: false,
    data: {
      label,
      inflow: 0,
      outflow: 0,
      h: SK.minH,
      colour: k,
      own: ownColour(code, label),
    },
  }));
  const laid = layout({ nodes, edges });
  return { nodes: laid.nodes, edges: laid.edges };
}

/**
 * The file for these nodes and flows. A flow read from the file and not
 * changed is written as it was read, with the lines that were before it; a
 * new one is written plainly after the rest.
 */
export function serializeSankey(nodes: AnyNode[], edges: FlowEdge[]): string {
  const name = new Map(nodes.map((n) => [n.id, String(n.data.label ?? "")]));
  // Wherever the first and last lines went, they are the file's first and last.
  const pre = edges.find((e) => e.data?.sk?.pre)?.data?.sk?.pre ?? [HEADER];
  const tail = edges.find((e) => e.data?.sk?.tail)?.data?.sk?.tail ?? [];
  const out = [...pre];
  const indent =
    edges
      .map((e) => e.data?.sk?.raw)
      .find(Boolean)
      ?.match(/^\s*/)?.[0] ?? "";
  for (const e of edges) {
    const sk = e.data?.sk;
    const source = name.get(e.source);
    const target = name.get(e.target);
    if (!sk || source === undefined || target === undefined) continue;
    out.push(...(sk.lead ?? []));
    const fields = { source, target, value: sk.value, indent };
    out.push(sk.raw && same(sk.raw, fields) ? sk.raw : flowLine(fields));
  }
  out.push(...tail);
  return out.join("\n") + "\n";
}

/** The file with each node's own colour under the name it has now; `before` is the file it was read from. */
export function withColours(code: string, nodes: AnyNode[], before: string): string {
  const own = new Map(
    nodes.map((n) => [String(n.data.label ?? ""), (n as SankeyNodeNode).data.own]),
  );
  // One renamed or gone leaves none behind for another to come to.
  if (before.includes("nodeColors")) {
    for (const l of readSankey(before)) {
      if (l.kind !== "flow") continue;
      for (const name of [l.source, l.target]) if (!own.has(name)) own.set(name, undefined);
    }
  }
  for (const [name, colour] of own) {
    if (name && colour !== ownColour(code, name)) {
      code = withSettingAt(code, colourAt(name), colour ?? null);
    }
  }
  return code;
}

/** The header's line: the first after any front matter that names the family. */
function headerAt(lines: SankeyLine[]): number {
  let from = 0;
  if (lines[0]?.raw.trim() === "---") {
    from = lines.findIndex((l, i) => i > 0 && l.raw.trim() === "---") + 1;
  }
  for (let i = from; i < lines.length; i++) {
    if (/^\s*sankey(-beta)?\b/.test(lines[i].raw)) return i;
  }
  return -1;
}

/** Whether a line, read back, says these three things. */
function same(raw: string, f: Pick<SankeyFlow, "source" | "target" | "value">): boolean {
  const l = readSankey(`${HEADER}\n${raw}`)[1] as SankeyLine | undefined;
  return (
    l?.kind === "flow" && l.source === f.source && l.target === f.target && l.value === f.value
  );
}

/** The id each node and flow will have once written and read back. */
export function canonicalIds(nodes: AnyNode[], edges: FlowEdge[]): Map<string, string> {
  const back = parseSankey(serializeSankey(nodes, edges));
  const byName = new Map(back.nodes.map((n) => [String(n.data.label), n.id]));
  const ids = new Map<string, string>();
  for (const n of nodes) {
    const to = byName.get(String(n.data.label ?? ""));
    if (to) ids.set(n.id, to);
  }
  const names = new Set(nodes.map((n) => n.id));
  let k = 0;
  for (const e of edges) {
    if (!e.data?.sk || !names.has(e.source) || !names.has(e.target)) continue;
    ids.set(e.id, `f${k++}`);
  }
  return ids;
}

/** Where each bar goes, and how big it is, for `placeNodes`. */
export function layoutSankey(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const n of nodes) {
    if (n.type !== "sknode") continue;
    out[n.id] = { x: n.position.x, y: n.position.y, w: SK.nodeW, h: n.data.h };
  }
  return out;
}

/**
 * The layout, after d3-sankey's: columns by the longest path from a source,
 * ends moved to the last ("justify"); a scale that fits the fullest column
 * in `SK.height`; then six passes moving each bar toward the middle of what
 * it connects to, weighted by value, and out of its neighbours' way. Bands
 * leave and arrive in the order of the bars at their other end, so they do
 * not cross on the way in or out.
 */
function layout({ nodes, edges }: Laid): Laid {
  const at = new Map(nodes.map((n, i) => [n.id, i]));
  const live = edges.filter((e) => !e.data!.sk!.looped);
  const v = (e: FlowEdge) => amount(e.data!.sk!.value);
  const inflow = nodes.map(() => 0);
  const outflow = nodes.map(() => 0);
  for (const e of edges) {
    outflow[at.get(e.source)!] += v(e);
    inflow[at.get(e.target)!] += v(e);
  }
  const value = nodes.map((_, i) => Math.max(inflow[i], outflow[i]));

  // Columns. Looped flows are left out, so this ends.
  const depth = nodes.map(() => 0);
  for (let pass = 0; pass < nodes.length; pass++) {
    let moved = false;
    for (const e of live) {
      const s = at.get(e.source)!;
      const t = at.get(e.target)!;
      if (depth[t] < depth[s] + 1) {
        depth[t] = depth[s] + 1;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const leaves = new Set(live.map((e) => at.get(e.source)!));
  const last = Math.max(0, ...depth);
  const column = depth.map((d, i) => (leaves.has(i) ? d : last));
  const columns: number[][] = Array.from({ length: last + 1 }, () => []);
  nodes.forEach((_, i) => columns[column[i]].push(i));

  // The scale, from the fullest column.
  const ky = Math.min(
    ...columns
      .filter((c) => c.length)
      .map((c) => {
        const total = c.reduce((s, i) => s + value[i], 0);
        return total > 0 ? (SK.height - (c.length - 1) * SK.pad) / total : Infinity;
      }),
  );
  const k = Number.isFinite(ky) ? ky : 1;
  const h = value.map((x) => Math.max(SK.minH, x * k));
  const y = nodes.map(() => 0);
  for (const c of columns) {
    let top = 0;
    for (const i of c) {
      y[i] = top;
      top += h[i] + SK.pad;
    }
  }

  const mid = (i: number) => y[i] + h[i] / 2;
  const settle = (c: number[]) => {
    c.sort((a, b) => y[a] - y[b]);
    let top = 0;
    for (const i of c) {
      if (y[i] < top) y[i] = top;
      top = y[i] + h[i] + SK.pad;
    }
    // Pushed past the bottom: back up, from the last.
    const need = c.reduce((s, i) => s + h[i], 0) + (c.length - 1) * SK.pad;
    let bottom = Math.max(SK.height, need);
    for (let j = c.length - 1; j >= 0; j--) {
      const i = c[j];
      if (y[i] + h[i] > bottom) y[i] = bottom - h[i];
      bottom = y[i] - SK.pad;
    }
    top = 0;
    for (const i of c) {
      if (y[i] < top) y[i] = top;
      top = y[i] + h[i] + SK.pad;
    }
  };
  const toward = (i: number, ends: Array<[number, number]>, alpha: number) => {
    const total = ends.reduce((s, [, w]) => s + w, 0);
    if (total <= 0) return;
    const goal = ends.reduce((s, [j, w]) => s + mid(j) * w, 0) / total;
    y[i] += (goal - mid(i)) * alpha;
  };
  const from = nodes.map((): Array<[number, number]> => []);
  const to = nodes.map((): Array<[number, number]> => []);
  for (const e of live) {
    const s = at.get(e.source)!;
    const t = at.get(e.target)!;
    to[s].push([t, v(e)]);
    from[t].push([s, v(e)]);
  }
  for (let pass = 0; pass < 6; pass++) {
    const alpha = Math.pow(0.99, pass);
    for (let c = 1; c < columns.length; c++) {
      for (const i of columns[c]) toward(i, from[i], alpha);
      settle(columns[c]);
    }
    for (let c = columns.length - 2; c >= 0; c--) {
      for (const i of columns[c]) toward(i, to[i], alpha);
      settle(columns[c]);
    }
  }

  // Each band's place down its two bars.
  const x = column.map((c) => c * (SK.nodeW + SK.columnGap));
  const out = new Map<string, { w: number; sy: number; ty: number }>();
  const sy = nodes.map(() => 0);
  const ty = nodes.map(() => 0);
  const order = [...edges].sort((a, b) => {
    const [as, at2, bs, bt] = [a.source, a.target, b.source, b.target].map((n) => at.get(n)!);
    return as - bs || mid(at2) - mid(bt);
  });
  for (const e of order) {
    const s = at.get(e.source)!;
    const w = v(e) * k;
    out.set(e.id, { w, sy: sy[s], ty: 0 });
    sy[s] += w;
  }
  const arriving = [...edges].sort((a, b) => {
    const [as, at2, bs, bt] = [a.source, a.target, b.source, b.target].map((n) => at.get(n)!);
    return at2 - bt || mid(as) - mid(bs);
  });
  for (const e of arriving) {
    const t = at.get(e.target)!;
    const band = out.get(e.id)!;
    band.ty = ty[t];
    ty[t] += band.w;
  }

  const looped = new Set<string>();
  for (const e of edges) {
    if (e.data!.sk!.looped) {
      looped.add(e.source);
      looped.add(e.target);
    }
  }
  return {
    nodes: nodes.map((n, i) => ({
      ...n,
      position: { x: x[i], y: Math.round(y[i] * 100) / 100 },
      data: {
        ...n.data,
        inflow: inflow[i],
        outflow: outflow[i],
        h: Math.round(h[i] * 100) / 100,
        labelBefore: last > 0 && column[i] > last / 2,
        ...(looped.has(n.id) ? { looped: true } : {}),
      },
    })),
    edges: edges.map((e) => {
      const band = out.get(e.id)!;
      return { ...e, data: { ...e.data!, sk: { ...e.data!.sk!, ...band } } };
    }),
  };
}

/** A name not yet taken, from `base`. */
export function freshName(nodes: AnyNode[], base: string): string {
  const taken = new Set(nodes.map((n) => String(n.data.label ?? "")));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

/**
 * Whether a flow from `source` to `target` would come back round: to
 * itself, or to something it is fed by.
 */
export function wouldLoop(edges: FlowEdge[], source: string, target: string): boolean {
  if (source === target) return true;
  const next = new Map<string, string[]>();
  for (const e of edges) next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
  const seen = new Set<string>();
  const stack = [target];
  while (stack.length) {
    const n = stack.pop()!;
    if (n === source) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    stack.push(...(next.get(n) ?? []));
  }
  return false;
}
