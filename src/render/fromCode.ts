/**
 * Mermaid text in, SVG out — the call the package exists to offer.
 *
 * `renderSvg` takes a graph that is already parsed, laid out and positioned,
 * because that is what the editor has by the time it wants to draw. Nobody
 * importing a library has any of that: they have the contents of a
 * ```` ```mermaid ```` fence. This is the three steps between.
 *
 * ## Why it is a separate entry point
 *
 * Weight. `renderSvg` alone is a few kilobytes of first-party code with no
 * dependencies at all — `npm run size:render` fails if that stops being true.
 * Parsing is Mermaid's, and laying out is ELK's, so *this* function drags both
 * in. A consumer who already has a graph (the editor, another renderer's
 * pipeline, anything that has done its own layout) should not pay for a parser
 * it will not call, so the package exposes the two separately and says which is
 * which.
 *
 * ## The order matters, and it is not obvious
 *
 * Layout runs over **placed** nodes, not over the bare parse: ELK needs each
 * node's size to lay one out, and `placeNodes` is what gives it one. Handing it
 * the bare nodes lays every architecture diagram out as a column of boxes
 * overlapping their own groups. `CanvasPreview` learned this the hard way and
 * says so at the same line; this is the same sequence, deliberately.
 */
import { isFamily, placedBy } from "../model/families";
import {
  laidOutFromOrder,
  loadKanban,
  loadMindmap,
  loadSankey,
  loadGitGraph,
  loadBlock,
  loadIshikawa,
  loadEventModeling,
  loadTimeline,
  parseDiagram,
} from "../model/diagram";
import { diagramFont } from "../model/fonts";
import { loadDrawing } from "../model/drawingTheme";
import { headingFor } from "../model/heading";
import { inFace } from "../textMetrics";
import { readPositions } from "../model/positions";
import { autoLayout } from "../layout/autoLayout";
import { annotateParallel, placeNodes, withStoredLooks } from "../graph";
import { CUSTOM, readIconLibrary } from "../model/iconLibrary";
import { draw, type RenderProblem } from "./draw";
import type { RenderOptions } from "./renderSvg";
import type { AnyNode, DiagramKind, FlowEdge, MindmapNode } from "../model/types";

export interface RenderResult {
  svg: string;
  width: number;
  height: number;
  /**
   * What the diagram asks for and the picture does not have: an icon by a name
   * there is none of, a formula with a mistake in it. Empty, nearly always.
   */
  problems: RenderProblem[];
}

/**
 * Same options as the emitter's.
 *
 * There is deliberately no "resolve the icons for me" switch: reaching the
 * Iconify collections from here put 1.8 MB of icon data in the package, for a
 * renderer whose other entry point is ten kilobytes. `iconNames` says which
 * icons a diagram asks for and `RenderOptions.icons` takes the markup, so a
 * caller who wants logos pays for them and one who does not, does not.
 */
export type RenderCodeOptions = RenderOptions;

/** The size the emitter settled on, read back off the document it wrote. */
function sizeOf(svg: string): { width: number; height: number } {
  const w = /<svg[^>]*\swidth="(\d+(?:\.\d+)?)"/.exec(svg);
  const h = /<svg[^>]*\sheight="(\d+(?:\.\d+)?)"/.exec(svg);
  return { width: w ? Number(w[1]) : 0, height: h ? Number(h[1]) : 0 };
}

/**
 * Draw a Mermaid document.
 *
 * Positions come from the layout comment when the document carries one — which
 * is how a diagram arranged in Archyne keeps its arrangement everywhere — and
 * from ELK when it does not.
 *
 * Throws `UnsupportedFamilyError` for a family with no drawing yet, and
 * whatever Mermaid throws for text it cannot parse. Both are worth catching:
 * the first is a fact about this build, the second about the input.
 */
export async function render(
  code: string,
  options: RenderCodeOptions = {},
): Promise<RenderResult> {
  const graph = await prepare(code);
  // The parse knows the `classDef` table; without passing it on, every
  // `class a,b hot` in the document is silently ignored and the picture comes
  // back in the default palette.
  const { svg, problems } = await draw(graph.nodes, graph.edges, graph.kind, {
    classDefs: graph.classDefs,
    // A sequence diagram's rows are its layout; without the stream it has
    // participants and nothing else.
    seqItems: graph.seqItems,
    heading: graph.heading,
    fontFamily: graph.fontFamily,
    drawing: graph.drawing,
    ...options,
    icons: { ...carriedIcons(code), ...options.icons },
  });
  return { svg, ...sizeOf(svg), problems };
}

/**
 * The icons a document brought with it. Handed over rather than set as the ones
 * in use: two documents may be drawn at once.
 */
export const carriedIcons = (code: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(readIconLibrary(code) ?? {}).map(([name, svg]) => [
      `${CUSTOM}:${name}`,
      svg,
    ]),
  );

