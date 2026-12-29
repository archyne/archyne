import { useGraphStore } from "./store";
import { toast } from "./toast";

/** Tidy the drawing, and say so when it already was: nothing moving looks broken. */
export async function tidyUp(): Promise<void> {
  if (!(await useGraphStore.getState().tidyUp())) toast("toolbar.tidyNone");
}
