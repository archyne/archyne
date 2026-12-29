import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { sizeOf, withArea } from "../../model/kinds/venn";
import type { VnAreaNode } from "../../model/types";
import { vnColour } from "../../render/venn";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/**
 * A set or a union in the inspector: its label, its size (the layout's
 * weight for it; Mermaid's own when left empty), the sets a union joins,
 * and deleting it — a set with every union that names it.
 */
export function VnAreaFields({ node }: { node: VnAreaNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const paint = useCanvasTheme();
  const d = node.data;
  if (d.line < 0) return <p className="fam-hint">{t("venn.readOnly")}</p>;
  const size = sizeOf(code, d.line) ?? "";
  return (
    <>
      <label>
        {t("venn.label")}
        <input
          key={`l-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <label>
        {t("venn.size")}
        <input
          key={`s-${size}`}
          type="number"
          min={0}
          defaultValue={size}
          placeholder={String(Math.round(d.size * 100) / 100)}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v === size || (v !== "" && !Number.isFinite(Number(v)))) return;
            const edit = withArea(code, d.line, { size: v === "" ? null : v });
            if (edit) docApply(edit);
          }}
        />
      </label>
      {node.type === "vnunion" && (
        <p className="fam-hint">{t("venn.of", { sets: d.sets.join(", ") })}</p>
      )}
      <PartColour
        own={d.own}
        drawn={d.colour || vnColour(d.hue, paint)}
        onPick={(own, gesture) => updateNodeData(node.id, { own }, gesture)}
      />
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("venn.delete")}
        </button>
      </div>
    </>
  );
}
