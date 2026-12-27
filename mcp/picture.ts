/**
 * A diagram as a PNG, for an agent to look at what it wrote.
 *
 * The drawing is the renderer's, the same as the editor's own exports. resvg
 * makes pixels of it: WebAssembly, so one file for every system, with no
 * browser to find or to download.
 */
import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

/** Beside the built server; in the repository, where each of them lives. */
function asset(name: string, source: () => string): URL {
  const built = new URL(`./${name}`, import.meta.url);
  return existsSync(built) ? built : new URL(source());
}

let ready: Promise<void> | null = null;
const start = () =>
  (ready ??= initWasm(
    readFileSync(
      asset("resvg.wasm", () => import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm")),
    ),
  ));

/**
 * The letters. The renderer measures its text as Segoe UI, which only Windows
 * has; Selawik is Microsoft's free font with the same widths, so a label fits
 * its box on every system.
 */
const own = ["selawk.ttf", "selawksb.ttf", "selawkb.ttf"].map((f) => `fonts/${f}`);

/** What Selawik can write. Anything else is looked for on the computer. */
const LATIN = /^[\u0000-\u017f\u2010-\u2027\u2030-\u203a\u20ac\u2122]*$/; // eslint-disable-line no-control-regex

/** Fonts with many scripts, or a script of their own, that systems come with. */
const FOUND: Partial<Record<NodeJS.Platform, { folders: string[]; names: RegExp }>> = {
  win32: {
    folders: [join(process.env.SystemRoot ?? "C:\\Windows", "Fonts")],
    names: /^(segoeuib?|seguisym|seguiemj|msyh|yugothr|malgun|nirmala|leelawui)\.tt[cf]$/i,
  },
  darwin: {
    folders: ["/System/Library/Fonts", "/System/Library/Fonts/Supplemental", "/Library/Fonts"],
    names:
      /^(Arial Unicode|Hiragino Sans GB|AppleSDGothicNeo|SFArabic|Apple Symbols)\.(tt[cf]|otf)$/i,
  },
};
const UNIX = {
  folders: [
    "/usr/share/fonts",
    "/usr/local/share/fonts",
    join(homedir(), ".local/share/fonts"),
  ],
  names:
    /^(DejaVuSans(-Bold)?|NotoSans(CJK\w*|Arabic|Hebrew|Thai|Devanagari|Symbols2?)?-Regular|DroidSansFallback\w*|wqy-\w+|unifont)\.(tt[cf]|otf)$/i,
};
/** A fixed-width one, for the members of a class. */
const MONO: Array<[file: string, family: string]> = [
  [join(process.env.SystemRoot ?? "C:\\Windows", "Fonts/consola.ttf"), "Consolas"],
  ["/System/Library/Fonts/Menlo.ttc", "Menlo"],
  ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "DejaVu Sans Mono"],
  ["/usr/share/fonts/TTF/DejaVuSansMono.ttf", "DejaVu Sans Mono"],
  ["/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf", "Liberation Mono"],
];

/** No more than this read from the disk for one picture. */
const MOST = 120_000_000;

let others: Promise<Uint8Array[]> | null = null;
async function systemFonts(): Promise<Uint8Array[]> {
  const { folders, names } = FOUND[process.platform] ?? UNIX;
  const fonts: Uint8Array[] = [];
  let bytes = 0;
  for (const folder of folders) {
    const files = await readdir(folder, { recursive: true }).catch(() => []);
    for (const file of files) {
      if (!names.test(file.split(/[\\/]/).pop()!)) continue;
      const path = join(folder, file);
      const { size } = await stat(path).catch(() => ({ size: Infinity }));
      if (bytes + size > MOST) continue;
      bytes += size;
      fonts.push(await readFile(path));
    }
  }
  return fonts;
}

/**
 * What resvg reads differently from a browser, said in a way it does not.
 *
 * It takes `orient="auto-start-reverse"` for no turn at all, so the marker at
 * the start of a line is one of its own, turned by hand; and it passes over the
 * opacity of a piece of text.
 */
export function forResvg(svg: string): string {
  return svg
    .replace(/<marker id="([^"]+)"([^>]*)>([\s\S]*?)<\/marker>/g, (all, id, attrs, body) => {
      if (!attrs.includes('orient="auto-start-reverse"')) return all;
      const at = (name: string) => new RegExp(`${name}="([^"]+)"`).exec(attrs)?.[1] ?? "0";
      const given = `${attrs.replace("auto-start-reverse", "auto")} overflow="visible"`;
      const turned = `<g transform="rotate(180 ${at("refX")} ${at("refY")})">${body}</g>`;
      return (
        `<marker id="${id}"${given}>${body}</marker>` +
        `<marker id="${id}-start"${given}>${turned}</marker>`
      );
    })
    .replace(/marker-start="url\(#([^)]+)\)"/g, 'marker-start="url(#$1-start)"')
    .replace(/(<tspan\b[^>]*?) opacity="/g, '$1 fill-opacity="');
}

/** The longest side, in pixels: past this a model is shown a smaller copy. */
const LONGEST = 2000;

export interface Picture {
  png: Uint8Array;
  /** Pixels for each unit of the drawing. */
  scale: number;
  /** Characters this computer has no font for may be missing. */
  missingFonts: boolean;
}

export async function toPng(
  svg: string,
  size: { width: number; height: number },
): Promise<Picture> {
  await start();
  const said = svg.replace(/<style>[\s\S]*?<\/style>|<[^>]*>/g, "");
  const latin = LATIN.test(said);
  const extra = latin ? [] : await (others ??= systemFonts());
  const fontBuffers = [
    ...own.map((f) => readFileSync(asset(f, () => new URL(`./${f}`, import.meta.url).href))),
    ...extra,
  ];
  const mono = svg.includes("monospace") && MONO.find(([file]) => existsSync(file));
  if (mono) fontBuffers.push(await readFile(mono[0]));
  const scale = Math.min(2, LONGEST / Math.max(size.width, size.height, 1));
  const resvg = new Resvg(forResvg(svg), {
    fitTo: { mode: "zoom", value: scale },
    font: {
      fontBuffers,
      defaultFontFamily: "Selawik",
      sansSerifFamily: "Selawik",
      monospaceFamily: mono ? mono[1] : "Selawik",
    },
  });
  try {
    const image = resvg.render();
    const png = image.asPng();
    image.free();
    return { png, scale, missingFonts: !latin && extra.length === 0 };
  } finally {
    resvg.free();
  }
}
