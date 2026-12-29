import type { Theme } from "../model/drawingTheme";
import { PALETTE, type PaletteName } from "./boxModel";

/** What a drawing is painted with: Archyne's light or dark, or the theme its file says. */
export type Paint = PaletteName | Theme;

export const themeOf = (paint: Paint): Theme | undefined =>
  typeof paint === "string" ? undefined : paint;

export const paletteOf = (paint: Paint) =>
  typeof paint === "string" ? PALETTE[paint] : paint.colours;

export const isLight = (paint: Paint): boolean =>
  typeof paint === "string" ? paint === "light" : !paint.dark;

/** The `k`th of a series that starts over when it runs out. */
export const nth = (k: number, series: readonly string[]): string => series[k % series.length];

/** What is written on a slice or in a coloured box. */
export const onSlice = (paint: Paint): string => themeOf(paint)?.colours.text ?? "#ffffff";
