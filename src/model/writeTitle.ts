/** The diagram's title, written into its file. Loaded at the first one written. */
import { SAID, SAID_RE, saidTitle } from "./heading";
import type { DiagramKind } from "./types";

/** `text` as a YAML value: bare where nothing in it could be read as anything else. */
export const yaml = (text: string) =>
  /^\p{L}[\p{L}\p{N} .,()&/+-]*$/u.test(text) &&
  !/^(true|false|null|yes|no|on|off)$/i.test(text)
    ? text
    : `"${text.replace(/(["\\])/g, "\\$1")}"`;

/** The front matter with this title, or without one; and without itself, if that is all it said. */
function withFrontTitle(code: string, text: string): string {
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  const lines = code.split(/\r?\n/);
  const open = lines.findIndex((l) => l.trim());
  const close =
    lines[open]?.trim() === "---"
      ? lines.findIndex((l, i) => i > open && l.trim() === "---")
      : -1;
  if (close < 0) return text ? ["---", `title: ${yaml(text)}`, "---", code].join(eol) : code;
  const at = lines.findIndex((l, i) => i > open && i < close && /^title:/.test(l));
  if (text) lines.splice(at < 0 ? open + 1 : at, at < 0 ? 0 : 1, `title: ${yaml(text)}`);
  else if (at >= 0) {
    lines.splice(at, 1);
    if (lines.slice(open + 1, close - 1).every((l) => !l.trim())) {
      lines.splice(open, close - open);
    }
  }
  return lines.join(eol);
}

/**
 * The file with this title over its drawing, or with none for "": written
 * where the title already is — the family's own statement, or else the front
 * matter, which every family has.
 */
export function withTitle(kind: DiagramKind, code: string, title: string): string {
  const text = title.replace(/\s+/g, " ").trim();
  const own = SAID.has(kind) && saidTitle(code) !== null;
  if (!own) return withFrontTitle(code, text);
  const front = /^\s*---\r?\n[\s\S]*?\r?\n---/.exec(code)?.[0] ?? "";
  const body = code.slice(front.length);
  // What a statement cannot hold is said in the front matter instead: `;`
  // ends a line of a sequence, and `#` begins a comment or a code.
  if (text && !/^[-<:]|[;#"]/.test(text)) {
    const put = (_: string, lead: string, was: string) =>
      lead + (/^".*"\s*$/.test(was) ? `"${text}"` : text);
    return front + body.replace(SAID_RE, put);
  }
  const at = SAID_RE.exec(body)!;
  const end = at.index + at[0].length;
  const rest = body.slice(0, at.index) + body.slice(end).replace(/^\r?\n/, "");
  return withFrontTitle(front + rest, text);
}
