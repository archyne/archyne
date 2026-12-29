/**
 * A user journey's picture, as data, for both drawings — the canvas adapts
 * it, `renderSvg` writes it — so they cannot disagree.
 *
 * Laid out as Mermaid lays one out: the actors' legend down the left, the
 * tasks left to right 200 apart after it, each under its section's band, a
 * dashed line down from each to its face — higher the better it went —
 * and the arrow of time across. Text is measured by character count, the
 * same in the browser, in tests and in the renderer.
 */

import { nth, themeOf, type Paint } from "./paint";

export const JY = {
  width: 150,
  height: 50,
  step: 200,
  leftMargin: 150,
  sectionY: 50,
  taskY: 110,
  faceR: 15,
  faceTop: 300,
  faceStep: 30,
  bottom: 450,
  legendY: 60,
  legendRow: 20,
  arrowY: 200,
  fontSize: 14,
} as const;

export const JY_FONT = '"Segoe UI", system-ui, sans-serif';

const FILLS = ["#191970", "#8B008B", "#4B0082", "#2F4F4F", "#800000", "#8B4513", "#00008B"];
const ACTORS = ["#8FBC8F", "#7CFC00", "#00FFFF", "#20B2AA", "#B0E0E6", "#FFFFE0"];

export const jySectionFill = (k: number, paint: Paint, own?: string) =>
  own ?? nth(k, themeOf(paint)?.slices ?? FILLS);
export const jyActorColour = (k: number) => nth(k, ACTORS);

/** Width of `text` at the task font, by character count. */
const width = (text: string, size: number = JY.fontSize) => text.length * size * 0.55;

/** Where the tasks start: after the legend, wider when an actor's name is long, as Mermaid widens it. */
export function jyLeft(actors: string[]): number {
  const w = Math.max(0, ...actors.map((a) => width(a, 16)));
  return JY.leftMargin + (w > JY.leftMargin - w ? w : 0);
}

export const jyTaskX = (i: number, left: number) => left + i * JY.step;
export const jyFaceY = (score: number) => JY.faceTop + (5 - score) * JY.faceStep;

/** The score a face dropped at `y` (its middle) stands for: 1 to 5. */
export function jyScoreAt(y: number): number {
  return Math.min(5, Math.max(1, Math.round(5 - (y - JY.faceTop) / JY.faceStep)));
}

/** A task's or section's name in lines that fit its box. */
export function jyWrap(text: string, room: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && width(next) > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** The picture's width for `count` tasks, and the arrow's end. */
export function jyExtent(left: number, count: number): { width: number; arrowEnd: number } {
  const arrowEnd = left + Math.max(0, count - 1) * JY.step + 196;
  return { width: arrowEnd + 16, arrowEnd };
}

/** A face's mouth, its middle at (0, 0): a smile over 3, a frown under, flat at 3. */
export function jyMouth(score: number): string {
  if (score > 3) return "M-7,2 A7,7 0 0 0 7,2";
  if (score < 3) return "M-7,9 A7,7 0 0 1 7,9";
  return "M-5,7 L5,7";
}
