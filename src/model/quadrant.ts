/**
 * A quadrant chart's points and labels, as rows that can be edited one at
 * a time.
 *
 * Read from the text, like a pie chart's slices (see `model/pie.ts`): every
 * line nobody edited is kept as it was — comments, `classDef`s, a point's
 * class and its styling — and a change rewrites only its own line.
 *
 * A point is `Name: [x, y]`, optionally `Name:::class: [x, y]` and followed
 * by styling (`radius: 10, color: #f00`). The axes are `x-axis Low --> High`
 * (the right-hand label may be left out) and `y-axis Bottom --> Top`; the
 * quadrants `quadrant-1` (top right) to `quadrant-4` (bottom right), counted
 * anticlockwise as Mermaid counts them.
 *
 * Mermaid's lexer is strict, and what it refuses is written so it accepts
 * it: a coordinate is between 0 and 1 with a leading digit, and `1` not
 * `1.0`; a label holding brackets, colons or quotes is quoted.
 */

export interface QuadrantPoint {
  kind: "point";
  name: string;
  /** `:::class`, as written, or "". */
  cls: string;
  x: string;
  y: string;
  /** Whatever followed the coordinates — styling, a comment — kept as written. */
  rest: string;
  raw: string;
  indent: string;
}

export interface QuadrantOther {
  kind: "other";
  raw: string;
}

export type QuadrantLine = QuadrantPoint | QuadrantOther;

const POINT =
  /^(\s*)("[^"]*"|[^:[\]"\s][^:[\]"]*?)\s*(:::[\w-]+)?\s*:\s*\[\s*([^,\]]*?)\s*,\s*([^\]]*?)\s*\]\s*(.*)$/;
const KEYWORD =
  /^\s*(quadrantChart|title|x-axis|y-axis|quadrant-[1-4]|classDef|accTitle|accDescr|%%)\b/;

const unquote = (text: string) => text.trim().replace(/^"(.*)"$/, "$1");

export function readQuadrant(code: string): QuadrantLine[] {
  return code
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((raw): QuadrantLine => {
      const m = KEYWORD.test(raw) ? null : POINT.exec(raw);
      if (!m) return { kind: "other", raw };
      return {
        kind: "point",
        indent: m[1],
        name: unquote(m[2]),
        cls: m[3] ?? "",
        x: m[4],
        y: m[5],
        rest: m[6],
        raw,
      };
    });
}

export function writeQuadrant(lines: QuadrantLine[]): string {
  return lines.map((l) => l.raw).join("\n") + "\n";
}

/** A coordinate as a number, or null when it is not one. */
export function coord(value: string): number | null {
  const v = Number(value.trim().replace(",", "."));
  return value.trim() !== "" && Number.isFinite(v) ? v : null;
}

/** A coordinate as Mermaid's lexer takes it: 0 to 1, two places, `1` not `1.0`. */
export function formatCoord(value: number): string {
  const v = Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
  return String(v);
}

/** A label as Mermaid will read it: bare when it can be, quoted when not. */
export function quoteText(text: string, fallback: string): string {
  const t = text.replace(/\n/g, " ").trim() || fallback;
  if (/^[\p{L}\p{N}][\p{L}\p{N} _.&+/-]*$/u.test(t)) return t;
  return `"${t.replace(/"/g, "”")}"`;
}

export function pointLine(p: Omit<QuadrantPoint, "kind" | "raw">): string {
  const x = formatCoord(coord(p.x) ?? 0.5);
  const y = formatCoord(coord(p.y) ?? 0.5);
  return `${p.indent}${quoteText(p.name, "Point")}${p.cls}: [${x}, ${y}]${p.rest ? ` ${p.rest}` : ""}`;
}

export function points(lines: QuadrantLine[]): Array<{ index: number; point: QuadrantPoint }> {
  return lines.flatMap((l, index) => (l.kind === "point" ? [{ index, point: l }] : []));
}

/** A point changed: rewritten from its fields; untouched points keep their line. */
export function withPoint(
  lines: QuadrantLine[],
  index: number,
  patch: Partial<Pick<QuadrantPoint, "name" | "x" | "y" | "rest">>,
): QuadrantLine[] {
  return lines.map((l, i) => {
    if (i !== index || l.kind !== "point") return l;
    const next = { ...l, ...patch };
    return { ...next, raw: pointLine(next) };
  });
}

/** The colour said in a point's own styling, and that styling with another, or none. */
const COLOUR = /(^|,)\s*color\s*:\s*([^,%\s]+)\s*/;

export const pointColour = (rest: string): string | undefined => COLOUR.exec(rest)?.[2];

export function withPointColour(rest: string, colour: string | null): string {
  const [, style, note] = /^(.*?)\s*(%%.*)?$/.exec(rest)!;
  const others = style.replace(COLOUR, "").replace(/^\s*,\s*/, "");
  const next = COLOUR.test(style)
    ? colour
      ? style.replace(COLOUR, (m, _, was) => m.replace(was, colour))
      : others
    : [others, colour && `color: ${colour}`].filter(Boolean).join(", ");
  return [next.trim(), note].filter(Boolean).join(" ");
}

/** A new point after the last one (or at the end), at (`x`, `y`). */
export function addPoint(
  lines: QuadrantLine[],
  name: string,
  x: number,
  y: number,
): QuadrantLine[] {
  const found = points(lines);
  const indent = found[0]?.point.indent ?? "  ";
  const fields = { name, cls: "", x: formatCoord(x), y: formatCoord(y), rest: "", indent };
  const point: QuadrantPoint = { kind: "point", ...fields, raw: pointLine(fields) };
  const at = (found.at(-1)?.index ?? lines.length - 1) + 1;
  return [...lines.slice(0, at), point, ...lines.slice(at)];
}

export function removeLine(lines: QuadrantLine[], index: number): QuadrantLine[] {
  return lines.filter((_, i) => i !== index);
}

/* ---------- the labels: title, axes, quadrants ---------- */

type Key =
  "title" | "x-axis" | "y-axis" | "quadrant-1" | "quadrant-2" | "quadrant-3" | "quadrant-4";

/** The order Mermaid's documentation writes them in, which is where a new one goes. */
const ORDER: Key[] = [
  "title",
  "x-axis",
  "y-axis",
  "quadrant-1",
  "quadrant-2",
  "quadrant-3",
  "quadrant-4",
];

function find(lines: QuadrantLine[], key: Key): { index: number; value: string } | null {
  const re = new RegExp(`^\\s*${key}(?:\\s+(.*))?$`);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].kind === "other" ? re.exec(lines[i].raw) : null;
    if (m) return { index: i, value: (m[1] ?? "").trim() };
  }
  return null;
}

