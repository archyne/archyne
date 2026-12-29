import type { AnyNode } from "./model/types";
import type { ClassDefs, DiagramKind, FlowEdge, SeqItem } from "./model/types";
import { diagramFont } from "./model/fonts";
import { loadDrawing, type Drawing } from "./model/drawingTheme";
import { headingFor, type Heading } from "./model/heading";
import { stripPositions } from "./model/positions";
// The renderer, loaded at the first export rather than with the page: it
// carries a drawing for every family, and most sessions export nothing.
const renderSvgWithIcons: typeof import("./render/withIcons").renderSvgWithIcons = async (
  ...args
) => (await import("./render/withIcons")).renderSvgWithIcons(...args);
import { activeDoc } from "./workspace";
import type { PageSize, PdfImage } from "./pdf";
import type { FilmOptions, Motion } from "./film/export";

export interface ExportOptions {
  /** What to render: the canvas as-is, or mermaid's own renderer. */
  source: "canvas" | "mermaid";
  format: "png" | "svg" | "pdf" | "pptx" | "drawio" | "svg-motion" | "gif" | "mp4";
  background: "dark" | "light" | "transparent";
  /**
   * The colours of a light page whatever the ground is: a slide or a draw.io
   * page without one of its own is white nearly always.
   */
  onPaper?: boolean;
  /** PNG pixel density; for PDF, how much detail goes on the page. */
  scale: 1 | 2 | 3;
  /** Margin around the diagram (canvas source only). */
  padding: number;
  /** mermaid theme (mermaid source only). */
  theme: "default" | "dark" | "neutral" | "forest" | "base";
  /** Paper to place the diagram on (PDF only). */
  page: PageSize;
  /** How the ones that move do. */
  motion: Motion;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  source: "canvas",
  format: "png",
  background: "dark",
  scale: 2,
  padding: 48,
  theme: "dark",
  page: "fit",
  motion: { what: "build", step: 1200 },
};

/** The MIME type and file extension each format is delivered as. */
export const FORMAT_INFO: Record<ExportOptions["format"], { mime: string; extension: string }> =
  {
    png: { mime: "image/png", extension: "png" },
    svg: { mime: "image/svg+xml", extension: "svg" },
    pdf: { mime: "application/pdf", extension: "pdf" },
    pptx: {
      mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
    },
    drawio: { mime: "application/vnd.jgraph.mxfile", extension: "drawio" },
    "svg-motion": { mime: "image/svg+xml", extension: "svg" },
    gif: { mime: "image/gif", extension: "gif" },
    mp4: { mime: "video/mp4", extension: "mp4" },
  };

/**
 * The formats that hold the diagram as shapes and connectors to go on editing,
 * and not as a picture of it (`office/`).
 */
export const isOffice = (format: ExportOptions["format"]): format is "pptx" | "drawio" =>
  format === "pptx" || format === "drawio";

/** The formats that move (`film/`): a drawing built up in steps, or with its links running. */
export const isMotion = (format: ExportOptions["format"]) =>
  format === "svg-motion" || format === "gif" || format === "mp4";

const BG: Record<ExportOptions["background"], string | undefined> = {
  dark: "#12141a",
  light: "#ffffff",
  transparent: undefined,
};

/* ---------- canvas source ---------- */

/** What a drawing needs besides its nodes. */
export interface ExportGraph {
  edges: FlowEdge[];
  kind: DiagramKind;
  /** Without these every `class a,b hot` comes back in the default palette. */
  classDefs?: ClassDefs;
  /**
   * A sequence diagram's rows. Required, though only one family has any:
   * while it was left out, sequences were exported without their notes and
   * blocks, and nothing said so.
   */
  seqItems: SeqItem[];
  /** The title over the drawing: `buildExport` reads it from the code. */
  heading?: string | Heading;
  /** And the font the whole is in, from there too. */
  fontFamily?: string;
  drawing?: Drawing;
}

/** The longest side of a raster export, in px before the pixel density. */
const MAX_SIDE = 4000;

/* ---------- mermaid source ---------- */

/**
 * The SVG mermaid returns, as a document an image can be loaded from.
 *
 * mermaid builds its labels as HTML inside `<foreignObject>` and hands the
 * drawing back serialised as HTML: a label of two lines holds a bare `<br>`.
 * Put in the page that is fine; as a file, or as an `<img>` source on the way
 * to a PNG, it is XML, and one `<br>` with no end tag made the whole document
 * unreadable — "could not rasterize the mermaid SVG", and an .svg that
 * opened nowhere. Read as HTML and written out as XML, every element is
 * closed and the labels keep their XHTML namespace.
 */
