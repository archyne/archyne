import { useMemo, useRef, useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import {
  addPoint,
  axis,
  coord,
  formatCoord,
  points,
  quadrantLabel,
  readQuadrant,
  removeLine,
  title,
  withAxis,
  withPoint,
  withQuadrantLabel,
  withTitle,
  writeQuadrant,
  type QuadrantLine,
} from "../../model/quadrant";
import type { QdPointNode } from "../../model/types";
import { qdColours } from "../../render/quadrant";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./quadrant.css";

/**
 * A quadrant chart, edited where its points are: a plot beside Mermaid's
 * drawing, on which a point is dragged to where it belongs, nudged with the
 * arrow keys, or added by clicking an empty spot — rather than by typing
 * coordinates and looking to see where they landed. The title, the axes,
 * the quadrants' names and each point's exact coordinates are fields below.
 *
 * Every edit rewrites only the line it touches (see `model/quadrant.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function QuadrantEditor() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const nodes = useGraphStore((s) => s.nodes);
  const drawn = (line: number) =>
    nodes.find((n): n is QdPointNode => n.type === "qdpoint" && n.data.line === line);
  const lines = useMemo(() => readQuadrant(code), [code]);
  const found = points(lines);
  const [selected, setSelected] = useState<number | null>(null);
  // Where the point being dragged is now, before it is let go and written.
  const [drag, setDrag] = useState<{ k: number; x: number; y: number; moved: boolean } | null>(
    null,
  );
  const plot = useRef<HTMLDivElement>(null);

  const commit = (next: QuadrantLine[]) =>
    void applyCode(writeQuadrant(next), { record: true });

  /** The plot's coordinates under a pointer: 0 to 1, y upwards. */
  const at = (e: { clientX: number; clientY: number }) => {
    const r = plot.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return {
      x: clamp((e.clientX - r.left) / r.width),
      y: clamp(1 - (e.clientY - r.top) / r.height),
    };
  };
  const move = (k: number, x: number, y: number) =>
    commit(withPoint(lines, found[k].index, { x: formatCoord(x), y: formatCoord(y) }));

  const x = axis(lines, "x");
  const y = axis(lines, "y");
  const field = (label: string, value: string, write: (v: string) => QuadrantLine[]) => (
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
  const quadrant = (n: 1 | 2 | 3 | 4) => {
    const value = quadrantLabel(lines, n);
    return (
      <input
        key={`q${n}-${value}`}
        className="qd-quadrant-name"
        aria-label={t(`qd.q${n}`)}
        placeholder={t(`qd.q${n}`)}
        defaultValue={value}
        onBlur={(e) => {
          if (e.target.value.trim() !== value)
            commit(withQuadrantLabel(lines, n, e.target.value));
        }}
      />
    );
  };

  return (
    <section className="inspector quadrant-editor">
      <div className="panel-title">{t("qd.heading")}</div>
      {field(t("insp.title"), title(lines), (v) => withTitle(lines, v))}

      <div className="qd-figure">
        <span className="qd-axis qd-axis-y" aria-hidden="true">
          <span>{y.from}</span>
          <span>{y.to}</span>
        </span>
        <div
          ref={plot}
          className="qd-plot"
          role="group"
          aria-label={t("qd.plot")}
          aria-describedby="qd-plot-help"
          onPointerDown={(e) => {
            // An empty spot: a point there, selected so it can be named.
            if (e.target !== e.currentTarget) return;
            const p = at(e);
            setSelected(found.length);
            commit(addPoint(lines, t("qd.newPoint"), p.x, p.y));
          }}
        >
          {([2, 1, 3, 4] as const).map((n) => (
            <span key={n} className={`qd-cell qd-cell-${n}`} aria-hidden="true">
              {quadrantLabel(lines, n)}
            </span>
          ))}
          {found.map(({ index, point }, k) => {
            const px = drag?.k === k ? drag.x : (coord(point.x) ?? 0.5);
            const py = drag?.k === k ? drag.y : (coord(point.y) ?? 0.5);
            return (
              <button
                key={k}
                type="button"
                className={`qd-point${selected === k ? " selected" : ""}${px > 0.7 ? " end" : ""}`}
                style={
                  {
                    left: `${px * 100}%`,
                    bottom: `${py * 100}%`,
                    "--qd": drawn(index)?.data.fill || undefined,
                  } as React.CSSProperties
                }
                aria-label={t("qd.pointAt", {
                  name: point.name,
                  x: formatCoord(px),
                  y: formatCoord(py),
                })}
                aria-pressed={selected === k}
                onFocus={() => setSelected(k)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setSelected(k);
                  setDrag({ k, x: px, y: py, moved: false });
                }}
                onPointerMove={(e) => {
                  if (drag?.k !== k) return;
                  setDrag({ k, ...at(e), moved: true });
                }}
                onPointerUp={() => {
                  if (drag?.k === k && drag.moved) move(k, drag.x, drag.y);
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 0.1 : 0.01;
                  const d: Record<string, [number, number]> = {
                    ArrowLeft: [-step, 0],
                    ArrowRight: [step, 0],
                    ArrowUp: [0, step],
                    ArrowDown: [0, -step],
                  };
                  if (d[e.key]) {
                    e.preventDefault();
                    move(k, px + d[e.key][0], py + d[e.key][1]);
                  } else if (e.key === "Delete" || e.key === "Backspace") {
                    e.preventDefault();
                    setSelected(null);
                    commit(removeLine(lines, found[k].index));
                  }
                }}
              >
                <span className="qd-point-name">{point.name}</span>
              </button>
            );
          })}
        </div>
        <span className="qd-axis qd-axis-x" aria-hidden="true">
          <span>{x.from}</span>
          <span>{x.to}</span>
        </span>
      </div>
      <p id="qd-plot-help" className="qd-help">
        {t("qd.plotHelp")}
      </p>

      <div className="qd-group-title">{t("qd.points")}</div>
      <ul className="qd-points">
        {found.map(({ index, point }, k) => (
          <li
            // Not by its styling, which holds the colour being picked.
            key={`${index}-${point.name}-${point.x}-${point.y}`}
            className={`qd-row${selected === k ? " selected" : ""}`}
            onFocus={() => setSelected(k)}
          >
            {drawn(index) && (
              <RowColour
                name={point.name}
                own={drawn(index)!.data.own}
                drawn={drawn(index)!.data.fill || qdColours(paint).point}
                onPick={(own, gesture) => updateNodeData(drawn(index)!.id, { own }, gesture)}
              />
            )}
            <input
              className="qd-name"
              aria-label={t("qd.point")}
              defaultValue={point.name}
              onBlur={(e) => {
                if (e.target.value.trim() !== point.name) {
                  commit(withPoint(lines, index, { name: e.target.value }));
                }
              }}
            />
            {(["x", "y"] as const).map((c) => (
              <input
                key={c}
                className="qd-coord"
                inputMode="decimal"
                aria-label={t(c === "x" ? "qd.xOf" : "qd.yOf", { name: point.name })}
                defaultValue={point[c]}
                onBlur={(e) => {
                  const v = coord(e.target.value);
                  if (v !== null && e.target.value.trim() !== point[c]) {
                    commit(withPoint(lines, index, { [c]: formatCoord(v) }));
                  }
                }}
              />
            ))}
            <button
              type="button"
              className="mini"
              aria-label={t("qd.delete", { name: point.name })}
              title={t("qd.delete", { name: point.name })}
              onClick={() => {
                setSelected(null);
                commit(removeLine(lines, index));
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => {
            setSelected(found.length);
            commit(addPoint(lines, t("qd.newPoint"), 0.5, 0.5));
          }}
        >
          {t("qd.addPoint")}
        </button>
      </div>

      <div className="qd-group-title">{t("qd.axes")}</div>
      {field(t("qd.xFrom"), x.from, (v) => withAxis(lines, "x", v, x.to))}
      {field(t("qd.xTo"), x.to, (v) => withAxis(lines, "x", x.from, v))}
      {field(t("qd.yFrom"), y.from, (v) => withAxis(lines, "y", v, y.to))}
      {field(t("qd.yTo"), y.to, (v) => withAxis(lines, "y", y.from, v))}

      <div className="qd-group-title">{t("qd.quadrants")}</div>
      <div className="qd-quadrants">
        {quadrant(2)}
        {quadrant(1)}
        {quadrant(3)}
        {quadrant(4)}
      </div>
    </section>
  );
}
