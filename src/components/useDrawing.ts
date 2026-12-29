import { useContext } from "react";
import { currentDrawing } from "../edgeTheme";
import type { Drawing } from "../model/drawingTheme";
import type { PaletteName } from "../render/boxModel";
import { useThemeStore } from "../theme";
import { StaticGraphContext } from "./graphSourceContext";

/**
 * How the diagram this is part of is drawn, where its file says so. None in a
 * preview, which is of another diagram than the one the canvas is drawing.
 */
export function useDrawing(): Drawing | undefined {
  return useContext(StaticGraphContext) ? undefined : currentDrawing();
}

/** Light or dark: the diagram's own theme, or else the app's. */
export function useCanvasTheme(): PaletteName {
  const app = useThemeStore((s) => s.resolved);
  const drawing = useDrawing();
  return drawing?.colours ? (drawing.dark ? "dark" : "light") : app;
}
