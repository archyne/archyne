/**
 * What a diagram looks like before anything in it is given a look of its own:
 * the colours, the weights and the hand it is drawn in.
 *
 * Said in the file with Mermaid's own settings, `theme` and `look`, so that a
 * diagram given one here has it wherever Mermaid draws it. The colours are
 * those Mermaid 13 paints a flowchart with, read off what it draws.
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

export interface Drawing {
  /** None for Archyne's own colours, light or dark as the app is. */
  colours?: DrawingColours;
  dark?: boolean;
  /** How thick a border and a link are drawn. */
  weight?: number;
  /** By hand: the lines waver and go over themselves. */
  sketch: boolean;
}

const theme = (
  bg: string,
  text: string,
  node: [fill: string, stroke: string],
  group: [fill: string, stroke: string],
  edge: string,
  plate: string,
): DrawingColours => ({
  bg,
  text,
  textDim: text,
  nodeFill: node[0],
  nodeStroke: node[1],
  edge,
  edgeLabel: text,
  edgeLabelBg: plate,
  markerHollow: bg,
  groupFill: group[0],
  groupStroke: group[1],
  panel: bg,
  panel2: node[0],
  border: edge,
  // Words are written in it, and a border can be too faint for them.
  accent: edge,
});

/** By the name Mermaid knows each by. */
export const THEMES: Record<
  string,
  { dark: boolean; weight: number; colours: DrawingColours }
> = {
  default: {
    dark: false,
    weight: 2,
    colours: /* @__PURE__ */ theme(
      "#ffffff",
      "#1f2240",
      ["#f0f1fe", "#6a6fdc"],
      ["#fdf4ff", "#e879f9"],
      "#1f2240",
      "#ffffff",
    ),
  },
  dark: {
    dark: true,
    weight: 2,
    colours: /* @__PURE__ */ theme(
      "#13141f",
      "#e8e9f7",
      ["#23254a", "#8a8ff5"],
      ["#1e1a2e", "#e879f9"],
      "#e8e9f7",
      "#13141f",
    ),
  },
  neutral: {
    dark: false,
    weight: 1,
    colours: /* @__PURE__ */ theme(
      "#ffffff",
      "#000000",
      ["#eeeeee", "#999999"],
      ["#fcfcfc", "#707070"],
      "#666666",
      "#ffffff",
    ),
  },
  forest: {
    dark: false,
    weight: 1,
    colours: /* @__PURE__ */ theme(
      "#ffffff",
      "#000000",
      ["#cde498", "#13540c"],
      ["#cdffb2", "#6eaa49"],
      "#000000",
      "#ffffff",
    ),
  },
  base: {
    dark: false,
    weight: 1,
    colours: /* @__PURE__ */ theme(
      "#ffffff",
      "#333333",
      ["#fff4dd", "#d9cfbc"],
      ["#f7f9ff", "#d2d4d9"],
      "#0b0b0b",
      "#f4f4f4",
    ),
  },
  redux: {
    dark: false,
    weight: 2,
    colours: /* @__PURE__ */ theme(
      "#ffffff",
      "#28253d",
      ["#ffffff", "#28253d"],
      ["#f9f9fb", "#bdbccc"],
      "#000000",
      "#ffffff",
    ),
  },
  "redux-dark": {
    dark: true,
    weight: 2,
    colours: /* @__PURE__ */ theme(
      "#1b1b1f",
      "#e0dfdf",
      ["#111113", "#ffffff"],
      ["#1e1a2e", "#bdbccc"],
      "#cccccc",
      "#333333",
    ),
  },
};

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
  /** One of `THEMES`, or `ARCHYNE`. */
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
    theme: Object.hasOwn(THEMES, theme) ? theme : ARCHYNE,
    sketch: look ? look === "handDrawn" : usual.sketch,
  };
}

/** How this file's diagram is drawn, or nothing where it is Archyne's own way. */
export function drawingOf(code: string): Drawing | undefined {
  const { theme, sketch } = lookOf(code);
  return theme !== ARCHYNE || sketch ? { ...THEMES[theme], sketch } : undefined;
}

/**
 * The same, for a page that is white whatever the drawing says: a dark theme's
 * light words would be lost on it, so it is drawn there in the light colours.
 */
export function onPaper(drawing: Drawing | undefined): Drawing | undefined {
  if (!drawing?.dark) return drawing;
  return drawing.sketch ? { sketch: true } : undefined;
}

/** As Mermaid calls them: the names are what the file says. */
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
