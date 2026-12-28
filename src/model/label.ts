/**
 * Reading a Mermaid label as text.
 *
 * A Mermaid label, drawn as text.
 *
 * Mermaid labels are HTML-ish in two small ways, and both were reaching the
 * canvas as characters: `<br>` is how a label holds more than one line, and
 * `&amp;` is what Mermaid's own parser hands back for `&` once a label
 * contains any markup. A node whose text read `Route53<br>DNS &amp; DDoS`
 * therefore *said* that, which is not what anyone wrote.
 *
 * This is deliberately not `dangerouslySetInnerHTML`: diagram text is
 * untrusted — it arrives from files, from imports, and from agents over MCP —
 * so the string is split into lines and the named characters are decoded, and
 * everything else stays literal text. The labels Mermaid draws as HTML go
 * through `labelRuns` in `markdownLabel.ts`, which reads their markup into
 * styles and keeps to the same rule: there is no path that can put markup from
 * a diagram into the document.
 */
import { decodeEntities } from "./entities";

/** Decode the characters a label says by name or number, and nothing else. */
export const decodeLabel = decodeEntities;

/**
 * A label with every `\n` it writes as the `<br>` it means: from Mermaid 13 a
 * line break in any label of any family. Not in a formula, which has `\nabla`.
 */
export const withBreaks = (label: string): string =>
  label.includes("\\n")
    ? label.replace(/(\$\$[\s\S]+?\$\$)|\\n/g, (_, math?: string) => math ?? "<br>")
    : label;

/** Split on every spelling of a Mermaid line break. */
export function labelLines(text: string): string[] {
  return decodeLabel(text).split(/<br\s*\/?>/i);
}

/**
 * A label as it is edited, and back.
 *
 * `<br>` is how Mermaid holds a second line, and it is the right thing to
 * have in the file — every other tool reading it draws two lines too. It is
 * the wrong thing to have in a text field, where it is markup standing where
 * a line break should be, so the editors turn it into a real line on the way
 * in and back into `<br>` on the way out.
 *
 * Deliberately not `labelLines`: that also decodes `&amp;` and the rest, and
 * a field that decodes without re-encoding would quietly rewrite the label
 * every time it was opened and closed.
 *
 * `textToLabel` is deliberately lossless: it only trades line breaks for
 * `<br>`. The inspector's label field is controlled and re-renders from the
 * store on every keystroke, so a conversion that trimmed would strip the
 * trailing space between two words before the next character arrived —
 * "I went home" came out as "Iwenthome". Trimming belongs at the commit
 * boundary, where `useRename` and the inspector's own blur handler do it.
 */
export function labelToText(label: string, markdown = false): string {
  // A markdown string holds its line breaks as newlines already.
  if (markdown) return withBreaks(label).replace(/<br\s*\/?>/gi, "\n");
  return withBreaks(label)
    .split(/<br\s*\/?>/i)
    .join("\n");
}

/**
 * Back from a field. A markdown string keeps its newlines as they are — that
 * is how Mermaid wants its lines there — where a plain label gets `<br>`.
 */
export function textToLabel(text: string, markdown = false): string {
  if (markdown) return text.replace(/\r\n?/g, "\n");
  return text.split(/\r?\n/).join("<br>");
}
