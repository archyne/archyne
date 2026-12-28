import type {
  AnyNode,
  ArrowType,
  ClassDefs,
  Direction,
  EdgeStroke,
  FlowEdge,
  GroupNode,
  LinkInfo,
  Shape,
  ShapeNode,
} from "../types";
import { isWordless } from "../../render/namedShapes";
import { isNamedOnly, shapeNamed } from "../shapeNames";
import { IMG_SIZE, isGroup } from "../types";
import { classLines, entriesOf, normalizeDirection, quote, unplaceholder } from "./shared";

/** What of an `@{ … }` on a node has a field of its own in the model. */
const DRAWN_META = new Set([
  ...["shape", "label", "labelType", "icon", "form", "img", "pos", "constraint"],
]);

/** What markdown would read as more than letters. */
const MARKED = /[*_`]/;

/**
 * How a label in braces is meant, where it matters. Markdown to Mermaid 11 and
 * 12 unless it says otherwise, and the letters it is to 13 unless it does.
 */
const labelType = (label: string, markdown?: boolean): string[] =>
  MARKED.test(label) ? [`labelType: ${markdown ? "markdown" : "string"}`] : [];

/** The rest of it, to be written back as it was; see `ShapeNodeData.meta`. */
function metaOf(v: Record<string, unknown>, picture: boolean): Record<string, unknown> | null {
  const left = Object.entries((v.metadata ?? {}) as Record<string, unknown>).filter(
    ([k]) => !DRAWN_META.has(k) && !(picture && (k === "w" || k === "h")),
  );
  return left.length ? Object.fromEntries(left) : null;
}

/** `key: value` pairs as `@{ … }` takes them. */
function metaParts(meta: Record<string, unknown> | undefined): string[] {
  return Object.entries(meta ?? {}).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
}

/**
 * The classes assigned to something, once each. `default` is Mermaid's own,
 * on everything, and `clickable` is what a `click` statement adds: writing
 * either out would put a line in the file that nobody wrote.
 */
function classesOf(v: Record<string, unknown>, classDefs: ClassDefs): string[] {
  return [...new Set(((v.classes ?? []) as unknown[]).map(String))].filter(
    (c) => c !== "default" && (c !== "clickable" || c in classDefs),
  );
}

/** What a link says beyond its line and head; see `LinkInfo`. */
function linkOf(
  e: Record<string, unknown>,
  classDefs: ClassDefs,
  defaultCurve: unknown,
): LinkInfo | null {
  const length = Number(e.length);
  const classes = classesOf(e, classDefs);
  // Mermaid adds `fill:none` to any `linkStyle` that says nothing of fill.
  const styles = ((e.style ?? []) as unknown[]).map(String).filter((s) => s !== "fill:none");
  const meta = Object.fromEntries(
    ["animate", "animation", "step"].filter((k) => e[k] !== undefined).map((k) => [k, e[k]]),
  );
  const link: LinkInfo = {
    ...(e.isUserDefinedId ? { id: String(e.id) } : {}),
    ...(length > 1 ? { length } : {}),
    ...(styles.length ? { styles } : {}),
    ...(typeof e.interpolate === "string" && e.interpolate !== defaultCurve
      ? { curve: e.interpolate }
      : {}),
    ...(classes.length ? { classes } : {}),
    ...(Object.keys(meta).length ? { meta } : {}),
  };
  return Object.keys(link).length ? link : null;
}

/**
 * The picture on a node, as mermaid's parser reports it.
 *
 * Mermaid keeps these beside the vertex rather than in its `type`, and a
 * node that has one has no `type` at all — which is why an image node used
 * to come back as a plain rectangle with its picture quietly dropped on the
 * next save. `icon` is read for the same reason.
 */
function imageOf(v: Record<string, unknown>): Partial<ShapeNode["data"]> {
  const img = typeof v.img === "string" && v.img ? v.img : undefined;
  const icon = typeof v.icon === "string" && v.icon ? v.icon : undefined;
  if (!img && !icon) return {};

  const width = Number(v.assetWidth);
  const height = Number(v.assetHeight);
  return {
    ...(img ? { img } : {}),
    ...(icon ? { icon } : {}),
    ...(icon && typeof v.form === "string" && v.form ? { iconForm: v.form } : {}),
    ...(v.pos === "t" || v.pos === "b" ? { imgPos: v.pos } : {}),
    ...(Number.isFinite(width) && width > 0 ? { imgWidth: width } : {}),
    ...(Number.isFinite(height) && height > 0 ? { imgHeight: height } : {}),
    ...(v.constraint === "on" ? { imgConstrained: true } : {}),
  };
}

/**
 * An agent flow's names for its shapes, by node. Mermaid turns `task` into
 * the outline it draws and does not say what it was, so they are read from
 * the text.
 */
function rolesIn(code: string): Map<string, string> {
  const roles = new Map<string, string>();
  const named = /([^\s@&;[({>]+)(?:[[({][^\n@]*)?@\{([^}]*)\}/g;
  for (const [, id, body] of code.matchAll(named)) {
    const name = /(?:^|[\s,])shape\s*:\s*["']?([\w-]+)/.exec(body)?.[1];
    if (name) roles.set(id, name);
  }
  return roles;
}

export function parseFlowchart(
  db: Record<string, (...a: unknown[]) => unknown>,
  agentflow?: string,
): {
  direction: Direction;
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: ClassDefs;
} {
  const vertices = entriesOf(db.getVertices?.());
  const rawEdges = (db.getEdges?.() ?? []) as Array<Record<string, unknown>>;
  const rawSubgraphs = (db.getSubGraphs?.() ?? []) as Array<Record<string, unknown>>;
  const direction = normalizeDirection(db.getDirection?.());

  const groupIds = new Set(rawSubgraphs.map((sg) => String(sg.id)));
  const vertexOf = new Map(vertices);
  const parentOf = new Map<string, string>();
  for (const sg of rawSubgraphs) {
    for (const child of (sg.nodes ?? []) as unknown[]) {
      parentOf.set(String(child), String(sg.id));
    }
  }

  const classDefs: ClassDefs = {};
  for (const [name, def] of entriesOf(db.getClasses?.())) {
    if (name === "default") continue;
    classDefs[name] = ((def.styles ?? []) as unknown[]).map(String);
  }
  const globals = (db as { globalNodes?: unknown }).globalNodes;
  const roles = agentflow ? rolesIn(agentflow) : null;

  const nodes: AnyNode[] = [];
  const emitGroup = (gid: string) => {
    if (nodes.some((n) => n.id === gid)) return;
    const sg = rawSubgraphs.find((x) => String(x.id) === gid);
    if (!sg) return;
    const parent = parentOf.get(gid);
    if (parent) emitGroup(parent);
    // mermaid keeps a `style` statement naming a subgraph with the vertices,
    // under the subgraph's id.
    const styles = ((vertexOf.get(gid)?.styles ?? []) as unknown[]).map(String);
    const classes = classesOf(sg, classDefs);
    const meta = metaOf(sg, false);
    const g: GroupNode = {
      id: gid,
      type: "group",
      position: { x: 0, y: 0 },
      data: {
        label: unplaceholder(String(sg.title ?? gid)),
        subgraphId: gid,
        ...(sg.labelType === "markdown" ? { markdown: true } : {}),
        ...(styles.length ? { styles } : {}),
        ...(classes.length ? { classes } : {}),
        ...(meta ? { meta } : {}),
      },
      style: { width: 320, height: 220 },
      ...(parent ? { parentId: parent } : {}),
    };
    nodes.push(g);
  };
  for (const sg of rawSubgraphs) emitGroup(String(sg.id));

  for (const [id, v] of vertices) {
    if (groupIds.has(id)) continue;
    const parent = parentOf.get(id);
    const classes = classesOf(v, classDefs);
    const styles = ((v.styles ?? []) as unknown[]).map(String);
    const picture = imageOf(v);
    const meta = metaOf(v, Boolean(picture.img || picture.icon));
    const shape = shapeNamed(v.type);
    const role = roles?.get(id);
    const n: ShapeNode = {
      id,
      type: "shape",
      position: { x: 0, y: 0 },
      data: {
        label: unplaceholder(String(v.text ?? id)),
        // In braces every label is markdown to Mermaid 12, also a plain one.
        ...(v.labelType === "markdown" &&
        (MARKED.test(String(v.text)) || !(v.metadata as { label?: unknown } | undefined)?.label)
          ? { markdown: true }
          : {}),
        shape,
        // Under another name than the model's: an alias (`db`), or a shape
        // the canvas has no drawing for and draws as a box.
        ...(typeof v.type === "string" &&
        v.type &&
        (role ? isNamedOnly(shape) || shape === "square" : v.type !== "roundedRect") &&
        (role ?? v.type) !== shape
          ? { extShape: role ?? v.type }
          : role && !isNamedOnly(shape)
            ? { role: { name: role, shape } }
            : {}),
        direction,
        ...(classes.length ? { classes } : {}),
        ...(styles.length ? { styles } : {}),
        ...picture,
        ...(meta ? { meta } : {}),
        ...(v.isConnector ? { connector: true } : {}),
        ...(globals instanceof Set && globals.has(id) ? { global: true } : {}),
      },
      ...(parent ? { parentId: parent } : {}),
    };
    nodes.push(n);
  }

  const { defaultInterpolate: defaultCurve, defaultStyle } = rawEdges as {
    defaultInterpolate?: unknown;
    defaultStyle?: unknown;
  };
  const linkDefault = Array.isArray(defaultStyle) ? defaultStyle.map(String) : [];
  const edges: FlowEdge[] = rawEdges.map((e, i) => {
    const raw = String(e.type ?? "arrow_point");
    const both = raw.startsWith("double_");
    const t = raw.replace(/^double_/, "");
    const arrow: ArrowType =
      t === "arrow_open" || t === "arrow_circle" || t === "arrow_cross"
        ? (t as ArrowType)
        : "arrow_point";
    const s = String(e.stroke ?? "normal");
    const stroke: EdgeStroke =
      s === "dotted" || s === "thick" || s === "invisible" ? s : "normal";
    const link = linkOf(e, classDefs, defaultCurve);
    return {
      id: `e${i}_${e.start}_${e.end}`,
      source: String(e.start),
      target: String(e.end),
      data: {
        label: unplaceholder(String(e.text ?? "")),
        ...(e.labelType === "markdown" ? { markdown: true } : {}),
        stroke,
        arrow,
        ...(both ? { both: true } : {}),
        ...(link ? { link } : {}),
        ...(linkDefault.length ? { linkDefault } : {}),
      },
    };
  });

  return { direction, nodes, edges, classDefs };
}

/* ---------- serialize ---------- */

/**
 * A node written in mermaid's `@{ … }` form, for the two kinds that cannot
 * be written any other way — or null when the node is an ordinary shape.
 *
 * The label goes inside the braces rather than in brackets beside them:
 * mermaid accepts only one of the two forms per node, and mixing them is a
 * parse error rather than a merge.
 */
function pictureDecl(data: ShapeNode["data"]): string | null {
  if (!data.img && !data.icon) return null;

  const parts = [
    data.img ? `img: ${quote(data.img)}` : `icon: ${quote(data.icon ?? "")}`,
    `label: ${quote(data.label)}`,
    ...labelType(data.label, data.markdown),
  ];
  if (data.iconForm) parts.push(`form: "${data.iconForm}"`);
  if (data.imgPos) parts.push(`pos: "${data.imgPos}"`);

  if (data.img) {
    // The size is written even when nobody chose one, because mermaid's
    // default is not Archyne's and the difference is not subtle. Mermaid
    // draws the picture at its *intrinsic* size — for an icon set that is
    // the `width: 1.25em` in the SVG, so about 20×16 — then, whenever the
    // node has a label, widens it to the flowchart wrapping width (200px)
    // and stretches it to fit with `preserveAspectRatio="none"`. An icon
    // that looks right on the canvas therefore arrives in the Live Editor
    // as a 200×16 smear.
    //
    // `constraint: "on"` is the only way out: it is what makes mermaid
    // derive the width from the height and the picture's own ratio instead
    // of from the wrapping width. That is also what the canvas does, with
    // `object-fit: contain`, which is why it is written for every picture
    // and not only for the ones that arrived with it.
    parts.push(
      `w: ${Math.round(data.imgWidth ?? IMG_SIZE)}`,
      `h: ${Math.round(data.imgHeight ?? IMG_SIZE)}`,
      `constraint: "on"`,
    );
  } else {
    // An `icon:` node says its size only when it was given one.
    if (data.imgWidth) parts.push(`w: ${Math.round(data.imgWidth)}`);
    if (data.imgHeight) parts.push(`h: ${Math.round(data.imgHeight)}`);
    if (data.imgConstrained) parts.push(`constraint: "on"`);
  }
  parts.push(...metaParts(data.meta));
  return `@{ ${parts.join(", ")} }`;
}

/**
 * A node's or group's label, quoted for its brackets.
 *
 * Mermaid refuses an empty pair of quotes — `n1[""]` is a parse error, and so
 * is a subgraph titled `""` — and a box with no text is everywhere in what
 * comes in from draw.io and Visio: icons, dots, separators. A single space
 * draws the same nothing, parses, and reads back as an empty label, so the
 * file survives being saved and opened again.
 */
function boxLabel(label: string, markdown = false): string {
  if (markdown && label !== "") return markdownQuote(label);
  return quote(label === "" ? " " : label);
}

/**
 * A markdown string: backticks inside the quotes. Without them the `**` and
 * `_` a label was written with are printed as characters by every renderer —
 * which is what the canvas used to cause, on any edit, to a label it had read
 * as a markdown string and written back as a plain one.
 */
export function markdownQuote(label: string): string {
  return `"\`${label.replace(/"/g, "#quot;").replace(/`/g, "'")}\`"`;
}

