/** The diagram's look, written into its file. Loaded with the first that needs it. */
import { ARCHYNE, DIRECTIVE, said, usualLook } from "./drawingTheme";
import { frontMatter } from "./fonts";

/** The file saying itself the look it has only because all its user's do. */
export function withLookSaid(code: string): string {
  const { theme, sketch } = usualLook();
  if (theme !== ARCHYNE && !said(code, "theme")) code = withSetting(code, "theme", theme);
  if (sketch && !said(code, "look")) code = withSetting(code, "look", "handDrawn");
  return code;
}

/** Changed where an `%%{init: …}%%` says it, or null where none does. */
function inDirective(code: string, key: string, value: string | null): string | null {
  const own = new RegExp(`([{,]\\s*)((["']?)${key}\\3\\s*:\\s*)(["']?)[\\w-]+\\4(\\s*,\\s*)?`);
  for (const m of code.matchAll(DIRECTIVE)) {
    if (!own.test(m[0])) continue;
    const next = m[0].replace(own, (_, lead, name, _q, quote, comma = "") =>
      value
        ? `${lead}${name}${quote}${value}${quote}${comma}`
        : comma
          ? lead
          : lead[0] === "{"
            ? lead
            : "",
    );
    return code.slice(0, m.index) + next + code.slice(m.index + m[0].length);
  }
  return null;
}

/** The file with a setting of its `config` put to a value, or taken out for null. */
export function withSetting(code: string, key: "theme" | "look", value: string | null): string {
  const init = inDirective(code, key, value);
  if (init !== null) return init;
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
