import {
  clampInspectorHeight,
  inspectorShareOf,
  MIN_INSPECTOR_HEIGHT,
} from "../inspectorShare";
import { useLayoutStore } from "../layoutStore";
import { useT } from "../i18n";
import { Divider } from "./Divider";
import "./inspectorResizer.css";

/** The side panel, which the divider is laid straight into. */
const column = (divider: HTMLElement) => divider.parentElement!.getBoundingClientRect();
const codePanel = (divider: HTMLElement) => divider.previousElementSibling;

/**
 * The divider between the code and the inspector under it.
 *
 * It comes with the inspector rather than with the page, whose first load has
 * no room to spare.
 *
 * The inspector's height is what the code panel leaves of the column. It is
 * not read from the inspector, which until the first drag is one or two
 * sections with no box round them.
 */
export function InspectorResizer() {
  const setInspectorShare = useLayoutStore((s) => s.setInspectorShare);
  const t = useT();
  return (
    <Divider
      axis="y"
      className="inspector-resizer"
      bodyClass="resizing-inspector"
      label={t("panel.resizeInspector")}
      hint={t("panel.resizeInspectorHint")}
      observed={(divider) => [codePanel(divider), divider.parentElement]}
      measure={(divider) =>
        column(divider).bottom - (codePanel(divider)?.getBoundingClientRect().bottom ?? 0)
      }
      min={MIN_INSPECTOR_HEIGHT}
      max={(divider) => clampInspectorHeight(Number.POSITIVE_INFINITY, column(divider).height)}
      onSize={(px, divider) => setInspectorShare(inspectorShareOf(px, column(divider).height))}
      onReset={() => setInspectorShare(null)}
    />
  );
}
