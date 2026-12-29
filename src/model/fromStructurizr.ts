/**
 * Structurizr into Mermaid's C4 diagrams.
 *
 * `structurizr.ts` reads the workspace and works out what each view holds;
 * this writes one of them. The two were made for the same drawings, so little
 * is lost: people, systems, containers and components are the same four, a
 * deployment node is a deployment node, and what a view shows the parts of is
 * the boundary around them. The views are the pages to choose between.
 *
 * A dynamic view, which is a list of steps, can be read as a sequence diagram
 * too: that is what it says, and there it keeps its order on the page.
 */
import { isSafeHref } from "../render/nodeLink";
import { idFactory, spoken } from "./importShared";
import { serializeC4 } from "./kinds/c4";
import { serializeSequence } from "./kinds/sequence";
import { readStructurizr, type StElement, type StView, type StWorkspace } from "./structurizr";
import type { AnyNode, C4Extra, C4Shape, FlowEdge, GroupNode, SeqItem } from "./types";

export type StFamily = "c4" | "sequence";

export interface StImport {
  code: string;
  nodes: number;
  edges: number;
  /** Other files it is made of, which are not there to be read. */
  dropped: number;
  /** Its views, by their titles, if it has several. */
  pages: string[];
  page: number;
  families: StFamily[];
}

const FLAVOR: Record<StView["kind"], string> = {
  landscape: "C4Context",
  context: "C4Context",
  container: "C4Container",
  component: "C4Component",
  dynamic: "C4Dynamic",
  deployment: "C4Deployment",
  custom: "C4Context",
};

const line = (text: string): string => text.trim().replace(/\s*\n\s*/g, "<br/>");

const linked = (e: StElement): C4Extra | undefined =>
  e.url && isSafeHref(e.url) ? { link: e.url } : undefined;

function shapeOf(w: StWorkspace, e: StElement): C4Shape {
  const kind = (e.of ?? e).kind;
  const outside = e.tags.some((t) => /\b(external|existing)\b/i.test(t));
  // C4 has no element that is just something: one with a technology is a
  // container, which has room to say it, and any other a system.
  const base =
    kind === "infrastructure"
      ? "container"
      : kind === "custom"
        ? e.techn
          ? "container"
          : "system"
        : kind;
  const drawn = w.shapeOf(e);
  const store = drawn === "cylinder" ? "_db" : drawn === "pipe" ? "_queue" : "";
  return `${outside ? "external_" : ""}${base}${base === "person" ? "" : store}` as C4Shape;
}

/** Ids from what the file calls things, or from their names where it does not. */
function namer() {
  const next = idFactory(48);
  const ids = new Map<unknown, string>();
  return (of: unknown, name: string): string => {
    if (!ids.has(of)) ids.set(of, next(name, `e${ids.size + 1}`));
    return ids.get(of)!;
  };
}
const callOf = (e: StElement): string => e.identifier || e.name;

