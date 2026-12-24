import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { move, withFieldEdit } from "../../model/kinds/packet";
import type { PkBlockNode } from "../../model/types";

/**
 * A field in the inspector: its label and how many bits wide it is — the
 * bit numbers after it follow — and moving it one place along the packet
 * or deleting it.
 */
export function PkBlockFields({ node }: { node: PkBlockNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("packet.readOnly")}</p>;
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  return (
    <>
      <label>
        {t("pk.field")}
        <input
          key={`l-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) docApply(withFieldEdit(code, d.line, { label: v }));
          }}
        />
      </label>
      <label>
        {t("pk.width")}
        <input
          key={`w-${d.bits}`}
          type="number"
          min={1}
          step={1}
          defaultValue={d.bits}
          onBlur={(e) => {
            const v = Math.round(Number(e.target.value));
            if (v >= 1 && v !== d.bits) docApply(withFieldEdit(code, d.line, { width: v }));
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && docApply(back)}
        >
          {t("em.earlier")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!on}
          onClick={() => on && docApply(on)}
        >
          {t("em.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: `pk${d.line}` }])}
        >
          {t("packet.delete")}
        </button>
      </div>
    </>
  );
}
