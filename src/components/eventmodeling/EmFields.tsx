import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import { attached, editable, moveFrame, NEXT_ENTITY } from "../../model/kinds/eventmodeling";
import { EM_COLOURS, type EmEntity } from "../../render/eventmodeling";
import type { EmFrameData, EmFrameNode, FlowEdge } from "../../model/types";
import "./eventmodeling.css";

/** The kinds of frame, in the order of their lanes. */
const EM_KINDS: Array<[EmEntity, MessageKey]> = [
  ["ui", "em.ui"],
  ["pcr", "em.pcr"],
  ["cmd", "em.cmd"],
  ["rmo", "em.rmo"],
  ["evt", "em.evt"],
];

const kindKey = (e: EmEntity) => EM_KINDS.find(([k]) => k === e)![1];

/**
 * A frame in the inspector: its name, its kind, whether it starts afresh,
 * its data, and what can happen next from it — the frame that usually
 * follows, added after it — or to it: moved along the timeline, deleted.
 */
export function EmFrameFields({ node }: { node: EmFrameNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const emApply = useGraphStore((s) => s.emApply);
  const emAdd = useGraphStore((s) => s.emAdd);
  const d = node.data;
  if (!editable(code)) return <p className="em-hint">{t("em.readOnly")}</p>;
  const back = moveFrame(code, d.line, -1);
  const on = moveFrame(code, d.line, 1);
  const { notes, scenarios } = attached(code, d.fid);
  const set = (patch: Partial<EmFrameData>) => updateNodeData(node.id, patch);
  const next = NEXT_ENTITY[d.entity];
  return (
    <>
      <label>
        {t("em.name")}
        <input
          key={`l-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== d.label) set({ label: v });
          }}
        />
      </label>
      <p className="em-hint">{t("em.nameHint")}</p>
      <label>
        {t("em.kind")}
        <select value={d.entity} onChange={(e) => set({ entity: e.target.value as EmEntity })}>
          {EM_KINDS.map(([k, key]) => (
            <option key={k} value={k}>
              {t(key)}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={d.reset}
          onChange={(e) => set({ reset: e.target.checked })}
        />
        {t("em.reset")}
      </label>
      {d.dataRef ? (
        <p className="em-hint">{t("em.dataBlock", { name: d.dataRef })}</p>
      ) : (
        <label>
          {t("em.data")}
          <input
            key={`d-${d.inline ?? ""}`}
            defaultValue={d.inline ?? ""}
            placeholder='"sku": "A-1"'
            spellCheck={false}
            onBlur={(e) => {
              const v = e.target.value.replace(/\n/g, " ").trim();
              if (v !== (d.inline ?? "")) set({ inline: v });
            }}
          />
        </label>
      )}
      <p className="em-hint">
        {t("em.id", { id: d.fid })}
        {notes + scenarios > 0 &&
          " · " + t("em.attached", { notes: String(notes), scenarios: String(scenarios) })}
      </p>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => emAdd(next)}>
          {t("em.addNext", { kind: t(kindKey(next)) })}
        </button>
      </div>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && emApply(back)}
        >
          {t("em.earlier")}
        </button>
        <button type="button" className="mini" disabled={!on} onClick={() => on && emApply(on)}>
          {t("em.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("em.delete")}
        </button>
      </div>
    </>
  );
}

/** A relation written with `->>`: what it says, and taking it out. */
export function EmRelationFields({ edge }: { edge: FlowEdge }) {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const fid = (id: string) => String(nodes.find((n) => n.id === id)?.data.fid ?? "");
  return (
    <>
      <p className="em-hint">{t("em.relation", { from: fid(edge.source) })}</p>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onEdgesChange([{ type: "remove", id: edge.id }])}
        >
          {t("em.deleteRelation")}
        </button>
      </div>
    </>
  );
}

/** With nothing picked: what the colours are, and how the model is drawn. */
export function EmMeta() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const emAdd = useGraphStore((s) => s.emAdd);
  const ok = editable(code);
  return (
    <section className="inspector">
      <div className="panel-title">{t("kind.eventmodeling")}</div>
      {ok ? (
        <div className="em-kinds">
          {EM_KINDS.map(([k, key]) => (
            <button key={k} type="button" className="mini" onClick={() => emAdd(k)}>
              <span
                className="em-swatch"
                style={{ background: EM_COLOURS[k].fill, borderColor: EM_COLOURS[k].stroke }}
              />
              {t(key)}
            </button>
          ))}
        </div>
      ) : (
        <p className="em-hint">{t("em.readOnly")}</p>
      )}
      <p className="em-hint">{t("em.hint")}</p>
    </section>
  );
}