function toC4(w: StWorkspace, view: StView): Omit<StImport, "dropped" | "pages" | "page"> {
  const idOf = namer();
  const shown = new Set(view.elements);
  const groups: GroupNode[] = [];
  const known = new Set<string>();
  const box = (id: string, parent: string | undefined, data: Partial<GroupNode["data"]>) => {
    if (known.has(id)) return id;
    known.add(id);
    groups.push({
      ...{ id, type: "group", position: { x: 0, y: 0 } },
      ...(parent ? { parentId: parent } : {}),
      data: { label: "", subgraphId: id, ...data },
    } as GroupNode);
    return id;
  };

  /** The box something stands in, made when the first thing in it is met. */
  const around = (e: StElement): string | undefined => {
    let inside = e.parent ? boundary(e.parent) : undefined;
    e.groups.forEach((name, i) => {
      const key = `${inside ?? ""}\u0000${e.groups.slice(0, i + 1).join("\u0000")}`;
      inside = box(idOf(key, name), inside, { label: line(name), boundaryType: "Group" });
    });
    return inside;
  };
  const boundary = (e: StElement): string => {
    const id = idOf(e, callOf(e));
    if (known.has(id)) return id;
    if (e.kind === "node") {
      const count = e.count && e.count !== "1" ? ` (x${e.count})` : "";
      const inside = around(e);
      return box(id, inside, {
        label: line(e.name) + count,
        c4: { nodeType: "node", techn: line(e.techn), descr: line(e.descr), ...linked(e) },
      });
    }
    // What holds the parts on show; the groups that one is in are not.
    const inside = e.parent ? boundary(e.parent) : undefined;
    const boundaryType = e.kind === "container" ? "CONTAINER" : "SYSTEM";
    return box(id, inside, { label: line(e.name), boundaryType });
  };

  const leaves: AnyNode[] = [];
  for (const e of view.elements) {
    if (e.kind === "node") {
      boundary(e);
      continue;
    }
    const parentId = around(e);
    const extra = linked(e);
    const c4Shape = shapeOf(w, e);
    leaves.push({
      ...{ id: idOf(e, callOf(e)), type: "c4", position: { x: 0, y: 0 } },
      ...(parentId ? { parentId } : {}),
      data: {
        ...{ label: line(e.name), c4Shape, descr: line(e.descr), direction: "TB" },
        ...(e.techn && /container|component/.test(c4Shape) ? { techn: line(e.techn) } : {}),
        ...(extra ? { extra } : {}),
      },
    } as AnyNode);
  }

  const drawn = view.kind === "dynamic" ? view.steps : view.relations;
  const edges: FlowEdge[] = drawn
    .filter((r) => shown.has(r.from) && shown.has(r.to))
    .map((r, i) => ({
      ...{ id: `r${i}`, source: idOf(r.from, ""), target: idOf(r.to, "") },
      data: {
        label: line(r.descr),
        c4: { relType: "rel", techn: line(r.techn) },
      },
    }));
  return {
    code: serializeC4([...groups, ...leaves], edges, FLAVOR[view.kind], line(view.title)),
    nodes: groups.length + leaves.length,
    edges: edges.length,
    families: familiesOf(view),
  };
}

function toSequence(view: StView): Omit<StImport, "dropped" | "pages" | "page"> {
  const idOf = namer();
  // The lanes, in the order they are first spoken of.
  const lanes = [...new Set(view.steps.flatMap((s) => [s.from, s.to]))];
  const nodes = lanes.map((e, i) => ({
    ...{ id: idOf(e, callOf(e)), type: "participant", position: { x: i * 160, y: 0 } },
    data: {
      label: spoken(line(e.name)),
      ptype: e.kind === "person" ? "actor" : "participant",
      direction: "TB",
    },
  })) as AnyNode[];
  const items: SeqItem[] = [{ kind: "autonumber" }];
  const edges: FlowEdge[] = view.steps.map((s, i) => {
    items.push({ kind: "message", edgeId: `m${i}` });
    return {
      ...{ id: `m${i}`, source: idOf(s.from, ""), target: idOf(s.to, "") },
      data: { label: spoken(line(s.descr)), seq: { op: s.reply ? "-->>" : "->>" } },
    };
  });
  return {
    code: serializeSequence(nodes, edges, items),
    ...{ nodes: nodes.length, edges: edges.length, families: familiesOf(view) },
  };
}

const familiesOf = (view: StView): StFamily[] =>
  view.kind === "dynamic" ? ["c4", "sequence"] : ["c4"];

/** Titles to choose by, told apart by their keys where two are the same. */
function namesOf(views: StView[]): string[] {
  const titles = views.map((v) => v.title.replace(/\s+/g, " ").trim());
  return titles.map((t, i) =>
    titles.filter((o) => o === t).length > 1
      ? `${t} (${views[i].key || titles.slice(0, i + 1).filter((o) => o === t).length})`
      : t,
  );
}

/** Read a Structurizr workspace. Throws when there is nothing in it to draw. */
export function structurizrToMermaid(source: string, as?: StFamily, page?: number): StImport {
  const w = readStructurizr(source);
  const views = w.views.filter((v) => v.elements.length > 0);
  if (views.length === 0)
    throw new Error(
      w.missing
        ? "this workspace is made of other files, which it names and does not hold"
        : "no views with anything in them in this workspace",
    );
  const at = Math.min(Math.max(page ?? 0, 0), views.length - 1);
  const view = views[at];
  const drawn = as === "sequence" && view.kind === "dynamic" ? toSequence(view) : toC4(w, view);
  return {
    ...drawn,
    dropped: w.missing,
    pages: views.length > 1 ? namesOf(views) : [],
    page: at,
  };
}
