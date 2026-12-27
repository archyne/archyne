/**
 * The markup a Mermaid label can hold, read into pieces that say how they look.
 *
 * Mermaid hands a label to the browser as HTML, so files use it: `<b>`, a
 * `<span style='color:red'>`, a list, `fa:fa-user`, `$$x^2$$`. Archyne draws a
 * label itself — on the canvas and in a picture — so the markup is *read* here
 * and never passed on. What comes out is text with a style beside it; a tag
 * this does not know stays in the text as it was written, and there is no path
 * by which one from a diagram reaches a page. See `label.ts` for why.
 */
import { decodeEntities } from "./entities";

/** How a piece of a label looks, beyond bold and italic. */
export interface RunLook {
  underline?: true;
  strike?: true;
  code?: true;
  mark?: true;
  small?: true;
  script?: "sub" | "sup";
  /** A CSS colour, checked to be nothing else. */
  color?: string;
}

/** A piece of a line. `icon` and `math` stand for a drawing, `text` for words. */
export interface Piece {
  text: string;
  bold: boolean;
  italic: boolean;
  look: RunLook;
  /** `fa:user` — a Font Awesome icon by its set and name. */
  icon?: string;
  /** The TeX between two `$$`. */
  math?: string;
}

/**
 * What a drawing is in the text of its line: one character that no space
 * breaks and nobody types, so a line can be wrapped and cut as a string.
 */
export const DRAWN = "\uFFFC";

/** Whether a label can hold any of this at all; most cannot. */
export function hasMarkup(label: string): boolean {
  return /<[/a-z]|\$\$|\bfa[bklrs]?:fa-/i.test(label);
}

type Style = Omit<Piece, "text" | "icon" | "math">;
const PLAIN: Style = { bold: false, italic: false, look: {} };

const COLOUR =
  /^(#[0-9a-f]{3,8}|[a-z]{3,24}|(rgb|hsl)a?\(\s*[\d.]+(deg)?%?([\s,/]+[\d.]+%?){2,3}\s*\))$/i;

/** A colour a diagram names, or nothing if it is anything but one. */
function colour(value: string | undefined): RunLook {
  const v = value?.trim() ?? "";
  return COLOUR.test(v) ? { color: v } : {};
}

const looks = (look: RunLook) => (s: Style) => ({ ...s, look: { ...s.look, ...look } });
const bold = (s: Style): Style => ({ ...s, bold: true });
const italic = (s: Style): Style => ({ ...s, italic: true });
const same = (s: Style): Style => s;

/** One attribute of a tag, unquoted and decoded. */
function attribute(attrs: string, name: string): string | undefined {
  const m = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    "i",
  ).exec(attrs);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : undefined;
}

/** What a `style='…'` asks for, as far as a label can be drawn with it. */
function styled(attrs: string): (s: Style) => Style {
  const css = attribute(attrs, "style") ?? "";
  return (s) => {
    let out = s;
    for (const decl of css.split(";")) {
      const at = decl.indexOf(":");
      const name = decl.slice(0, at).trim().toLowerCase();
      const value = decl
        .slice(at + 1)
        .replace(/!important/i, "")
        .trim()
        .toLowerCase();
      if (name === "color") out = looks(colour(value))(out);
      else if (name === "font-weight") {
        out = { ...out, bold: /^(bold|bolder|[6-9]00)$/.test(value) };
      } else if (name === "font-style")
        out = { ...out, italic: /^(italic|oblique)/.test(value) };
      else if (name.startsWith("text-decoration")) {
        if (value.includes("underline")) out = looks({ underline: true })(out);
        if (value.includes("line-through")) out = looks({ strike: true })(out);
      }
    }
    return out;
  };
}

/** The tags that change how the words in them look. */
const INLINE: Record<string, (s: Style) => Style> = {
  b: bold,
  strong: bold,
  i: italic,
  em: italic,
  cite: italic,
  var: italic,
  dfn: italic,
  u: looks({ underline: true }),
  ins: looks({ underline: true }),
  a: looks({ underline: true }),
  s: looks({ strike: true }),
  strike: looks({ strike: true }),
  del: looks({ strike: true }),
  code: looks({ code: true }),
  tt: looks({ code: true }),
  kbd: looks({ code: true }),
  samp: looks({ code: true }),
  mark: looks({ mark: true }),
  small: looks({ small: true }),
  sub: looks({ script: "sub" }),
  sup: looks({ script: "sup" }),
  span: same,
  font: same,
  big: same,
  abbr: same,
  q: same,
};

/** The tags whose words are on lines of their own. */
const BLOCK: Record<string, (s: Style) => Style> = {
  p: same,
  div: same,
  center: same,
  section: same,
  blockquote: same,
  ul: same,
  ol: same,
  li: same,
  hr: same,
  pre: looks({ code: true }),
  h1: bold,
  h2: bold,
  h3: bold,
  h4: bold,
  h5: bold,
  h6: bold,
};

