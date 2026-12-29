import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { move, withValue, type XyDoc } from "../../model/kinds/xychart";
import { readXy, withSeries, writeXy, type SeriesKind } from "../../model/xychart";
import type { XyBarNode, XyPictureData, XyPointNode } from "../../model/types";
import { xyColour } from "../../render/xychart";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/**
 * A bar or a point in the inspector: its category, its value as written,
 * its series' name and kind; moved along the axis, deleted with its row.
 */
export function XyValueFields({ node }: { node: XyBarNode | XyPointNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const picture = useGraphStore((s) => s.nodes.find((n) => n.type === "xypicture"));
  const paint = useCanvasTheme();
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("xyc.readOnly")}</p>;
  const lines = readXy(code);
  // The file it was read from: a colour being picked moves the lines of the
  // file before the chart is read again, and the picker must not go meanwhile.
  const s = readXy((d.doc as XyDoc).code)[d.line];
  if (s?.kind !== "series") return null;
  const value = s.values[d.row] ?? String(d.value);
  const name = s.name || t("xy.seriesN", { n: String(d.plot + 1) });
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  const series = (patch: { name?: string; type?: SeriesKind }) =>
    docApply({ code: writeXy(withSeries(lines, d.line, patch)), select: node.id });
  return (
    <>
      {d.named && (
        <label>
          {t("xy.category")}
          <input
            key={`c-${d.label}`}
            defaultValue={d.label}
            onBlur={(e) => {
              const v = e.target.value.replace(/\n/g, " ").trim();
              if (v && v !== d.label) updateNodeData(node.id, { label: v });
            }}
          />
        </label>
      )}
      <label>
        {t("xyc.valueIn", { series: name, category: d.label })}
        <input
          key={`v-${value}`}
          type="number"
          step="any"
          defaultValue={value}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v === value) return;
            const edit = withValue(code, d.line, d.row, v);
            if (edit) docApply(edit);
          }}
        />
      </label>
      <p className="fam-hint">{t("xyc.drag")}</p>
      <label>
        {t("xyc.series")}
        <input
          key={`s-${s.name}`}
          defaultValue={s.name}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v !== s.name) series({ name: v });
          }}
        />
      </label>
      <label>
        {t("xy.seriesKind", { name })}
        <select value={s.type} onChange={(e) => series({ type: e.target.value as SeriesKind })}>
          <option value="bar">{t("xy.bar")}</option>
          <option value="line">{t("xy.line")}</option>
        </select>
      </label>
      {picture && (
        <PartColour
          own={d.own}
          drawn={xyColour(d.plot, paint)}
          onPick={(colour, gesture) => {
            const own = [...((picture.data as XyPictureData).own ?? [])];
            own[d.plot] = colour;
            updateNodeData(picture.id, { own }, gesture);
          }}
        />
      )}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && docApply(back)}
        >
          {t("tm.earlier")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!on}
          onClick={() => on && docApply(on)}
        >
          {t("tm.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("xy.removeRow", { name: d.label })}
        </button>
      </div>
    </>
  );
}