function put(lines: QuadrantLine[], key: Key, value: string): QuadrantLine[] {
  const at = find(lines, key);
  if (at) {
    if (!value) return removeLine(lines, at.index);
    const indent = /^\s*/.exec(lines[at.index].raw)![0];
    const raw = `${indent}${key} ${value}`;
    return lines.map((l, i) => (i === at.index ? { kind: "other", raw } : l));
  }
  if (!value) return lines;
  // After the last label that comes before it, else straight after the header.
  const before = ORDER.slice(0, ORDER.indexOf(key))
    .map((k) => find(lines, k)?.index ?? -1)
    .reduce((a, b) => Math.max(a, b), -1);
  const header = lines.findIndex((l) => /^\s*quadrantChart\b/.test(l.raw));
  const after = Math.max(before, header);
  const indent = points(lines)[0]?.point.indent ?? "  ";
  const line: QuadrantOther = { kind: "other", raw: `${indent}${key} ${value}` };
  return [...lines.slice(0, after + 1), line, ...lines.slice(after + 1)];
}

export function title(lines: QuadrantLine[]): string {
  return find(lines, "title")?.value ?? "";
}

export function withTitle(lines: QuadrantLine[], value: string): QuadrantLine[] {
  return put(lines, "title", value.replace(/\n/g, " ").trim());
}

/** An axis's two ends: left and right for x, bottom and top for y. */
export function axis(lines: QuadrantLine[], which: "x" | "y"): { from: string; to: string } {
  const value = find(lines, `${which}-axis`)?.value ?? "";
  const [from, to = ""] = value.split(/\s*-->\s*/);
  return { from: unquote(from ?? ""), to: unquote(to) };
}

export function withAxis(
  lines: QuadrantLine[],
  which: "x" | "y",
  from: string,
  to: string,
): QuadrantLine[] {
  const a = from.trim();
  const b = to.trim();
  // Mermaid allows the far end alone to be left out, not the near one.
  const value =
    !a && !b ? "" : `${quoteText(a, "Low")}${b ? ` --> ${quoteText(b, "High")}` : ""}`;
  return put(lines, `${which}-axis`, value);
}

export function quadrantLabel(lines: QuadrantLine[], n: 1 | 2 | 3 | 4): string {
  return unquote(find(lines, `quadrant-${n}`)?.value ?? "");
}

export function withQuadrantLabel(
  lines: QuadrantLine[],
  n: 1 | 2 | 3 | 4,
  text: string,
): QuadrantLine[] {
  const t = text.trim();
  return put(lines, `quadrant-${n}`, t ? quoteText(t, "") : "");
}
