import { useT } from "../i18n";
import { diagramFont, fontName } from "../model/fonts";
import { useGraphStore } from "../store";
import { DrawingField } from "./DrawingField";
import { FontField } from "./FontField";

/** The font the whole diagram is in, its title and its labels with it. */
export function DiagramFont() {
  const t = useT();
  const stack = useGraphStore((s) => diagramFont(s.code));
  const setFont = useGraphStore((s) => s.setFont);
  return (
    <>
      <DrawingField />
      <FontField
        value={stack && fontName(stack)}
        plain={t("insp.fontPlain")}
        onChange={(name) => void setFont(name)}
      />
    </>
  );
}
