import { useGraphStore } from "../store";
import { toast } from "../toast";
import type { AnyNode } from "./types";

/** Why a name was not given: something else has it, or the syntax has no room for it. */
export type NameProblem = "taken" | "refused";

/**
 * What goes by its words alone, with no id behind them. Two pie slices of one
 * name are one slice to Mermaid, two sankey nodes one node, and the canvas
 * would lose what was drawn. Everywhere else a name can be used again.
 */
const BY_NAME = /^(?:gtbranch|gtcommit|pislice|requirement|sknode|wlnode)$/;

const words = (label: unknown) =>
  String(label ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Whether `to` is the name of another node that is known only by it. */
export function nameTaken(nodes: AnyNode[], id: string, to: string): boolean {
  const type = nodes.find((n) => n.id === id)?.type ?? "";
  return (
    BY_NAME.test(type) &&
    nodes.some((n) => n.id !== id && n.type === type && words(n.data.label) === words(to))
  );
}

/** A name typed on the canvas: given, or said why not. */
export function giveName(id: string, name: string): void {
  const { nodes, updateNodeData } = useGraphStore.getState();
  if (nameTaken(nodes, id, name)) toast("name.taken", "error", { name });
  else updateNodeData(id, { label: name });
}
