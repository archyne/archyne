/**
 * The settings in a diagram's own `config`, however deep, read and written
 * where the file has them: in its front matter, as lines or between braces, or
 * in an `%%{init: …}%%`. What is not being changed is left as it was written.
 */
import { DIRECTIVE } from "./drawingTheme";
import { frontMatter } from "./fonts";

interface Setting {
  key: string;
  /** All of it, its line's end too, and its value alone. */
  from: number;
  to: number;
  at: number;
  end: number;
  value: string | Settings;
}

interface Settings {
  /** Between braces, as JSON has them, or one to a line. */
  braces: boolean;
  /** The lines' indent. */
  pad: string;
  /** Where one more goes. */
  last: number;
  list: Setting[];
}

const unquoted = (text: string): string =>
  /^".*"$/s.test(text)
    ? text.slice(1, -1).replace(/\\(["\\/])/g, "$1")
    : /^'.*'$/s.test(text)
      ? text.slice(1, -1).replace(/''/g, "'")
      : text;

const QUOTED = `"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\n]|'')*'`;

/** What is between the braces that open at `from`, or null if they never close. */
function inBraces(code: string, from: number): { settings: Settings; end: number } | null {
  const list: Setting[] = [];
  const word = new RegExp(`\\s*(${QUOTED}|[^\\s:,{}"'][^:,{}\\n]*?)\\s*:\\s*`, "y");
  const plain = new RegExp(`${QUOTED}|\\[[^\\]]*\\]|[^,{}\\n]*`, "y");
  let at = from + 1;
  let last = at;
  for (;;) {
    const gap = /[\s,]*/y;
    gap.lastIndex = at;
    at += gap.exec(code)![0].length;
    if (code[at] === "}")
      return { settings: { braces: true, pad: "", last, list }, end: at + 1 };
    word.lastIndex = at;
    const key = word.exec(code);
    if (!key) return null;
    const start = word.lastIndex;
    let value: Setting["value"];
    let end: number;
    if (code[start] === "{") {
      const inner = inBraces(code, start);
      if (!inner) return null;
      ({ settings: value, end } = inner);
    } else {
      plain.lastIndex = start;
      const text = plain.exec(code)![0].trimEnd();
      value = unquoted(text);
      end = start + text.length;
    }
    list.push({ key: unquoted(key[1]), from: at, to: end, at: start, end, value });
    at = last = end;
  }
}

/** The lines from `from` that are indented by more than `under`. */
function inLines(code: string, from: number, until: number, under: number): Settings {
  const out: Settings = { braces: false, pad: " ".repeat(under + 2), last: from, list: [] };
  const line = new RegExp(`^([ \\t]*)(${QUOTED}|[^\\s:#"'][^:\\n]*?)[ \\t]*:(?:[ \\t]+|$)`);
  for (let at = from; at < until;) {
    const stop = code.indexOf("\n", at);
    let next = stop < 0 ? until : stop + 1;
    const text = code.slice(at, next).trimEnd();
    if (!text.trim() || /^[ \t]*#/.test(text)) {
      at = next;
      continue;
    }
    const deep = /^[ \t]*/.exec(text)![0].length;
    if (deep <= under) break;
    const key = line.exec(text);
    if (key && (!out.list.length || deep === out.pad.length)) {
      out.pad = key[1];
      const start = at + key[0].length;
      const rest = text.slice(key[0].length);
      let value: Setting["value"];
      let end = start;
      const inner = rest.startsWith("{") ? inBraces(code, start) : null;
      if (inner) {
        value = inner.settings;
        end = inner.end;
        const over = code.indexOf("\n", end);
        next = over < 0 ? until : over + 1;
      } else if (!rest || rest.startsWith("#")) {
        value = inLines(code, next, until, deep);
        next = Math.max(next, value.last);
      } else {
        const said =
          new RegExp(`^(?:${QUOTED})`).exec(rest)?.[0] ?? rest.replace(/\s+#.*$/, "");
        value = unquoted(said);
        end = start + said.length;
      }
      out.list.push({ key: unquoted(key[2]), from: at, to: next, at: start, end, value });
    } else if (out.list.length) {
      // More of the one before it: a list, or words going on.
      out.list[out.list.length - 1].to = next;
    }
    at = out.last = next;
  }
  return out;
}

/** Every `config` the file has, the one with the last word first. */
function configs(code: string): Settings[] {
  const out: Settings[] = [];
  for (const m of code.includes("%%{") ? code.matchAll(DIRECTIVE) : []) {
    const open = code.indexOf("{", m.index + m[0].indexOf("{") + 1);
    const said = open >= 0 && open < m.index + m[0].length ? inBraces(code, open) : null;
    if (said) out.unshift(said.settings);
  }
  const front = frontMatter(code);
  if (front) {
    const all = inLines(code, front.from, front.from + front.text.length, -1);
    const config = all.list.find((s) => s.key === "config")?.value;
    if (config && typeof config !== "string") out.push(config);
  }
  return out;
}

/** The settings along `path`, as far as they are there. */
function along(settings: Settings, path: readonly string[]): Setting[] {
  const out: Setting[] = [];
  let here: string | Settings | undefined = settings;
  for (const key of path) {
    // The last of two by one name is the one that counts.
    const found: Setting | undefined =
      typeof here === "object" ? here.list.filter((s) => s.key === key).pop() : undefined;
    if (!found) break;
    out.push(found);
    here = found.value;
  }
  return out;
}

/** What the file sets `path` to, or undefined where it does not. */
export function setting(code: string, path: readonly string[]): string | undefined {
  for (const config of configs(code)) {
    const value = along(config, path)[path.length - 1]?.value;
    if (typeof value === "string") return value;
  }
  return undefined;
}

const plainKey = (key: string) => (/^[A-Za-z][\w-]*$/.test(key) ? key : JSON.stringify(key));

/** Without this one, nor what is left empty round it. */
function without(code: string, config: Settings, trail: Setting[]): string {
  const holds = [config, ...trail.map((s) => s.value as Settings)];
  let k = trail.length - 1;
  while (k > 0 && holds[k].list.length === 1) k--;
  const { list, braces } = holds[k];
  const gone = trail[k];
  const at = list.indexOf(gone);
  // Between braces with the comma after it, or the one before the last.
  const from = braces && at > 0 && at === list.length - 1 ? list[at - 1].to : gone.from;
  const to = braces && at < list.length - 1 ? list[at + 1].from : gone.to;
  const next = code.slice(0, from) + code.slice(to);
  if (k > 0 || list.length > 1) return next;
  // The last of the config: it goes too, and a front matter with nothing else.
  const bare = next.replace(/%%\{\s*init(?:ialize)?\s*:\s*\{\s*\}\s*\}\s*%%[ \t]*\r?\n?/, "");
  const front = frontMatter(bare);
  if (bare !== next || !front) return bare;
  const text = front.text.replace(/^config:[ \t]*(?:\{\s*\}[ \t]*)?(?:#[^\n]*)?\r?\n/m, "");
  const rest = bare.slice(front.from + front.text.length);
  return text.trim()
    ? bare.slice(0, front.from) + text + rest
    : bare.slice(0, front.from).replace(/---[ \t]*\r?\n$/, "") +
        rest.replace(/^---[ \t]*\r?\n?/, "");
}

/** The file with `path` set to `value`, or without it for null. */
export function withSettingAt(
  code: string,
  path: readonly string[],
  value: string | null,
): string {
  const said = configs(code).find(
    (c) => typeof along(c, path)[path.length - 1]?.value === "string",
  );
  if (value === null) {
    // One under another would come up in its place.
    return said ? withSettingAt(without(code, said, along(said, path)), path, null) : code;
  }
  const text = JSON.stringify(value);
  if (said) {
    const { at, end } = along(said, path)[path.length - 1];
    return code.slice(0, at) + text + code.slice(end);
  }
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  const lines = (keys: readonly string[], pad: string) =>
    keys
      .map(
        (key, k) =>
          `${pad}${"  ".repeat(k)}${plainKey(key)}:${k === keys.length - 1 ? ` ${text}` : ""}${eol}`,
      )
      .join("");
  const front = frontMatter(code);
  if (!front) return `---${eol}config:${eol}${lines(path, "  ")}---${eol}${code}`;
  const config = inLines(code, front.from, front.from + front.text.length, -1).list.find(
    (s) => s.key === "config" && typeof s.value === "object",
  );
  const put = (at: number, more: string) => code.slice(0, at) + more + code.slice(at);
  if (!config) return put(front.from + front.text.length, `config:${eol}${lines(path, "  ")}`);
  const trail = along(config.value as Settings, path);
  const under = trail.map((s) => s.value).filter((v) => typeof v === "object");
  const into = (under[under.length - 1] ?? config.value) as Settings;
  const keys = path.slice(under.length);
  if (!into.braces) return put(into.last, lines(keys, into.pad));
  const inner = keys
    .map(plainKey)
    .reduceRight((v, key, k) => `${key}: ${k < keys.length - 1 ? `{ ${v} }` : v}`, text);
  return put(into.last, into.list.length ? `, ${inner}` : ` ${inner} `);
}
