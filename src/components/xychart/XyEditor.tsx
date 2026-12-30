import { useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import {
  addRow,
  addSeries,
  axis,
  isHorizontal,
  moveRow,
  parseTable,
  readXy,
  removeRow,
  removeSeries,
  replaceTable,
  rowCount,
  series,
  title,
  withAxis,
  withCategory,
  withCell,
  withHorizontal,
  withSeries,
  withTitle,
  writeXy,
  type SeriesKind,
  type XyLine,
} from "../../model/xychart";
import type { XyPictureNode } from "../../model/types";
import { xyColour } from "../../render/xychart";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./xychart.css";

/**
 * An XY chart's data, edited as the table it is: a row per category, a
 * column per series, each series bars or a line. Enter moves down a column
 * as a spreadsheet does, and a table copied from one replaces the data in
 * one go. The chart stays Mermaid's drawing on the canvas.
 *
 * Every edit rewrites only the lines it touches (see `model/xychart.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function XyEditor() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const picture = useGraphStore((s) =>
    s.nodes.find((n): n is XyPictureNode => n.type === "xypicture"),
  );
  const lines = useMemo(() => readXy(code), [code]);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");

  const commit = (next: XyLine[]) => void applyCode(writeXy(next), { record: true });
  const found = series(lines);
  const x = axis(lines, "x");
  const y = axis(lines, "y");
  const rows = rowCount(lines);
  const table = parseTable(pasted);
  const rowName = (r: number) => x.categories?.[r] || t("xy.rowN", { n: r + 1 });
  const seriesName = (k: number) => found[k]?.series.name || t("xy.seriesN", { n: k + 1 });

  /** Enter: commit (by leaving the field) and go to the same column a row down. */
  const down = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const { row, col } = e.currentTarget.dataset;
    const next = document.querySelector<HTMLInputElement>(
      `.xy-table input[data-row="${Number(row) + 1}"][data-col="${col}"]`,
    );
    // Selected, as a spreadsheet selects the cell it moves to: typing replaces it.
    if (next) {
      next.focus();
      next.select();
    } else e.currentTarget.blur();
  };

  const field = (label: string, value: string, write: (v: string) => XyLine[]) => (
    <label>
      {label}
      <input
        key={`${label}-${value}`}
        defaultValue={value}
        onBlur={(e) => {
          if (e.target.value.trim() !== value) commit(write(e.target.value));
        }}
      />
    </label>
  );

  return (
    <section className="inspector xy-editor">
      <div className="panel-title">{t("xy.heading")}</div>
      {field(t("insp.title"), title(lines), (v) => withTitle(lines, v))}
      <label className="check">
        <input
          type="checkbox"
          checked={isHorizontal(lines)}
          onChange={(e) => commit(withHorizontal(lines, e.target.checked))}
        />
        {t("xy.horizontal")}
      </label>

      <div className="xy-scroll">
        <table className="xy-table">
          <thead>
            <tr>
              <th scope="col">{x.title || t("xy.category")}</th>
              {found.map(({ index, series: s }, k) => (
                <th key={`${k}-${s.raw}`} scope="col">
                  <div className="xy-series-head">
                    <select
                      aria-label={t("xy.seriesKind", { name: seriesName(k) })}
                      value={s.type}
                      onChange={(e) =>
                        commit(withSeries(lines, index, { type: e.target.value as SeriesKind }))
                      }
                    >
                      <option value="bar">{t("xy.bar")}</option>
                      <option value="line">{t("xy.line")}</option>
                    </select>
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.removeSeries", { name: seriesName(k) })}
                      title={t("xy.removeSeries", { name: seriesName(k) })}
                      onClick={() => commit(removeSeries(lines, index))}
                    >
                      ×
                    </button>
                  </div>
                  <div className="xy-series-head">
                    {picture?.data.editable && (
                      <RowColour
                        name={seriesName(k)}
                        own={picture.data.own?.[k]}
                        drawn={xyColour(k, paint)}
                        onPick={(colour, gesture) => {
                          const own = [...(picture.data.own ?? [])];
                          own[k] = colour;
                          updateNodeData(picture.id, { own }, gesture);
                        }}
                      />
                    )}
                    <input
                      className="xy-series-name"
                      aria-label={t("xy.seriesName", { n: k + 1 })}
                      placeholder={t("xy.seriesN", { n: k + 1 })}
                      defaultValue={s.name}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== s.name) {
                          commit(withSeries(lines, index, { name: e.target.value.trim() }));
                        }
                      }}
                    />
                  </div>
                </th>
              ))}
              <th scope="col">
                <span className="visually-hidden">{t("xy.rowActions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th scope="row">
                  {x.categories ? (
                    <input
                      key={`c${r}-${x.categories[r]}`}
                      data-row={r}
                      data-col={-1}
                      aria-label={t("xy.categoryN", { n: r + 1 })}
                      defaultValue={x.categories[r]}
                      onKeyDown={down}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== x.categories![r]) {
                          commit(withCategory(lines, r, e.target.value));
                        }
                      }}
                    />
                  ) : (
                    <span className="xy-row-number">{r + 1}</span>
                  )}
                </th>
                {found.map(({ index, series: s }, k) => (
                  <td key={k}>
                    <input
                      key={`v${r}-${k}-${s.values[r] ?? ""}`}
                      className="xy-cell"
                      inputMode="decimal"
                      data-row={r}
                      data-col={k}
                      aria-label={t("xy.cell", { series: seriesName(k), row: rowName(r) })}
                      defaultValue={s.values[r] ?? ""}
                      onKeyDown={down}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== (s.values[r] ?? "")) {
                          commit(withCell(lines, index, r, e.target.value));
                        }
                      }}
                    />
                  </td>
                ))}
                <td className="xy-row-actions">
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("xy.moveUp", { name: rowName(r) })}
                    title={t("mm.moveUp")}
                    disabled={r === 0}
                    onClick={() => commit(moveRow(lines, r, -1))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("xy.moveDown", { name: rowName(r) })}
                    title={t("mm.moveDown")}
                    disabled={r === rows - 1}
                    onClick={() => commit(moveRow(lines, r, 1))}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("xy.removeRow", { name: rowName(r) })}
                    title={t("xy.removeRow", { name: rowName(r) })}
                    onClick={() => commit(removeRow(lines, r))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => commit(addRow(lines, rows - 1, t("xy.newRow")))}
        >
          {t("xy.addRow")}
        </button>
        <button type="button" className="mini" onClick={() => commit(addSeries(lines, "bar"))}>
          {t("xy.addBar")}
        </button>
        <button type="button" className="mini" onClick={() => commit(addSeries(lines, "line"))}>
          {t("xy.addLine")}
        </button>
        <button
          type="button"
          className="mini"
          aria-expanded={pasting}
          onClick={() => setPasting(!pasting)}
        >
          {t("xy.paste")}
        </button>
      </div>

      {pasting && (
        <div className="xy-paste">
          <label>
            {t("xy.pasteLabel")}
            <textarea
              className="label-field"
              rows={6}
              value={pasted}
              placeholder={"Month\tRevenue\tCost\nJan\t10\t4\nFeb\t12\t5"}
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <div className="xy-paste-hint">
            {t("xy.pasteHint", {
              rows: table?.categories.length ?? 0,
              cols: table?.columns.length ?? 0,
            })}
          </div>
          <div className="mm-actions">
            <button
              type="button"
              className="mini"
              disabled={!table}
              onClick={() => {
                commit(replaceTable(lines, table!));
                setPasted("");
                setPasting(false);
              }}
            >
              {t("xy.pasteApply")}
            </button>
          </div>
        </div>
      )}

      <div className="xy-group-title">{t("xy.axes")}</div>
      {field(t("xy.xTitle"), x.title, (v) => withAxis(lines, "x", { title: v }))}
      {!x.categories && (
        <div className="xy-pair">
          {field(t("xy.xMin"), x.min, (v) => withAxis(lines, "x", { min: v }))}
          {field(t("xy.xMax"), x.max, (v) => withAxis(lines, "x", { max: v }))}
        </div>
      )}
      {field(t("xy.yTitle"), y.title, (v) => withAxis(lines, "y", { title: v }))}
      <div className="xy-pair">
        {field(t("xy.yMin"), y.min, (v) => withAxis(lines, "y", { min: v }))}
        {field(t("xy.yMax"), y.max, (v) => withAxis(lines, "y", { max: v }))}
      </div>
      <p className="xy-help">{t("xy.rangeHint")}</p>
    </section>
  );
}
