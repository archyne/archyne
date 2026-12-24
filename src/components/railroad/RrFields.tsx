import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { add, move, withDefinition } from "../../model/kinds/railroad";
import type { RrRuleNode } from "../../model/types";
import "./railroad.css";

/**
 * A rule in the inspector: its name — renamed wherever a `nonterminal`
 * names it — its definition as written, and moving, adding after and
 * deleting. A dialect's rules are edited in the code.
 */
export function RrRuleFields({ node }: { node: RrRuleNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("railroad.readOnly")}</p>;
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  const apply = (edit: { code: string; select: string | null } | null) =>
    edit && docApply(edit);
  return (
    <>
      <label>
        {t("railroad.name")}
        <input
          key={`n-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== d.label && /^[A-Z_a-z][\w-]*$/.test(v))
              updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <label>
        {t("railroad.definition")}
        <textarea
          key={`d-${d.definition}`}
          className="rr-definition"
          defaultValue={d.definition}
          spellCheck={false}
          onBlur={(e) => {
            if (e.target.value.trim() !== d.definition)
              apply(withDefinition(code, d.index, e.target.value));
          }}
        />
      </label>
      <p className="fam-hint">{t("railroad.definitionHint")}</p>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => apply(add(code, node, "next"))}>
          {t("tm.addAfter")}
        </button>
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
