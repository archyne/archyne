import { nameTaken } from "../model/names";
import { useGraphStore } from "../store";
import { toast } from "../toast";

/** A name typed on the canvas: given, or said why not. */
export function giveName(id: string, name: string): void {
  const { nodes, updateNodeData } = useGraphStore.getState();
  if (nameTaken(nodes, id, name)) toast("name.taken", "error", { name });
  else updateNodeData(id, { label: name });
}
