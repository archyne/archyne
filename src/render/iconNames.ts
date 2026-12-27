/**
 * Which icons a diagram asks for.
 *
 * Pure, and in a module of its own for a reason worth stating: it used to live
 * beside `renderSvgWithIcons`, which imports the icon machinery, which reaches
 * the bundled Iconify collections. Exporting this one function from the package
 * therefore pulled **1.8 MB of icon data** into a renderer whose main entry is
 * ten kilobytes.
 *
 * It reads node data and returns strings. Nothing about it needs to know how an
 * icon is found, which is precisely why a consumer can use it to find out what
 * to resolve and hand the markup back through `RenderOptions.icons`.
 */
import { hasMarkup } from "../model/labelMarkup";
import { labelRuns, textRuns } from "../model/markdownLabel";
import type { AnyNode, FlowEdge, SeqItem } from "../model/types";

/** What the labels of a diagram hold that has to be drawn: icons, and formulas. */
export function labelDrawings(
  nodes: AnyNode[],
  edges: FlowEdge[] = [],
  items: SeqItem[] = [],
): { icons: string[]; math: string[] } {
  const icons = new Set<string>();
  const math = new Set<string>();
  const read = (text: unknown) => {
    if (typeof text !== "string" || !hasMarkup(text)) return;
    // As a label and as a sequence diagram's text: only what a formula holds
    // can differ, and one that is asked for and not drawn costs nothing.
    for (const run of [...labelRuns(text), ...textRuns(text, true)].flat()) {
      if (run.icon) icons.add(run.icon);
      if (run.math) math.add(run.math);
    }
  };
  for (const node of nodes) read((node.data as { label?: unknown }).label);
  for (const edge of edges) read(edge.data?.label || edge.label);
  for (const item of items) if (item.kind === "note") read(item.text);
  return { icons: [...icons], math: [...math] };
}

/** The icon names a diagram actually asks for, deduplicated. */
export function iconNames(nodes: AnyNode[], edges: FlowEdge[] = []): string[] {
  const names = new Set<string>(labelDrawings(nodes, edges).icons);
  for (const node of nodes) {
    if (node.type === "service" && node.data.icon) names.add(node.data.icon);
    if (node.type === "group" && node.data.icon) names.add(node.data.icon);
    if (node.type === "shape" && node.data.icon && !node.data.img) names.add(node.data.icon);
  }
  return [...names];
}
