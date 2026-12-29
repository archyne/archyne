/**
 * D2 into Mermaid.
 *
 * `d2.ts` reads the language; this says what it comes to over here. D2 has one
 * kind of diagram that holds everything, and Mermaid has a family for each, so
 * the file is asked what it is mostly made of: messages between actors are a
 * sequence diagram, nothing but tables an entity one, nothing but classes a
 * class one, and anything else, or a mixture, a flowchart.
 *
 * No places come across. D2 works out its own from the text each time, and so
 * does Archyne with a file that has none.
 */
import { d2Label, readD2, type D2Board, type D2Link, type D2Shape } from "./d2";
import { importedLink, writeClicks } from "./clicks";
import { idFactory, readableOn, spoken } from "./importShared";
import { serializeClass } from "./kinds/cls";
import { serializeEr } from "./kinds/er";
import { serializeFlowchart } from "./kinds/flowchart";
import { serializeSequence } from "./kinds/sequence";
import type {
  AnyNode,
  ArrowType,
  ClassMarker,
  Direction,
  EdgeStroke,
  ErCard,
  FlowEdge,
  GroupNode,
  SeqBox,
  SeqItem,
  SeqOp,
  Shape,
} from "./types";

export type D2Family = "flowchart" | "sequence" | "er" | "class";

export interface D2Import {
  code: string;
  nodes: number;
  edges: number;
  /** Imported files that were not there, and connections of connections. */
  dropped: number;
  /** Its boards — the file itself, layers, scenarios, steps — if it has several. */
  pages: string[];
  page: number;
  /** What it can be read as, the likeliest first. */
  families: D2Family[];
}

type Drawn = Pick<D2Import, "code" | "nodes" | "edges">;

const shapeOf = (b: D2Board, s: D2Shape): string =>
  (b.get(s, "shape") ?? "").toLowerCase().replace(/_/g, "-");
const isSequence = (b: D2Board, s: D2Shape): boolean =>
  shapeOf(b, s) === "sequence-diagram" || b.get(s, "layout") === "sequence";
const isTable = (b: D2Board, s: D2Shape) => shapeOf(b, s) === "sql-table";
const isClass = (b: D2Board, s: D2Shape) => shapeOf(b, s) === "class";
/** Its children are its rows, not shapes inside it. */
const hasRows = (b: D2Board, s: D2Shape) => isTable(b, s) || isClass(b, s);
const childrenOf = (s: D2Shape): D2Shape[] => [...s.children.values()];
const inOrder = <T extends { order: number }>(list: T[]): T[] =>
  list.sort((p, q) => p.order - q.order);

/* ---------- words ---------- */

/** What Mermaid would take for markup, or for the end of the statement. */
const plain = (text: string): string =>
  text
    .replace(/<(?=[a-z/!])/gi, "#lt;")
    .replace(/\r?\n/g, "<br/>")
    .trim();