export function wellFormedSvg(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, "text/html");
  const root = doc.querySelector("svg");
  if (!root) return svg;
  // The HTML reader keeps a label's `xmlns="…xhtml"` as a plain attribute as
  // well as putting the element in that namespace, and some serialisers then
  // write it twice — a duplicate attribute, unreadable again. The serialiser
  // declares the namespace itself.
  for (const el of root.querySelectorAll("[xmlns]")) {
    if (el.namespaceURI !== root.namespaceURI) el.removeAttribute("xmlns");
  }
  return new XMLSerializer().serializeToString(root);
}

function prepareSvg(svg: string, background: string | undefined) {
  let width = 800;
  let height = 600;
  const vb = svg.match(/viewBox="([\d.\s-]+)"/);
  if (vb) {
    const p = vb[1].trim().split(/\s+/).map(Number);
    if (p.length === 4 && p[2] > 0 && p[3] > 0) {
      width = Math.ceil(p[2]);
      height = Math.ceil(p[3]);
    }
  }
  const out = svg.replace(/<svg([^>]*)>/, (_m, attrs: string) => {
    const cleaned = attrs
      .replace(/\s(width|height)="[^"]*"/g, "")
      .replace(/\sstyle="[^"]*"/g, "");
    const bgStyle = background ? ` style="background:${background}"` : "";
    return `<svg${cleaned} width="${width}" height="${height}"${bgStyle}>`;
  });
  return { svg: out, width, height };
}

export function drawRaster(
  svgText: string,
  width: number,
  height: number,
  scale: number,
  background: string | undefined,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      const ctx = canvas.getContext("2d")!;
      if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("could not rasterize the SVG"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  });
}

async function renderMermaid(opts: ExportOptions, code: string): Promise<string> {
  const src = `%%{init: {"theme": "${opts.theme}"}}%%\n${stripPositions(code)}`;
  const { renderWithMermaid } = await import("./model/mermaidRender");
  const { svg: raw } = await renderWithMermaid(`export-${Date.now()}`, src);
  const { svg, width, height } = prepareSvg(wellFormedSvg(raw), BG[opts.background]);
  if (opts.format === "svg") {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  return drawRaster(svg, width, height, opts.scale, BG[opts.background]);
}

/* ---------- pdf source ---------- */

/**
 * Pull the pixels back out of a rendered PNG.
 *
 * The PDF is built from the very image the preview showed rather than from a
 * second capture, so what is downloaded cannot differ from what was on screen.
 */
function decodePng(dataUrl: string): Promise<PdfImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("no 2d context to read the diagram back from"));
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

      const count = canvas.width * canvas.height;
      const rgb = new Uint8Array(count * 3);
      const alpha = new Uint8Array(count);
      let opaque = true;
      for (let i = 0; i < count; i++) {
        rgb[i * 3] = data[i * 4];
        rgb[i * 3 + 1] = data[i * 4 + 1];
        rgb[i * 3 + 2] = data[i * 4 + 2];
        alpha[i] = data[i * 4 + 3];
        if (alpha[i] !== 255) opaque = false;
      }
      // A soft mask doubles the object count and every reader has to blend
      // it; skip it entirely for the two backgrounds that are not see-through.
      resolve({
        rgb,
        width: canvas.width,
        height: canvas.height,
        ...(opaque ? {} : { alpha }),
      });
    };
    img.onerror = () => reject(new Error("could not read the rendered diagram back"));
    img.src = dataUrl;
  });
}

/**
 * The options to render a preview with: a PDF is a PNG on a page, so the
 * preview is that PNG and the page is applied on the way out. An office file is
 * shown as the PNG of the drawing it is made from.
 */
export function previewOptions(opts: ExportOptions): ExportOptions {
  if (isOffice(opts.format)) {
    return { ...opts, format: "png", source: "canvas", onPaper: opts.background !== "dark" };
  }
  // A GIF and a video are made when they are asked for: the SVG shows what they will be.
  if (isMotion(opts.format)) return { ...opts, format: "svg-motion", source: "canvas" };
  return opts.format === "pdf" ? { ...opts, format: "png" } : opts;
}

