/**
 * A line diff of two Mermaid sources, for the families the picture cannot
 * show (gantt, pie…) and for anyone who wants to read the text.
 *
 * The `%% graph:` comments Archyne writes for itself are one long line of JSON
 * that changes on every drag; shown as text they would bury the edit in a
 * wall of coordinates. They are left out of the lines and reported as a single
 * flag instead.
 */

export interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}

export interface LineDiff {
  lines: DiffLine[];
  /** The layout comments differ, which the lines above do not show. */
  layoutChanged: boolean;
  /** Too large to align line by line; shown as all removed, then all added. */
  coarse: boolean;
}

const META = /^\s*%%\s*graph:/;
/** Past this many cells the alignment table is not worth building. */
const MAX_CELLS = 4_000_000;

function split(code: string): { body: string[]; meta: string } {
  const body: string[] = [];
  const meta: string[] = [];
  for (const line of code.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n")) {
    (META.test(line) ? meta : body).push(line);
  }
  return { body, meta: meta.join("\n") };
}

export function lineDiff(before: string, after: string): LineDiff {
  const a = split(before);
  const b = split(after);
  const layoutChanged = a.meta !== b.meta;
  const n = a.body.length;
  const m = b.body.length;

  if ((n + 1) * (m + 1) > MAX_CELLS) {
    return {
      lines: [
        ...a.body.map((text) => ({ kind: "removed" as const, text })),
        ...b.body.map((text) => ({ kind: "added" as const, text })),
      ],
      layoutChanged,
      coarse: true,
    };
  }

  // Longest common subsequence, from the end, so the walk below goes forward.
  const width = m + 1;
  const lcs = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * width + j] =
        a.body[i] === b.body[j]
          ? lcs[(i + 1) * width + j + 1] + 1
          : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a.body[i] === b.body[j]) {
      lines.push({ kind: "same", text: a.body[i] });
      i++;
      j++;
    } else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) {
      lines.push({ kind: "removed", text: a.body[i++] });
    } else {
      lines.push({ kind: "added", text: b.body[j++] });
    }
  }
  while (i < n) lines.push({ kind: "removed", text: a.body[i++] });
  while (j < m) lines.push({ kind: "added", text: b.body[j++] });
  return { lines, layoutChanged, coarse: false };
}
