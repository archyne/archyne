/**
 * The Mermaid diagrams inside a Markdown document, one per fence.
 *
 * Most Mermaid lives in Markdown — READMEs, ADRs, wiki pages — and a document
 * with six diagrams is six things to edit. Importing it opens each one in a
 * tab of its own, named after the heading it sits under, which is what the
 * author already called it.
 *
 * The fences recognised are the ones the places that render Mermaid use:
 * backtick and tilde fences whose info string starts with `mermaid` (GitHub,
 * GitLab, VS Code, Obsidian, MkDocs, Docusaurus), and Azure DevOps' `::: mermaid`
 * block. A fence inside a list is indented with it; the indentation is taken
 * off. A fence that is not closed runs to the end of the document, as
 * CommonMark has it.
 *
 * `toMarkdown` is the other direction: a whole workspace as one document that
 * those same places draw, and that this file reads back into the same tabs.
 */

export interface MarkdownDiagram {
  /** The heading above it, or the diagram's own title, or "Diagram N". */
  title: string;
  code: string;
  /** 1-based line of the opening fence, for anyone pointing back at it. */
  line: number;
}

const OPEN_FENCE = /^( {0,3})(`{3,}|~{3,})\s*mermaid\b[^`]*$/i;
const OPEN_ADO = /^( {0,3}):::\s*mermaid\s*$/i;
const HEADING = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const SETEXT = /^ {0,3}(=+|-+)\s*$/;

/** Heading text without its inline markup. */
function plain(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/** The `title:` of a diagram's front matter. */
function ownTitle(code: string): string | null {
  const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code)?.[1] ?? "";
  const title = /^title:\s*(.+)$/m
    .exec(front)?.[1]
    ?.trim()
    .replace(/^(["'])(.*)\1$/, "$2");
  return title || null;
}

function dedent(lines: string[], indent: number): string[] {
  return lines.map((l) => {
    let cut = 0;
    while (cut < indent && l[cut] === " ") cut++;
    return l.slice(cut);
  });
}

export function markdownDiagrams(markdown: string): MarkdownDiagram[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const found: MarkdownDiagram[] = [];
  let heading: string | null = null;
  let previous = "";

  // A document's own front matter is not a heading underlined with dashes.
  let start = 0;
  if (/^---\s*$/.test(lines[0] ?? "")) {
    const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0) start = end + 1;
  }

  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    const atx = HEADING.exec(line);
    if (atx) {
      heading = plain(atx[2]);
      previous = line;
      continue;
    }
    // "Title\n=====" — the line before is the heading.
    if (SETEXT.test(line) && previous.trim() && !OPEN_FENCE.test(previous)) {
      heading = plain(previous);
    }

    const fence = OPEN_FENCE.exec(line);
    const ado = fence ? null : OPEN_ADO.exec(line);
    const opened = fence ?? ado;
    if (opened) {
      const indent = opened[1].length;
      const body: string[] = [];
      let j = i + 1;
      if (fence) {
        const marker = fence[2];
        const close = new RegExp(
          `^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`,
        );
        while (j < lines.length && !close.test(lines[j])) body.push(lines[j++]);
      } else {
        while (j < lines.length && !/^ {0,3}:::\s*$/.test(lines[j])) body.push(lines[j++]);
      }
      const code = dedent(body, indent).join("\n").replace(/\s+$/, "") + "\n";
      if (code.trim()) {
        found.push({
          title: heading ?? ownTitle(code) ?? "",
          code,
          line: i + 1,
        });
      }
      i = j;
      previous = "";
      continue;
    }
    previous = line;
  }

  // Untitled ones are numbered; two under one heading are told apart.
  const seen = new Map<string, number>();
  return found.map((d, index) => {
    const base = d.title || `Diagram ${index + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...d, title: n === 1 ? base : `${base} (${n})` };
  });
}

/** Whether a file is Markdown with at least one Mermaid diagram in it. */
export function isMarkdownWithMermaid(content: string): boolean {
  return markdownDiagrams(content).length > 0;
}

/**
 * Documents as one Markdown file: a heading per diagram, its source in a
 * fence. The fence is longer than any run of backticks in the source — a
 * label written as a Markdown string (`` "`**bold**`" ``) must not close it.
 */
export function toMarkdown(title: string, docs: Array<{ name: string; code: string }>): string {
  const parts = [`# ${title}`, ""];
  for (const doc of docs) {
    const longest = Math.max(0, ...[...doc.code.matchAll(/`+/g)].map((m) => m[0].length));
    const fence = "`".repeat(Math.max(3, longest + 1));
    parts.push(`## ${doc.name.replace(/\.(mmd|mermaid)$/i, "")}`, "", `${fence}mermaid`);
    parts.push(doc.code.replace(/\s+$/, ""), fence, "");
  }
  return parts.join("\n");
}