/**
 * Wrap an already-rendered PNG data URL as a PDF data URL.
 *
 * The writer and the compressor it needs are fetched on demand: PDF is one
 * of three formats behind a dialog most sessions never open, and neither
 * belongs in the bundle everyone downloads.
 */
export async function pdfFromPng(pngDataUrl: string, opts: ExportOptions): Promise<string> {
  if (!pngDataUrl) return "";
  const [{ buildPdf, pdfDataUrl }, image] = await Promise.all([
    import("./pdf"),
    decodePng(pngDataUrl),
  ]);
  return pdfDataUrl(buildPdf(image, { page: opts.page, pixelRatio: opts.scale }));
}

/* ---------- public API ---------- */

/** Build the export as a data URL, per the given options. */
export async function buildExport(
  opts: ExportOptions,
  nodes: AnyNode[],
  code: string,
  graph: ExportGraph,
  making: Pick<FilmOptions, "progress" | "signal"> = {},
): Promise<string> {
  if (opts.format === "pdf") {
    return pdfFromPng(await buildExport(previewOptions(opts), nodes, code, graph), opts);
  }
  if (isOffice(opts.format)) {
    if (nodes.length === 0) return "";
    const { exportOffice } = await import("./office/export");
    const name = activeDoc()?.name ?? "Diagram";
    const titled = {
      ...graph,
      heading: headingFor(graph.kind, code),
      fontFamily: diagramFont(code),
      drawing: await loadDrawing(code),
    };
    return readDataUrl(await exportOffice(opts.format, name, nodes, titled, opts.background));
  }
  const moving = isMotion(opts.format);
  if (opts.source === "mermaid" && !moving) return renderMermaid(opts, code);
  if (nodes.length === 0) return "";

  // Every format is drawn by the renderer, never captured from the page, so
  // the PNG, the PDF and the SVG of a diagram are the same picture. The
  // icon-resolving wrapper, because an architecture diagram without its logos
  // is a worse one.
  const drawing = await loadDrawing(code);
  const ground =
    (opts.background !== "transparent" && drawing?.theme?.colours.bg) || BG[opts.background];
  const drawn = await renderSvgWithIcons(nodes, graph.edges, graph.kind, {
    theme: opts.background === "light" || opts.onPaper ? "light" : "dark",
    padding: opts.padding,
    // A raster is given its ground below: "light" is a page's white there,
    // not the canvas's off-white.
    background: opts.format.startsWith("svg") && opts.background !== "transparent",
    classDefs: graph.classDefs,
    seqItems: graph.seqItems,
    heading: headingFor(graph.kind, code),
    fontFamily: diagramFont(code),
    drawing,
  });
  if (opts.format === "svg") return svgDataUrl(drawn);
  if (moving) {
    const film = await import("./film/export");
    const reel = await film.filmOf(drawn, { ...graph, nodes }, opts.motion);
    if (opts.format === "svg-motion") return svgDataUrl(film.animatedSvg(reel));
    const make = opts.format === "gif" ? film.gifOf : film.mp4Of;
    const background = ground ?? BG.light!;
    return readDataUrl(await make(reel, { ...making, background, scale: opts.scale }));
  }

  const { svg, width, height } = prepareSvg(await inlinePictures(drawn), ground);
  const zoom = Math.min(1, MAX_SIDE / width, MAX_SIDE / height);
  return drawRaster(svg, width * zoom, height * zoom, opts.scale, ground);
}

/** An SVG string as the data URL every other export path here returns. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/* ---------- clipboard ---------- */

/**
 * Turn a data URL into a blob without `fetch`.
 *
 * `fetch("data:…")` would be the one-liner, but the Content Security Policy
 * names the handful of hosts `connect-src` allows and `data:` is not among
 * them — and widening it for a clipboard convenience is not a trade worth
 * making. Both shapes the exports produce are handled: base64 for the raster
 * formats, percent-encoded text for SVG.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || comma < 0) throw new Error("not a data URL");
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const mime = header.split(";")[0] || "application/octet-stream";

  if (header.endsWith(";base64")) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(payload)], { type: mime });
}

/**
 * Whether this browser can be handed an image. Firefox only gained
 * `ClipboardItem` in 127 and the desktop shell can be older still, so the
 * button is hidden rather than offered and then failing.
 */
export function canCopyImage(): boolean {
  return (
    typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function"
  );
}

