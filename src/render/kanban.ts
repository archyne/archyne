/**
 * A kanban board's picture, as data, for both drawings — the canvas adapts
 * it, `renderSvg` writes it — so they cannot disagree: the sizes, the type,
 * how a card's words wrap, and the priority colours.
 */
import type { KanbanPriority } from "../model/types";
import { textMetrics } from "../textMetrics";
import { PALETTE, type PaletteName } from "./boxModel";
import { branchColours, mix } from "./mindmap";

export const KB = {
  columnW: 230,
  columnGap: 16,
  headerH: 38,
  pad: 10,
  cardGap: 8,
  cardPadX: 12,
  cardPadY: 9,
  lineH: 18,
  metaH: 20,
  /** The coloured edge down a card's left that says its priority. */
  stripe: 4,
} as const;

const FAMILY = '"Segoe UI", system-ui, sans-serif';
export const KB_FONTS = {
  column: { family: FAMILY, size: 14, weight: 600 },
  card: { family: FAMILY, size: 13, weight: 400 },
  meta: { family: FAMILY, size: 11, weight: 400 },
} as const;

/** Words broken into lines that fit `width`; a word too long for a line keeps one to itself. */
export function wrapWords(text: string, width: number): string[] {
  const metrics = textMetrics();
  const lines: string[] = [];
  for (const paragraph of text.split(/\n|<br\s*\/?>/i)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && metrics.measure(next, KB_FONTS.card).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** The inner width a card's words wrap at. */
export function cardTextWidth(): number {
  return KB.columnW - KB.pad * 2 - KB.cardPadX * 2 - KB.stripe;
}

/** A card's height: its wrapped words, and a row for its ticket and assignee when it has either. */
export function cardHeight(label: string, hasMeta: boolean): number {
  const lines = wrapWords(label, cardTextWidth()).length;
  return KB.cardPadY * 2 + lines * KB.lineH + (hasMeta ? KB.metaH : 0);
}

/** A priority's colour; the plain edge colour for a card without one. */
export function priorityColour(
  priority: KanbanPriority | undefined,
  theme: PaletteName,
): string {
  const at: Record<KanbanPriority, number> = { "Very High": 3, High: 0, Low: 2, "Very Low": 1 };
  return priority ? branchColours(at[priority], theme).line : branchColours(-1, theme).line;
}

/** A board's own surfaces: the column panel, the card, and the line round both. */
export function kanbanColours(theme: PaletteName): {
  column: string;
  card: string;
  border: string;
} {
  const c = PALETTE[theme];
  return {
    column: mix(c.edge, c.bg, 0.1),
    card: c.nodeFill,
    border: mix(c.edge, c.bg, 0.4),
  };
}
