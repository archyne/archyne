import { useEffect, useRef, useState } from "react";
import { PanZoom } from "../components/PanZoom";
import { MermaidPreview } from "../components/MermaidPreview";
import { prepare } from "../render/fromCode";
import { canRender } from "../render/renderSvg";
import { renderSvgWithIcons } from "../render/withIcons";
import { readIconLibrary } from "../model/iconLibrary";
import { UnsupportedDiagramError } from "../model/diagram";
import { setCarriedIcons } from "../icons";
import { useT } from "../i18n";
import type { ViewOptions } from "./options";

type Drawn =
  | { state: "drawing" }
  | { state: "svg"; svg: string }
  | { state: "mermaid" }
  | { state: "error"; message: string };

/**
 * A diagram, read-only, for a page that embeds it.
 *
 * Drawn by Archyne's own renderer — the same picture as the SVG export, with
 * its layout, routing and vendor icons — and by Mermaid's for a family
 * Archyne does not draw. Zoom and pan come from `PanZoom`; nothing can be
 * edited, nothing is stored, and the page makes no request of its own.
 */
export function Viewer({ code, options }: { code: string | null; options: ViewOptions }) {
  const t = useT();
  const [drawn, setDrawn] = useState<Drawn>({ state: "drawing" });
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!code) return;
    let alive = true;
    void (async () => {
      try {
        // Icons a document carries inside itself draw here as in the editor.
        setCarriedIcons(readIconLibrary(code) ?? {});
        const graph = await prepare(code);
        if (!canRender(graph.kind)) {
          if (alive) setDrawn({ state: "mermaid" });
          return;
        }
        const svg = await renderSvgWithIcons(graph.nodes, graph.edges, graph.kind, {
          theme: options.theme,
          classDefs: graph.classDefs,
          seqItems: graph.seqItems,
          heading: graph.heading,
          fontFamily: graph.fontFamily,
          drawing: graph.drawing,
          background: options.background,
        });
        if (alive) setDrawn({ state: "svg", svg });
      } catch (err) {
        // A family the parser knows but Archyne has no model for (gantt,
        // pie…) still draws, through Mermaid.
        if (alive) {
          setDrawn(
            err instanceof UnsupportedDiagramError && !err.invalid
              ? { state: "mermaid" }
              : { state: "error", message: err instanceof Error ? err.message : String(err) },
          );
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [code, options.theme, options.background]);

  // The renderer's own output: labels are escaped by `renderSvg`, which is
  // written for untrusted input (see its header), so this is markup Archyne
  // produced rather than markup the link supplied.
  useEffect(() => {
    if (drawn.state === "svg" && host.current) host.current.innerHTML = drawn.svg;
  }, [drawn]);

  const editHref = code ? `./${location.hash}` : "./";

  return (
    <main className="viewer" data-background={options.background ? "on" : "off"}>
      {!code && <p className="viewer-message">{t("viewer.noDiagram")}</p>}
      {code && drawn.state === "drawing" && (
        <p className="viewer-message">{t("import.rendering")}</p>
      )}
      {code && drawn.state === "error" && (
        <p className="viewer-message preview-error">
          {t("panel.cannotRender", { message: drawn.message })}
        </p>
      )}
      {code && (drawn.state === "svg" || drawn.state === "mermaid") && (
        <PanZoom label={t("viewer.label")}>
          {drawn.state === "svg" ? (
            <div ref={host} className="viewer-svg" />
          ) : (
            <MermaidPreview code={code} />
          )}
        </PanZoom>
      )}
      {options.editLink && code && (
        <a className="viewer-edit" href={editHref} target="_blank" rel="noopener">
          {t("viewer.edit")}
        </a>
      )}
    </main>
  );
}
