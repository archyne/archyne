import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { nameTaken } from "../../model/names";
import { NameField } from "../NameField";
import {
  coordsOf,
  evolveOf,
  placed,
  withEvolve,
  withLink,
  withTraits,
} from "../../model/kinds/wardley";
import type { FlowEdge, WlNodeNode, WlNoteNode } from "../../model/types";

/** A number field for a 0–1 coordinate, shown as written: a fraction or a percentage. */
function Coord({
  label,
  value,
  percent,
  onSet,
}: {
  label: string;
  value: number;
  percent: boolean;
  onSet: (v: number) => void;
}) {
  const shown = percent ? (value * 100).toFixed(1) : value.toFixed(2);
  return (
    <label>
      {label}
      <input
        key={`${label}-${shown}`}
        type="number"
        min={0}
        max={percent ? 100 : 1}
        step={percent ? 1 : 0.01}
        defaultValue={shown}
        onBlur={(e) => {
          const v = Number(e.target.value) / (percent ? 100 : 1);
          if (Number.isFinite(v) && e.target.value !== shown)
            onSet(Math.max(0, Math.min(1, v)));
        }}
      />
    </label>
  );
}

/**
 * A component, anchor or note in the inspector: its name, where it is
 * (visibility and evolution, as the file writes them), and for a
 * component how it is sourced, whether it has inertia and where it is
 * evolving to. Every change is its line rewritten, one step of undo.
 */
export function WlNodeFields({ node }: { node: WlNodeNode | WlNoteNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("wardley.readOnly")}</p>;
  const at = coordsOf(code, d.line);
  const role = node.type === "wlnode" ? node.data.role : "note";
  const name = d.label;
  const evolve = role === "component" ? evolveOf(code, name) : null;
  const apply = (edit: { code: string; select: string | null } | null) =>
    edit && docApply(edit);
  return (
    <>
      <NameField
        of={node.id}
        label={t(role === "note" ? "wardley.note" : "insp.name")}
        value={name}
        give={(name) => {
          if (nameTaken(useGraphStore.getState().nodes, node.id, name)) return "taken";
          updateNodeData(node.id, { label: name });
          return null;
        }}
      />
      {at && role !== "pcomp" && (
        <Coord
          label={t("wardley.visibility")}
          value={at.v}
          percent={at.percent}
          onSet={(v) => apply(placed(code, d.line, v, at.e))}
        />
      )}
      {at && (
        <Coord
          label={t("wardley.evolution")}
          value={at.e}
          percent={at.percent}
          onSet={(e) => apply(placed(code, d.line, at.v, e))}
        />
      )}
      {role === "component" && node.type === "wlnode" && (
        <>
          <label>
            {t("wardley.sourcing")}
            <select
              value={node.data.strategy}
              onChange={(e) => apply(withTraits(code, d.line, { strategy: e.target.value }))}
            >
              <option value="">{t("wardley.sourceNone")}</option>
              <option value="build">{t("wardley.build")}</option>
              <option value="buy">{t("wardley.buy")}</option>
              <option value="outsource">{t("wardley.outsource")}</option>
              <option value="market">{t("wardley.market")}</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={node.data.inertia}
              onChange={(e) => apply(withTraits(code, d.line, { inertia: e.target.checked }))}
            />
            {t("wardley.inertia")}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={evolve !== null}
              onChange={(e) =>
                apply(
                  withEvolve(
                    code,
                    name,
                    e.target.checked ? Math.min(1, (at?.e ?? 0.5) + 0.2) : null,
                  ),
                )
              }
            />
            {t("wardley.evolves")}
          </label>
          {evolve !== null && at && (
            <Coord
              label={t("wardley.evolvesTo")}
              value={evolve}
              percent={at.percent}
              onSet={(v) => apply(withEvolve(code, name, v))}
            />
          )}
        </>
      )}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("wardley.delete")}
        </button>
      </div>
    </>
  );
}

/** A link in the inspector: dashed or not, which way its flow goes, its label. */
export function WlLinkFields({ edge }: { edge: FlowEdge }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const wl = edge.data?.wl;
  if (!wl || wl.line < 0) return null;
  const apply = (edit: { code: string; select: string | null } | null) =>
    edit && docApply(edit);
  return (
    <>
      <label>
        {t("wardley.flow")}
        <select
          value={wl.flow}
          onChange={(e) =>
            apply(withLink(code, wl.line, { flow: e.target.value as typeof wl.flow }))
          }
        >
          <option value="">{t("wardley.flowNone")}</option>
          <option value="forward">{t("wardley.flowForward")}</option>
          <option value="backward">{t("wardley.flowBackward")}</option>
          <option value="bidirectional">{t("wardley.flowBoth")}</option>
        </select>
      </label>
      {!wl.flow && (
        <label className="check">
          <input
            type="checkbox"
            checked={wl.dashed}
            onChange={(e) => apply(withLink(code, wl.line, { dashed: e.target.checked }))}
          />
          {t("wardley.dashed")}
        </label>
      )}
      <label>
        {t("insp.label")}
        <input
          key={`ll-${wl.label}`}
          defaultValue={wl.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v !== wl.label) apply(withLink(code, wl.line, { label: v }));
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onEdgesChange([{ type: "remove", id: edge.id }])}
        >
          {t("wardley.deleteLink")}
        </button>
      </div>
    </>
  );
}
