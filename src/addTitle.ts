import { t } from "./i18n";
import { useLayoutStore } from "./layoutStore";
import { useGraphStore } from "./store";

/**
 * Give the drawing a title and put the caret in it, ready to be written over:
 * one that is not there cannot be clicked on.
 */
export async function addTitle(): Promise<void> {
  const text = t("insp.title");
  const { kind, setTitle, setDiagramMeta, selectOnly } = useGraphStore.getState();
  // These two say it in a statement the canvas writes.
  if (kind === "c4" || kind === "timeline") {
    selectOnly("", "node");
    setDiagramMeta({ title: text });
  } else await setTitle(text);

  // The field cannot take the focus in a panel that is put away.
  const layout = useLayoutStore.getState();
  layout.setSideHidden(false);
  if (!layout.sideOpen) layout.toggleSide();

  // Once it is drawn; the panel may still be loading.
  for (let frame = 0; frame < 120; frame++) {
    await new Promise(requestAnimationFrame);
    if (document.querySelector(".diagram-heading")) {
      useGraphStore.getState().selectTitle(true);
    }
    const field = document.getElementById("inspector-title") as HTMLInputElement | null;
    if (field?.value !== text) continue;
    field.focus();
    field.select();
    // The panel may change with what is picked, and take the field with it.
    await new Promise(requestAnimationFrame);
    if (document.activeElement === field) return;
  }
}
