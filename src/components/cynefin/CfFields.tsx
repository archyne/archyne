import { useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import { addTransition, move, removeLine, transitionsOf } from "../../model/kinds/cynefin";
import { CF_DOMAINS, type CfDomain } from "../../render/cynefin";
import type { CfItemNode } from "../../model/types";
import "./cynefin.css";

const domainKey = (d: CfDomain) => `cynefin.${d}` as MessageKey;

/** An item in the inspector: its words, its domain, moved among its domain's items, deleted. */
export function CfItemFields({ node }: { node: CfItemNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("cynefin.readOnly")}</p>;
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  return (
    <>
      <label>
        {t("cynefin.item")}
        <input
          key={`l-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <p className="fam-hint">{t("cynefin.inDomain", { domain: t(domainKey(d.domain)) })}</p>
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
          {t("tm.delete")}
        </button>
      </div>
    </>
  );
}

/** With nothing picked: the transitions between domains, each deleted, and one added. */
export function CfMeta() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const [from, setFrom] = useState<CfDomain>("complex");
  const [to, setTo] = useState<CfDomain>("complicated");
  const [label, setLabel] = useState("");
  const list = transitionsOf(code);
  const select = (value: CfDomain, set: (d: CfDomain) => void, labelKey: MessageKey) => (
    <label>
      {t(labelKey)}
      <select value={value} onChange={(e) => set(e.target.value as CfDomain)}>
        {CF_DOMAINS.map((d) => (
          <option key={d} value={d}>
            {t(domainKey(d))}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="inspector">
      <div className="panel-title">{t("cynefin.transitions")}</div>
      {list.length ? (
        <ul className="cf-transitions">
          {list.map((x) => (
            <li key={x.line}>
              <span>
                {t(domainKey(x.from))} → {t(domainKey(x.to))}
                {x.label ? ` · ${x.label}` : ""}
              </span>
              <button
                type="button"
                className="mini"
                aria-label={t("cynefin.removeTransition", {
                  from: t(domainKey(x.from)),
                  to: t(domainKey(x.to)),
                })}
                onClick={() => void applyCode(removeLine(code, x.line), { record: true })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="fam-hint">{t("cynefin.noTransitions")}</p>
      )}
      {select(from, setFrom, "cynefin.from")}
      {select(to, setTo, "cynefin.to")}
      <label>
        {t("cynefin.why")}
        <input value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={from === to}
          onClick={() => {
            void applyCode(addTransition(code, from, to, label), { record: true });
            setLabel("");
          }}
        >
          {t("cynefin.addTransition")}
        </button>
      </div>
      <p className="fam-hint">{t("cynefin.hint")}</p>
    </section>
  );
}