function bracket(shape: Shape, label: string, markdown = false): string {
  const l = boxLabel(label, markdown);
  switch (shape) {
    case "square":
      return `[${l}]`;
    case "round":
      return `(${l})`;
    case "stadium":
      return `([${l}])`;
    case "subroutine":
      return `[[${l}]]`;
    case "cylinder":
      return `[(${l})]`;
    case "circle":
      return `((${l}))`;
    case "doublecircle":
      return `(((${l})))`;
    case "diamond":
      return `{${l}}`;
    case "hexagon":
      return `{{${l}}}`;
    case "odd":
      return `>${l}]`;
    case "trapezoid":
      return `[/${l}\\]`;
    case "inv_trapezoid":
      return `[\\${l}/]`;
    case "lean_right":
      return `[/${l}/]`;
    case "lean_left":
      return `[\\${l}\\]`;
    default:
      return `[${l}]`;
  }
}

/** `@{ shape: … }`, for a shape with no brackets or one the file named so. */
function namedDecl(id: string, data: ShapeNode["data"]): string | null {
  const { shape, extShape, label, markdown, meta } = data;
  const name =
    extShape && shapeNamed(extShape) === shape ? extShape : isNamedOnly(shape) ? shape : null;
  if (!name) return null;
  const parts = [
    `shape: ${name}`,
    // A bar or a dot shows no words, and was given none if they are its id.
    ...(isWordless(shape) && label === id ? [] : [`label: ${quote(label || " ")}`]),
    ...labelType(label, markdown),
    ...metaParts(meta),
  ];
  return `@{ ${parts.join(", ")} }`;
}