/** A document parsed, placed and laid out: everything `renderSvg` needs. */
export interface PreparedGraph {
  kind: DiagramKind;
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: RenderOptions["classDefs"];
  seqItems: RenderOptions["seqItems"];
  heading: RenderOptions["heading"];
  fontFamily?: string;
  drawing?: RenderOptions["drawing"];
}

/**
 * Parse, place and lay out a document the way the editor does, without
 * drawing it — for a caller that draws with more than `render` offers (the
 * app's viewer resolves vendor icons, which this package cannot carry).
 *
 * Positions come from the layout comment when the document carries one, and
 * from ELK when it does not.
 */
export async function prepare(code: string): Promise<PreparedGraph> {
  const parsed = await parseDiagram(code);
  const fontFamily = diagramFont(code);
  const drawing = await loadDrawing(code);
  // Laid out to the width of its words, in the font it says.
  const on = <T>(fn: () => T) => inFace(fontFamily, fn);

  const stored = laidOutFromOrder(parsed.kind) ? null : readPositions(code);
  let nodes = placeNodes(parsed.nodes, stored ?? {}, parsed.kind);
  if (parsed.kind === "mindmap") {
    // A mindmap is laid out from its tree, never by ELK (kinds/mindmap.ts).
    const mindmap = await loadMindmap();
    nodes = placeNodes(
      parsed.nodes,
      on(() => mindmap.layoutMindmap(parsed.nodes as MindmapNode[], parsed.edges)),
      parsed.kind,
    );
  }
  // Everything but a sequence diagram. Its participants sit on one row at a
  // fixed pitch, which `placeNodes` already does; handing them to ELK and
  // feeding its answer back gave three lifelines crowded into the space of
  // one, because the solver has no idea it is looking at a header row.
  // `CanvasPreview` skips the layout for the same reason.
  if (parsed.kind === "timeline") {
    // A timeline is laid out from its order (kinds/timeline.ts).
    const timeline = await loadTimeline();
    nodes = placeNodes(
      parsed.nodes,
      on(() => timeline.layoutTimeline(parsed.nodes, parsed.direction)),
      parsed.kind,
    );
  }
  if (parsed.kind === "kanban") {
    // A board is laid out from its order (kinds/kanban.ts).
    const kanban = await loadKanban();
    nodes = placeNodes(
      parsed.nodes,
      on(() => kanban.layoutKanban(parsed.nodes)),
      parsed.kind,
    );
  }
  if (parsed.kind === "sankey") {
    // Laid out from its flows (kinds/sankey.ts).
    const sankey = await loadSankey();
    nodes = placeNodes(
      parsed.nodes,
      on(() => sankey.layoutSankey(parsed.nodes)),
      parsed.kind,
    );
  }
  if (parsed.kind === "gitgraph") {
    // Laid out from its steps (kinds/gitgraph.ts).
    const git = await loadGitGraph();
    nodes = placeNodes(
      parsed.nodes,
      on(() => git.layoutGitGraph(parsed.nodes)),
      parsed.kind,
    );
  }
  if (parsed.kind === "ishikawa") {
    // Laid out from its tree (kinds/ishikawa.ts).
    const ishikawa = await loadIshikawa();
    nodes = placeNodes(
      parsed.nodes,
      on(() => ishikawa.layoutIshikawa(parsed.nodes)),
      parsed.kind,
    );
  }
  if (isFamily(parsed.kind)) {
    // Placed by their own modules (model/families.ts).
    nodes = placeNodes(
      parsed.nodes,
      on(() => placedBy(parsed.nodes)),
      parsed.kind,
    );
  }
  if (parsed.kind === "eventmodeling") {
    // Laid out from its order (kinds/eventmodeling.ts).
    const em = await loadEventModeling();
    nodes = placeNodes(
      parsed.nodes,
      on(() => em.layoutEventModeling(parsed.nodes)),
      parsed.kind,
    );
  }
  if (parsed.kind === "block") {
    // Laid out from its grid (kinds/block.ts).
    const block = await loadBlock();
    nodes = placeNodes(
      parsed.nodes,
      on(() => block.layoutBlock(parsed.nodes)),
      parsed.kind,
    );
  }
  if (!stored && parsed.kind !== "sequence" && !laidOutFromOrder(parsed.kind)) {
    const laid = (
      await on(() => autoLayout(nodes, parsed.edges, parsed.direction, "layered", parsed.kind))
    ).positions;
    nodes = placeNodes(parsed.nodes, laid, parsed.kind);
  }
  // The document's own node looks, corners and connection styles: without
  // them a drawing arranged in Archyne came out with its connections routed
  // afresh, not as they were drawn.
  const looked = withStoredLooks(code, nodes, parsed.edges);
  return {
    kind: parsed.kind,
    nodes: looked.nodes,
    edges: annotateParallel(parsed.kind, looked.edges),
    classDefs: parsed.classDefs,
    seqItems: parsed.items,
    heading: headingFor(parsed.kind, code),
    ...(fontFamily ? { fontFamily } : {}),
    ...(drawing ? { drawing } : {}),
  };
}
