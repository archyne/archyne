import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { move, rdCurveId, withValue } from "../../model/kinds/radar";
import { PLACES } from "../../model/partColours";
import { curves, readRadar, withCurve, writeRadar } from "../../model/radar";
import type { RdCurveNode, RdPointNode } from "../../model/types";
import { rdColour } from "../../render/radar";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/** The colour of a curve, from the curve or from a point on it. */
function CurveColour({ curve, own }: { curve: number; own?: string }) {
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const paint = useCanvasTheme();
  if (curve >= PLACES) return null;
  return (
    <PartColour
      own={own}
      drawn={rdColour(curve, paint)}
      onPick={(own, gesture) => updateNodeData(rdCurveId(curve), { own }, gesture)}
    />
  );
}

/** A curve's point in the inspector: its value, its axis and curve named, the axis moved or deleted. */
export function RdPointFields({ node }: { node: RdPointNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("rdc.readOnly")}</p>;
  const lines = readRadar(code);
  const c = curves(lines)[d.curve];
  if (!c) return null;
  const value = c.values[d.axis] ?? String(d.value);
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  return (
    <>
      <label>
        {t("rdc.valueOn", { curve: d.curveLabel, axis: d.label })}
        <input
          key={`v-${value}`}
          type="number"
          min={0}
          step="any"
          defaultValue={value}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v === value) return;
            const edit = withValue(code, d.curve, d.axis, v);
            if (edit) docApply(edit);
          }}
        />
      </label>
      <p className="fam-hint">{t("rdc.drag")}</p>
      <label>
        {t("rd.axis")}
        <input
          key={`a-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <label>
        {t("rdc.curve")}
        <input
          key={`c-${d.curveLabel}`}
          defaultValue={d.curveLabel}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.curveLabel)
              docApply({
                code: writeRadar(withCurve(lines, d.curve, { label: v })),
                select: node.id,
              });
          }}
        />
      </label>
      <CurveColour curve={d.curve} own={d.own} />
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
          {t("rdc.deleteAxis", { name: d.label })}
        </button>
      </div>
    </>
  );
}

/** A curve in the inspector: its name, deleted. */
export function RdCurveFields({ node }: { node: RdCurveNode }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("rdc.readOnly")}</p>;
  return (
    <>
      <label>
        {t("rdc.curve")}
        <input
          key={`c-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <CurveColour curve={d.curve} own={d.own} />
      <p className="fam-hint">{t("rdc.curveHint")}</p>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("rdc.deleteCurve", { name: d.label })}
        </button>
      </div>
    </>
  );
}
