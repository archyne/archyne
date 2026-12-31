import { NameField } from "../NameField";
import { useId, useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { useI18n, useT } from "../../i18n";
import {
  addFlow,
  cycles,
  flows,
  moveFlow,
  nodes,
  parseRows,
  readSankey,
  removeLine,
  renameNode,
  replaceFlows,
  valueOf,
  withFlow,
  writeSankey,
  type SankeyLine,
} from "../../model/sankey";
import type { SankeyNodeNode } from "../../model/types";
import { nodeColour } from "../../render/sankey";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./sankey.css";

/**
 * A sankey diagram, edited as its flows and the nodes they connect. The
 * diagram stays Mermaid's drawing on the canvas.
 *
 * A flow's ends offer the names already in use, so a typo does not quietly
 * make a second node; a node renamed in the list below is renamed in every
 * flow; each node shows what flows in and out, so a total that does not add
 * up is seen. And a flow that comes back round — which Mermaid's parser
 * accepts and its drawing then fails on — is marked, with the loop named.
 *
 * Every edit rewrites only the lines it touches (see `model/sankey.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function SankeyEditor() {
  const t = useT();
  const locale = useI18n((s) => s.locale);
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const bars = useGraphStore((s) => s.nodes);
  const lines = useMemo(() => readSankey(code), [code]);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const listId = useId();

  const commit = (next: SankeyLine[]) => void applyCode(writeSankey(next), { record: true });
  const found = flows(lines);
  const all = nodes(lines);
  const looping = cycles(lines);
  const rows = parseRows(pasted);
  const format = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 2 });
  const flowName = (k: number) => `${found[k].flow.source} → ${found[k].flow.target}`;

  return (
    <section className="inspector sankey-editor">
      <div className="panel-title">{t("sk.heading")}</div>

      {looping.size > 0 && (
        <div className="sk-warning" role="alert">
          <strong>{t("sk.loopTitle")}</strong>
          <span>{t("sk.loopBody")}</span>
          <ul>
            {found
              .filter(({ index }) => looping.has(index))
              .map(({ index, flow }) => (
                <li key={index}>
                  {flow.source} → {flow.target}
                </li>
              ))}
          </ul>
        </div>
      )}

      <datalist id={listId}>
        {all.map((n) => (
          <option key={n.name} value={n.name} />
        ))}
      </datalist>

      <div className="sk-group-title">{t("sk.flows")}</div>
      <div className="sk-scroll">
        <table className="sk-table">
          <thead>
            <tr>
              <th scope="col">{t("sk.source")}</th>
              <th scope="col">{t("sk.target")}</th>
              <th scope="col">{t("sk.value")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("xy.rowActions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {found.map(({ index, flow }, k) => {
              const loops = looping.has(index);
              const name = flowName(k);
              const end = (key: "source" | "target") => (
                <input
                  key={`${key}-${index}-${flow[key]}`}
                  list={listId}
                  aria-label={t(key === "source" ? "sk.sourceOf" : "sk.targetOf", { n: k + 1 })}
                  aria-invalid={loops || undefined}
                  defaultValue={flow[key]}
                  onBlur={(e) => {
                    if (e.target.value.trim() !== flow[key]) {
                      commit(withFlow(lines, index, { [key]: e.target.value.trim() }));
                    }
                  }}
                />
              );
              return (
                <tr key={k} className={loops ? "loops" : undefined}>
                  <td>{end("source")}</td>
                  <td>{end("target")}</td>
                  <td>
                    <input
                      key={`v-${index}-${flow.value}`}
                      className="sk-value"
                      inputMode="decimal"
                      aria-label={t("sk.valueOf", { name })}
                      aria-invalid={(valueOf(flow.value) ?? -1) < 0 || undefined}
                      defaultValue={flow.value}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== flow.value) {
                          commit(withFlow(lines, index, { value: e.target.value }));
                        }
                      }}
                    />
                  </td>
                  <td className="sk-row-actions">
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.moveUp", { name })}
                      title={t("mm.moveUp")}
                      disabled={k === 0}
                      onClick={() => commit(moveFlow(lines, index, -1))}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.moveDown", { name })}
                      title={t("mm.moveDown")}
                      disabled={k === found.length - 1}
                      onClick={() => commit(moveFlow(lines, index, 1))}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.removeRow", { name })}
                      title={t("xy.removeRow", { name })}
                      onClick={() => commit(removeLine(lines, index))}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => {
            // Onward from where the last flow went: the usual next step.
            const from = found.at(-1)?.flow.target ?? t("sk.newSource");
            commit(addFlow(lines, from, t("sk.newTarget"), "10"));
          }}
        >
          {t("sk.addFlow")}
        </button>
        <button
          type="button"
          className="mini"
          aria-expanded={pasting}
          onClick={() => setPasting(!pasting)}
        >
          {t("pie.paste")}
        </button>
      </div>

      {pasting && (
        <div className="sk-paste">
          <label>
            {t("sk.pasteLabel")}
            <textarea
              className="label-field"
              rows={6}
              value={pasted}
              placeholder={"Solar\tGrid\t40\nGrid\tHomes\t30"}
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <div className="sk-hint">{t("sk.pasteHint", { count: rows.length })}</div>
          <div className="mm-actions">
            <button
              type="button"
              className="mini"
              disabled={rows.length === 0}
              onClick={() => {
                commit(replaceFlows(lines, rows));
                setPasted("");
                setPasting(false);
              }}
            >
              {t("sk.pasteApply")}
            </button>
          </div>
        </div>
      )}

      <div className="sk-group-title">{t("sk.nodes")}</div>
      <p className="sk-hint">{t("sk.nodesHint")}</p>
      <ul className="sk-nodes">
        {all.map((n) => {
          // In and out differ only where both are drawn: a node in the middle.
          const off = n.in > 0 && n.out > 0 && Math.abs(n.in - n.out) > 1e-9;
          const bar = bars.find(
            (b): b is SankeyNodeNode => b.type === "sknode" && b.data.label === n.name,
          );
          return (
            <li key={n.name} className={`sk-node${off ? " off" : ""}`}>
              {bar && (
                <RowColour
                  name={n.name}
                  own={bar.data.own}
                  drawn={nodeColour({ colour: bar.data.colour }, paint)}
                  onPick={(own, gesture) => updateNodeData(bar.id, { own }, gesture)}
                />
              )}
              <NameField
                of={n.name}
                label={t("sk.nodeName", { name: n.name })}
                inRow=""
                value={n.name}
                give={(name) => {
                  if (all.some((other) => other.name === name)) return "taken";
                  commit(renameNode(lines, n.name, name));
                  return null;
                }}
              />
              <span className="sk-totals">
                {t("sk.inOut", { in: format(n.in), out: format(n.out) })}
                {off && (
                  <span className="sk-off">
                    {" "}
                    {t("sk.unbalanced", { diff: format(Math.abs(n.in - n.out)) })}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
