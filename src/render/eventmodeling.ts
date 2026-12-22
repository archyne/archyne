/**
 * An event model's picture, as data, for both drawings — the canvas adapts
 * it, `renderSvg` writes it — so they cannot disagree.
 *
 * Laid out as Mermaid's `eventmodeling` lays one out: a band for each lane —
 * UI and automation at the top, commands and read models under it, events
 * at the bottom, a band of its own for each namespace — and the frames left
 * to right in the order written. A frame in the same lane as the one before
 * it follows it there; one in another lane starts under the end of it, so
 * the timeline reads as a staircase. Two things are done as Mermaid means
 * them rather than as 12.3 does them: frames of one namespace share its lane
 * (12.3 opens a lane for every such frame), and a frame never lands on top
 * of the one before it in its own lane.
 */
import type { TextMetrics } from "../textMetrics";
import { wrapText } from "../textMetrics";

export type EmEntity = "ui" | "pcr" | "cmd" | "rmo" | "evt";

const FAMILY = '"Segoe UI", system-ui, sans-serif';
export const EM_FONTS = {
  name: { family: FAMILY, size: 14, weight: 700 },
  data: { family: '"Cascadia Code", Consolas, monospace', size: 11.5, weight: 400 },
  lane: { family: FAMILY, size: 13, weight: 700 },
} as const;

/** Mermaid's own numbers (`eventmodeling/db.ts`). */
export const EM = {
  laneMin: 70,
  lanePad: 15,
  laneGap: 10,
  boxPad: 10,
  overlap: 90,
  minW: 80,
  maxW: 450,
  minH: 80,
  maxH: 750,
  startX: 250,
  textMax: 430,
  textPad: 10,
  labelX: 30,
  labelY: 30,
} as const;

/** Mermaid's colours for each kind of frame: fill, stroke. */
export const EM_COLOURS: Record<EmEntity, { fill: string; stroke: string }> = {
  ui: { fill: "#ffffff", stroke: "#dbdada" },
  pcr: { fill: "#edb3f6", stroke: "#b88cbf" },
  rmo: { fill: "#d3f1a2", stroke: "#a3b732" },
  cmd: { fill: "#bcd6fe", stroke: "#679ac3" },
  evt: { fill: "#ffb778", stroke: "#c19a0f" },
};

/** Every way of writing a kind, as Mermaid's grammar takes it. */
export const EM_ENTITY: Record<string, EmEntity> = {
  ui: "ui",
  pcr: "pcr",
  processor: "pcr",
  rmo: "rmo",
  readmodel: "rmo",
  cmd: "cmd",
  command: "cmd",
  evt: "evt",
  event: "evt",
};

/** A frame, as the layout needs it. */
export interface EmFrameIn {
  id: string;
  entity: EmEntity;
  /** As written: `Cart`, or `Shop.Cart` with its namespace. */
  name: string;
  reset: boolean;
  /** The frames its `->>` name, as ids — those not written yet are not drawn. */
  sources: string[] | null;
  /** The data shown under the name, if any. */
  data?: string;
}

export interface EmBox {
  x: number;
  y: number;
  w: number;
  h: number;
  lane: number;
}

export interface EmLane {
  index: number;
  label: string;
  y: number;
  height: number;
}

export interface EmRelation {
  source: string;
  target: string;
  /** Written with `->>`; else drawn from the order, to the frame before in another lane. */
  explicit: boolean;
}

/** `Shop.Cart` is `Cart` in the namespace `Shop`; any other name is all name. */
export function splitName(name: string): { namespace?: string; name: string } {
  const parts = name.split(".");
  return parts.length === 2 ? { namespace: parts[0], name: parts[1] } : { name };
}

const GROUP: Record<EmEntity, number> = { ui: 0, pcr: 0, cmd: 100, rmo: 100, evt: 200 };
const LABEL = [
  ["UI/Automation", "UI/A: "],
  ["Command/Read Model", "C/RM: "],
  ["Events", "Stream: "],
] as const;

/** The text in a frame: its name, wrapped, and its data under it. */
export function frameText(
  f: Pick<EmFrameIn, "name" | "data">,
  metrics: TextMetrics,
): { name: string[]; data: string[]; w: number; h: number } {
  const name = wrapText(splitName(f.name).name, EM_FONTS.name, EM.textMax, metrics);
  const data = (f.data ?? "")
    .split("\n")
    .flatMap((l) => (l.trim() ? wrapText(l, EM_FONTS.data, EM.textMax, metrics) : []));
  const lineH = (font: { family: string; size: number; weight: number }) =>
    metrics.measure("X", font).height;
  const w = Math.max(
    0,
    ...name.map((l) => metrics.measure(l, EM_FONTS.name).width),
    ...data.map((l) => metrics.measure(l, EM_FONTS.data).width),
  );
  const h =
    name.length * lineH(EM_FONTS.name) +
    (data.length ? 8 + data.length * lineH(EM_FONTS.data) : 0);
  return { name, data, w: Math.ceil(w), h: Math.ceil(h) };
}