/** The Markdown a label can keep: bold, italic and its lines. */
function fromMarkdown(text: string): { label: string; markdown?: true } {
  const lines = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&nbsp;/g, " ")
    .split("\n")
    .filter((line) => line.trim() && !/^\s*(```|---+\s*$)/.test(line))
    .map((line) =>
      line
        .trim()
        .replace(/\\$/, "")
        .replace(/^#+\s*(.*?)\s*#*$/, (_, title: string) => `**${title.replace(/\*\*/g, "")}**`)
        .replace(/^[-*+]\s+/, "• ")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/`([^`]*)`/g, "$1"),
    );
  if (!lines.some((l) => /\*\S|(^|\W)_\S/.test(l))) return { label: plain(lines.join("\n")) };
  return { label: lines.join("\n"), markdown: true };
}

function wordsOf(b: D2Board, of: D2Shape | D2Link): { label: string; markdown?: true } {
  const text = d2Label(b, of);
  const lang = b.get(of, "label.lang");
  if (lang === "md" || lang === "markdown") return fromMarkdown(text);
  if (lang === "latex" || lang === "tex") return { label: `$$${text.replace(/\s+/g, " ")}$$` };
  return { label: plain(text) };
}
/** The same where there is room for one line of words and no markup. */
const lineOf = (b: D2Board, of: D2Shape | D2Link): string =>
  wordsOf(b, of)
    .label.replace(/<br\/>|\n/g, " ")
    .replace(/\*\*/g, "")
    .replace(/"/g, "'")
    .trim();

/* ---------- colours ---------- */

/** A colour a `style` line can hold: no gradients, and no theme's own names. */
const colour = (value: string | undefined): string | undefined =>
  value && /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(value) && !/^[abn]\d$/i.test(value)
    ? value
    : undefined;
const amount = (value: string | undefined): number => Number(value ?? NaN) || 0;

function stylesOf(b: D2Board, s: D2Shape): string[] {
  const fill = colour(b.get(s, "style.fill"));
  const stroke = colour(b.get(s, "style.stroke"));
  const words = colour(b.get(s, "style.font-color")) ?? (fill && readableOn(fill));
  const width = b.get(s, "style.stroke-width");
  const dash = amount(b.get(s, "style.stroke-dash"));
  const faded = b.get(s, "style.opacity");
  return [
    ...(fill ? [`fill:${fill}`] : []),
    ...(stroke ? [`stroke:${stroke}`] : []),
    ...(width !== undefined ? [`stroke-width:${amount(width)}px`] : []),
    ...(dash ? [`stroke-dasharray:${dash}`] : []),
    ...(words ? [`color:${words}`] : []),
    ...(faded !== undefined && amount(faded) < 1 ? [`opacity:${amount(faded)}`] : []),
  ];
}

/* ---------- flowchart ---------- */

const SHAPES: Record<string, Shape> = {
  ...{ rectangle: "square", square: "square", page: "doc", document: "doc" },
  ...{ parallelogram: "lean_right", cylinder: "cylinder", queue: "h-cyl" },
  ...{ package: "folder", step: "odd", callout: "notch-rect", "stored-data": "bow-rect" },
  ...{ person: "person", "c4-person": "person", diamond: "diamond", oval: "stadium" },
  ...{ circle: "circle", hexagon: "hexagon", cloud: "cloud", text: "text", code: "text" },
};
const DIRECTION: Record<string, Direction> = { up: "BT", down: "TB", left: "RL", right: "LR" };

const ARROWS: Record<string, ArrowType> = {
  none: "arrow_open",
  circle: "arrow_circle",
  cross: "arrow_cross",
};

function linkOf(b: D2Board, l: D2Link, source: string, target: string, n: number): FlowEdge {
  // Mermaid's arrow points one way: a connection written backwards is turned.
  const turned = l.arrow.from && !l.arrow.to;
  const head = b.get(l, `${turned ? "source" : "target"}-arrowhead.shape`) ?? "";
  const arrow =
    l.arrow.from || l.arrow.to ? (ARROWS[head] ?? "arrow_point") : ("arrow_open" as const);
  const width = amount(b.get(l, "style.stroke-width"));
  const stroke: EdgeStroke =
    amount(b.get(l, "style.stroke-dash")) > 0 ? "dotted" : width >= 4 ? "thick" : "normal";
  const ink = colour(b.get(l, "style.stroke"));
  // What is written at an end has no place of its own on a flowchart's link.
  const ends = (["source", "target"] as const).map((e) => b.get(l, `${e}-arrowhead`) ?? "");
  const said = wordsOf(b, l);
  const label = [...(turned ? [...ends].reverse() : ends)];
  label.splice(1, 0, said.label);
  return {
    id: `e${n}_${source}_${target}`,
    source: turned ? target : source,
    target: turned ? source : target,
    data: {
      label: label.filter(Boolean).join(" · "),
      ...(said.markdown ? { markdown: true } : {}),
      ...{ stroke, arrow },
      ...(l.arrow.from && l.arrow.to && arrow !== "arrow_open" ? { both: true } : {}),
      ...(ink ? { link: { styles: [`stroke:${ink}`] } } : {}),
    },
  };
}

/** A table or a class as a box that says its rows, among other shapes. */
const rowsAsWords = (b: D2Board, s: D2Shape): string =>
  [
    lineOf(b, s),
    ...childrenOf(s).map((c) =>
      [plain(c.name), b.get(c, "label") && plain(b.get(c, "label")!)]
        .filter(Boolean)
        .join(": "),
    ),
  ].join("<br/>");

function toFlowchart(b: D2Board): Drawn {
  const nextId = idFactory();
  const idOf = new Map<D2Shape, string>();
  const nodes: AnyNode[] = [];
  let title = "";

  const add = (s: D2Shape, parentId?: string) => {
    const kind = shapeOf(b, s);
    // A port is where on the edge of its shape a line arrives.
    if (kind === "port") return;
    const { label, markdown } = wordsOf(b, s);
    const joined = b.links.some((l) => l.from === s || l.to === s);
    if (!s.parent!.parent && b.get(s, "near") === "top-center" && !joined && !title) {
      title = lineOf(b, s);
      return;
    }
    const id = nextId(s.name, `n${nodes.length + 1}`);
    idOf.set(s, id);
    const parent = parentId ? { parentId } : {};
    const styles = stylesOf(b, s);
    const look = styles.length ? { styles } : {};
    const inside = hasRows(b, s) ? [] : (actorsOf(b, s) ?? childrenOf(s));
    if (inside.some((c) => shapeOf(b, c) !== "port")) {
      nodes.push({
        ...{ id, type: "group", position: { x: 0, y: 0 } },
        data: { label, ...(markdown ? { markdown } : {}), subgraphId: id, ...look },
        style: { width: 320, height: 220 },
        ...parent,
      } as GroupNode);
      for (const c of inside) add(c, id);
      return;
    }
    const icon = b.get(s, "icon");
    const picture =
      icon && /^(https?:|data:image\/)/i.test(icon) && (kind === "image" || !kind)
        ? icon
        : null;
    const round = amount(b.get(s, "style.border-radius")) >= 5;
    const shape: Shape =
      kind === "circle" && b.get(s, "style.double-border") === "true"
        ? "doublecircle"
        : SHAPES[kind || "rectangle"] === "square"
          ? b.get(s, "style.multiple") === "true"
            ? "st-rect"
            : round
              ? "round"
              : "square"
          : (SHAPES[kind] ?? "square");
    nodes.push({
      ...{ id, type: "shape", position: { x: 0, y: 0 } },
      data: {
        label: hasRows(b, s) ? rowsAsWords(b, s) : label,
        ...(markdown && !hasRows(b, s) ? { markdown } : {}),
        ...{ shape, direction: "TB" },
        ...(picture ? { img: picture } : {}),
        ...importedLink(b.get(s, "link"), b.get(s, "tooltip")),
        ...look,
      },
      ...parent,
    });
  };
  for (const s of childrenOf(b.root)) add(s);

  // An end on a row, a port or an actor's bar is an end on what has it.
  const end = (s: D2Shape): string | undefined => {
    for (let at: D2Shape | null = s; at?.parent; at = at.parent) {
      const seq = sequenceAround(b, at);
      const id = idOf.get(at) ?? (seq && idOf.get(actorOf(b, seq, at) ?? at));
      if (id) return id;
    }
    return undefined;
  };
  const edges: FlowEdge[] = [];
  for (const l of inOrder([...b.links])) {
    const [source, target] = [end(l.from), end(l.to)];
    if (source && target) edges.push(linkOf(b, l, source, target, edges.length));
  }
  const direction = DIRECTION[b.get(b.root, "direction") ?? "down"] ?? "TB";
  const code = writeClicks(serializeFlowchart(direction, nodes, edges), "flowchart", nodes);
  return {
    code: title ? `---\ntitle: ${JSON.stringify(title)}\n---\n${code}` : code,
    nodes: nodes.length,
    edges: edges.length,
  };
}

/* ---------- sequence ---------- */

const sequenceAround = (b: D2Board, s: D2Shape): D2Shape | null => {
  for (let at = s.parent; at; at = at.parent) if (isSequence(b, at)) return at;
  return null;
};
/** A block of messages: named so, or messages were written in it. */
const isFrame = (b: D2Board, s: D2Shape): boolean =>
  shapeOf(b, s) === "edge-group" ||
  (!shapeOf(b, s) &&
    !b.links.some((l) => l.from === s || l.to === s) &&
    b.links.some((l) => within(l.scope, s)));
const within = (s: D2Shape, box: D2Shape): boolean => {
  for (let at: D2Shape | null = s; at; at = at.parent) if (at === box) return true;
  return false;
};
/** Frames and groups of actors aside, whose lane this belongs to. */
function actorOf(b: D2Board, seq: D2Shape, s: D2Shape): D2Shape | null {
  const chain: D2Shape[] = [];
  for (let at: D2Shape | null = s; at && at !== seq; at = at.parent) chain.unshift(at);
  let from = seq;
  for (const c of chain) {
    if (isFrame(b, c)) continue;
    // Written inside a frame, `alice` is the one outside it.
    const same = from.children.get(c.name.toLowerCase());
    const at = same && !isFrame(b, same) ? same : c;
    if (shapeOf(b, at) !== "actor-group") return at;
    from = at;
  }
  return null;
}
/** The lanes of a sequence, left to right; null for a shape that is not one. */
function actorsOf(b: D2Board, seq: D2Shape): D2Shape[] | null {
  if (!isSequence(b, seq)) return null;
  const found = new Set<D2Shape>();
  const visit = (s: D2Shape) => {
    for (const c of childrenOf(s)) {
      if (isFrame(b, c) || shapeOf(b, c) === "actor-group") visit(c);
      else {
        const actor = actorOf(b, seq, c);
        if (actor && !/^(page|sequence-diagram-checkpoint)$/.test(shapeOf(b, actor)))
          found.add(actor);
      }
    }
  };
  visit(seq);
  return [...found];
}

function toSequence(b: D2Board, seq: D2Shape): Drawn {
  const nextId = idFactory();
  const idOf = new Map<D2Shape, string>();
  const boxes = new Map<D2Shape, SeqBox>();
  const nodes: AnyNode[] = (actorsOf(b, seq) ?? childrenOf(seq)).map((s, i) => {
    const id = nextId(s.name, `p${i + 1}`);
    idOf.set(s, id);
    const group = shapeOf(b, s.parent!) === "actor-group" ? s.parent! : null;
    if (group && !boxes.has(group))
      boxes.set(group, { index: boxes.size, name: lineOf(b, group), fill: "transparent" });
    const person = /person$/.test(shapeOf(b, s));
    return {
      ...{ id, type: "participant", position: { x: i * 160, y: 0 } },
      data: {
        label: lineOf(b, s) || s.name,
        ptype: person ? "actor" : "participant",
        ...(group ? { box: boxes.get(group) } : {}),
        direction: "TB",
      },
    };
  });

  const edges: FlowEdge[] = [];
  const items: SeqItem[] = [];
  const lane = (s: D2Shape) => idOf.get(actorOf(b, seq, s) ?? s);
  /** `layout: sequence` numbers its messages and takes `--` for a pause. */
  const current = b.get(seq, "layout") === "sequence";
  const numbered = b.get(seq, "layout.numbered");
  if (current && numbered !== "false") items.push({ kind: "autonumber" });

  const message = (l: D2Link) => {
    const [a, c] = [lane(l.from), lane(l.to)];
    if (!a || !c) return;
    const text = spoken(wordsOf(b, l).label);
    const pause = !l.arrow.from && !l.arrow.to;
    if (pause && current && text) {
      items.push({ kind: "note", placement: "over", a, ...(c === a ? {} : { b: c }), text });
      return;
    }
    const dashed = amount(b.get(l, "style.stroke-dash")) > 0;
    const turned = l.arrow.from && !l.arrow.to;
    const lost = b.get(l, `${turned ? "source" : "target"}-arrowhead.shape`) === "cross";
    const op: SeqOp = `${dashed ? "--" : "-"}${pause ? ">" : lost ? "x" : ">>"}`;
    const both = l.arrow.from && l.arrow.to;
    const edge: FlowEdge = {
      ...{ id: `m${edges.length}`, source: turned ? c : a, target: turned ? a : c },
      data: {
        label: text,
        seq: { op, ...(both ? { raw: `<<${dashed ? "--" : "-"}>>` } : {}) },
      },
    };
    edges.push(edge);
    items.push({ kind: "message", edgeId: edge.id });
  };

  /** What hangs from an actor and no message touches is a note on its lane. */
  const notes: Array<{ s: D2Shape; frame: D2Shape; order: number }> = [];
  const look = (s: D2Shape, frame: D2Shape) => {
    for (const c of childrenOf(s)) {
      if (isFrame(b, c)) look(c, c);
      else if (shapeOf(b, c) === "actor-group" || !idOf.has(c)) {
        const used = b.links.some((l) => within(l.from, c) || within(l.to, c));
        const actor = lane(c);
        if (actor && !used && c.children.size === 0 && actorOf(b, seq, c) !== c)
          notes.push({ s: c, frame, order: c.order });
        else look(c, frame);
      } else look(c, frame);
    }
  };
  look(seq, seq);

  const emit = (box: D2Shape) => {
    const steps = inOrder([
      ...b.links
        .filter((l) => l.scope === box || (box === seq && !frameOf(l.scope)))
        .map((l) => ({ order: l.order, run: () => message(l) })),
      ...notes
        .filter((n) => n.frame === box)
        .map((n) => ({ order: n.order, run: () => note(n.s) })),
      ...framesIn(box).map((f) => ({ order: f.order, run: () => frame(f) })),
    ]);
    for (const step of steps) step.run();
  };
  const frameOf = (s: D2Shape): D2Shape | null => {
    for (let at: D2Shape | null = s; at && at !== seq; at = at.parent)
      if (isFrame(b, at)) return at;
    return null;
  };
  const framesIn = (box: D2Shape) => childrenOf(box).filter((c) => isFrame(b, c));
  let last: { name: string; item: SeqItem & { kind: "note" } } | null = null;
  const note = (s: D2Shape) => {
    const a = lane(s)!;
    const own = b.get(s, "label");
    // The same note said again of the next lane, without words, spans both.
    if (last?.name === s.name && !own) {
      last.item.b = a;
      return;
    }
    const item = {
      ...{ kind: "note" as const, placement: "over" as const, a },
      text: spoken(wordsOf(b, s).label) || s.name,
    };
    items.push(item);
    last = { name: s.name, item };
  };
  const frame = (f: D2Shape) => {
    const branches = b.get(f, "shape.branched") === "true" ? framesIn(f) : [];
    if (branches.length === 0) {
      items.push({ kind: "block", op: "opt", label: spoken(lineOf(b, f)) });
      emit(f);
    } else
      branches.forEach((branch, i) => {
        const label = spoken(lineOf(b, branch));
        if (i === 0) items.push({ kind: "block", op: "alt", label });
        else items.push({ kind: "divider", op: "else", label });
        emit(branch);
      });
    items.push({ kind: "end" });
  };
  emit(seq);

  return {
    code: serializeSequence(nodes, edges, items),
    nodes: nodes.length,
    edges: edges.length,
  };
}

/* ---------- tables and classes ---------- */

/** The shapes that are nodes, and the containers they are in. */
function boxesOf(b: D2Board): { leaves: D2Shape[]; groups: D2Shape[] } {
  const leaves: D2Shape[] = [];
  const groups: D2Shape[] = [];
  const visit = (s: D2Shape) => {
    for (const c of childrenOf(s)) {
      if (hasRows(b, c) || c.children.size === 0) leaves.push(c);
      else {
        groups.push(c);
        visit(c);
      }
    }
  };
  visit(b.root);
  return { leaves, groups };
}

function framed(b: D2Board, groups: D2Shape[], idOf: Map<D2Shape, string>, deep: boolean) {
  const nextId = idFactory();
  return groups.map((g): AnyNode => {
    const id = nextId(g.name, `g${idOf.size + 1}`);
    idOf.set(g, id);
    const parentId = deep ? idOf.get(g.parent!) : undefined;
    return {
      ...{ id, type: "group", position: { x: 0, y: 0 } },
      data: { label: lineOf(b, g), subgraphId: id },
      style: { width: 320, height: 220 },
      ...(parentId ? { parentId } : {}),
    } as GroupNode;
  });
}

/** One word of a table's row, where Mermaid takes no spaces. */
const oneWord = (text: string, or: string): string =>
  text.replace(/[^\p{L}\p{N}_()[\]-]+/gu, "_").replace(/^_+|_+$/g, "") || or;

const CARDS: Record<string, ErCard> = {
  "cf-one": "ZERO_OR_ONE",
  "cf-one-required": "ONLY_ONE",
  "cf-many": "ZERO_OR_MORE",
  "cf-many-required": "ONE_OR_MORE",
};

/** What a link's end is on: the box, and the row of it if it is on one. */
function onRow(s: D2Shape, idOf: Map<D2Shape, string>): { id?: string; row?: string } {
  const id = idOf.get(s);
  if (id || !s.parent) return { id };
  return { ...onRow(s.parent, idOf), row: s.name };
}

function toEr(b: D2Board): Drawn {
  const { leaves, groups } = boxesOf(b);
  const idOf = new Map<D2Shape, string>();
  const nodes = framed(b, groups, idOf, true);
  const taken = new Set(idOf.values());
  const nextId = idFactory();
  for (const s of leaves) {
    let id = nextId(s.name, `t${idOf.size + 1}`);
    while (taken.has(id)) id = nextId(id, id);
    idOf.set(s, id);
    const parentId = idOf.get(s.parent!);
    nodes.push({
      ...{ id, type: "entity", position: { x: 0, y: 0 } },
      data: {
        label: lineOf(b, s) || s.name,
        attributes: childrenOf(s).map((c) => {
          const said = (b.get(c, "constraint") ?? "").split(";").map((k) => k.trim());
          const keys: string[] = [];
          const rest: string[] = [];
          for (const k of said.filter(Boolean)) {
            if (/^(primary[- _]key|pk)$/i.test(k)) keys.push("PK");
            else if (/^(foreign[- _]key|fk)$/i.test(k)) keys.push("FK");
            else if (/^(unique|unq|uk)$/i.test(k)) keys.push("UK");
            else rest.push(k);
          }
          return {
            type: oneWord(b.get(c, "label") ?? "", "any"),
            name: oneWord(c.name, "column"),
            keys,
            comment: rest.join(", ").replace(/"/g, "'"),
          };
        }),
        direction: "TB",
      },
      ...(parentId ? { parentId } : {}),
    });
  }
  const edges: FlowEdge[] = [];
  for (const l of inOrder([...b.links])) {
    const [from, to] = [onRow(l.from, idOf), onRow(l.to, idOf)];
    if (!from.id || !to.id) continue;
    const card = (end: "source" | "target", or: ErCard): ErCard =>
      CARDS[(b.get(l, `${end}-arrowhead.shape`) ?? "").replace(/_/g, "-")] ?? or;
    // `orders.user_id -> users.id` is a foreign key: many of these to one of
    // those, which is as much as an arrow says when its ends say no more.
    const back = l.arrow.from && !l.arrow.to;
    edges.push({
      ...{ id: `e${edges.length}`, source: from.id, target: to.id },
      data: {
        label: lineOf(b, l) || ((back ? to.row : from.row) ?? ""),
        er: {
          cardB: card("source", back ? "ONLY_ONE" : "ZERO_OR_MORE"),
          cardA: card("target", back ? "ZERO_OR_MORE" : "ONLY_ONE"),
          identifying: amount(b.get(l, "style.stroke-dash")) === 0,
        },
      },
    });
  }
  const direction = DIRECTION[b.get(b.root, "direction") ?? "down"] ?? "TB";
  return {
    code: serializeEr(direction, nodes, edges),
    nodes: nodes.length,
    edges: edges.length,
  };
}

function toClass(b: D2Board): Drawn {
  const { leaves, groups } = boxesOf(b);
  const idOf = new Map<D2Shape, string>();
  const nodes = framed(b, groups, idOf, false);
  const taken = new Set(idOf.values());
  const nextId = idFactory();
  for (const s of leaves) {
    let id = nextId(s.name, `c${idOf.size + 1}`);
    while (taken.has(id)) id = nextId(id, id);
    idOf.set(s, id);
    const rows = childrenOf(s).map((c) => {
      const said = [c.name.trim(), b.get(c, "label") ?? ""];
      return said.map((t) => t.replace(/[{}]/g, "").replace(/\s+/g, " ").trim());
    });
    const parentId = idOf.get(s.parent!);
    nodes.push({
      ...{ id, type: "class", position: { x: 0, y: 0 } },
      data: {
        label: lineOf(b, s) || s.name,
        members: rows
          .filter(([name]) => !name.includes("("))
          .map(([name, type]) => (type ? `${name}: ${type}` : name)),
        methods: rows
          .filter(([name]) => name.includes("("))
          .map(([name, type]) => (type && type !== "void" ? `${name} ${type}` : name)),
        annotations: [],
        direction: "TB",
      },
      ...(parentId ? { parentId } : {}),
    });
  }
  const edges: FlowEdge[] = [];
  for (const l of inOrder([...b.links])) {
    const [from, to] = [onRow(l.from, idOf).id, onRow(l.to, idOf).id];
    if (!from || !to) continue;
    const marker = (end: "source" | "target", drawn: boolean): ClassMarker => {
      const head = b.get(l, `${end}-arrowhead.shape`) ?? "";
      const filled = b.get(l, `${end}-arrowhead.style.filled`);
      if (!drawn) return "none";
      if (head === "diamond") return filled === "true" ? "composition" : "aggregation";
      if (head === "triangle" && filled === "false") return "extension";
      return "dependency";
    };
    const [card1, card2] = [b.get(l, "source-arrowhead"), b.get(l, "target-arrowhead")];
    edges.push({
      ...{ id: `r${edges.length}`, source: from, target: to },
      data: {
        label: lineOf(b, l),
        cls: {
          left: marker("source", l.arrow.from),
          right: marker("target", l.arrow.to),
          dotted: amount(b.get(l, "style.stroke-dash")) > 0,
          ...(card1 ? { card1 } : {}),
          ...(card2 ? { card2 } : {}),
        },
      },
    });
  }
  const direction = DIRECTION[b.get(b.root, "direction") ?? "down"] ?? "TB";
  return {
    code: serializeClass(direction, nodes, edges),
    nodes: nodes.length,
    edges: edges.length,
  };
}

/* ---------- the whole file ---------- */

/** The sequence a board is, if it is one: the board itself, or all it holds. */
function wholeSequence(b: D2Board): D2Shape | null {
  if (isSequence(b, b.root)) return b.root;
  const [only, ...rest] = childrenOf(b.root);
  return only && rest.length === 0 && isSequence(b, only) ? only : null;
}

function familiesOf(b: D2Board): D2Family[] {
  if (wholeSequence(b)) return ["sequence", "flowchart"];
  const { leaves } = boxesOf(b);
  // A plain box among them is a table or a class with nothing in it yet; any
  // other shape says that this is a drawing of something else.
  const mostly = (is: (board: D2Board, s: D2Shape) => boolean) => {
    const rows = leaves.filter((s) => is(b, s)).length;
    return rows * 2 >= leaves.length && leaves.every((s) => is(b, s) || !shapeOf(b, s));
  };
  if (mostly(isTable)) return ["er", "flowchart"];
  if (mostly(isClass)) return ["class", "flowchart"];
  return ["flowchart"];
}

/** Read a D2 file. Throws when there is nothing in it to draw. */
export function d2ToMermaid(source: string, as?: D2Family, page?: number): D2Import {
  const boards = readD2(source).filter((b) => b.root.children.size > 0);
  if (boards.length === 0) throw new Error("no shapes in this D2 file");
  const at = Math.min(Math.max(page ?? 0, 0), boards.length - 1);
  const b = boards[at];
  const families = familiesOf(b);
  const family = as && families.includes(as) ? as : families[0];
  const drawn =
    family === "sequence"
      ? toSequence(b, wholeSequence(b)!)
      : family === "er"
        ? toEr(b)
        : family === "class"
          ? toClass(b)
          : toFlowchart(b);
  return {
    ...drawn,
    dropped: b.missing + b.onLinks,
    pages: boards.length > 1 ? boards.map((d) => d.name || "index") : [],
    page: at,
    families,
  };
}
