/**
 * What a diagram looks like before anything in it is given a look of its own:
 * the colours, the weights and the hand it is drawn in.
 *
 * Said in the file with Mermaid's own settings, `theme` and `look`, so that a
 * diagram given one here has it wherever Mermaid draws it. The colours are
 * those Mermaid 13 paints with (`themes.ts`).
 */
import { frontMatter } from "./fonts";

export interface DrawingColours {
  bg: string;
  text: string;
  textDim: string;
  nodeFill: string;
  nodeStroke: string;
  edge: string;
  edgeLabel: string;
  edgeLabelBg: string;
  markerHollow: string;
  groupFill: string;
  groupStroke: string;
  /** What the families' own parts are made of: plates, rules and keys. */
  panel: string;
  panel2: string;
  border: string;
  accent: string;
}

/** One of Mermaid's themes: `themes.ts` has them. */
export interface Theme {
  dark: boolean;
  /** How thick a border and a link are drawn. */
  weight: number;
  colours: DrawingColours;
  /** A mind map's branches, a timeline's sections, a git graph's lanes. */
  lines: string[];
  /** How much of its line's colour fills what is on one. */
  wash: number;
  /** A chart's curves and bars, and the sets and sections that let others through. */
  plots: string[];
  /** An XY chart's, where they are others: its lines go over its bars. */
  series?: string[];
  /** A pie's slices and a journey's sections, which words are written on. */
  slices: string[];
  /** Round a slice, where it is not its own colour stronger. */
  rim?: string;
  /** A gantt chart's bars, each its fill and its border, and the bands behind them. */
  tasks: Record<"plain" | "done" | "active" | "crit", [string, string]> & { band: string };
}

export interface Drawing {
  /** None for Archyne's own colours, light or dark as the app is. */
  theme?: Theme;
  /** By hand: the lines waver and go over themselves. */
  sketch: boolean;
}

/** Mermaid's own way of saying settings before front matter had them. */
export const DIRECTIVE = /%%\{\s*init(?:ialize)?\s*:[\s\S]*?\}\s*%%/g;

/** A setting of the diagram's own `config`, as its front matter or its `init` says it. */
export function said(code: string, key: "theme" | "look"): string | undefined {
  const value = new RegExp(
    `(?:^[ \\t]+|[{,]\\s*)["']?${key}["']?\\s*:[ \\t]*["']?([\\w-]+)`,
    "m",
  );
  // The directive has the last word, in Mermaid too.
  for (const [init] of code.includes("%%{") ? code.matchAll(DIRECTIVE) : []) {
    const found = value.exec(init);
    if (found) return found[1];
  }
  const front = frontMatter(code)?.text ?? "";
  const config = /^config:[^\n]*(?:\n[ \t]+[^\n]*)*/m.exec(front)?.[0];
  return config && value.exec(config)?.[1];
}

export const themeSaid = (code: string) => said(code, "theme");

/** Archyne's own colours: what Mermaid, not knowing the name, draws as its default. */
export const ARCHYNE = "archyne";

export interface Look {
  /** One of `LOOK_NAMES`. */
  theme: string;
  sketch: boolean;
}

/** The look of a file that says none. The app sets it to what its user chose. */
let usual: Look = { theme: ARCHYNE, sketch: false };
export function setUsualLook(look: Look): void {
  usual = look;
}

export const usualLook = (): Look => usual;

export function lookOf(code: string): Look {
  const theme = themeSaid(code) ?? usual.theme;
  const look = said(code, "look");
  return {
    theme: Object.hasOwn(LOOK_NAMES, theme) ? theme : ARCHYNE,
    sketch: look ? look === "handDrawn" : usual.sketch,
  };
}

let themes: Record<string, Theme> | undefined;

/**
 * How this file's diagram is drawn, or nothing where it is Archyne's own way.
 * For a file already drawn: the themes come with the first that has one.
 */
export function drawingOf(code: string): Drawing | undefined {
  const { theme, sketch } = lookOf(code);
  return theme !== ARCHYNE || sketch ? { theme: themes?.[theme], sketch } : undefined;
}

/** The same, for a file met for the first time: in Archyne's colours if they do not come. */
export async function loadDrawing(code: string): Promise<Drawing | undefined> {
  if (!themes && lookOf(code).theme !== ARCHYNE) {
    try {
      themes = (await import("./themes")).THEMES;
    } catch (err) {
      console.warn(err);
    }
  }
  return drawingOf(code);
}

/**
 * The same, for a page that is white whatever the drawing says: a dark theme's
 * light words would be lost on it, so it is drawn there in the light colours.
 */
export function onPaper(drawing: Drawing | undefined): Drawing | undefined {
  if (!drawing?.theme?.dark) return drawing;
  return drawing.sketch ? { sketch: true } : undefined;
}

/** What each is called, by the name a file says it with. */
export const LOOK_NAMES: Record<string, string> = {
  [ARCHYNE]: "Archyne",
  default: "Mermaid",
  dark: "Mermaid dark",
  neutral: "Neutral",
  forest: "Forest",
  base: "Base",
  redux: "Redux",
  "redux-dark": "Redux dark",
};
