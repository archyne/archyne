/**
 * `renderSvg`, with the icons resolved for you.
 *
 * The emitter takes icons already resolved, as markup, and that is deliberate:
 * looking one up is asynchronous — `getIconHtml` lazy-loads an Iconify
 * collection, which for a diagram using none is a load that never happens — and
 * a renderer that is `async` because of one family puts an `await` in front of
 * every caller and stops being a pure function of its inputs.
 *
 * But most callers do just want a picture. `draw.ts` is that convenience, and
 * this is `draw.ts` with the application's vendor collections, which the
 * published renderer leaves to who asks for them.
 */
import "../iconPacks";
import type { AnyNode, DiagramKind, FlowEdge } from "../model/types";
import { draw } from "./draw";
import type { RenderOptions } from "./renderSvg";

/**
 * Resolve every icon the diagram names and every formula in it, then draw it.
 *
 * An icon that cannot be resolved is left out rather than failing the render:
 * a diagram missing one logo is still a diagram.
 */
export async function renderSvgWithIcons(
  nodes: AnyNode[],
  edges: FlowEdge[],
  kind: DiagramKind,
  options: RenderOptions = {},
): Promise<string> {
  return (await draw(nodes, edges, kind, options)).svg;
}
