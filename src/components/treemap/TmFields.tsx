import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { add, inside, move, withValue } from "../../model/kinds/treemap";
import type { TmBoxNode } from "../../model/types";
import { tmColour } from "../../render/treemap";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/**
 * A section or leaf in the inspector: its name, a leaf's value, and what
 * can happen next from it — a part inside, one after — or to it: moved
 * past its sibling, deleted with what it holds.
 */
export function TmBoxFields({ node }: { node: TmBoxNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const paint = useCanvasTheme();
  const d = node.data;
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  const apply = (edit: { code: string; select: string | null } | null) =>
    edit && docApply(edit);
  return (
    <>
      <label>
        {t("treemap.name")}
        <input
          key={`n-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      {d.value !== null && (
        <label>
          {t("treemap.value")}
          <input
            key={`v-${d.value}`}
            type="number"
            min={0}
            defaultValue={d.value}
            onBlur={(e) => {
              const v = Number(e.target.value);
              if (e.target.value !== "" && Number.isFinite(v) && v >= 0 && v !== d.value) {
                apply(withValue(code, d.line, v));
              }
            }}
          />
        </label>
      )}
      <PartColour
        own={d.own}
        // A leaf in no section has none until it is given one.
        drawn={d.colour < 0 ? "#888888" : tmColour(d.colour, paint)}
        onPick={(own, gesture) => updateNodeData(node.id, { own }, gesture)}
      />
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => apply(inside(code, node))}>
          {t("tm.addInside")}
        </button>
        <button type="button" className="mini" onClick={() => apply(add(code, node, "next"))}>
          {t("tm.addAfter")}
        </button>
      </div>
      <div className="mm-actions">
        <button type="button" className="mini" disabled={!back} onClick={() => apply(back)}>
          {t("tm.earlier")}
        </button>
        <button type="button" className="mini" disabled={!on} onClick={() => apply(on)}>
          {t("tm.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("tm.delete")}
        </button>
      </div>
    </>
  );
}
