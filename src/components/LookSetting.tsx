import { useT } from "../i18n";
import { ARCHYNE, LOOK_NAMES, THEMES, type Look } from "../model/drawingTheme";
import { usePrefs } from "../prefs";
import { useGraphStore } from "../store";

/** Among the app's settings: how a diagram is drawn whose file does not say. */
export function LookSetting() {
  const t = useT();
  const look = usePrefs((s) => s.look);
  const setLook = usePrefs((s) => s.setLook);
  const set = (next: Partial<Look>) => {
    setLook({ ...look, ...next });
    // Drawn again, from the same code.
    const { code, applyCode } = useGraphStore.getState();
    void applyCode(code, { editing: true });
  };
  return (
    <>
      <label className="menu-field">
        {t("toolbar.diagramLook")}
        <select
          value={look.theme}
          aria-label={t("toolbar.diagramLook")}
          onChange={(e) => set({ theme: e.target.value })}
        >
          {[ARCHYNE, ...Object.keys(THEMES)].map((name) => (
            <option key={name} value={name}>
              {LOOK_NAMES[name]}
            </option>
          ))}
        </select>
      </label>
      <label className="menu-field">
        {t("toolbar.diagramsByHand")}
        <input
          type="checkbox"
          checked={look.sketch}
          onChange={(e) => set({ sketch: e.target.checked })}
        />
      </label>
    </>
  );
}
