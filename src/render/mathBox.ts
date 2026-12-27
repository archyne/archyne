/**
 * The formulas already drawn, by their TeX.
 *
 * Reading TeX takes KaTeX, which is far heavier than everything that draws a
 * diagram and is wanted by few of them. So it is loaded by `src/math`, when a
 * diagram has a formula, and what it makes is left here for the two that need
 * it in the middle of drawing: the canvas, and `renderSvg`, neither of which
 * can wait. A formula not here yet is shown as its TeX.
 */

import { decodeEntities } from "../model/entities";

/** The units `MathBox.markup` is drawn in, to an em of the label's type. */
export const MATH_EM = 100;

/** A formula as SVG. */
export interface MathBox {
  /** Shapes and text about the baseline, which is y = 0; filled by whoever draws it. */
  markup: string;
  /** In ems, as all three are. */
  width: number;
  /** How far it reaches above the baseline, and below it. */
  ascent: number;
  descent: number;
}

/**
 * Why a formula has no drawing: what is wrong with it, for a message to say.
 *
 * `command`: there is none by the name `at`, and `like` is what it may have
 * been. `open` and `close`: a brace without its other. `missing`: nothing comes
 * after `at`. `double`: two `at` on one letter. `pair`: a `\left` or a `\begin`
 * alone. `other`: what KaTeX says of it, in `message`, in English.
 */
export interface MathFault {
  kind: "command" | "open" | "close" | "missing" | "double" | "pair" | "other";
  at: string;
  like: string[];
  message: string;
}

/** How many formulas are kept: a document's many times over. */
const LIMIT = 500;
const drawn = new Map<string, MathBox | MathFault>();
const listeners = new Set<() => void>();
let version = 0;

/** The drawing of a formula, or nothing while it has none. */
export function mathBox(tex: string): MathBox | undefined {
  const box = drawn.get(tex);
  return box && "markup" in box ? box : undefined;
}

/** What is wrong with a formula, once it has been read and could not be. */
export function mathFaultOf(tex: string): MathFault | undefined {
  const box = drawn.get(tex);
  return box && "kind" in box ? box : undefined;
}

/** Whether this formula has been read, drawn or not: one with a mistake has no drawing. */
export function mathKnown(tex: string): boolean {
  return drawn.has(tex);
}

export function setMathBoxes(boxes: Iterable<readonly [string, MathBox | MathFault]>): void {
  if (drawn.size > LIMIT) drawn.clear();
  for (const [tex, box] of boxes) drawn.set(tex, box);
  version++;
  for (const tell of listeners) tell();
}

let reader: ((formulas: string[]) => Promise<void>) | null = null;

/**
 * Say how a formula is read. The app does, and with that whatever is laid out
 * by the size of its labels has the size of the formulas in them from the
 * start. The published renderer says nothing, and brings no KaTeX.
 */
export function setMathReader(read: (formulas: string[]) => Promise<void>): void {
  reader = read;
}

/** Read the formulas in a diagram's source before anything is measured. */
export async function readFormulas(code: string): Promise<void> {
  if (!reader || !code.includes("$$")) return;
  const found = [...code.matchAll(/\$\$([\s\S]+?)\$\$/g)].map((m) =>
    decodeEntities(m[1]).trim(),
  );
  // Without them the diagram is as good as it was: they are words in it.
  await reader(found).catch(() => {});
}

/** Changes whenever a formula gets its drawing, and with it its size. */
export const mathVersion = (): number => version;

export function onMath(tell: () => void): () => void {
  listeners.add(tell);
  return () => listeners.delete(tell);
}
