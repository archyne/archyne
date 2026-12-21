import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { relationsBetween } from "../../model/kinds/usecase";
import type { FlowEdge, UcActorNode, UcCaseNode } from "../../model/types";
import "./usecase.css";

/**
 * An actor or a use case, in the inspector: its name, and a use case's
 * shape. The text it came from is edited where it is written (see
 * `kinds/usecase.ts`).
 */
export function UsecaseNodeFields({ node }: { node: UcActorNode | UcCaseNode }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const label = node.data.label;
  return (
    <>
      <label>
        {t("uc.name")}
        <input
          key={`n-${label}`}
          defaultValue={label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v && v !== label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      {node.type === "uccase" && (
        <label>
          {t("uc.shape")}
          <select
            value={node.data.shape}
            onChange={(e) => updateNodeData(node.id, { shape: e.target.value })}
          >
            <option value="ellipse">{t("uc.ellipse")}</option>
            <option value="rect">{t("uc.rect")}</option>
          </select>
        </label>
      )}
      {node.type === "ucactor" && node.data.actorType !== "normal" && (
        <p className="uc-note">{t(`uc.actor.${node.data.actorType}` as "uc.actor.hollow")}</p>
      )}
    </>
  );
}

const ARROW_KEYS = [
  [0, "uc.arrow.to"],
  [1, "uc.arrow.from"],
  [2, "uc.arrow.none"],
  [3, "uc.arrow.circle"],
  [4, "uc.arrow.cross"],
] as const;

/**
 * A relationship, in the inspector: what kind it is — only what Mermaid
 * takes between its two ends — an association's head and label, and
 * deleting it.
 */
export function UsecaseLinkFields({ edge }: { edge: FlowEdge }) {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const updateEdgeData = useGraphStore((s) => s.updateEdgeData);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const uc = edge.data?.uc;
  if (!uc || uc.rel === "note") return null;
  const allowed = relationsBetween(
    nodes.find((n) => n.id === edge.source),
    nodes.find((n) => n.id === edge.target),
  );
  const label = edge.data?.label ?? "";
  return (
    <>
      <label>
        {t("uc.relation")}
        <select
          value={uc.rel}
          onChange={(e) =>
            updateEdgeData(edge.id, {
              // Only an association carries a label of its own.
              label: "",
              uc: { rel: e.target.value as typeof uc.rel, arrowType: 0 },
            })
          }
        >
          {[...new Set([...allowed, uc.rel])].map((r) => (
            <option key={r} value={r}>
              {t(`uc.rel.${r}` as "uc.rel.association")}
            </option>
          ))}
        </select>
      </label>
      {uc.rel === "association" && (
        <>
          <label>
            {t("uc.head")}
            <select
              value={uc.arrowType}
              onChange={(e) =>
                updateEdgeData(edge.id, { uc: { ...uc, arrowType: Number(e.target.value) } })
              }
            >
              {ARROW_KEYS.map(([n, key]) => (
                <option key={n} value={n}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("uc.label")}
            <input
              key={`l-${label}`}
              defaultValue={label}
              onBlur={(e) => {
                const v = e.target.value.replace(/\n/g, " ").trim();
                if (v !== label) updateEdgeData(edge.id, { label: v });
              }}
            />
          </label>
        </>
      )}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onEdgesChange([{ type: "remove", id: edge.id }])}
        >
          {t("uc.deleteLink")}
        </button>
      </div>
    </>
  );
}
