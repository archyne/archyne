/**
 * How the side panel's height is parted between the code and the inspector.
 *
 * Apart from layoutStore.ts, which keeps the share: only the divider asks for
 * this, and that comes after the first load.
 *
 * Both floors are also written into `.inspectors.sized`, in
 * components/inspectorResizer.css, which fits the share to a short window.
 */
export const MIN_INSPECTOR_HEIGHT = 100;
const MIN_CODE_HEIGHT = 140;

/** What the inspector may be in a column this tall, while dragging. */
export function clampInspectorHeight(px: number, column: number): number {
  const max = Math.max(column - MIN_CODE_HEIGHT, MIN_INSPECTOR_HEIGHT);
  return Math.min(Math.max(px, MIN_INSPECTOR_HEIGHT), max);
}

/** That height as a part of the column, or null in one with no room to share. */
export function inspectorShareOf(px: number, column: number): number | null {
  if (column <= MIN_INSPECTOR_HEIGHT) return null;
  return Math.round((clampInspectorHeight(px, column) / column) * 10000) / 10000;
}
