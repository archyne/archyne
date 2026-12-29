import { useT } from "../i18n";
import { drawingOf, themeSaid, THEMES, withSetting } from "../model/drawingTheme";
import { useGraphStore } from "../store";

/** As Mermaid calls them: the names are what the file says. */
const NAMES: Record<string, string> = {
  default: "Mermaid",
  dark: "Mermaid dark",
  neutral: "Neutral",
  forest: "Forest",
  base: "Base",
  redux: "Redux",
  "redux-dark": "Redux dark",
};

/** The theme the diagram is drawn in, and whether by hand. */
export function DrawingField() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const said = themeSaid(code) ?? "";
  const set = (key: "theme" | "look", value: string | null) =>
    void applyCode(withSetting(code, key, value), { record: true, editing: true });
  return (
    <>
      <label>
        {t("insp.theme")}
        <select
          value={Object.hasOwn(THEMES, said) ? said : ""}
          onChange={(e) => set("theme", e.target.value || null)}
        >
          <option value="">Archyne</option>
          {Object.keys(THEMES).map((name) => (
            <option key={name} value={name}>
              {NAMES[name]}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={!!drawingOf(code)?.sketch}
          onChange={(e) => set("look", e.target.checked ? "handDrawn" : null)}
        />
        {t("insp.handDrawn")}
      </label>
    </>
  );
}
