import { useT } from "../i18n";
import { ARCHYNE, LOOK_NAMES, lookOf, themeSaid } from "../model/drawingTheme";
import { withSetting } from "../model/writeDrawing";
import { usePrefs } from "../prefs";
import { useGraphStore } from "../store";

const THEMES = Object.keys(LOOK_NAMES).filter((name) => name !== ARCHYNE);

/**
 * The theme this diagram is drawn in, and whether by hand, where it is not to be
 * as the app's settings have them all: see `LookSetting`.
 */
export function DrawingField() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const mine = usePrefs((s) => s.look);
  const look = lookOf(code);
  const plain = mine.theme === ARCHYNE;
  const set = (key: "theme" | "look", value: string | null) =>
    void applyCode(withSetting(code, key, value), { record: true, editing: true });
  return (
    <>
      <label>
        {t("insp.theme")}
        <select
          value={themeSaid(code) && !(plain && look.theme === ARCHYNE) ? look.theme : ""}
          onChange={(e) => set("theme", e.target.value || null)}
        >
          <option value="">
            {plain ? LOOK_NAMES[ARCHYNE] : t("insp.lookMine", { name: LOOK_NAMES[mine.theme] })}
          </option>
          {!plain && <option value={ARCHYNE}>{LOOK_NAMES[ARCHYNE]}</option>}
          {THEMES.map((name) => (
            <option key={name} value={name}>
              {LOOK_NAMES[name]}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={look.sketch}
          onChange={(e) => {
            const on = e.target.checked;
            set("look", on === mine.sketch ? null : on ? "handDrawn" : "classic");
          }}
        />
        {t("insp.handDrawn")}
      </label>
    </>
  );
}
