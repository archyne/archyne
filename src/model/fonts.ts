/**
 * The faces a diagram can be written in, and the one its file names.
 *
 * A picture carries the name of its font and not the font: whoever opens it
 * sees their own copy, or another face where they have none. So those offered
 * are the ones most machines have, and every name is written with a family to
 * fall back on.
 */

interface Offered {
  name: string;
  like: "sans-serif" | "serif" | "monospace" | "cursive";
  /** How wide it runs beside Segoe UI, for where nothing can measure it. */
  wide: number;
}

export const FONTS_OFFERED: Offered[] = [
  { name: "Arial", like: "sans-serif", wide: 1.01 },
  { name: "Calibri", like: "sans-serif", wide: 0.91 },
  { name: "Century Gothic", like: "sans-serif", wide: 1.09 },
  { name: "Tahoma", like: "sans-serif", wide: 1 },
  { name: "Trebuchet MS", like: "sans-serif", wide: 1 },
  { name: "Verdana", like: "sans-serif", wide: 1.15 },
  { name: "Impact", like: "sans-serif", wide: 0.9 },
  { name: "Cambria", like: "serif", wide: 0.98 },
  { name: "Garamond", like: "serif", wide: 0.88 },
  { name: "Georgia", like: "serif", wide: 1 },
  { name: "Times New Roman", like: "serif", wide: 0.92 },
  { name: "Consolas", like: "monospace", wide: 1 },
  { name: "Courier New", like: "monospace", wide: 1 },
  { name: "Comic Sans MS", like: "cursive", wide: 1.05 },
];

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i;

/** Known without its spaces too: Mermaid takes them out of an entity's style. */
const squeezed = (name: string) => name.replace(/ /g, "").toLowerCase();
const offered = (name: string) =>
  FONTS_OFFERED.find((f) => squeezed(f.name) === squeezed(name));

const unquoted = (name: string) =>
  name
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2")
    .trim();

/**
 * A `font-family` as it can be written into a stylesheet: each name quoted, and
 * something to fall back on at the end. Undefined for anything that is not a
 * list of names — it comes out of a file anybody may have written.
 */
export function fontStack(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 200) return undefined;
  const names = value.split(",").map(unquoted).filter(Boolean);
  if (names.length === 0) return undefined;
  if (!names.every((n) => /^[\p{L}\p{N}][\p{L}\p{N} _.+-]*$/u.test(n))) return undefined;
  if (!GENERIC.test(names[names.length - 1])) {
    names.push(offered(names[0])?.like ?? "sans-serif");
  }
  return names
    .map((n) => (GENERIC.test(n) ? n.toLowerCase() : `"${offered(n)?.name ?? n}"`))
    .join(", ");
}

/** The face a stack asks for before any other. */
export const fontName = (stack: string): string => unquoted(stack.split(",")[0]);

/** How wide a stack's first face runs, as a part of Segoe UI's width. */
export const fontWidth = (stack: string): number => offered(fontName(stack))?.wide ?? 1;

/** Where a file names its font: the value as written, and the place of it. */
export interface FontSaid {
  value: string;
  from: number;
  to: number;
}

const QUOTED = `"(?:[^"\\\\\\n]|\\\\.)*"|'[^'\\n]*'`;

/** The front matter's own lines: where they start, and what they are. */
export function frontMatter(code: string): { from: number; text: string } | null {
  const m = /^(\s*---[ \t]*\r?\n)([\s\S]*?)^---[ \t]*$/m.exec(code);
  return m && m.index === 0 ? { from: m[1].length, text: m[2] } : null;
}

/**
 * The font Mermaid draws this diagram in, where the file says one: the last
 * `%%{init}%%` that does, or else the front matter's `config`, its theme's
 * before its own.
 */
export function fontSaid(code: string): FontSaid | null {
  const inFlow = new RegExp(
    `(["']?)fontFamily\\1\\s*:\\s*(${QUOTED}|[^\\s"',{}][^,{}\\n]*)`,
    "d",
  );
  let said: FontSaid | null = null;
  const keep = (m: RegExpExecArray | null, base: number, group: number) => {
    if (!m) return;
    const [from, to] = m.indices![group];
    const value = code.slice(base + from, base + to).trimEnd();
    said = { value, from: base + from, to: base + from + value.length };
  };
  const front = frontMatter(code);
  if (front && /^config:/m.test(front.text)) {
    const lines = [...front.text.matchAll(/^.*$/gm)];
    let theme = -1;
    let indent = -1;
    for (const line of lines) {
      const deep = /^[ \t]*/.exec(line[0])![0].length;
      if (!line[0].trim()) continue;
      if (theme >= 0 && deep <= theme) theme = -1;
      if (/^[ \t]*themeVariables:[ \t]*$/.test(line[0])) theme = deep;
      const block = /^[ \t]+fontFamily:[ \t]*(\S.*)$/d.exec(line[0]);
      const base = front.from + line.index;
      if (block && (theme >= 0 || !said)) {
        // Only the config's own, not a family's inside it.
        if (indent < 0 || deep <= indent || theme >= 0) keep(block, base, 1);
      } else if (!block && /\{.*fontFamily/.test(line[0]) && !said) {
        keep(inFlow.exec(line[0]), base, 2);
      }
      if (deep > 0 && indent < 0) indent = deep;
    }
  }
  for (const m of code.matchAll(/%%\{\s*(?:init|initialize)\s*:[\s\S]*?\}\s*%%/g)) {
    keep(inFlow.exec(m[0]), m.index, 2);
  }
  return said;
}

const HAND = `"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive`;
const byHand = (code: string) =>
  /^[ \t]+look:[ \t]*["']?handDrawn/m.test(frontMatter(code)?.text ?? "");

/** The stack this file's diagram is drawn in, or undefined for our own. */
export function diagramFont(code: string): string | undefined {
  const value = code.includes("fontFamily") ? fontSaid(code)?.value : undefined;
  // Drawn by hand, it is written by hand, unless it says in what.
  if (!value) return byHand(code) ? HAND : undefined;
  // One string in quotes, with quotes of its own inside for some of the names.
  return fontStack(unquoted(value).replace(/\\(["'\\])/g, "$1"));
}
