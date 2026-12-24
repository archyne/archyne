import type { AnyNode, DiagramKind, FlowEdge } from "../model/types";
import type { PaletteName } from "./boxModel";
import { journeyMarkup } from "./journeySvg";
import { radarMarkup } from "./radarSvg";
import { xychartMarkup } from "./xychartSvg";
import { pieMarkup } from "./pieSvg";
import { railroadMarkup } from "./railroadSvg";
import { cynefinMarkup } from "./cynefinSvg";
import { vennMarkup } from "./vennSvg";
import { treeviewMarkup } from "./treeviewSvg";
import { treemapMarkup } from "./treemapSvg";
import { packetMarkup } from "./packetSvg";
import { quadrantMarkup } from "./quadrantSvg";
import { wardleyMarkup } from "./wardleySvg";
import { ganttMarkup } from "./ganttSvg";

/**
 * How `renderSvg` draws each of the families in `model/families.ts`: from
 * the nodes their modules placed, with the geometry the canvas draws with.
 */
export const FAMILY_MARKUP: Partial<
  Record<
    DiagramKind,
    (
      nodes: AnyNode[],
      edges: FlowEdge[],
      boxes: Map<string, { x: number; y: number; w: number; h: number }>,
      theme: PaletteName,
    ) => string
  >
> = {
  journey: journeyMarkup,
  radar: radarMarkup,
  xychart: xychartMarkup,
  pie: pieMarkup,
  railroad: railroadMarkup,
  cynefin: cynefinMarkup,
  venn: vennMarkup,
  treeview: treeviewMarkup,
  treemap: treemapMarkup,
  packet: packetMarkup,
  quadrant: quadrantMarkup,
  wardley: wardleyMarkup,
  gantt: ganttMarkup,
};
