/**
 * The families drawn on the canvas from what Mermaid works out — a gantt
 * chart's dates, a pie's shares, a quadrant chart's points — and edited by
 * changing the lines of their file.
 *
 * Each is a module of its own (`kinds/<family>.ts`), loaded the first time
 * one is opened, that answers the same few questions: what the canvas shows
 * for a file, what a canvas with things deleted or renamed writes back, and
 * what an edit — an item added, moved, dropped, connected — does to the
 * file. The store, the canvas and the renderer ask through here, so a family
 * is added by adding its module rather than a branch in every one of them.
 *
 * Like the mindmap and the rest laid out from their structure, nothing of
 * where things go is stored: every node is placed by its module, on every
 * read, and node ids are the lines things are written on.
 */
import type { MessageKey } from "../i18n/en";
import type { AnyNode, DiagramKind, FlowEdge } from "./types";

/** An edit of the file, and the node it leaves picked (by its id once read back). */
export interface FamilyEdit {
  code: string;
  select: string | null;
}

export interface FamilyModule {
  /** The nodes and edges for a file Mermaid read into `db`, each placed and sized. */
  parse(
    code: string,
    db: unknown,
  ): { nodes: AnyNode[]; edges: FlowEdge[]; warning?: string; title?: string };
  /** The file, with the canvas's deletions and renames written into its lines. */
  serialize(nodes: AnyNode[], edges: FlowEdge[]): string;
  /** The id each node will have once written and read back. */
  canonicalIds(nodes: AnyNode[], edges: FlowEdge[]): Map<string, string>;
  /** Something new, from the palette (`what`) or Enter (`"next"`), after the node picked. */
  add?(code: string, picked: AnyNode | null, what: string): FamilyEdit | null;
  /** Tab: something new inside the node picked. */
  inside?(code: string, picked: AnyNode): FamilyEdit | null;
  /** The node picked moved one place earlier (-1) or later (+1). */
  move?(code: string, picked: AnyNode, delta: -1 | 1): FamilyEdit | null;
  /** A node dragged and let go at `at`: what that means for the file, or why not. */
  dropped?(
    code: string,
    node: AnyNode,
    at: { x: number; y: number },
    nodes: AnyNode[],
  ): FamilyEdit | { refused: MessageKey } | null;
  /** A connection drawn from one node to another. */
  connect?(
    code: string,
    source: AnyNode,
    target: AnyNode,
  ): FamilyEdit | { refused: MessageKey } | null;
}

const LOADERS: Partial<Record<DiagramKind, () => Promise<FamilyModule>>> = {
  journey: () => import("./kinds/journey"),
  radar: () => import("./kinds/radar"),
  xychart: () => import("./kinds/xychart"),
  pie: () => import("./kinds/pie"),
  railroad: () => import("./kinds/railroad"),
  cynefin: () => import("./kinds/cynefin"),
  venn: () => import("./kinds/venn"),
  treeview: () => import("./kinds/treeview"),
  treemap: () => import("./kinds/treemap"),
  packet: () => import("./kinds/packet"),
  quadrant: () => import("./kinds/quadrant"),
  wardley: () => import("./kinds/wardley"),
  gantt: () => import("./kinds/gantt"),
};

/** Mermaid's name for each family (`diagram.type`), and the kind it is here. */
export const FAMILY_OF_TYPE: Record<string, DiagramKind> = {
  journey: "journey",
  radar: "radar",
  xychart: "xychart",
  pie: "pie",
  railroad: "railroad",
  railroadEbnf: "railroad",
  railroadAbnf: "railroad",
  railroadPeg: "railroad",
  cynefin: "cynefin",
  venn: "venn",
  treeView: "treeview",
  treemap: "treemap",
  packet: "packet",
  quadrantChart: "quadrant",
  wardley: "wardley",
  gantt: "gantt",
};

const loaded: Partial<Record<DiagramKind, FamilyModule>> = {};

/** Whether `kind` is one of these families. */
export function isFamily(kind: DiagramKind): boolean {
  return Object.hasOwn(LOADERS, kind);
}

/** The family's module, loading it if this is the first of its kind. */
export async function loadFamily(kind: DiagramKind): Promise<FamilyModule> {
  const load = LOADERS[kind];
  if (!load) throw new Error(`No family module for ${kind}`);
  loaded[kind] ??= await load();
  return loaded[kind];
}

/** The family's module if one of its kind has been opened, else null. */
export function familyModule(kind: DiagramKind): FamilyModule | null {
  return loaded[kind] ?? null;
}

/** Where each node goes, as its module placed it, for `placeNodes`. */
export function placedBy(
  nodes: AnyNode[],
): Record<string, { x: number; y: number; w: number; h: number }> {
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const n of nodes) {
    out[n.id] = { ...n.position, w: Number(n.width ?? 0), h: Number(n.height ?? 0) };
  }
  return out;
}
