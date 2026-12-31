import type { RefObject } from "react";
import { clampSideWidth, MIN_SIDE_WIDTH, useLayoutStore } from "../layoutStore";
import { useT } from "../i18n";
import { Divider } from "./Divider";

/** The divider between the canvas and the side panel. */
export function SideResizer({ targetRef }: { targetRef: RefObject<HTMLElement | null> }) {
  const setSideWidth = useLayoutStore((s) => s.setSideWidth);
  const resetSideWidth = useLayoutStore((s) => s.resetSideWidth);
  const t = useT();
  return (
    <Divider
      axis="x"
      className="side-resizer"
      bodyClass="resizing-side"
      label={t("panel.resize")}
      hint={t("panel.resizeHint")}
      // The window too: how wide the panel may be depends on it, also when the
      // panel itself stays as it is.
      observed={() => [targetRef.current, document.documentElement]}
      measure={() => targetRef.current?.getBoundingClientRect().width ?? 0}
      min={MIN_SIDE_WIDTH}
      max={() => clampSideWidth(Number.POSITIVE_INFINITY)}
      onSize={setSideWidth}
      onReset={resetSideWidth}
    />
  );
}
