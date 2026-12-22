import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { moveNode, withEffect } from "../../model/kinds/ishikawa";
import type { IkNodeNode } from "../../model/types";
import "./ishikawa.css";

/**
 * The effect, a category or a cause, in the inspector: its text, and what
 * can happen next from it — a cause inside it, a node after it — or to it:
 * moved past its sibling, deleted with all under it.
 */
export function IkNodeFields({ node }: { node: IkNodeNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const ikApply = useGraphStore((s) => s.ikApply);
  const ikAdd = useGraphStore((s) => s.ikAdd);
  const d = node.data;
  const head = d.depth === 0;
  const back = head ? null : moveNode(code, d.line, -1);
  const on = head ? null : moveNode(code, d.line, 1);
  return (
    <>
      <label>
        {t(head ? "ik.effect" : d.depth === 1 ? "ik.category" : "ik.cause")}
        <input
          key={`l-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => ikAdd("inside")}>
          {t(head ? "ik.addCategory" : "ik.addCause")}
        </button>
        {!head && (
          <button type="button" className="mini" onClick={() => ikAdd("after")}>
            {t("ik.addAfter")}
          </button>
        )}
      </div>
      {!head && (
        <div className="mm-actions">
          <button
            type="button"
            className="mini"
            disabled={!back}
            onClick={() => back && ikApply(back)}
          >
            {t("ik.earlier")}
          </button>
          <button
            type="button"
            className="mini"
            disabled={!on}
            onClick={() => on && ikApply(on)}
          >
            {t("ik.later")}
          </button>
          <button
            type="button"
            className="mini"
            onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
          >
            {t("ik.delete")}
          </button>
        </div>
      )}
    </>
  );
}

/** With nothing picked: the effect, which is the diagram's subject, and a first category. */
export function IkMeta() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const nodes = useGraphStore((s) => s.nodes);
  const ikApply = useGraphStore((s) => s.ikApply);
  const ikAdd = useGraphStore((s) => s.ikAdd);
  const head = nodes.find((n): n is IkNodeNode => n.type === "iknode" && n.data.depth === 0);
  const effect = head?.data.label ?? "";
  return (
    <section className="inspector">
      <div className="panel-title">{t("kind.ishikawa")}</div>
      <label>
        {t("ik.effect")}
        <input
          key={`e-${effect}`}
          defaultValue={effect}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== effect) ikApply(withEffect(code, v));
          }}
        />
      </label>
      {head && (
        <div className="mm-actions">
          <button type="button" className="mini" onClick={() => ikAdd("inside")}>
            {t("ik.addCategory")}
          </button>
        </div>
      )}
      <p className="ik-hint">{t("ik.hint")}</p>
    </section>
  );
}