/** Font Awesome's class names for its sets, and the prefix of each. */
const SETS: Record<string, string> = {
  "fa-solid": "fas",
  "fa-regular": "far",
  "fa-brands": "fab",
};

/** Whether a table has a name of its own: `<constructor>` is not a tag of ours. */
const has = (table: object, name: string): boolean => Object.hasOwn(table, name);

/** The icon an `<i class='fa fa-user'>` stands for. */
function iconClass(attrs: string): string | undefined {
  const names = (attribute(attrs, "class") ?? "").split(/\s+/);
  const set = names
    .map((c) => (has(SETS, c) ? SETS[c] : /^fa[bklrs]?$/.test(c) ? c : ""))
    .find(Boolean);
  const name = names.find((c) => /^fa-[\w-]+$/.test(c) && !has(SETS, c));
  return set && name ? `${set}:${name.slice(3)}` : undefined;
}

const TOKEN =
  /\$\$([\s\S]+?)\$\$|\b(fa[bklrs]?):fa-([\w-]+)|<(\/?)([a-z][a-z0-9]*)((?:\s[^<>]*)?)\/?>/gi;

/**
 * A label's lines, each a list of pieces.
 *
 * `newlines` is for a markdown string, which keeps its line breaks as they
 * are; in any other label a newline is only a space.
 */
export function readMarkup(label: string, newlines = false): Piece[][] {
  const lines: Piece[][] = [[]];
  /** The tags still open, each with the style its words had outside it. */
  const open: { tag: string; outside: Style; items?: number }[] = [];
  let style = PLAIN;
  let bullet = "";
  let blocks = 0;

  const line = () => lines[lines.length - 1];
  const put = (piece: Partial<Piece>) => {
    if (bullet) {
      line().push({ ...PLAIN, text: bullet });
      bullet = "";
    }
    line().push({ ...style, text: DRAWN, ...piece });
  };
  const text = (raw: string) => {
    for (const [i, part] of (newlines ? raw.split("\n") : [raw]).entries()) {
      if (i > 0) lines.push([]);
      // The space between two blocks is the file's layout, not a word.
      if (part && !(blocks > 0 && !part.trim() && line().length === 0)) {
        put({ text: decodeEntities(part) });
      }
    }
  };
  /** Words before a block and after one are not on its line. */
  const breakLine = () => {
    if (line().some((p) => p.text.trim())) lines.push([]);
    else line().length = 0;
  };

  let at = 0;
  for (const m of label.matchAll(TOKEN)) {
    const [all, tex, set, icon, close, rawTag, attrs = ""] = m;
    const tag = rawTag?.toLowerCase();
    if (tag && tag !== "br" && !has(INLINE, tag) && !has(BLOCK, tag)) continue;
    text(label.slice(at, m.index));
    at = m.index + all.length;

    if (tex !== undefined) {
      put({ math: decodeEntities(tex).trim() });
    } else if (icon) {
      put({ icon: `${set.toLowerCase()}:${icon.toLowerCase()}` });
    } else if (tag === "br") {
      lines.push([]);
    } else if (close) {
      const from = open.findLastIndex((o) => o.tag === tag);
      if (from >= 0) {
        style = open[from].outside;
        open.length = from;
      }
      if (tag in BLOCK) {
        bullet = "";
        breakLine();
      }
    } else {
      if (tag in BLOCK) {
        blocks++;
        breakLine();
        // One `<li>` ends the one before it, closed or not.
        if (tag === "li") {
          const last = open.findLastIndex(
            (o) => o.tag === "li" || o.tag === "ul" || o.tag === "ol",
          );
          if (last >= 0 && open[last].tag === "li") {
            style = open[last].outside;
            open.length = last;
          }
          const list = open.findLast((o) => o.tag === "ul" || o.tag === "ol");
          bullet = list?.tag === "ol" ? `${(list.items = (list.items ?? 0) + 1)}. ` : "• ";
        }
      }
      if (tag === "hr") continue;
      const drawn = tag === "i" || tag === "span" ? iconClass(attrs) : undefined;
      if (drawn) put({ icon: drawn });
      if (attrs.endsWith("/")) continue;
      open.push({ tag, outside: style });
      style = styled(attrs)((INLINE[tag] ?? BLOCK[tag])(style));
      if (tag === "font") style = looks(colour(attribute(attrs, "color")))(style);
    }
  }
  text(label.slice(at));
  // The last block closed its line, and there was nothing after it.
  if (blocks > 0 && lines.length > 1 && line().length === 0) lines.pop();
  return lines;
}
