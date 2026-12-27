import { openableHref } from "./render/nodeLink";

/**
 * A link inside a drawing — the SVG of a preview, or of the viewer — opens
 * beside the page and never in its place: followed as written, `click a
 * "https://…"` would take away the editor with the diagram in it.
 */
export function openDrawnLinks(): void {
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.("svg a");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href") ?? a.getAttribute("xlink:href") ?? "";
    const url = openableHref(href);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  });
}
