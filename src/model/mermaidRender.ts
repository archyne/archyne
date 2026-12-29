/**
 * Drawing with Mermaid's own renderer.
 *
 * Split from `fromMermaid.ts`, which parses, because of what this half carries:
 * the bundled vendor icon collections, the Azure pack alone being 1.5 MB. A
 * bundler emits a dynamic import as a chunk whenever the *module* is reachable,
 * whether or not anything calls it — so leaving these loaders beside the parser
 * put the whole icon library into `archyne-render`, a package that uses Mermaid
 * as a parser and draws with its own emitter.
 *
 * The editor still needs this: the preview tab, the read-only view for families
 * the canvas cannot edit, and the "mermaid" export source all draw here.
 */
import type { RenderWarning } from "../labelFaults";
import { carriedIconPack, normaliseIconRefs } from "../iconRefs";
import type { Mermaid } from "mermaid";
import { CUSTOM } from "./iconLibrary";
import { withMermaid } from "./fromMermaid";
import { withIcons, withMarks } from "./mermaidIcons";
import { themeSaid } from "./drawingTheme";
import { THEMES } from "./themes";

/**
 * The bundled vendor collections, registered with Mermaid the first time it is
 * asked to *draw* something.
 *
 * They used to be registered in `getMermaid()`, which every parse goes through
 * — and the Azure pack alone is 1.5 MB. In the application that is a lazy chunk
 * nobody notices; in `archyne-render` it was the whole tarball, for a renderer
 * that only ever uses Mermaid as a *parser* and draws with its own emitter.
 *
 * So they are registered here, on the path that needs them: Mermaid's own
 * renderer, which is what the preview tab and the read-only families use.
 */
let vendorRegistered = false;

// Vendor icons for architecture-beta (bundled, no network).
function vendorPacks() {
  return [
    {
      // Microsoft's, under their terms — see NOTICE. Registered here as
      // well as in the canvas renderer so the preview draws the same
      // diagram the canvas does.
      name: "azure",
      loader: () =>
        import("../icons-azure.generated.json").then((mod) => withMarks(mod.default)),
    },
    {
      name: "logos",
      loader: () => import("@iconify-json/logos").then((mod) => withMarks(mod.icons)),
    },
    {
      name: "simple-icons",
      loader: () => import("@iconify-json/simple-icons").then((mod) => withMarks(mod.icons)),
    },
    {
      name: "devicon",
      loader: () => import("@iconify-json/devicon").then((mod) => withMarks(mod.icons)),
    },
    {
      name: "carbon",
      loader: () => import("@iconify-json/carbon").then((mod) => withMarks(mod.icons)),
    },
    {
      name: "tabler",
      loader: () => import("@iconify-json/tabler").then((mod) => withMarks(mod.icons)),
    },
  ];
}

/**
 * What Mermaid 13 keeps outside itself: drawing an icon, a formula, a diagram
 * that looks drawn by hand. Without them it draws the rest and leaves the
 * words. Each is loaded for the first diagram that has any of it.
 */
const PLUGINS = [
  { for: /./, load: () => import("@mermaid-js/plugin-icons") },
  { for: /\$\$/, load: () => import("@mermaid-js/plugin-math") },
  { for: /handDrawn/, load: () => import("@mermaid-js/plugin-hand-drawn") },
];
const plugged = new Set<(typeof PLUGINS)[number]>();

async function plugIn(m: Mermaid, code: string): Promise<void> {
  for (const plugin of PLUGINS) {
    if (plugged.has(plugin) || !plugin.for.test(code)) continue;
    await m.registerPlugins([(await plugin.load()).default]);
    plugged.add(plugin);
  }
}

/**
 * Colours are written out, not left to the page's CSS variables: the drawing
 * is also a file and a picture, where there is no page.
 */
const DRAWN = { config: { output: { cssVariables: false } } };

/**
 * The page a file's own theme is meant for, where that is not a white one.
 * Mermaid draws none, and a dark theme's lines and words are lost on white.
 */
function groundOf(code: string): string | undefined {
  const name = themeSaid(code) ?? "";
  // All of Mermaid's dark ones, those Archyne does not offer included.
  if (!/^(neo-|redux-)?dark(-color)?$/.test(name)) return undefined;
  return (THEMES[name.replace("-color", "")] ?? THEMES.dark).colours.bg;
}

export function renderWithMermaid(
  id: string,
  code: string,
): Promise<{ svg: string; warnings: readonly RenderWarning[]; ground?: string }> {
  return withMermaid(async (m) => {
    await plugIn(m, code);
    if (!vendorRegistered) {
      m.registerIconPacks(vendorPacks());
      vendorRegistered = true;
    }
    // Re-registered per render: it is a map assignment, and the icons a
    // document carries change as they are imported.
    m.registerIconPacks([{ name: CUSTOM, icons: withMarks(carriedIconPack()) }]);
    // Likewise the icons in its labels, which Mermaid otherwise leaves to a
    // stylesheet that is not here.
    if (/\bfa[bklrs]?:[\w-]/.test(code)) {
      const { labelIconPacks } = await import("../labelIcons");
      m.registerIconPacks(await labelIconPacks(code));
    }
    const { svg, warnings } = await m.render(id, normaliseIconRefs(code), DRAWN);
    return { svg: withIcons(svg), warnings, ground: groundOf(code) };
  });
}
