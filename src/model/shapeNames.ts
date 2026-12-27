import { MORE_SHAPES, SHAPES, type Shape } from "./types";

/**
 * The other names Mermaid takes for a shape in `@{ shape: … }`, by the one the
 * model keeps. Without them `@{ shape: cyl }` was a plain box, though a
 * cylinder is something the canvas has always drawn.
 */
const ALIASES: Partial<Record<Shape, string>> = {
  square: "rect proc process rectangle",
  round: "rounded event",
  stadium: "terminal pill",
  subroutine: "fr-rect subprocess subproc framed-rectangle",
  cylinder: "cyl db database",
  circle: "circ",
  doublecircle: "dbl-circ double-circle",
  diamond: "diam decision question",
  hexagon: "hex prepare",
  trapezoid: "trap-b priority trapezoid-bottom",
  inv_trapezoid: "trap-t manual trapezoid-top inv-trapezoid",
  lean_right: "lean-r lean-right in-out",
  lean_left: "lean-l lean-left out-in",
  doc: "document",
  docs: "documents st-doc stacked-document",
  // `refdoc` is what an agent flow calls it.
  "lin-doc": "lined-document refdoc",
  "tag-doc": "tagged-document",
  "notch-rect": "card notched-rectangle",
  "lin-rect": "lined-rectangle lined-process lin-proc shaded-process",
  "div-rect": "div-proc divided-rectangle divided-process",
  "win-pane": "internal-storage window-pane",
  "st-rect": "procs processes stacked-rectangle",
  "tag-rect": "tagged-rectangle tag-proc tagged-process",
  "sl-rect": "manual-input sloped-rectangle",
  "bow-rect": "stored-data bow-tie-rectangle",
  delay: "half-rounded-rectangle",
  "curv-trap": "curved-trapezoid display",
  "notch-pent": "loop-limit notched-pentagon",
  flag: "paper-tape",
  tri: "extract triangle",
  "flip-tri": "manual-file flipped-triangle",
  "h-cyl": "das horizontal-cylinder",
  "lin-cyl": "disk lined-cylinder",
  datastore: "data-store",
  folder: "directory",
  brace: "comment brace-l",
  "sm-circ": "start small-circle",
  "f-circ": "junction filled-circle",
  "fr-circ": "stop framed-circle",
  "cross-circ": "summary crossed-circle",
  fork: "join",
  hourglass: "collate",
  bolt: "com-link lightning-bolt",
};

const BY_NAME = new Map<string, Shape>([
  ...[...SHAPES, ...MORE_SHAPES].map((s): [string, Shape] => [s, s]),
  ...Object.entries(ALIASES).flatMap(([shape, names]) =>
    names.split(" ").map((name): [string, Shape] => [name, shape as Shape]),
  ),
  // What an agent flow calls `(text)`: a name its own `@{ shape: … }` refuses.
  ["roundedRect", "round"],
]);

/** The shape a name in the file stands for: a box when nothing here draws it. */
export function shapeNamed(name: unknown): Shape {
  return BY_NAME.get(String(name)) ?? "square";
}

const MORE: ReadonlySet<string> = new Set(MORE_SHAPES);

/** Whether a shape has no brackets of its own, only `@{ shape: … }`. */
export function isNamedOnly(shape: Shape): boolean {
  return MORE.has(shape);
}
