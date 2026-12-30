import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { coord, readQuadrant } from "../../model/quadrant";
import { placed } from "../../model/kinds/quadrant";
import type { QdPointNode } from "../../model/types";
import { qdColours } from "../../render/quadrant";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/**
 * A point in the inspector: its name, and where it is — 0 to 1 across and
 * up, as Mermaid's lexer takes them. Every change is its line rewritten.
 */
export function QdPointFields({ node }: { node: QdPointNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const paint = useCanvasTheme();
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("quadrant.readOnly")}</p>;
  const line = readQuadrant(code)[d.line];
  const x = line?.kind === "point" ? (coord(line.x) ?? 0.5) : 0.5;
  const y = line?.kind === "point" ? (coord(line.y) ?? 0.5) : 0.5;
  const number = (label: string, value: number, set: (v: number) => void) => (
    <label>
      {label}
      <input
        key={`${label}-${value}`}
        type="number"
        min={0}
        max={1}
        step={0.01}
        defaultValue={value}
        onBlur={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v !== value) set(v);
        }}
      />
    </label>
  );
  const apply = (edit: { code: string; select: string | null } | null) =>
    edit && docApply(edit);
  return (
    <>
      <label>
        {t("qd.point")}
        <input
          key={`n-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      {number(t("quadrant.x"), x, (v) => apply(placed(code, d.line, v, y)))}
      {number(t("quadrant.y"), y, (v) => apply(placed(code, d.line, x, v)))}
      <PartColour
        own={d.own}
        drawn={d.fill || qdColours(paint).point}
        onPick={(own, gesture) => updateNodeData(node.id, { own }, gesture)}
      />
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("qd.delete", { name: d.label })}
        </button>
      </div>
    </>
  );
}
