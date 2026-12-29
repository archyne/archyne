/**
 * A timeline's picture, as data — sizes, type, colours and where the parts of
 * a period sit — for both drawings: the canvas adapts it to React, the
 * emitter writes it as SVG, and neither has numbers of its own.
 *
 * Left to right (`LR`, the default) a period is a column: its name in a box,
 * the axis running through under it, and its events stacked below. Top to
 * bottom (`TD`) it is a row: the name on the left, the axis down the middle,
 * the events stacked on the right.
 */
import type { Direction } from "../model/types";
import { branchColours } from "./mindmap";
import type { Paint } from "./paint";

export const TL = {
  padX: 12,
  headerH: 34,
  eventH: 28,
  eventGap: 8,
  /** Between a period's name and its events: the axis runs through it. */
  axisGap: 26,
  /** Between two periods. */
  colGap: 24,
  sectionH: 30,
  sectionGap: 14,
  titleH: 36,
  minWidth: 120,
} as const;

const FAMILY = '"Segoe UI", system-ui, sans-serif';
export const TL_FONTS = {
  period: { family: FAMILY, size: 14, weight: 600 },
  event: { family: FAMILY, size: 13, weight: 400 },
  section: { family: FAMILY, size: 13, weight: 600 },
  title: { family: FAMILY, size: 18, weight: 600 },
} as const;

/** A section's colours — the same eight Mermaid cycles, as the mindmap's branches. */
export function sectionColours(index: number, theme: Paint, own?: string) {
  return branchColours(index, theme, own);
}

export function horizontal(direction: Direction | undefined): boolean {
  return direction !== "TD" && direction !== "TB" && direction !== "BT";
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where the parts of a period sit inside its own box of `w`×`h`: the name, the
 * axis segment (reaching half the gap past each side, so neighbours join into
 * one line), the dot on it, the connector down to the events, and the events.
 */
export function periodParts(
  w: number,
  events: number,
  direction: Direction | undefined,
  headerW: number,
): {
  header: Rect;
  axis: [number, number, number, number];
  dot: [number, number];
  connector: [number, number, number, number] | null;
  events: Rect[];
} {
  if (horizontal(direction)) {
    const axisY = TL.headerH + TL.axisGap / 2;
    const top = TL.headerH + TL.axisGap;
    return {
      header: { x: 0, y: 0, w, h: TL.headerH },
      axis: [-TL.colGap / 2, axisY, w + TL.colGap / 2, axisY],
      dot: [w / 2, axisY],
      connector: events > 0 ? [w / 2, TL.headerH, w / 2, top] : null,
      events: Array.from({ length: events }, (_, i) => ({
        x: 0,
        y: top + i * (TL.eventH + TL.eventGap),
        w,
        h: TL.eventH,
      })),
    };
  }
  const axisX = headerW + TL.axisGap / 2;
  const left = headerW + TL.axisGap;
  const eventW = Math.max(0, w - left);
  return {
    header: { x: 0, y: 0, w: headerW, h: TL.headerH },
    axis: [
      axisX,
      -TL.colGap / 2,
      axisX,
      Math.max(TL.headerH, eventsHeight(events)) + TL.colGap / 2,
    ],
    dot: [axisX, TL.headerH / 2],
    connector: events > 0 ? [headerW, TL.headerH / 2, left, TL.headerH / 2] : null,
    events: Array.from({ length: events }, (_, i) => ({
      x: left,
      y: i * (TL.eventH + TL.eventGap),
      w: eventW,
      h: TL.eventH,
    })),
  };
}

/** The height a stack of `n` events takes. */
export function eventsHeight(n: number): number {
  return n > 0 ? n * TL.eventH + (n - 1) * TL.eventGap : 0;
}
