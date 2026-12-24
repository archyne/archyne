import { createElement, lazy, Suspense, type ComponentType } from "react";
import type { EdgeTypes, NodeTypes } from "@xyflow/react";
import type { AnyNode, DiagramKind, FlowEdge } from "../../model/types";
import type { MessageKey } from "../../i18n/en";

/**
 * The canvas side of the families in `model/families.ts`: their node and
 * edge views, their inspector fields and their palette items, each view
 * loaded the first time one is drawn — see `mindmap/lazy.tsx`.
 *
 * Plain TypeScript rather than a component file, so the canvas can import
 * these maps without costing React's fast refresh (`registry.tsx` holds the
 * one component).
 */

type Loader = () => Promise<Record<string, unknown>>;

/** A lazy React Flow slot for the export `name` of what `load` loads. */
function slot<P extends object>(load: Loader, name: string): ComponentType<P> {
  const View = lazy(() => load().then((m) => ({ default: m[name] as ComponentType<P> })));
  return function Slot(props: P) {
    return createElement(Suspense, { fallback: null }, createElement(View, props));
  };
}

const gantt = () => import("../gantt/GnViews");
const ganttFields = () => import("../gantt/GnFields");
const wardley = () => import("../wardley/WlViews");
const wardleyFields = () => import("../wardley/WlFields");
const quadrant = () => import("../quadrant/QdViews");
const quadrantFields = () => import("../quadrant/QdFields");
const packet = () => import("../packet/PkViews");
const packetFields = () => import("../packet/PkFields");
const treemap = () => import("../treemap/TmViews");
const treemapFields = () => import("../treemap/TmFields");
const treeview = () => import("../treeview/TvViews");
const treeviewFields = () => import("../treeview/TvFields");
const venn = () => import("../venn/VnViews");
const vennFields = () => import("../venn/VnFields");
const cynefin = () => import("../cynefin/CfViews");
const cynefinFields = () => import("../cynefin/CfFields");
const railroad = () => import("../railroad/RrViews");
const railroadFields = () => import("../railroad/RrFields");
const pie = () => import("../pie/PiViews");
const pieFields = () => import("../pie/PiFields");
const xychart = () => import("../xychart/XyViews");
const xychartFields = () => import("../xychart/XyFields");
const radar = () => import("../radar/RdViews");
const radarFields = () => import("../radar/RdFields");
const journey = () => import("../journey/JyViews");
const journeyFields = () => import("../journey/JyFields");

export const FAMILY_NODE_TYPES: NodeTypes = {
  gnchart: slot(gantt, "GnChartView"),
  gntask: slot(gantt, "GnTaskView"),
  wlmap: slot(wardley, "WlMapView"),
  wlnode: slot(wardley, "WlNodeView"),
  wlnote: slot(wardley, "WlNoteView"),
  qdchart: slot(quadrant, "QdChartView"),
  qdpoint: slot(quadrant, "QdPointView"),
  pkchart: slot(packet, "PkChartView"),
  pkblock: slot(packet, "PkBlockView"),
  tmsection: slot(treemap, "TmBoxView"),
  tmleaf: slot(treemap, "TmBoxView"),
  tmtitle: slot(treemap, "TmTitleView"),
  tvtree: slot(treeview, "TvTreeView"),
  tvnode: slot(treeview, "TvNodeView"),
  vnpicture: slot(venn, "VnPictureView"),
  vnset: slot(venn, "VnAreaView"),
  vnunion: slot(venn, "VnAreaView"),
  cfpicture: slot(cynefin, "CfPictureView"),
  cfitem: slot(cynefin, "CfItemView"),
  rrrule: slot(railroad, "RrRuleView"),
  rrtitle: slot(railroad, "RrTitleView"),
  pipicture: slot(pie, "PiPictureView"),
  pislice: slot(pie, "PiSliceView"),
  xypicture: slot(xychart, "XyPictureView"),
  xyline: slot(xychart, "XyLineView"),
  xybar: slot(xychart, "XyBarView"),
  xypoint: slot(xychart, "XyPointView"),
  rdpicture: slot(radar, "RdPictureView"),
  rdcurve: slot(radar, "RdCurveView"),
  rdpoint: slot(radar, "RdPointView"),
  jypicture: slot(journey, "JyPictureView"),
  jysection: slot(journey, "JySectionView"),
  jytask: slot(journey, "JyTaskView"),
  jyface: slot(journey, "JyFaceView"),
};

export const FAMILY_EDGE_TYPES: EdgeTypes = {
  wllink: slot(wardley, "WlLink"),
};

/** The inspector's fields for a node or edge, by its type. */
export const FAMILY_FIELDS: Record<
  string,
  ComponentType<{ node?: AnyNode; edge?: FlowEdge }>
