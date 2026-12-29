import { buildExport, DEFAULT_EXPORT_OPTIONS, inlinePictures, svgDataUrl } from "./export";
import { renderSvgWithIcons } from "./render/withIcons";
import { diagramFont } from "./model/fonts";
import { drawingOf, onPaper } from "./model/drawingTheme";
import { headingFor } from "./model/heading";
import { useGraphStore } from "./store";
import { toast, toastError } from "./toast";
import "./print.css";

/**
 * The diagram on paper, by itself: made smaller to fit one page, turned the way
 * the drawing is wider, in the light palette whatever the app's own.
 *
 * It is drawn by the renderer, as every export is, and stands in for the app
 * while the browser prints (see `@media print`): the canvas on screen is cut
 * at the window and has the panels round it. An image, so that the drawing's
 * styles and the page's cannot reach each other.
 */
export async function printDiagram(): Promise<void> {
  const s = useGraphStore.getState();
  try {
    let url: string;
    if (s.unsupported) {
      url = await buildExport(
        {
          ...DEFAULT_EXPORT_OPTIONS,
          source: "mermaid",
          format: "svg",
          theme: "default",
          background: "transparent",
        },
        s.nodes,
        s.code,
        s,
      );
    } else {
      if (s.nodes.length === 0) return void toast("canvas.emptyTitle");
      url = svgDataUrl(
        await inlinePictures(
          await renderSvgWithIcons(s.nodes, s.edges, s.kind, {
            theme: "light",
            padding: 8,
            background: false,
            classDefs: s.classDefs,
            seqItems: s.seqItems,
            heading: headingFor(s.kind, s.code),
            fontFamily: diagramFont(s.code),
            drawing: onPaper(drawingOf(s.code)),
          }),
        ),
      );
    }
    const sheet = new Image();
    sheet.src = url;
    sheet.alt = s.accTitle || s.title || "";
    await sheet.decode();
    sheet.className = `print-sheet${sheet.naturalWidth > sheet.naturalHeight ? " wide" : ""}`;
    document.querySelector(".print-sheet")?.remove();
    document.body.append(sheet);
    // Some browsers return from `print` while the dialog is still open.
    window.addEventListener("afterprint", () => sheet.remove(), { once: true });
    window.print();
  } catch (err) {
    toastError("toast.printFailed", err);
  }
}
