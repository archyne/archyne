import { useContext } from "react";
import { currentDrawing } from "../edgeTheme";
import type { Drawing } from "../model/drawingTheme";
import type { Paint } from "../render/paint";
import { useThemeStore } from "../theme";
import { StaticGraphContext } from "./graphSourceContext";

/**
 * How the diagram this is part of is drawn, where its file says so. None in a
 * preview, which is of another diagram than the one the canvas is drawing.
 */
export function useDrawing(): Drawing | undefined {
  return useContext(StaticGraphContext) ? undefined : currentDrawing();
}

/** What it is painted with: its own theme, or else light or dark as the app is. */
export function useCanvasTheme(): Paint {
  const app = useThemeStore((s) => s.resolved);
  return useDrawing()?.theme ?? app;
}
