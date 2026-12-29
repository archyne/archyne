import { useEffect, useMemo, useRef, useState } from "react";
import { PanZoom } from "../components/PanZoom";
import { useThemeStore } from "../theme";
import { useT } from "../i18n";
import { compareVersions, type Comparison } from "./compare";
import { lineDiff } from "./lineDiff";
import type { Version } from "./versions";

const SHOWN = ["added", "removed", "changed", "moved"] as const;

/**
 * One version against a later one, or what is on screen: a picture with every element marked
 * — added, removed (put back, faded, where it was), changed, moved — and the
 * Mermaid text line by line. The picture is the default because it answers
 * the question people actually have ("what did the agent do to my diagram?")
 * at a glance; the text is there for the families the picture cannot draw and
 * for anyone who would rather read.
 */
export function CompareView({ version, current }: { version: Version; current: string }) {
  const t = useT();
  const theme = useThemeStore((s) => s.resolved);
  const [view, setView] = useState<"picture" | "code">("picture");
  const [result, setResult] = useState<{ key: string; comparison: Comparison } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const key = `${version.id}\u0000${current}\u0000${theme}`;

  useEffect(() => {
    let alive = true;
    void compareVersions(version.code, current, theme).then((comparison) => {
      if (alive) setResult({ key, comparison });
    });
    return () => {
      alive = false;
    };
  }, [key, version.code, current, theme]);

  const comparison = result?.key === key ? result.comparison : null;
  const lines = useMemo(() => lineDiff(version.code, current), [version.code, current]);
  const showPicture =
    view === "picture" && (comparison?.kind === "picture" || comparison?.kind === "other");

  // The renderer's markup (labels escaped there), then each element marked.
  useEffect(() => {
    const el = host.current;
    if (!el || !showPicture) return;
    el.innerHTML = comparison.svg;
    if (comparison.kind !== "picture") return;
    for (const node of el.querySelectorAll<SVGElement>("[data-id]")) {
      const change = comparison.marks.get(node.dataset.id ?? "");
      if (change && change !== "same") node.classList.add(`diff-${change}`);
    }
  }, [comparison, showPicture]);

  const counts = comparison?.kind === "picture" ? comparison.diff.counts : null;
  const nothing =
    current === version.code ||
    (counts !== null && SHOWN.every((c) => counts[c] === 0) && !lines.layoutChanged);

  return (
    <div className="compare-view">
      <div className="compare-head">
        {counts && (
          <ul className="compare-legend" aria-label={t("history.legend")}>
            {SHOWN.map((c) => (
              <li key={c} className={`legend-${c}`}>
                {t(`history.count.${c}`, { n: String(counts[c]) })}
              </li>
            ))}
          </ul>
        )}
        <div className="import-views" role="group" aria-label={t("import.view")}>
          {(["picture", "code"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
              {t(`history.view.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {nothing && <p className="field-hint">{t("history.noChanges")}</p>}
      {comparison?.kind === "other" && view === "picture" && (
        <p className="field-hint">{t("history.otherKind")}</p>
      )}
      {comparison?.kind === "text" && view === "picture" && (
        <p className="field-hint">{comparison.message ?? t("history.textOnly")}</p>
      )}

      <div className="export-preview import-preview">
        {!comparison && view === "picture" && (
          <p className="palette-hint">{t("import.rendering")}</p>
        )}
        {showPicture && (
          <div className="compare-picture">
            <PanZoom label={t("history.pictureAlt")}>
              <div ref={host} />
            </PanZoom>
          </div>
        )}
        {(view === "code" || comparison?.kind === "text") && (
          <div
            className="compare-code"
            tabIndex={0}
            role="group"
            aria-label={t("history.codeAlt")}
          >
            {lines.layoutChanged && <p className="field-hint">{t("history.layoutChanged")}</p>}
            {lines.coarse && <p className="field-hint">{t("history.coarse")}</p>}
            <pre>
              {lines.lines.map((line, i) => (
                <div key={i} className={`line-${line.kind}`}>
                  <span aria-hidden="true">
                    {line.kind === "added" ? "+ " : line.kind === "removed" ? "− " : "  "}
                  </span>
                  {line.kind !== "same" && (
                    <span className="visually-hidden">{t(`history.line.${line.kind}`)} </span>
                  )}
                  {line.text}
                </div>
              ))}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
