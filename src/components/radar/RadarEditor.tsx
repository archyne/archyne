import { useMemo, useRef, useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { PLACES } from "../../model/partColours";
import { rdCurveId } from "../../model/kinds/radar";
import type { RdCurveNode } from "../../model/types";
import { rdColour } from "../../render/radar";
import {
  addAxis,
  addCurve,
  axes,
  curves,
  option,
  parseTable,
  readRadar,
  removeAxis,
  removeCurve,
  replaceTable,
  scale,
  valueOf,
  withAxisLabel,
  withCurve,
  withOption,
  withValue,
  writeRadar,
  type RadarLine,
} from "../../model/radar";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./radar.css";

const SIZE = 260;
const C = SIZE / 2;
const R = 92;

/** A step that suits the scale: a hundredth of its span, rounded to a power of ten. */
function stepFor(span: number): number {
  return Math.max(0.01, 10 ** (Math.floor(Math.log10(span)) - 2 + (span >= 10 ? 0 : 1)));
}

function round(value: number, step: number): string {
  const places = Math.max(0, -Math.floor(Math.log10(step)));
  return String(Number(value.toFixed(places)));
}

/**
 * A radar chart, edited where its values are: a radar beside Mermaid's
 * drawing on which a curve's points are dragged along their axes — each a
 * slider the arrow keys move too — and below it the table of every value,
 * an axis to a row and a curve to a column, which a spreadsheet's table
 * can replace in one paste. The scale, rings and legend are options below.
 *
 * Every edit rewrites only the lines it touches (see `model/radar.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function RadarEditor() {
  const t = useT();
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const nodes = useGraphStore((s) => s.nodes);
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const lines = useMemo(() => readRadar(code), [code]);
  const [active, setActive] = useState(0);
  const [drag, setDrag] = useState<{ axis: number; value: number } | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const svg = useRef<SVGSVGElement>(null);

  const commit = (next: RadarLine[]) => void applyCode(writeRadar(next), { record: true });
  const allAxes = axes(lines);
  const allCurves = curves(lines);
  const { min, max } = scale(lines);
  const step = stepFor(max - min);
  const ticks = Math.max(1, Math.min(10, valueOf(option(lines, "ticks")) ?? 5));
  const polygon = option(lines, "graticule") === "polygon";
  const curve = Math.min(active, Math.max(0, allCurves.length - 1));
  const table = parseTable(pasted);
  const drawn = (k: number) =>
    nodes.find((n): n is RdCurveNode => n.type === "rdcurve" && n.data.curve === k);
  const colour = (k: number) => rdColour(k, paint, drawn(k)?.data.own);
  const axisName = (i: number) => allAxes[i]?.label ?? allAxes[i]?.id ?? "";
  const curveName = (k: number) => allCurves[k]?.label ?? allCurves[k]?.id ?? "";

  const n = allAxes.length;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
  const at = (i: number, fraction: number) => ({
    x: C + Math.cos(angle(i)) * R * fraction,
    y: C + Math.sin(angle(i)) * R * fraction,
  });
  const fractionOf = (v: number) => Math.min(1, Math.max(0, (v - min) / (max - min)));
  const valueAt = (k: number, i: number) =>
    drag && k === curve && drag.axis === i
      ? drag.value
      : (valueOf(allCurves[k]?.values[i] ?? "") ?? 0);

  /** The value under the pointer along axis `i`: its projection onto the axis, on the scale. */
  const project = (i: number, e: { clientX: number; clientY: number }) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    const along = ((p.x - C) * Math.cos(angle(i)) + (p.y - C) * Math.sin(angle(i))) / R;
    const v = min + Math.min(1, Math.max(0, along)) * (max - min);
    return Number(round(Math.round(v / step) * step, step));
  };
  const set = (i: number, v: number) =>
    commit(withValue(lines, curve, i, round(Math.min(max, Math.max(min, v)), step)));

  const ring = (fraction: number) =>
    polygon
      ? allAxes.map((_, i) => `${at(i, fraction).x},${at(i, fraction).y}`).join(" ")
      : null;

  return (
    <section className="inspector radar-editor">
      <div className="panel-title">{t("rd.heading")}</div>
      <label>
        {t("insp.title")}
        <input
          key={`title-${option(lines, "title")}`}
          defaultValue={option(lines, "title")}
          onBlur={(e) => {
            if (e.target.value.trim() !== option(lines, "title")) {
              commit(withOption(lines, "title", e.target.value));
            }
          }}
        />
      </label>

      {allCurves.length > 0 && n > 0 && (
        <>
          <div className="rd-legend" role="group" aria-label={t("rd.editing")}>
            {allCurves.map((c, k) => (
              <button
                key={`${k}-${c.id}`}
                type="button"
                className={`rd-chip${k === curve ? " active" : ""}`}
                aria-pressed={k === curve}
                style={{ "--rd": colour(k) } as React.CSSProperties}
                onClick={() => setActive(k)}
              >
                {curveName(k)}
              </button>
            ))}
          </div>
          <svg
            ref={svg}
            className="rd-plot"
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            role="group"
            aria-label={t("rd.plot", { name: curveName(curve) })}
            aria-describedby="rd-help"
          >
            {Array.from({ length: ticks }, (_, k) => {
              const f = (k + 1) / ticks;
              const points = ring(f);
              return points ? (
                <polygon key={k} className="rd-ring" points={points} />
              ) : (
                <circle key={k} className="rd-ring" cx={C} cy={C} r={R * f} />
              );
            })}
            {allAxes.map((a, i) => {
              const end = at(i, 1);
              const label = at(i, 1.16);
              const cos = Math.cos(angle(i));
              return (
                <g key={`${i}-${a.id}`}>
                  <line className="rd-axis" x1={C} y1={C} x2={end.x} y2={end.y} />
                  <text
                    className="rd-axis-label"
                    x={label.x}
                    y={label.y}
                    textAnchor={Math.abs(cos) < 0.2 ? "middle" : cos > 0 ? "start" : "end"}
                    dominantBaseline="middle"
                  >
                    {axisName(i)}
                  </text>
                </g>
              );
            })}
            {allCurves.map((c, k) => (
              <polygon
                key={`${k}-${c.id}`}
                className={`rd-curve${k === curve ? " active" : ""}`}
                style={{ "--rd": colour(k) } as React.CSSProperties}
                points={allAxes
                  .map((_, i) => {
                    const p = at(i, fractionOf(valueAt(k, i)));
                    return `${p.x},${p.y}`;
                  })
                  .join(" ")}
              />
            ))}
            {allAxes.map((_, i) => {
              // What the file says, and what is drawn — the pointer's value while dragged.
              const stored = valueOf(allCurves[curve]?.values[i] ?? "") ?? 0;
              const v = valueAt(curve, i);
              const p = at(i, fractionOf(v));
              return (
                <g
                  key={`h${i}`}
                  className="rd-handle"
                  role="slider"
                  tabIndex={0}
                  aria-label={t("xy.cell", { series: curveName(curve), row: axisName(i) })}
                  aria-valuemin={min}
                  aria-valuemax={max}
                  aria-valuenow={v}
                  style={{ "--rd": colour(curve) } as React.CSSProperties}
                  onPointerDown={(e) => {
                    (e.currentTarget as Element).setPointerCapture(e.pointerId);
                    setDrag({ axis: i, value: v });
                  }}
                  onPointerMove={(e) => {
                    if (drag?.axis === i) setDrag({ axis: i, value: project(i, e) });
                  }}
                  onPointerUp={() => {
                    // Let go where it was: nothing to write, no step of undo.
                    if (drag?.axis === i && drag.value !== stored) set(i, drag.value);
                    setDrag(null);
                  }}
                  onPointerCancel={() => setDrag(null)}
                  onKeyDown={(e) => {
                    const by = e.shiftKey ? step * 10 : step;
                    const keys: Record<string, number> = {
                      ArrowUp: by,
                      ArrowRight: by,
                      ArrowDown: -by,
                      ArrowLeft: -by,
                      PageUp: step * 10,
                      PageDown: -step * 10,
                    };
                    if (e.key in keys) {
                      e.preventDefault();
                      set(i, v + keys[e.key]);
                    } else if (e.key === "Home" || e.key === "End") {
                      e.preventDefault();
                      set(i, e.key === "Home" ? min : max);
                    }
                  }}
                >
                  <circle className="rd-hit" cx={p.x} cy={p.y} r={12} />
                  <circle className="rd-dot" cx={p.x} cy={p.y} r={5} />
                </g>
              );
            })}
          </svg>
          <p id="rd-help" className="rd-hint">
            {t("rd.help")}
          </p>
        </>
      )}

      <div className="rd-group-title">{t("rd.values")}</div>
      <div className="rd-scroll">
        <table className="rd-table">
          <thead>
            <tr>
              <th scope="col">{t("rd.axis")}</th>
              {allCurves.map((c, k) => (
                <th key={`${k}-${c.id}-${c.label ?? ""}`} scope="col">
                  <div className="rd-curve-head">
                    {k < PLACES && drawn(k)?.data.editable ? (
                      <RowColour
                        name={curveName(k)}
                        own={drawn(k)!.data.own}
                        drawn={rdColour(k, paint)}
                        onPick={(own, gesture) =>
                          updateNodeData(rdCurveId(k), { own }, gesture)
                        }
                      />
                    ) : (
                      <span
                        className="rd-swatch"
                        style={{ background: colour(k) }}
                        aria-hidden="true"
                      />
                    )}
                    <input
                      aria-label={t("rd.curveName", { n: k + 1 })}
                      defaultValue={c.label ?? c.id}
                      onBlur={(e) => {
                        if (
                          e.target.value.trim() &&
                          e.target.value.trim() !== (c.label ?? c.id)
                        ) {
                          commit(withCurve(lines, k, { label: e.target.value.trim() }));
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.removeSeries", { name: curveName(k) })}
                      title={t("xy.removeSeries", { name: curveName(k) })}
                      onClick={() => {
                        setActive(0);
                        commit(removeCurve(lines, k));
                      }}
                    >
                      ×
                    </button>
                  </div>
                </th>
              ))}
              <th scope="col">
                <span className="visually-hidden">{t("xy.rowActions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {allAxes.map((a, i) => (
              <tr key={i}>
                <th scope="row">
                  <input
                    key={`a${i}-${a.label ?? a.id}`}
                    aria-label={t("rd.axisN", { n: i + 1 })}
                    defaultValue={a.label ?? a.id}
                    onBlur={(e) => {
                      if (
                        e.target.value.trim() &&
                        e.target.value.trim() !== (a.label ?? a.id)
                      ) {
                        commit(withAxisLabel(lines, i, e.target.value));
                      }
                    }}
                  />
                </th>
                {allCurves.map((c, k) => (
                  <td key={k}>
                    <input
                      key={`v${i}-${k}-${c.values[i] ?? ""}`}
                      className="rd-cell"
                      inputMode="decimal"
                      aria-label={t("xy.cell", { series: curveName(k), row: axisName(i) })}
                      defaultValue={c.values[i] ?? ""}
                      onFocus={() => setActive(k)}
                      onBlur={(e) => {
                        if (e.target.value.trim() !== (c.values[i] ?? "")) {
                          commit(withValue(lines, k, i, e.target.value));
                        }
                      }}
                    />
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="mini"
                    aria-label={t("xy.removeRow", { name: axisName(i) })}
                    title={t("xy.removeRow", { name: axisName(i) })}
                    onClick={() => commit(removeAxis(lines, i))}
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
          onClick={() => commit(addAxis(lines, t("rd.newAxis")))}
        >
          {t("rd.addAxis")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => {
            setActive(allCurves.length);
            commit(addCurve(lines, t("rd.newCurve")));
          }}
        >
          {t("rd.addCurve")}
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
        <div className="rd-paste">
          <label>
            {t("rd.pasteLabel")}
            <textarea
              className="label-field"
              rows={6}
              value={pasted}
              placeholder={"Skill\tAna\tBo\nSpeed\t3\t4\nPower\t5\t2"}
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <div className="rd-hint">
            {t("rd.pasteHint", {
              rows: table?.axes.length ?? 0,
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
                setActive(0);
                setPasted("");
                setPasting(false);
              }}
            >
              {t("xy.pasteApply")}
            </button>
          </div>
        </div>
      )}

      <div className="rd-group-title">{t("rd.scale")}</div>
      <div className="rd-pair">
        {(["min", "max"] as const).map((key) => (
          <label key={key}>
            {t(key === "min" ? "rd.min" : "rd.max")}
            <input
              key={`${key}-${option(lines, key)}`}
              inputMode="decimal"
              placeholder={key === "min" ? "0" : String(max)}
              defaultValue={option(lines, key)}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v !== option(lines, key) && (v === "" || valueOf(v) !== null)) {
                  commit(withOption(lines, key, v));
                }
              }}
            />
          </label>
        ))}
      </div>
      <div className="rd-pair">
        <label>
          {t("rd.ticks")}
          <input
            key={`ticks-${option(lines, "ticks")}`}
            inputMode="numeric"
            placeholder="5"
            defaultValue={option(lines, "ticks")}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== option(lines, "ticks") && (v === "" || /^\d+$/.test(v))) {
                commit(withOption(lines, "ticks", v));
              }
            }}
          />
        </label>
        <label>
          {t("rd.graticule")}
          <select
            value={polygon ? "polygon" : "circle"}
            onChange={(e) =>
              commit(
                withOption(lines, "graticule", e.target.value === "polygon" ? "polygon" : ""),
              )
            }
          >
            <option value="circle">{t("rd.circles")}</option>
            <option value="polygon">{t("rd.polygons")}</option>
          </select>
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={option(lines, "showLegend") !== "false"}
          onChange={(e) =>
            commit(withOption(lines, "showLegend", e.target.checked ? "" : "false"))
          }
        />
        {t("rd.legend")}
      </label>
    </section>
  );
}