> = {
  gntask: slot(ganttFields, "GnTaskFields"),
  wlnode: slot(wardleyFields, "WlNodeFields"),
  wlnote: slot(wardleyFields, "WlNodeFields"),
  wllink: slot(wardleyFields, "WlLinkFields"),
  qdpoint: slot(quadrantFields, "QdPointFields"),
  pkblock: slot(packetFields, "PkBlockFields"),
  tmsection: slot(treemapFields, "TmBoxFields"),
  tmleaf: slot(treemapFields, "TmBoxFields"),
  tvnode: slot(treeviewFields, "TvNodeFields"),
  vnset: slot(vennFields, "VnAreaFields"),
  vnunion: slot(vennFields, "VnAreaFields"),
  cfitem: slot(cynefinFields, "CfItemFields"),
  rrrule: slot(railroadFields, "RrRuleFields"),
  pislice: slot(pieFields, "PiSliceFields"),
  xybar: slot(xychartFields, "XyValueFields"),
  xypoint: slot(xychartFields, "XyValueFields"),
  rdcurve: slot(radarFields, "RdCurveFields"),
  rdpoint: slot(radarFields, "RdPointFields"),
  jysection: slot(journeyFields, "JySectionFields"),
  jytask: slot(journeyFields, "JyTaskFields"),
  jyface: slot(journeyFields, "JyTaskFields"),
};

/** A family's own panel with nothing picked, for one without a form of its own. */
export const FAMILY_META: Partial<Record<DiagramKind, ComponentType>> = {
  cynefin: slot(cynefinFields, "CfMeta"),
};

/** What each family's palette adds: `what` is handed to its module's `add`. */
export const FAMILY_PALETTE: Partial<
  Record<DiagramKind, Array<{ labelKey: MessageKey; what: string; preview: string }>>
> = {
  gantt: [
    { labelKey: "gantt.task", what: "task", preview: "M6,8 h24 v8 h-24 Z" },
    { labelKey: "gantt.milestone", what: "milestone", preview: "M24,5 l7,7 l-7,7 l-7,-7 Z" },
    {
      labelKey: "gantt.section",
      what: "section",
      preview: "M4,4 h40 v16 h-40 Z M10,9 h14 v6 h-14 Z",
    },
  ],
  wardley: [
    {
      labelKey: "wardley.component",
      what: "component",
      preview: "M24,12 m-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 M31,7 h10",
    },
    { labelKey: "wardley.anchor", what: "anchor", preview: "M12,8 h24 M12,12 h24 M12,16 h24" },
    { labelKey: "wardley.note", what: "note", preview: "M10,9 h28 M10,15 h20" },
  ],
  quadrant: [
    {
      labelKey: "qd.point",
      what: "point",
      preview:
        "M4,4 h40 v16 h-40 Z M24,4 v16 M4,12 h40 M31,8 m-2,0 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0",
    },
  ],
  packet: [
    {
      labelKey: "pk.field",
      what: "field",
      preview: "M4,6 h18 v12 h-18 Z M26,6 h18 v12 h-18 Z",
    },
  ],
  treemap: [
    {
      labelKey: "treemap.item",
      what: "item",
      preview: "M4,4 h24 v16 h-24 Z M30,4 h14 v16 h-14 Z",
    },
    {
      labelKey: "treemap.section",
      what: "section",
      preview: "M4,3 h40 v18 h-40 Z M4,8 h40 M8,11 h16 v7 h-16 Z",
    },
  ],
  treeview: [
    { labelKey: "treeview.file", what: "file", preview: "M14,4 h14 l6,6 v12 h-20 Z" },
    { labelKey: "treeview.folder", what: "folder", preview: "M8,6 h12 l3,3 h17 v13 h-32 Z" },
  ],
  venn: [
    {
      labelKey: "venn.set",
      what: "set",
      preview:
        "M18,12 m-9,0 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0 M30,12 m-9,0 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0",
    },
  ],
  cynefin: [{ labelKey: "cynefin.item", what: "item", preview: "M8,7 h32 v10 h-32 Z" }],
  railroad: [
    {
      labelKey: "railroad.rule",
      what: "rule",
      preview:
        "M2,12 H10 M10,6 h12 v12 h-12 Z M22,12 H30 M30,6 h12 a6,6 0 0 1 0,12 h-12 a6,6 0 0 1 0,-12 M44,12 H46",
    },
  ],
  pie: [{ labelKey: "pie.slice", what: "slice", preview: "M24,12 L24,2 A10,10 0 0 1 33,16 Z" }],
  xychart: [
    {
      labelKey: "xy.category",
      what: "next",
      preview: "M6,20 h36 M14,20 v-10 h6 v10 M28,20 v-14 h6 v14",
    },
    {
      labelKey: "xy.bar",
      what: "bar",
      preview: "M6,20 h36 M10,20 v-6 h6 v6 M21,20 v-10 h6 v10 M32,20 v-14 h6 v14",
    },
    { labelKey: "xy.line", what: "line", preview: "M6,18 L16,12 L26,14 L40,5" },
  ],
  radar: [
    { labelKey: "rd.axis", what: "axis", preview: "M24,12 L24,2 M24,12 L33,17 M24,12 L15,17" },
    { labelKey: "rdc.curve", what: "curve", preview: "M24,4 L32,15 L17,17 Z" },
  ],
  journey: [
    { labelKey: "jr.task", what: "task", preview: "M10,6 h28 v12 h-28 Z" },
    {
      labelKey: "tl.section",
      what: "section",
      preview: "M4,3 h40 v7 h-40 Z M4,13 h18 v8 h-18 Z M26,13 h18 v8 h-18 Z",
    },
  ],
};

/** The form a family had before its canvas, shown with nothing picked (`FORM_FAMILIES`). */
export const FAMILY_FORM: Partial<Record<DiagramKind, string>> = {
  gantt: "gantt",
  quadrant: "quadrantChart",
  packet: "packet",
  treemap: "treemap",
  pie: "pie",
  xychart: "xychart",
  radar: "radar",
  journey: "journey",
};
