import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { nameTaken } from "../../model/names";
import { NameField } from "../NameField";
import { move, withValue } from "../../model/kinds/pie";
import { readPie } from "../../model/pie";
import { PLACES } from "../../model/partColours";
import type { PiSliceNode } from "../../model/types";
import { piColour } from "../../render/pie";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/** A slice in the inspector: its label, its value as written, moved round the pie, deleted. */
export function PiSliceFields({ node }: { node: PiSliceNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const paint = useCanvasTheme();
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("piec.readOnly")}</p>;
  const line = readPie(code)[d.line];
  const value = line?.kind === "slice" ? line.value : String(d.value);
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  return (
    <>
      <NameField
        of={node.id}
        label={t("pie.slice")}
        value={d.label}
        give={(name) => {
          if (nameTaken(useGraphStore.getState().nodes, node.id, name)) return "taken";
          updateNodeData(node.id, { label: name });
          return null;
        }}
      />
      <label>
        {t("pie.valueOf", { name: d.label })}
        <input
          key={`v-${value}`}
          type="number"
          min={0}
          defaultValue={value}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v === value) return;
            const edit = withValue(code, d.line, v);
            if (edit) docApply(edit);
          }}
        />
      </label>
      {/* Mermaid has colours for so many slices, and starts over. */}
      {d.colour < PLACES && (
        <PartColour
          own={d.own}
          drawn={piColour(d.colour, paint)}
          onPick={(own, gesture) => updateNodeData(node.id, { own }, gesture)}
        />
      )}
      <p className="fam-hint">{t("piec.share", { share: d.share || "<1%" })}</p>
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
          {t("pie.delete", { name: d.label })}
        </button>
      </div>
    </>
  );
}
