import { useId, useState } from "react";
import { useT, type MessageKey } from "../i18n";
import { headingFor } from "../model/heading";
import { TITLE_FONTS, TITLE_SIZE, type TitleFont } from "../model/titleStyle";
import { useGraphStore } from "../store";
import { edgeColors } from "../theme";
import { SWATCHES } from "./swatches";

const FONT_NAMES: Record<TitleFont, MessageKey> = {
  sans: "insp.fontSans",
  serif: "insp.fontSerif",
  mono: "insp.fontMono",
};

const useTitle = () => {
  const kind = useGraphStore((s) => s.kind);
  const code = useGraphStore((s) => s.code);
  return headingFor(kind, code);
};

/** The words of the title over the drawing: also where a diagram is given one. */
export function TitleText() {
  const t = useT();
  const text = useTitle()?.text ?? "";
  const setTitle = useGraphStore((s) => s.setTitle);
  return (
    <label>
      {t("insp.title")}
      <input
        id="inspector-title"
        key={text}
        defaultValue={text}
        onBlur={(e) => {
          if (e.target.value.trim() !== text) void setTitle(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}

/** What is asked of the title once it is picked on the canvas. */
export function TitleFields() {
  const t = useT();
  const title = useTitle();
  const setStyle = useGraphStore((s) => s.setTitleStyle);
  const swatches = useId();
  /** The size as it is being typed: "2" on the way to "24" is not yet one. */
  const [typed, setTyped] = useState<string | null>(null);
  if (!title) return null;
  const { text: _, ...look } = title;

  return (
    <>
      <TitleText />
      <datalist id={swatches}>
        {SWATCHES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="color-row">
        <label>
          {t("insp.text")}
          <input
            type="color"
            list={swatches}
            value={title.color ?? edgeColors().labelFill}
            onChange={(e) => setStyle({ color: e.target.value }, { burst: "color" })}
          />
        </label>
        <label className="type-size">
          {t("insp.fontSize")}
          <input
            type="number"
            min={TITLE_SIZE.min}
            max={TITLE_SIZE.max}
            value={typed ?? title.size ?? TITLE_SIZE.default}
            onChange={(e) => {
              setTyped(e.target.value);
              const size = Number(e.target.value);
              if (size >= TITLE_SIZE.min && size <= TITLE_SIZE.max) {
                setStyle({ size }, { burst: "size" });
              }
            }}
            onBlur={() => setTyped(null)}
          />
        </label>
        {Object.keys(look).length > 0 && (
          <button className="mini" onClick={() => setStyle(null)}>
            {t("insp.reset")}
          </button>
        )}
      </div>
      <label>
        {t("insp.font")}
        <select
          value={title.font ?? "sans"}
          onChange={(e) => setStyle({ font: e.target.value as TitleFont })}
        >
          {TITLE_FONTS.map((f) => (
            <option key={f} value={f}>
              {t(FONT_NAMES[f])}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={title.bold !== false}
          onChange={(e) => setStyle({ bold: e.target.checked })}
        />
        {t("insp.bold")}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={title.italic === true}
          onChange={(e) => setStyle({ italic: e.target.checked })}
        />
        {t("insp.italic")}
      </label>
      {title.at && (
        <div className="color-row">
          <button className="mini" onClick={() => setStyle({ at: { x: 0, y: 0 } })}>
            {t("insp.titleMiddle")}
          </button>
        </div>
      )}
    </>
  );
}
