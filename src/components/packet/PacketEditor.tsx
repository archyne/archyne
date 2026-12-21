import { useMemo } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { useThemeStore } from "../../theme";
import { branchColours } from "../../render/mindmap";
import {
  addField,
  closeGaps,
  fields,
  layout,
  moveField,
  readPacket,
  removeField,
  title,
  withField,
  withTitle,
  writePacket,
  type PacketLine,
} from "../../model/packet";
import "./packet.css";

/** Mermaid's row: 32 bits, as it draws them unless configured otherwise. */
const ROW = 32;

/**
 * A packet diagram, edited as its fields and how wide each is. The bit
 * numbers follow from the widths and the order — Mermaid refuses a file
 * whose fields are not end to end from bit 0, so they are never typed — and
 * a ruler of 32-bit rows shows where each field falls, as the drawing will.
 * A file with gaps or overlaps says where, and closes them in one click.
 *
 * Every edit rewrites only the lines it must (see `model/packet.ts`) and goes
 * through `applyCode` like any other: one step of undo each.
 */
export function PacketEditor() {
  const t = useT();
  const theme = useThemeStore((s) => s.resolved);
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const lines = useMemo(() => readPacket(code), [code]);

  const commit = (next: PacketLine[]) => void applyCode(writePacket(next), { record: true });
  const found = fields(lines);
  const at = layout(lines);
  const problems = found.filter(({ index }) => at.get(index)?.problem).length;
  const total = found.length ? at.get(found.at(-1)!.index)!.to + 1 : 0;
  const rows = Math.max(1, Math.ceil(total / ROW));
  const bits = (from: number, to: number) =>
    from === to ? String(from) : t("pk.range", { from, to });

  /** A field's stretch of bits cut at the row ends, as Mermaid draws it. */
  const segments = found.flatMap(({ index, field }, k) => {
    const { from, to } = at.get(index)!;
    const out: Array<{ k: number; row: number; col: number; span: number; first: boolean }> =
      [];
    for (let bit = from; bit <= to;) {
      const row = Math.floor(bit / ROW);
      const end = Math.min(to, (row + 1) * ROW - 1);
      out.push({ k, row, col: bit % ROW, span: end - bit + 1, first: bit === from });
      bit = end + 1;
    }
    return out.map((s) => ({ ...s, label: field.label }));
  });

  return (
    <section className="inspector packet-editor">
      <div className="panel-title">{t("pk.heading")}</div>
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

      {problems > 0 && (
        <div className="pk-warning" role="status">
          <span>{t("pk.refused", { count: problems })}</span>
          <button type="button" className="mini" onClick={() => commit(closeGaps(lines))}>
            {t("pk.closeGaps")}
          </button>
        </div>
      )}

      {/* A picture of the fields as Mermaid lays them out, for the eye only:
          a one-bit field is a sliver no one could reliably press, so nothing
          here is a control. Every field is in the table below. */}
      <div className="pk-ruler" aria-hidden="true">
        <div className="pk-scale">
          {[0, 8, 16, 24].map((b) => (
            <span key={b} style={{ gridColumn: `${b + 1} / span 8` }}>
              {b}
            </span>
          ))}
        </div>
        <div className="pk-grid" style={{ gridTemplateRows: `repeat(${rows}, 26px)` }}>
          {segments.map((s, i) => (
            <div
              key={i}
              className="pk-segment"
              title={`${s.label} (${bits(at.get(found[s.k].index)!.from, at.get(found[s.k].index)!.to)})`}
              style={
                {
                  gridRow: s.row + 1,
                  gridColumn: `${s.col + 1} / span ${s.span}`,
                  "--pk": branchColours(s.k, theme).line,
                  "--pk-fill": branchColours(s.k, theme).fill,
                } as React.CSSProperties
              }
            >
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="pk-scroll">
        <table className="pk-table">
          <thead>
            <tr>
              <th scope="col">{t("pk.field")}</th>
              <th scope="col">{t("pk.width")}</th>
              <th scope="col">{t("pk.bits")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("xy.rowActions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {found.map(({ index, field }, k) => {
              const place = at.get(index)!;
              const problemId = `pk-problem-${k}`;
              return (
                <tr key={k} className={place.problem ? "bad" : undefined}>
                  <td>
                    <input
                      id={`pk-label-${k}`}
                      key={`l-${field.label}`}
                      aria-label={t("pk.fieldN", { n: k + 1 })}
                      aria-describedby={place.problem ? problemId : undefined}
                      defaultValue={field.label}
                      onBlur={(e) => {
                        if (e.target.value.trim() && e.target.value.trim() !== field.label) {
                          commit(withField(lines, index, { label: e.target.value.trim() }));
                        }
                      }}
                    />
                    {place.problem && (
                      <p id={problemId} className="pk-problem">
                        {t(place.problem.key, { from: place.problem.from })}
                      </p>
                    )}
                  </td>
                  <td>
                    <input
                      key={`w-${field.width}`}
                      className="pk-width"
                      type="number"
                      min={1}
                      aria-label={t("pk.widthOf", { name: field.label })}
                      defaultValue={field.width}
                      onBlur={(e) => {
                        const w = Math.round(Number(e.target.value));
                        if (Number.isFinite(w) && w >= 1 && w !== field.width) {
                          commit(withField(lines, index, { width: w }));
                        }
                      }}
                    />
                  </td>
                  <td className="pk-range">{bits(place.from, place.to)}</td>
                  <td className="pk-actions">
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.moveUp", { name: field.label })}
                      title={t("mm.moveUp")}
                      disabled={k === 0}
                      onClick={() => commit(moveField(lines, index, -1))}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.moveDown", { name: field.label })}
                      title={t("mm.moveDown")}
                      disabled={k === found.length - 1}
                      onClick={() => commit(moveField(lines, index, 1))}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="mini"
                      aria-label={t("xy.removeRow", { name: field.label })}
                      title={t("xy.removeRow", { name: field.label })}
                      onClick={() => commit(removeField(lines, index))}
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
          onClick={() => commit(addField(lines, t("pk.newField"), 8))}
        >
          {t("pk.addField")}
        </button>
      </div>
      <p className="pk-hint">{t("pk.total", { bits: total, bytes: Math.ceil(total / 8) })}</p>
    </section>
  );
}