/** A frame's box, from its text: Mermaid's padding, least and greatest sizes. */
export function frameSize(text: { w: number; h: number }): { w: number; h: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return {
    w: clamp(text.w + 2 * EM.textPad, EM.minW, EM.maxW) + 2 * EM.boxPad,
    h: clamp(text.h + 2 * EM.textPad, EM.minH, EM.maxH) + 2 * EM.boxPad,
  };
}

/**
 * Where every frame goes, the lanes behind them, and the relations drawn —
 * as Mermaid's `getState` works them out, frame by frame.
 */
export function emLayout(
  frames: EmFrameIn[],
  size: (f: EmFrameIn) => { w: number; h: number },
): { boxes: Map<string, EmBox>; lanes: EmLane[]; relations: EmRelation[]; width: number } {
  interface Lane {
    index: number;
    label: string;
    namespace?: string;
    right: number;
    tallest: number;
  }
  const lanes = new Map<number, Lane>();
  const boxes = new Map<string, EmBox & { right: number }>();
  const order: string[] = [];
  const relations: EmRelation[] = [];
  let previous: Lane | undefined;
  let last: (EmBox & { right: number }) | undefined;

  const laneFor = (f: EmFrameIn): Lane => {
    const group = GROUP[f.entity];
    const { namespace } = splitName(f.name);
    const [plain, prefix] = LABEL[group / 100];
    let index = group;
    if (namespace) {
      const known = [...lanes.values()].find(
        (l) => l.namespace === namespace && l.index > group && l.index < group + 100,
      );
      index =
        known?.index ??
        Math.max(group, ...[...lanes.keys()].filter((k) => k > group && k < group + 100)) + 1;
    }
    let lane = lanes.get(index);
    if (!lane) {
      lane = {
        index,
        label: namespace ? prefix + namespace : plain,
        namespace,
        right: 0,
        tallest: EM.laneMin,
      };
      lanes.set(index, lane);
    }
    return lane;
  };

  frames.forEach((f, k) => {
    const lane = laneFor(f);
    const { w, h } = size(f);
    let x: number;
    if (!previous || !last) x = EM.startX;
    else if (previous === lane && lane.right) x = lane.right + EM.boxPad;
    else x = last.right - EM.overlap + EM.boxPad;
    // Not on top of the last frame in its own lane, which Mermaid allows.
    if (lane.right) x = Math.max(x, lane.right + EM.boxPad);
    const box = { x, y: 0, w, h, lane: lane.index, right: x + w + EM.boxPad };
    lane.right = x + w;
    lane.tallest = Math.max(lane.tallest, h);
    boxes.set(f.id, box);
    order.push(f.id);
    previous = lane;
    last = box;

    // The relations into it: those written, from frames already placed; if
    // none are written, from the nearest frame before it in another lane —
    // unless it is the first, or a reset frame, which starts afresh.
    if (f.sources && f.sources.length) {
      const named = new Set(f.sources);
      for (const id of order) {
        if (named.has(id)) relations.push({ source: id, target: f.id, explicit: true });
      }
      return;
    }
    if (k === 0 || f.reset) return;
    for (let i = order.length - 2; i >= 0; i--) {
      const before = boxes.get(order[i])!;
      if (before.lane !== lane.index) {
        relations.push({ source: order[i], target: f.id, explicit: false });
        break;
      }
    }
  });

  const sorted = [...lanes.values()].sort((a, b) => a.index - b.index);
  const out: EmLane[] = [];
  let y = 0;
  for (const l of sorted) {
    const height = Math.max(EM.laneMin, l.tallest) + 2 * EM.lanePad;
    out.push({ index: l.index, label: l.label, y, height });
    y += height + EM.laneGap;
  }
  const laneY = new Map(out.map((l) => [l.index, l.y]));
  const placed = new Map<string, EmBox>();
  let width = 0;
  for (const [id, b] of boxes) {
    placed.set(id, {
      x: b.x,
      y: laneY.get(b.lane)! + EM.lanePad,
      w: b.w,
      h: b.h,
      lane: b.lane,
    });
    width = Math.max(width, b.right);
  }
  return { boxes: placed, lanes: out, relations, width: width + EM.lanePad };
}

/**
 * A relation's line, as Mermaid draws it: from two thirds along the source
 * to a third along the target, leaving the side that faces the target.
 */
export function relationLine(
  s: { x: number; y: number; w: number; h: number },
  t: { x: number; y: number; w: number; h: number },
): { x1: number; y1: number; x2: number; y2: number } {
  const up = s.y > t.y;
  return {
    x1: s.x + (s.w * 2) / 3,
    y1: up ? s.y : s.y + s.h,
    x2: t.x + t.w / 3,
    y2: up ? t.y + t.h : t.y,
  };
}

/** The arrowhead at the end of a relation's line, pointing along it. */
export function arrowHead(l: { x1: number; y1: number; x2: number; y2: number }): string {
  const a = Math.atan2(l.y2 - l.y1, l.x2 - l.x1);
  const p = (d: number, s: number) =>
    `${(l.x2 + Math.cos(a + s) * d).toFixed(1)},${(l.y2 + Math.sin(a + s) * d).toFixed(1)}`;
  return `M${l.x2.toFixed(1)},${l.y2.toFixed(1)} L${p(10, Math.PI - 0.34)} L${p(10, Math.PI + 0.34)} Z`;
}