function edgeOp(stroke: EdgeStroke, arrow: ArrowType, both?: boolean, length = 1): string {
  // One mark more for each rank the link spans past the first.
  const more = Math.max(0, length - 1);
  const head =
    arrow === "arrow_point"
      ? ">"
      : arrow === "arrow_circle"
        ? "o"
        : arrow === "arrow_cross"
          ? "x"
          : "";
  const tail = !both || !head ? "" : arrow === "arrow_point" ? "<" : head;
  switch (stroke) {
    case "dotted":
      return `${tail}-${".".repeat(1 + more)}-${head}`;
    case "thick":
      return `${tail}${"=".repeat((head ? 2 : 3) + more)}${head}`;
    case "invisible":
      return "~".repeat(3 + more);
    default:
      return `${tail}${"-".repeat((head ? 2 : 3) + more)}${head}`;
  }
}

export function serializeFlowchart(
  direction: Direction,
  nodes: AnyNode[],
  edges: FlowEdge[],
  classDefs: ClassDefs = {},
): string {
  const lines: string[] = [`flowchart ${direction}`];
  const groups = nodes.filter(isGroup);
  const byParent = new Map<string | undefined, AnyNode[]>();
  for (const n of nodes) {
    if (isGroup(n)) continue;
    const list = byParent.get(n.parentId) ?? [];
    list.push(n);
    byParent.set(n.parentId, list);
  }

  const emitNode = (n: AnyNode, indent: string) => {
    if (n.type !== "shape") return;
    const picture = pictureDecl(n.data);
    const ext = picture ? null : namedDecl(n.id, n.data);
    if (n.data.connector) {
      lines.push(`${indent}connector ${n.id}[${boxLabel(n.data.label, n.data.markdown)}]`);
    } else {
      lines.push(
        `${indent}${n.id}${picture ?? ext ?? bracket(n.data.shape, n.data.label, n.data.markdown)}`,
      );
    }
    // Beside brackets an `@{ … }` is a parse error; on a line of its own it is not.
    const { role, meta, shape } = n.data;
    const said = [
      ...(role?.shape === shape ? [`shape: ${role.name}`] : []),
      ...metaParts(meta),
    ];
    if (said.length && !picture && !ext) {
      lines.push(`${indent}${n.id}@{ ${said.join(", ")} }`);
    }
  };

  for (const n of byParent.get(undefined) ?? []) emitNode(n, "  ");

  const emitGroup = (g: GroupNode, indent: string) => {
    lines.push(`${indent}subgraph ${g.id} [${boxLabel(g.data.label, g.data.markdown)}]`);
    for (const child of byParent.get(g.id) ?? []) emitNode(child, indent + "  ");
    for (const nested of groups.filter((x) => x.parentId === g.id)) {
      emitGroup(nested, indent + "  ");
    }
    lines.push(`${indent}end`);
    if (g.data.meta) lines.push(`${indent}${g.id}@{ ${metaParts(g.data.meta).join(", ")} }`);
  };
  for (const g of groups.filter((x) => !x.parentId)) emitGroup(g, "  ");

  const globals = nodes.filter((n) => n.type === "shape" && n.data.global);
  if (globals.length) {
    lines.push("  global", ...globals.map((n) => `    ${n.id}`), "  end");
  }

  if (edges.length > 0) lines.push("");
  for (const e of edges) {
    const d = e.data;
    const op = edgeOp(
      d?.stroke ?? "normal",
      d?.arrow ?? "arrow_point",
      d?.both,
      d?.link?.length,
    );
    const label = d?.label ? `|${d.markdown ? markdownQuote(d.label) : quote(d.label)}|` : "";
    const id = d?.link?.id ? `${d.link.id}@` : "";
    lines.push(`  ${e.source} ${id}${op}${label} ${e.target}`);
  }
  // A link's own settings: by its id when it has one, else by its place in
  // the list — worked out here, so it follows the link when others come and go.
  const byStyle = new Map<string, number[]>();
  edges.forEach((e, i) => {
    const link = e.data?.link;
    if (!link) return;
    const parts = metaParts(link.meta);
    if (link.id && link.curve) parts.push(`curve: ${link.curve}`);
    if (link.id && parts.length) lines.push(`  ${link.id}@{ ${parts.join(", ")} }`);
    const rest = [
      ...(link.curve && !link.id ? [`interpolate ${link.curve}`] : []),
      ...(link.styles?.length ? [link.styles.join(",")] : []),
    ].join(" ");
    if (rest) byStyle.set(rest, [...(byStyle.get(rest) ?? []), i]);
  });

  const styleLines: string[] = [];
  for (const [name, styles] of Object.entries(classDefs)) {
    if (styles.length) styleLines.push(`  classDef ${name} ${styles.join(",")}`);
  }
  for (const g of groups) {
    if (g.data.styles?.length) styleLines.push(`  style ${g.id} ${g.data.styles.join(",")}`);
  }
  for (const n of nodes) {
    if (n.type === "shape" && n.data.styles?.length) {
      styleLines.push(`  style ${n.id} ${n.data.styles.join(",")}`);
    }
  }
  styleLines.push(
    ...classLines([
      ...nodes.filter((n) => n.type === "shape"),
      ...groups,
      ...edges.flatMap(({ data }) =>
        data?.link?.id ? [{ id: data.link.id, data: { classes: data.link.classes } }] : [],
      ),
    ]),
  );
  for (const [style, at] of byStyle) styleLines.push(`  linkStyle ${at.join(",")} ${style}`);
  if (styleLines.length) lines.push("", ...styleLines);
  return lines.join("\n") + "\n";
}
