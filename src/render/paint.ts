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

/**
 * The ink for words on a colour: near-black on a light
 * colour, white on a dark one — whichever reads (WCAG's luminance, 0.179
 * the point where the two contrast the same).
 */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#111111" : "#ffffff";
}

/** What is written on a slice or in a coloured box, `own` where it was given a colour. */
export const onSlice = (paint: Paint, own?: string): string =>
  own?.length === 7 ? inkOn(own) : (themeOf(paint)?.colours.text ?? "#ffffff");
