/**
 * Two versions of a diagram as one picture: the newer drawn as it is, what
 * the older had put back where it was, and every element marked with what
 * happened to it. `CompareDialog` colours the marks.
 */
import { prepare, type PreparedGraph } from "../render/fromCode";
import { canRender } from "../render/renderSvg";
import { renderSvgWithIcons } from "../render/withIcons";
import { readPositions } from "../model/positions";
import { UnsupportedDiagramError } from "../model/diagram";
import { diffGraphs, mergeForPicture, type Change, type GraphDiff } from "./diff";

export type Comparison =
  | {
      kind: "picture";
      svg: string;
      diff: GraphDiff;
      /** Rendered element id → what happened to it, nodes and connections alike. */
      marks: Map<string, Change>;
    }
  /** Different families: nothing to mark, so the older one as it was. */
  | { kind: "other"; svg: string }
  /** One the renderer has no drawing for: text only. */
  | { kind: "text"; reason: "unsupported" | "error"; message?: string };

async function prepared(code: string): Promise<PreparedGraph | "unsupported"> {
  try {
    return await prepare(code);
  } catch (err) {
    if (err instanceof UnsupportedDiagramError) return "unsupported";
    throw err;
  }
}

export async function compareVersions(
  before: string,
  after: string,
  theme: "light" | "dark",
): Promise<Comparison> {
  let a: PreparedGraph | "unsupported";
  let b: PreparedGraph | "unsupported";
  try {
    [a, b] = await Promise.all([prepared(before), prepared(after)]);
  } catch (err) {
    return {
      kind: "text",
      reason: "error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
  if (a === "unsupported" || b === "unsupported" || !canRender(a.kind) || !canRender(b.kind)) {
    return { kind: "text", reason: "unsupported" };
  }
  if (a.kind !== b.kind) {
    const svg = await renderSvgWithIcons(a.nodes, a.edges, a.kind, {
      theme,
      classDefs: a.classDefs,
      seqItems: a.seqItems,
      heading: a.heading,
      fontFamily: a.fontFamily,
      drawing: a.drawing,
    });
    return { kind: "other", svg };
  }

  const layout = readPositions(before) !== null && readPositions(after) !== null;
  const diff = diffGraphs(a, b, { layout });
  const merged = mergeForPicture(a, b, diff);
  const svg = await renderSvgWithIcons(merged.nodes, merged.edges, b.kind, {
    theme,
    classDefs: { ...a.classDefs, ...b.classDefs },
    seqItems: b.seqItems,
    heading: b.heading,
    fontFamily: b.fontFamily,
    drawing: b.drawing,
  });

  const marks = new Map<string, Change>();
  for (const [id, change] of diff.nodes) marks.set(id, change);
  for (const [key, change] of diff.edges) {
    const id = merged.edgeIds.get(key);
    if (id) marks.set(id, change);
  }
  return { kind: "picture", svg, diff, marks };
}
