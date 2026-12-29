/**
 * The editor's side of the two office formats: what is on the canvas, or every
 * diagram of the workspace, as a file to download. Loaded at the first export
 * of one, with everything the two writers need.
 */
import { drawRaster, inlinePictures, type ExportGraph, type ExportOptions } from "../export";
import { onPaper } from "../model/drawingTheme";
import type { AnyNode } from "../model/types";
import { pageOf, type Page } from "./plan";

export type OfficeFormat = "pptx" | "drawio";

const rasterise = async (svg: string, width: number, height: number) => {
  const url = await drawRaster(svg, width, height, 1, undefined);
  const text = atob(url.slice(url.indexOf(",") + 1));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
};

async function fileOf(format: OfficeFormat, pages: Page[]): Promise<Blob> {
  const { FORMAT_INFO } = await import("../export");
  const type = FORMAT_INFO[format].mime;
  if (format === "drawio") {
    const { toDrawio } = await import("./drawio");
    return new Blob([toDrawio(pages)], { type });
  }
  const { toPptx } = await import("./pptx");
  return new Blob([(await toPptx(pages, rasterise)) as BlobPart], { type });
}

async function drawn(
  name: string,
  nodes: AnyNode[],
  graph: ExportGraph,
  background: ExportOptions["background"],
  icons?: Record<string, string>,
): Promise<Page> {
  const { renderSvgWithIcons } = await import("../render/withIcons");
  const dark = background === "dark";
  // Left without a ground, it lands on a page that is white.
  const drawing = background === "transparent" ? onPaper(graph.drawing) : graph.drawing;
  const own = background !== "transparent" && !!drawing?.colours;
  const svg = await renderSvgWithIcons(nodes, graph.edges, graph.kind, {
    theme: dark ? "dark" : "light",
    background: dark || own,
    classDefs: graph.classDefs,
    seqItems: graph.seqItems,
    heading: graph.heading,
    fontFamily: graph.fontFamily,
    drawing,
    ...(icons ? { icons } : {}),
  });
  const page = pageOf(name, await inlinePictures(svg), nodes, graph.edges);
  // Said, and not left to the page it lands on: "transparent" is for that.
  if (background === "light" && !own) page.scene.background = { hex: "ffffff", alpha: 1 };
  return page;
}

/** The diagram on the canvas, where its nodes are. */
export async function exportOffice(
  format: OfficeFormat,
  name: string,
  nodes: AnyNode[],
  graph: ExportGraph,
  background: ExportOptions["background"],
): Promise<Blob> {
  return fileOf(format, [await drawn(name, nodes, graph, background)]);
}

/** Several, a slide or a page to each; and the names of those that cannot be drawn. */
export async function exportOfficeAll(
  format: OfficeFormat,
  diagrams: Array<{ name: string; code: string }>,
): Promise<{ data: Blob; left: string[] }> {
  const { carriedIcons, prepare } = await import("../render/fromCode");
  const pages: Page[] = [];
  const left: string[] = [];
  for (const { name, code } of diagrams) {
    try {
      const { nodes, ...graph } = await prepare(code);
      const whole = { ...graph, seqItems: graph.seqItems ?? [] };
      pages.push(await drawn(name, nodes, whole, "transparent", carriedIcons(code)));
    } catch {
      left.push(name);
    }
  }
  if (pages.length === 0) throw new Error(left.join(", "));
  return { data: await fileOf(format, pages), left };
}
