/**
 * The colours given to the parts of a chart one at a time — a pie's slices, a
 * chart's curves. Mermaid has them in the theme's variables by the part's place
 * (`pie1` is the first slice's), so one that moves takes its colour with it.
 */
import { setting, withSettingAt } from "./settings";

/** How many places the theme has a colour for: one past them has another's. */
export const PLACES = 12;

/** A colour as a picker has it, for it goes into a picture's markup; none for anything else. */
export const safeColour = (value: string | undefined): string | undefined =>
  /^#(?:[0-9a-f]{3}){1,2}$/i.test(value ?? "")
    ? value!.length === 4
      ? value!.replace(/[^#]/g, "$&$&")
      : value
    : undefined;

/** Where Mermaid has the colour of what stands `k`th. */
export type PlaceOf = (k: number) => string[];

export const pieAt: PlaceOf = (k) => ["themeVariables", `pie${k + 1}`];
export const scaleAt: PlaceOf = (k) => ["themeVariables", `cScale${k}`];
/** A journey's sections, for which there are fewer. */
export const fillAt: PlaceOf = (k) => ["themeVariables", `fillType${k}`];
export const FILLS = 8;
/** A mindmap's branches: the first of the scale is not one of theirs. */
export const branchAt: PlaceOf = (k) => scaleAt(k + 1);
export const BRANCHES = PLACES - 1;

/** A part as it was read: where it stood among the others, and how many there were. */
export interface Stood {
  place?: number;
  among?: number;
}

/** The file with the colours of these parts where each stands now: see `movedColours`. */
export const carried = (
  code: string,
  at: PlaceOf,
  parts: Stood[],
  places: number = PLACES,
): string =>
  movedColours(
    code,
    at,
    parts.map((p) => p.place),
    parts.find((p) => p.among)?.among ?? 0,
    places,
  );

export const colourAt = (
  code: string,
  at: PlaceOf,
  k: number,
  places: number = PLACES,
): string | undefined =>
  code.includes("themeVariables") && k >= 0
    ? safeColour(setting(code, at(k % places)))
    : undefined;

export const withColourAt = (code: string, at: PlaceOf, k: number, colour: string | null) =>
  k < PLACES ? withSettingAt(code, at(k), colour) : code;

/**
 * The file once its parts have changed places: `was` is where each stood, none
 * for a new one. Read from the code as it was, whose settings it still has.
 */
export function movedColours(
  code: string,
  at: PlaceOf,
  was: Array<number | undefined>,
  before: number,
  places: number = PLACES,
) {
  if (!code.includes("themeVariables")) return code;
  // All of them new: other data, under the same colours.
  if (was.every((k) => k === undefined)) return code;
  const count = Math.min(places, Math.max(before, was.length));
  const had = Array.from({ length: count }, (_, k) => setting(code, at(k)));
  for (let k = 0; k < count; k++) {
    const from = was[k];
    // A new one past the others: the file's colour for it, if it has one.
    if (from === undefined && k >= before) continue;
    const now = from === undefined ? undefined : had[from];
    if (now !== had[k]) code = withSettingAt(code, at(k), now ?? null);
  }
  return code;
}

/**
 * The file with the colour each part has, by where it stands now, and none
 * where one of the `before` there were stands no longer. For the diagrams
 * written whole from the canvas, whose parts keep their colour themselves.
 */
export function laidColours(
  code: string,
  at: PlaceOf,
  own: Array<string | undefined>,
  before: number,
  places: number = PLACES,
): string {
  for (let k = 0; k < Math.min(places, Math.max(before, own.length)); k++) {
    if (own[k] === colourAt(code, at, k) || (!own[k] && k >= before)) continue;
    code = withColourAt(code, at, k, own[k] ?? null);
  }
  return code;
}
