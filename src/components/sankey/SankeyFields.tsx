import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { nameTaken } from "../../model/names";
import { NameField } from "../NameField";
import { valueOf } from "../../model/sankey";
import type { FlowEdge, SankeyNodeNode } from "../../model/types";
import { nodeColour, valueText } from "../../render/sankey";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./sankeyCanvas.css";

/** A value typed in, if it is one Mermaid draws: a number, not below zero. */
const typed = (text: string): string | null => {
  const v = valueOf(text);
  return v !== null && v >= 0 ? text.trim() : null;
};

/**
 * A sankey node, in the inspector: its name — every flow that names it
 * follows — what passes through it, and its flows, each with its value.
 */
export function SankeyNodeFields({ node }: { node: SankeyNodeNode }) {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const setSankeyFlow = useGraphStore((s) => s.setSankeyFlow);
  const addSankeyFlow = useGraphStore((s) => s.addSankeyFlow);
  const removeSankey = useGraphStore((s) => s.removeSankey);
  const name = (id: string) => String(nodes.find((n) => n.id === id)?.data.label ?? id);
  const theme = useCanvasTheme();
  const d = node.data;
  const touching = edges.filter((e) => e.source === node.id || e.target === node.id);
  const off = d.inflow > 0 && d.outflow > 0 && Math.abs(d.inflow - d.outflow) > 1e-9;
  return (
    <>
      <NameField
        of={node.id}
        label={t("sk.name")}
        value={d.label}
        give={(name) => {
          if (nameTaken(useGraphStore.getState().nodes, node.id, name)) return "taken";
          updateNodeData(node.id, { label: name });
          return null;
        }}
      />
      <PartColour
        own={d.own}
        drawn={nodeColour({ colour: d.colour }, theme)}
        onPick={(own, gesture) => updateNodeData(node.id, { own }, gesture)}
      />
      <p className="skc-totals">
        {t("sk.inOut", { in: valueText(d.inflow), out: valueText(d.outflow) })}
        {off && (
          <span className="skc-off">
            {" "}
            {t("sk.unbalanced", { diff: valueText(Math.abs(d.inflow - d.outflow)) })}
          </span>
        )}
      </p>
      {d.looped && (
        <p className="skc-problem" role="status">
          {t("sk.looped")}
        </p>
      )}
      <div className="skc-group-title">{t("sk.flowsOf")}</div>
      <ul className="skc-flows">
        {touching.map((e) => {
          const out = e.source === node.id;
          const other = name(out ? e.target : e.source);
          const label = out
            ? t("sk.flowTo", { name: other })
            : t("sk.flowFrom", { name: other });
          return (
            <li key={`${e.id}-${e.data?.sk?.value}`}>
              <label>
                {label}
                <input
                  inputMode="decimal"
                  defaultValue={e.data?.sk?.value ?? ""}
                  onBlur={(ev) => {
                    const v = typed(ev.target.value);
                    if (v === null) ev.target.value = e.data?.sk?.value ?? "";
                    else if (v !== e.data?.sk?.value) setSankeyFlow(e.id, { value: v });
                  }}
                />
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => addSankeyFlow({ from: node.id })}>
          {t("sk.addFlowFrom")}
        </button>
        <button type="button" className="mini" onClick={() => removeSankey([node.id])}>
          {t("sk.deleteNode")}
        </button>
      </div>
    </>
  );
}

/** A sankey flow, in the inspector: its two ends and its value. */
export function SankeyFlowFields({ edge }: { edge: FlowEdge }) {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const setSankeyFlow = useGraphStore((s) => s.setSankeyFlow);
  const removeSankey = useGraphStore((s) => s.removeSankey);
  const names = nodes.filter((n) => n.type === "sknode");
  const sk = edge.data?.sk;
  return (
    <>
      <div className="skc-pair">
        <label>
          {t("sk.source")}
          <select
            value={edge.source}
            onChange={(e) => setSankeyFlow(edge.id, { source: e.target.value })}
          >
            {names.map((n) => (
              <option key={n.id} value={n.id}>
                {String(n.data.label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("sk.target")}
          <select
            value={edge.target}
            onChange={(e) => setSankeyFlow(edge.id, { target: e.target.value })}
          >
            {names.map((n) => (
              <option key={n.id} value={n.id}>
                {String(n.data.label)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {t("sk.value")}
        <input
          key={`v-${sk?.value}`}
          inputMode="decimal"
          defaultValue={sk?.value ?? ""}
          onBlur={(e) => {
            const v = typed(e.target.value);
            if (v === null) e.target.value = sk?.value ?? "";
            else if (v !== sk?.value) setSankeyFlow(edge.id, { value: v });
          }}
        />
      </label>
      {sk?.looped && (
        <p className="skc-problem" role="status">
          {t("sk.loopedFlow")}
        </p>
      )}
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => removeSankey([edge.id])}>
          {t("sk.deleteFlow")}
        </button>
      </div>
    </>
  );
}
