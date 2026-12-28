import { useMemo, useState } from "react";
import { useT } from "../i18n";
import { FONTS_OFFERED, fontName, fontStack } from "../model/fonts";
import "./fontField.css";

const OTHER = "\0other";
const NONE = "";

/**
 * Whether this computer has a font: a page is never told. Where it is missing,
 * what is drawn is what it falls back on, whichever that is.
 */
function hasFont(name: string): boolean {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return true;
  const width = (family: string) => {
    ctx.font = `40px ${family}`;
    return ctx.measureText("mmmWWWiii 0123 Qg@&").width;
  };
  return ["monospace", "serif", "sans-serif"].some(
    (other) => width(`"${name}", ${other}`) !== width(other),
  );
}

/** With the name it had selected: what is typed takes its place. */
const focusOnce = (field: HTMLInputElement | null) => {
  field?.focus();
  field?.select();
};

/**
 * A choice among the fonts most computers have, or any other by its name.
 * `undefined` is the one it has unasked, which `plain` names.
 */
export function FontField({
  value,
  plain,
  mixed = false,
  others = true,
  onChange,
}: {
  value: string | undefined;
  plain: string;
  /** Several things are asked at once, and they do not agree. */
  mixed?: boolean;
  /** Whether one that is not on the list can be named. */
  others?: boolean;
  onChange: (name: string | null) => void;
}) {
  const t = useT();
  const [naming, setNaming] = useState(false);
  const known = FONTS_OFFERED.some((f) => f.name === value);
  const missing = useMemo(() => value !== undefined && !hasFont(value), [value]);

  return (
    <>
      <label>
        {t("insp.font")}
        <select
          value={naming ? OTHER : mixed ? "\0mixed" : (value ?? NONE)}
          onChange={(e) => {
            setNaming(e.target.value === OTHER);
            if (e.target.value !== OTHER) onChange(e.target.value || null);
          }}
        >
          {mixed && (
            <option value={"\0mixed"} disabled>
              {t("insp.mixed")}
            </option>
          )}
          <option value={NONE}>{plain}</option>
          {value !== undefined && !known && <option value={value}>{value}</option>}
          {FONTS_OFFERED.map(({ name }) => (
            <option key={name} value={name} style={{ fontFamily: fontStack(name) }}>
              {name}
            </option>
          ))}
          {others && <option value={OTHER}>{t("insp.fontOther")}</option>}
        </select>
      </label>
      {naming && (
        <label>
          {t("insp.fontName")}
          <input
            // Asked for a moment ago by the choice above, which it answers.
            ref={focusOnce}
            defaultValue={value}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              setNaming(false);
              const stack = fontStack(e.target.value);
              if (stack && fontName(stack) !== value) onChange(fontName(stack));
            }}
          />
        </label>
      )}
      {value !== undefined && !mixed && (
        <div className="font-note">
          {missing ? t("insp.fontMissing", { name: value }) : t("insp.fontNote")}
        </div>
      )}
    </>
  );
}
