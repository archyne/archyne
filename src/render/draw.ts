/**
 * `renderSvg`, with what its labels hold resolved first: the icons and the
 * formulas, the way the canvas draws them.
 *
 * Each of the three it may need — the icon sets, KaTeX, the lookup itself — is
 * imported only by a diagram that asks for it.
 */
import type { AnyNode, DiagramKind, FlowEdge } from "../model/types";
import { COLLECTION_PREFIXES } from "../iconRefs";
import { BUILTIN } from "../builtinIcons";
import { hasIconPack, loadIconPack } from "../iconRegistry";
import { CUSTOM } from "../model/iconLibrary";
import { iconNames, labelDrawings } from "./iconNames";
import { readMath } from "../math/read";
import { mathFaultOf } from "./mathBox";
import { renderSvg, type RenderOptions } from "./renderSvg";

/** Something a diagram asks for and the picture does not have. */
export interface RenderProblem {
  kind: "icon" | "formula";
  /** The icon's name, or the formula's TeX. */
  source: string;
  message: string;
}

const like = (names: string[]) => (names.length ? ` Did you mean ${names.join(", ")}?` : "");

/** One icon's markup, or why there is none. */
async function resolveIcon(
  name: string,
  /** Named by a node that is the icon, `fa:user`, and not in a label, `fa:fa-user`. */
  alone: boolean,
): Promise<{ markup: string; message?: string }> {
  if (/^fa[bklrs]?:/.test(name)) {
    const { labelIconHtml, iconsLike, isNoIcon } = await import("../labelIcons");
    const markup = await labelIconHtml(name);
    if (markup) return { markup };
    if (!isNoIcon(name)) return { markup, message: "The icon could not be loaded." };
    const found = await iconsLike(name);
    const near = alone ? found : found.map((ref) => ref.replace(":", ":fa-"));
    return { markup, message: `There is no Font Awesome icon by this name.${like(near)}` };
  }
  const prefix = name.slice(0, Math.max(name.indexOf(":"), 0));
  if (prefix && prefix !== CUSTOM) {
    if (!hasIconPack(prefix)) {
      // The editor has this one, so its place is left empty and not filled with
      // another icon; one the editor has not either is drawn as it draws it.
      const known = (COLLECTION_PREFIXES as readonly string[]).includes(prefix);
      const how =
        prefix === "azure" ? 'import "archyne-render/azure"' : "add it with registerIconPacks";
      return {
        markup: known ? "" : BUILTIN.server,
        message: `No icon pack called ${prefix} is registered: ${how}.`,
      };
    }
    try {
      await loadIconPack(prefix);
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      const message = `The icon pack ${prefix} could not be loaded: ${why}`;
      return { markup: BUILTIN.server, message };
    }
  }
  const { getIconHtml } = await import("../iconHtml");
  const markup = await getIconHtml(name);
  // What stands in for an icon there is not, here as on the canvas.
  const stood = markup === BUILTIN.server && name !== "server";
  return stood ? { markup, message: "There is no icon by this name." } : { markup };
}

/**
 * Draw a graph, and say what of it could not be: one missing icon, or a formula
 * with a slip in it, leaves out that much and no more.
 *
 * Markup in `options.icons` is used as it is, and not looked for.
 */
export async function draw(
  nodes: AnyNode[],
  edges: FlowEdge[],
  kind: DiagramKind,
  options: RenderOptions = {},
): Promise<{ svg: string; problems: RenderProblem[] }> {
  const problems: RenderProblem[] = [];
  const given = options.icons ?? {};
  const icons: Record<string, string> = { ...given };
  const { math } = labelDrawings(nodes, edges, options.seqItems);
  const own = new Set(nodes.map((n) => (n.data as { icon?: string }).icon));
  const names = iconNames(nodes, edges).filter((name) => !Object.hasOwn(given, name));
  await Promise.all([
    math.length > 0 ? readMath(math).catch(() => {}) : undefined,
    ...names.map(async (name) => {
      try {
        const { markup, message } = await resolveIcon(name, own.has(name));
        if (markup) icons[name] = markup;
        if (message) problems.push({ kind: "icon", source: name, message });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        problems.push({ kind: "icon", source: name, message });
      }
    }),
  ]);
  for (const tex of math) {
    const fault = mathFaultOf(tex);
    if (fault) {
      const message = `${fault.message}.${like(fault.like)}`;
      problems.push({ kind: "formula", source: tex, message });
    }
  }
  return { svg: renderSvg(nodes, edges, kind, { ...options, icons }), problems };
}
