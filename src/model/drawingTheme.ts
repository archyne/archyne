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
    colours: theme(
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
    colours: theme(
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
    colours: theme(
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
    colours: theme(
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
    colours: theme(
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
    colours: theme(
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
    colours: theme(
      "#1b1b1f",
      "#e0dfdf",
      ["#111113", "#ffffff"],
      ["#1e1a2e", "#bdbccc"],
      "#cccccc",
      "#333333",
    ),
  },
};

/** A setting of the diagram's own `config`, as its front matter says it. */
function said(code: string, key: string): string | undefined {
  const front = frontMatter(code)?.text ?? "";
  const at = /^config:/m.exec(front);
  if (!at) return undefined;
  const config = front
    .slice(at.index)
    .replace(
      /^config:[^\n]*\n(?:[ \t]+[^\n]*\n?)*[\s\S]*/,
      (m) => /^config:[^\n]*(?:\n[ \t]+[^\n]*)*/.exec(m)![0],
    );
  return new RegExp(`(?:^[ \\t]+|[{,]\\s*)["']?${key}["']?:[ \\t]*["']?([\\w-]+)`, "m").exec(
    config,
  )?.[1];
}

export const themeSaid = (code: string) => said(code, "theme");

/** How this file's diagram is drawn, or nothing where it is Archyne's own way. */
export function drawingOf(code: string): Drawing | undefined {
  const known = Object.hasOwn(THEMES, themeSaid(code) ?? "") ? THEMES[themeSaid(code)!] : null;
  const sketch = said(code, "look") === "handDrawn";
  return known || sketch ? { ...known, sketch } : undefined;
}

/**
 * The same, for a page that is white whatever the drawing says: a dark theme's
 * light words would be lost on it, so it is drawn there in the light colours.
 */
export function onPaper(drawing: Drawing | undefined): Drawing | undefined {
  if (!drawing?.dark) return drawing;
  return drawing.sketch ? { sketch: true } : undefined;
}

/** The file with a setting of its `config` put to a value, or taken out for null. */
export function withSetting(code: string, key: "theme" | "look", value: string | null): string {
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  const front = frontMatter(code);
  const line = new RegExp(`^[ \\t]+${key}:[^\\n]*\\n`, "m");
  if (!front)
    return value ? ["---", "config:", `  ${key}: ${value}`, "---", code].join(eol) : code;
  let text = front.text;
  // The settings on one line, as `config: { theme: dark }`.
  const flow = /^(config:[ \t]*\{)([^\n]*)(\}[ \t]*\r?)$/m.exec(text);
  if (flow) {
    const own = new RegExp(
      `(^|,)[ \\t]*(["']?)${key}\\2[ \\t]*:[ \\t]*["']?[\\w-]+["']?[ \\t]*`,
    );
    const rest = flow[2]
      .replace(own, "")
      .replace(/^[ \t]*,/, "")
      .trim();
    const inside = [value && `${key}: ${value}`, rest].filter(Boolean).join(", ");
    text = text.replace(flow[0], () => (inside ? `${flow[1]} ${inside} ${flow[3]}` : ""));
    if (!inside) text = text.replace(/^[ \t]*\r?\n/gm, "");
  } else if (line.test(text)) {
    text = text.replace(line, (m) =>
      value ? `${/^[ \t]+/.exec(m)![0]}${key}: ${value}${eol}` : "",
    );
    text = text.replace(/^config:[ \t]*\r?\n(?![ \t])/m, "");
  } else if (value) {
    text = /^config:[ \t]*\r?\n/m.test(text)
      ? text.replace(/^config:[ \t]*\r?\n([ \t]*)/m, (m, pad) => {
          const lead = pad || "  ";
          return `${m.slice(0, m.length - pad.length)}${lead}${key}: ${value}${eol}${pad}`;
        })
      : `${text}config:${eol}  ${key}: ${value}${eol}`;
  }
  const rest = code.slice(front.from + front.text.length);
  return text.trim()
    ? code.slice(0, front.from) + text + rest
    : code.slice(0, front.from).replace(/---[ \t]*\r?\n$/, "") +
        rest.replace(/^---[ \t]*\r?\n?/, "");
}
