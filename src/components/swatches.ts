/**
 * Fill and border together, a click each: draw.io's own palette, which the
 * diagrams imported from it already speak, and one dark pair for the dark
 * theme. The text colour is whichever reads on the fill.
 */
export const COLOUR_PRESETS: Array<{ fill: string; stroke: string }> = [
  { fill: "#dae8fc", stroke: "#6c8ebf" },
  { fill: "#d5e8d4", stroke: "#82b366" },
  { fill: "#ffe6cc", stroke: "#d79b00" },
  { fill: "#fff2cc", stroke: "#d6b656" },
  { fill: "#f8cecc", stroke: "#b85450" },
  { fill: "#e1d5e7", stroke: "#9673a6" },
  { fill: "#f5f5f5", stroke: "#666666" },
  { fill: "#2d3748", stroke: "#718096" },
];

/** Offered inside each picker as well, where the browser shows suggestions. */
export const SWATCHES = [
  ...new Set([...COLOUR_PRESETS.flatMap((p) => [p.fill, p.stroke]), "#ffffff", "#000000"]),
];
