/**
 * How the diagram's title is drawn, and where: a trailing comment beside the
 * others, e.g.
 *
 *   %% graph:title {"color":"#5b6ee1","size":24,"at":[0,-12]}
 *
 * Mermaid has no word for any of it — a title is text over the drawing, in the
 * size and the colour of the theme — so it is kept where the rest of the
 * layout is, and the file reads the same everywhere else.
 *
 * `at` is measured from where the title would stand unaided, over the middle
 * of the drawing: it stays with the drawing when that grows, and an untouched
 * title writes nothing at all.
 */

/** Faces every machine has, or has a near likeness of: a picture carries no font with it. */
export type TitleFont = "sans" | "serif" | "mono";

export const TITLE_FONTS: TitleFont[] = ["sans", "serif", "mono"];

/** Every field is optional and defaults out. */
export interface TitleStyle {
  /** `#rrggbb`; the text colour of the theme when unsaid. */
  color?: string;
  /** Type size in px. */
  size?: number;
  /** Omitted when bold, which a title is unless told otherwise. */
  bold?: boolean;
  italic?: boolean;
  font?: TitleFont;
  /** How far it has been moved from its place over the middle. */
  at?: { x: number; y: number };
}

export const TITLE_SIZE = { default: 16, min: 8, max: 120 };

// The line and no more: the blank ones around it are the file's own.
const LINE_RE = /^[ \t]*%%[ \t]*graph:title[ \t]+(\{.*\})[ \t]*$/m;

/** What differs from the title nobody has touched, and is of a kind that can be drawn. */
function said(raw: Record<string, unknown>): TitleStyle {
  const out: TitleStyle = {};
  const { color, size, bold, italic, font, at } = raw;
  // Six digits and nothing else: it is written into the picture's markup.
  if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) out.color = color;
  if (typeof size === "number" && Number.isFinite(size)) {
    const px = Math.min(TITLE_SIZE.max, Math.max(TITLE_SIZE.min, Math.round(size)));
    if (px !== TITLE_SIZE.default) out.size = px;
  }
  if (bold === false) out.bold = false;
  if (italic === true) out.italic = true;
  if (font === "serif" || font === "mono") out.font = font;
  if (typeof at === "object" && at !== null) {
    const [x, y] = Array.isArray(at)
      ? (at as unknown[])
      : [(at as { x?: unknown }).x, (at as { y?: unknown }).y];
    // A complete pair only: half a place would put the title at NaN.
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const place = { x: Math.round(x as number), y: Math.round(y as number) };
      if (place.x !== 0 || place.y !== 0) out.at = place;
    }
  }
  return out;
}

const isPlain = (style: TitleStyle) => Object.keys(style).length === 0;

/** The title's look, or null where the file says nothing of it. */
export function readTitleStyle(code: string): TitleStyle | null {
  const m = code.match(LINE_RE);
  if (!m) return null;
  try {
    const style = said(JSON.parse(m[1]) as Record<string, unknown>);
    return isPlain(style) ? null : style;
  } catch {
    return null;
  }
}

/** Replace, add or remove the line: a title like any other has none. */
export function patchTitleStyle(code: string, style: TitleStyle | null): string {
  const kept = said({ ...style });
  if (isPlain(kept)) {
    return LINE_RE.test(code) ? code.replace(LINE_RE, "").replace(/\n+$/, "\n") : code;
  }
  const { at, ...rest } = kept;
  const line = `%% graph:title ${JSON.stringify({ ...rest, ...(at ? { at: [at.x, at.y] } : {}) })}`;
  if (LINE_RE.test(code)) return code.replace(LINE_RE, line);
  return `${code.replace(/\n+$/, "")}\n${line}\n`;
}

/** Carry the look across a rewrite that dropped the line. One that brings its own wins. */
export function carryOverTitleStyle(oldCode: string, newCode: string): string {
  const old = LINE_RE.test(newCode) ? null : readTitleStyle(oldCode);
  return old ? patchTitleStyle(newCode, old) : newCode;
}
