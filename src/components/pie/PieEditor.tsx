import { NameField } from "../NameField";
import { useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { useI18n, useT } from "../../i18n";
import {
  addSlice,
  moveSlice,
  parseRows,
  readPie,
  removeLine,
  replaceSlices,
  showsData,
  slices,
  sliceValue,
  sortSlices,
  title,
  withShowData,
  withSlice,
  withTitle,
  writePie,
  type PieLine,
} from "../../model/pie";
import { PLACES } from "../../model/partColours";
import type { PiSliceNode } from "../../model/types";
import { piColour } from "../../render/pie";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./pie.css";

/**
 * A pie chart's slices, edited as a table. The chart stays Mermaid's drawing
 * on the canvas, and this is where it changes: each slice's label and value
 * with its share of the whole, the order, the title — and a spreadsheet's
 * rows pasted in at once.
 *
 * Every edit rewrites only the line it touches (see `model/pie.ts`), and goes
 * through `applyCode` like any other: one step of undo, and a parse error
 * shown where every other parse error is.
 */
export function PieEditor() {
  const t = useT();
  const locale = useI18n((s) => s.locale);
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  // By place, not by line: a first colour moves the lines before the chart is
  // read again, and the picker must not go meanwhile.
  const nodes = useGraphStore((s) => s.nodes);
  const wedge = (k: number) =>
    nodes.find(
      (n): n is PiSliceNode => n.type === "pislice" && n.data.colour === k && n.data.editable,
    );
  const lines = useMemo(() => readPie(code), [code]);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");

  const commit = (next: PieLine[]) => void applyCode(writePie(next), { record: true });
  const found = slices(lines);
  const total = found.reduce((sum, s) => sum + (sliceValue(s.slice.value) ?? 0), 0);
  const rows = parseRows(pasted);
  const format = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 2 });

  return (
    <section className="inspector pie-editor">
      <div className="panel-title">{t("pie.heading")}</div>
      <label>
        {t("insp.title")}
        <input
          key={`title-${title(lines)}`}
          defaultValue={title(lines)}
          onBlur={(e) => {
            if (e.target.value.trim() !== title(lines))
              commit(withTitle(lines, e.target.value));
          }}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={showsData(lines)}
          onChange={(e) => commit(withShowData(lines, e.target.checked))}
        />
        {t("pie.showData")}
      </label>

      <ul className="pie-slices">
        {found.map(({ index, slice }, k) => {
          const value = sliceValue(slice.value) ?? 0;
          const share = total > 0 ? value / total : 0;
          const name = slice.label || t("pie.slice");
          const drawn = k < PLACES ? wedge(k) : undefined;
          return (
            <li key={`${k}-${slice.raw}`} className="pie-slice">
              {drawn && (
                <RowColour
                  name={name}
                  own={drawn.data.own}
                  drawn={piColour(k, paint)}
                  onPick={(own, gesture) => updateNodeData(drawn.id, { own }, gesture)}
                />
              )}
              <NameField
                of={String(index)}
                label={t("pie.slice")}
                inRow="pie-label"
                value={slice.label}
                optional
                give={(label) => {
                  if (found.some((s) => s.index !== index && s.slice.label === label)) {
                    return "taken";
                  }
                  commit(withSlice(lines, index, { label }));
                  return null;
                }}
              />
              <input
                className="pie-value"
                aria-label={t("pie.valueOf", { name })}
                inputMode="decimal"
                defaultValue={slice.value}
                onBlur={(e) => {
                  // A decimal comma, as typed in much of the world.
                  const v = e.target.value.trim().replace(/^(\d+),(\d+)$/, "$1.$2");
                  if (v !== slice.value) commit(withSlice(lines, index, { value: v }));
                }}
              />
              <div className="pie-share-row">
                <div className="pie-share" aria-hidden="true">
                  <div className="pie-bar" style={{ width: `${share * 100}%` }} />
                </div>
                <span className="pie-percent">{format(share * 100)}%</span>
              </div>
              <div className="pie-row-actions">
                <button
                  type="button"
                  className="mini"
                  aria-label={t("pie.moveUp", { name })}
                  title={t("mm.moveUp")}
                  disabled={k === 0}
                  onClick={() => commit(moveSlice(lines, index, -1))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="mini"
                  aria-label={t("pie.moveDown", { name })}
                  title={t("mm.moveDown")}
                  disabled={k === found.length - 1}
                  onClick={() => commit(moveSlice(lines, index, 1))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="mini"
                  aria-label={t("pie.delete", { name })}
                  title={t("pie.delete", { name })}
                  onClick={() => commit(removeLine(lines, index))}
                >
                  ×
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="pie-total">
        {t("pie.total")} <strong>{format(total)}</strong>
      </div>

      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => commit(addSlice(lines, found.at(-1)?.index ?? lines.length))}
        >
          {t("pie.addSlice")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={found.length < 2}
          onClick={() => commit(sortSlices(lines))}
        >
          {t("pie.sort")}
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
        <div className="pie-paste">
          <label>
            {t("pie.pasteLabel")}
            <textarea
              className="label-field"
              rows={6}
              value={pasted}
              placeholder={"Dogs\t386\nCats\t85"}
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <div className="pie-paste-hint">{t("pie.pasteHint", { count: rows.length })}</div>
          <div className="mm-actions">
            <button
              type="button"
              className="mini"
              disabled={rows.length === 0}
              onClick={() => {
                commit(replaceSlices(lines, rows));
                setPasted("");
                setPasting(false);
              }}
            >
              {t("pie.pasteApply")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
