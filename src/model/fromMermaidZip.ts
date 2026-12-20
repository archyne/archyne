/**
 * A `.zip` of Mermaid files: what **Export all diagrams** writes, and what a
 * repository's `docs/diagrams/` folder becomes when somebody zips it. Each
 * `.mmd` or `.mermaid` inside opens in a tab of its own, named after its file.
 *
 * `toMermaidZip` is the other direction.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const MERMAID_FILE = /\.(mmd|mermaid)$/i;

export interface ZippedDiagram {
  /** Its path inside the archive, folders and all. */
  path: string;
  code: string;
}

/** The archive's Mermaid files, in path order; null when it holds none. */
export function zippedDiagrams(bytes: Uint8Array): ZippedDiagram[] | null {
  let entries: Record<string, Uint8Array>;
  try {
    // Only the Mermaid files are inflated: an archive can be large, and the
    // rest of it is none of this reader's business.
    entries = unzipSync(bytes, { filter: (f) => MERMAID_FILE.test(f.name) });
  } catch {
    return null;
  }
  const diagrams = Object.entries(entries)
    // macOS writes a resource-fork twin of every file into `__MACOSX/`.
    .filter(([path]) => !path.startsWith("__MACOSX/") && !path.endsWith("/"))
    .map(([path, data]) => ({ path, code: strFromU8(data) }))
    .filter((d) => d.code.trim())
    .sort((a, b) => a.path.localeCompare(b.path));
  return diagrams.length ? diagrams : null;
}

/** File names that are safe on every system and do not collide. */
export function fileNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const base =
      raw
        .replace(/\.(mmd|mermaid)$/i, "")
        .replace(/[\\/:*?"<>|]+/g, " ")
        // Control characters, which no file system wants in a name.
        .replace(/./gu, (c) => (c.charCodeAt(0) < 32 ? " " : c))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120) || "diagram";
    let name = `${base}.mmd`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}.mmd`;
    used.add(name.toLowerCase());
    return name;
  });
}

export function toMermaidZip(docs: Array<{ name: string; code: string }>): Uint8Array {
  const names = fileNames(docs.map((d) => d.name));
  const files: Record<string, Uint8Array> = {};
  docs.forEach((doc, i) => (files[names[i]] = strToU8(doc.code)));
  return zipSync(files, { level: 6 });
}
