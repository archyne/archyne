import { isEmbedded } from "../embed";
import { workspaceDiagrams } from "../exportAll";
import { UnsupportedDiagramError } from "../model/diagram";
import { carriedIcons, prepare } from "../render/fromCode";
import { canRender } from "../render/renderSvg";
import { renderSvgWithIcons } from "../render/withIcons";
import { useGraphStore } from "../store";
import { activeDoc } from "../workspace";
import { stagesOf, type Stages } from "./steps";

export interface Slide {
  id: string;
  name: string;
  code: string;
}

/** A slide to each diagram, and the one to begin at: the one being looked at. */
export function slidesNow(): { slides: Slide[]; at: number } {
  const active = activeDoc();
  const { code } = useGraphStore.getState();
  // A host has one diagram, whatever other tabs were left here.
  const slides = isEmbedded()
    ? code.trim()
      ? [{ id: "", name: active?.name ?? "", code }]
      : []
    : workspaceDiagrams();
  return {
    slides,
    at: Math.max(
      0,
      slides.findIndex((s) => s.id === active?.id),
    ),
  };
}

export type Drawing =
  | { svg: string; stages: Stages }
  /** A family drawn by Mermaid alone, which has the whole of it at once. */
  | { svg: null };

export async function drawSlide(code: string, theme: "light" | "dark"): Promise<Drawing> {
  try {
    const { nodes, edges, kind, classDefs, seqItems, heading, fontFamily, drawing } =
      await prepare(code);
    if (!canRender(kind)) return { svg: null };
    const svg = await renderSvgWithIcons(nodes, edges, kind, {
      theme,
      classDefs,
      seqItems,
      heading,
      fontFamily,
      drawing,
      background: false,
      icons: carriedIcons(code),
    });
    return { svg, stages: stagesOf(nodes, edges) };
  } catch (err) {
    if (err instanceof UnsupportedDiagramError && !err.invalid) return { svg: null };
    throw err;
  }
}
