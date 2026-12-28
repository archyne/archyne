/** The diagram's font, written into its file. Loaded at the first one chosen. */
import { fontSaid, frontMatter } from "./fonts";
import { yaml } from "./writeTitle";

/** The file with its diagram in this font, or in none of its own for null. */
export function withFont(code: string, name: string | null): string {
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  const said = fontSaid(code);
  if (said) {
    if (name) {
      const quote = /^['"]/.exec(said.value)?.[0];
      const value = quote ? `${quote}${name}${quote}` : yaml(name);
      return code.slice(0, said.from) + value + code.slice(said.to);
    }
    const start = code.lastIndexOf("\n", said.from - 1) + 1;
    const before = code.slice(start, said.from);
    if (/^[ \t]+fontFamily:[ \t]*$/.test(before)) {
      const end = code.indexOf("\n", said.to);
      return emptied(code.slice(0, start) + code.slice(end < 0 ? code.length : end + 1));
    }
    // One of several between braces: it goes with the comma it is told by.
    const lead = code.slice(0, said.from).replace(/(["']?)fontFamily\1\s*:\s*$/, "");
    const rest = code.slice(said.to);
    return /^\s*,/.test(rest)
      ? lead + rest.replace(/^\s*,\s*/, "")
      : lead.replace(/,\s*$/, "") + rest;
  }
  if (!name) return code;

  const line = `fontFamily: ${yaml(name)}`;
  const front = frontMatter(code);
  if (!front) return ["---", "config:", `  ${line}`, "---", code].join(eol);
  const at = (from: number, text: string) => code.slice(0, from) + text + code.slice(from);
  const block = /^config:[ \t]*\r?\n([ \t]*)/m.exec(front.text);
  if (block) {
    const from = front.from + block.index + block[0].length - block[1].length;
    return at(from, `${block[1] || "  "}${line}${eol}`);
  }
  const flow = /^config:[ \t]*\{[ \t]*(\}?)/m.exec(front.text);
  if (flow) {
    const from = front.from + flow.index + flow[0].length - flow[1].length;
    return at(from, flow[1] ? line : `${line}, `);
  }
  return at(front.from + front.text.length, `config:${eol}  ${line}${eol}`);
}

/** Without the headings that have nothing left under them, nor an empty front matter. */
function emptied(code: string): string {
  const front = frontMatter(code);
  if (!front) return code;
  const text = front.text
    .replace(/^([ \t]+)themeVariables:[ \t]*\r?\n(?!\1[ \t])/m, "")
    .replace(/^config:[ \t]*\r?\n(?![ \t])/m, "");
  const rest = code.slice(front.from + front.text.length);
  return text.trim()
    ? code.slice(0, front.from) + text + rest
    : code.slice(0, front.from).replace(/---[ \t]*\r?\n$/, "") +
        rest.replace(/^---[ \t]*\r?\n?/, "");
}
