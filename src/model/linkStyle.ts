import type { AnyNode, ClassDefs, FlowEdge, FlowEdgeData, LinkInfo } from "./types";

/**
 * How a flowchart says a link is drawn — `linkStyle 0 stroke:red`, a class on
 * its id, `e1@{ animation: fast }` — as something to draw and to change.
 *
 * Shared by the canvas (`presentEdge`), the renderer and the inspector, so
 * that the three read one file the same way.
 */

export type LinkFlow = "slow" | "fast";

export interface LinkPaint {
  stroke?: string;
  /** In pixels. */
  width?: number;
  dash?: string;
  opacity?: string;
  /** The label's. */
  color?: string;
  flow?: LinkFlow;
}

/** What `==>` and every other line are drawn with when nothing says otherwise. */
export const linkWeight = (d: FlowEdgeData | undefined): number =>
  d?.stroke === "thick" ? 3 : 1.5;

/** Mermaid's `edge-animation-…`: dashes, and how long 900px of them take to pass. */
export const FLOW_DASH = "9 5";
export const FLOW_SECONDS: Record<LinkFlow, number> = { slow: 50, fast: 20 };

/** The declarations on a link, the ones that win last: as Mermaid stacks them. */
function declarations(d: FlowEdgeData, classDefs: ClassDefs): Map<string, string> {
  const all = [
    ...(d.link?.classes ?? []).flatMap((c) => classDefs[c] ?? []),
    ...(d.linkDefault ?? []),
    ...(d.link?.styles ?? []),
  ];
  const out = new Map<string, string>();
  for (const s of all) {
    const at = s.indexOf(":");
    if (at > 0) out.set(s.slice(0, at).trim(), s.slice(at + 1).trim());
  }
  return out;
}

export function linkPaint(d: FlowEdgeData | undefined, classDefs: ClassDefs = {}): LinkPaint {
  if (!d?.link && !d?.linkDefault) return {};
  const said = declarations(d, classDefs);
  const width = /^(\d*\.?\d+)(px)?$/.exec(said.get("stroke-width") ?? "");
  const paint: LinkPaint = {
    stroke: said.get("stroke"),
    width: width && Number(width[1]) > 0 ? Number(width[1]) : undefined,
    dash: said.get("stroke-dasharray"),
    opacity: said.get("opacity") ?? said.get("stroke-opacity"),
    color: said.get("color"),
    flow: flowOf(d.link, said.get("animation")),
  };
  return Object.fromEntries(Object.entries(paint).filter(([, v]) => v !== undefined));
}

/** `animate: true` is the fast one, `animation: slow` says which; a class may too. */
function flowOf(link: LinkInfo | undefined, css: string | undefined): LinkFlow | undefined {
  const { animate, animation } = link?.meta ?? {};
  if (animation === "slow" || animation === "fast") return animation;
  if (animate === true) return "fast";
  if (!css || /^(none|unset|initial)$/.test(css)) return undefined;
  const seconds = /(\d*\.?\d+)s\b/.exec(css);
  return seconds && Number(seconds[1]) > 35 ? "slow" : "fast";
}

/**
 * How large a head is beside the ordinary one, a marker being measured in
 * widths of its line. A head as many times larger as its line is wider hid the
 * box it pointed at; past the thick line's it only grows enough to be seen.
 */
export function headScale(weight: number): number {
  const size = 18 * Math.min(Math.max(weight, 1.5), 3) + Math.max(0, weight - 3) * 5;
  return Math.round((size / (18 * weight)) * 1000) / 1000;
}

/** The link with one declaration set, or taken off with `null`. */
export function withLinkStyle(
  link: LinkInfo | undefined,
  key: string,
  value: string | null,
): LinkInfo | undefined {
  const rest = (link?.styles ?? []).filter((s) => s.split(":")[0].trim() !== key);
  return tidy({ ...link, styles: value === null ? rest : [...rest, `${key}:${value}`] });
}

/** The link set moving, or still. `id` is the name it takes when it has none. */
export function withLinkFlow(
  link: LinkInfo | undefined,
  flow: LinkFlow | undefined,
  id: string,
): LinkInfo | undefined {
  const { animate: _a, animation: _b, ...rest } = link?.meta ?? {};
  if (!flow) return tidy({ ...link, meta: rest });
  // `@{ … }` is said of a name, so a link with none is given one.
  return tidy({ ...link, id: link?.id ?? id, meta: { ...rest, animation: flow } });
}

/** The link given a place in a presentation, `e1@{ step: 2 }`, or none. */
export function withLinkStep(
  link: LinkInfo | undefined,
  step: number | undefined,
  id: string,
): LinkInfo | undefined {
  const { step: _was, ...rest } = link?.meta ?? {};
  if (step === undefined) return tidy({ ...link, meta: rest });
  return tidy({ ...link, id: link?.id ?? id, meta: { ...rest, step } });
}

/** Without the lists that have come to nothing, and none at all when all have. */
function tidy(link: LinkInfo): LinkInfo | undefined {
  const { styles, meta, ...rest } = link;
  const out: LinkInfo = {
    ...rest,
    ...(styles?.length ? { styles } : {}),
    ...(meta && Object.keys(meta).length ? { meta } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** `e1`, `e2`: the first name nothing in the diagram has. */
export function freeLinkId(nodes: AnyNode[], edges: FlowEdge[]): string {
  const taken = new Set<string>(nodes.map((n) => n.id));
  for (const e of edges) if (e.data?.link?.id) taken.add(e.data.link.id);
  let i = 1;
  while (taken.has(`e${i}`)) i++;
  return `e${i}`;
}