/**
 * Put the export on the clipboard, ready to paste into a document.
 *
 * SVG goes across as its markup: pasted into an editor it is the source, and
 * the applications that accept vector from the clipboard read the text too.
 * Everything else goes as a PNG image — including PDF, which no application
 * accepts as pasted content, so the picture is what the user meant.
 */
export async function copyExport(dataUrl: string): Promise<void> {
  if (dataUrl.startsWith("data:image/svg+xml")) {
    await navigator.clipboard.writeText(await dataUrlToBlob(dataUrl).text());
    return;
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": dataUrlToBlob(dataUrl) })]);
}

export function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("could not read the picture"));
    reader.readAsDataURL(blob);
  });
}

/**
 * An SVG picture that scales: one with a size and no `viewBox` is stretched
 * to whatever box it is drawn in, where on the canvas it keeps its shape.
 */
export function withViewBox(svg: string): string {
  const opening = /<svg\b[^>]*>/i.exec(svg)?.[0];
  if (!opening || /\sviewBox\s*=/i.test(opening)) return svg;
  const side = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, "i").exec(opening)?.[1];
  const [w, h] = [side("width"), side("height")];
  if (!w || !h) return svg;
  return svg.replace(opening, () => opening.replace(/^<svg/i, `<svg viewBox="0 0 ${w} ${h}"`));
}

/** The same, for a picture already carried as data. */
async function scalable(blob: Blob): Promise<Blob> {
  if (!blob.type.startsWith("image/svg+xml")) return blob;
  return new Blob([withViewBox(await blob.text())], { type: "image/svg+xml" });
}

/**
 * Carry the pictures a drawing links to inside it.
 *
 * An SVG drawn as an image may not fetch anything, so a picture it names by
 * URL — draw.io's Azure and AWS icons, which come from draw.io's repository —
 * was simply not drawn: the copy pasted into a slide had every caption and no
 * icon above any of them. Fetched here and written in as data, they are. One
 * that cannot be fetched (a host the page may not reach) is left as it was,
 * and is missing, as before, rather than failing the whole picture.
 */
export async function inlinePictures(svg: string): Promise<string> {
  const linked = /<image href="((?:https?:|data:image\/svg\+xml)[^"]+)" xlink:href="\1"/g;
  const urls = [...new Set([...svg.matchAll(linked)].map((m) => m[1]))];
  const data = new Map<string, string>();
  await Promise.all(
    urls.map(async (attr) => {
      try {
        const url = attr
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&");
        if (url.startsWith("data:")) {
          data.set(attr, await readDataUrl(await scalable(dataUrlToBlob(url))));
          return;
        }
        const res = await fetch(url);
        if (!res.ok) return;
        let blob = await res.blob();
        // Served as text by some hosts — raw.githubusercontent.com among them —
        // and an image of type text/plain is not drawn.
        if (/\.svg(\?|$)/i.test(url) && blob.type !== "image/svg+xml") {
          blob = new Blob([blob], { type: "image/svg+xml" });
        }
        data.set(attr, await readDataUrl(await scalable(blob)));
      } catch {
        // Left linked, and so left out.
      }
    }),
  );
  return svg.replace(linked, (whole, attr: string) => {
    const inline = data.get(attr);
    return inline ? `<image href="${inline}" xlink:href="${inline}"` : whole;
  });
}

/**
 * Part of the diagram as a PNG, for the clipboard: what a copy on the canvas
 * hands to a slide or a document.
 *
 * Drawn by the renderer from the part alone, so whatever else lies inside its
 * frame stays out of the picture.
 *
 * With no ground of its own: pasted onto a slide or into a document, the
 * diagram sits on the page as drawn shapes do, rather than in a dark or white
 * block of the app's colour.
 */
export async function picturePng(
  nodes: AnyNode[],
  { edges, kind, classDefs, seqItems, fontFamily, drawing }: ExportGraph,
  theme: "dark" | "light",
): Promise<{ dataUrl: string; width: number; height: number }> {
  const raw = await inlinePictures(
    await renderSvgWithIcons(nodes, edges, kind, {
      theme,
      padding: 16,
      background: false,
      classDefs,
      seqItems,
      fontFamily,
      drawing,
    }),
  );
  const { svg, width, height } = prepareSvg(raw, BG.transparent);
  return { dataUrl: await drawRaster(svg, width, height, 2, BG.transparent), width, height };
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.click();
}
