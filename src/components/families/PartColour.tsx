import { useId } from "react";
import { useT } from "../../i18n";
import { SWATCHES } from "../swatches";
import "./partColour.css";

/** One gesture, however many colours the picker is dragged through. */
const PICKING = { burst: "own" };

interface Props {
  /** The colour it was given, where it was given one, and the one it is drawn in without. */
  own?: string;
  drawn: string;
  /** Another one, or none of its own. */
  onPick: (colour: string | undefined, gesture?: { burst: string }) => void;
}

function Picker({ own, drawn, onPick, label }: Props & { label?: string }) {
  const swatches = useId();
  return (
    <>
      <datalist id={swatches}>
        {SWATCHES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <input
        type="color"
        list={swatches}
        aria-label={label}
        title={label}
        value={own ?? drawn}
        onChange={(e) => onPick(e.target.value, PICKING)}
      />
    </>
  );
}

/** The colour of the part picked. */
export function PartColour({
  label,
  ...colour
}: Props & {
  /** What it is the colour of, where that is not the thing picked. */ label?: string;
}) {
  const t = useT();
  return (
    <div className="color-row">
      <label>
        {label ?? t("insp.lineColour")}
        <Picker {...colour} />
      </label>
      {colour.own && (
        <button type="button" className="mini" onClick={() => colour.onPick(undefined)}>
          {t("insp.reset")}
        </button>
      )}
    </div>
  );
}

/** The colour of the part a row of a table is about, called `name` there. */
export function RowColour({ name, ...colour }: Props & { name: string }) {
  const t = useT();
  return (
    <span className="row-colour">
      <Picker {...colour} label={t("insp.colourOf", { name })} />
      {colour.own && (
        <button
          type="button"
          className="mini"
          aria-label={`${t("insp.reset")}: ${t("insp.colourOf", { name })}`}
          title={t("insp.reset")}
          onClick={() => colour.onPick(undefined)}
        >
          ↺
        </button>
      )}
    </span>
  );
}
