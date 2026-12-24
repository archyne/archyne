/**
 * **Export all diagrams**: every document in the workspace, in one file.
 *
 * Two open formats rather than a project format of our own. A `.zip` of `.mmd`
 * files is what a repository's diagrams folder looks like. A single Markdown
 * document — a heading per diagram, its source in a fence — is what GitHub,
 * GitLab, Obsidian and most wikis already draw, so the export is readable the
 * moment it is pushed. Either one, imported, opens again as one tab per
 * diagram (`fromMarkdown.ts`, `fromMermaidZip.ts`), layout comments and all.
 */
import { codeOwner, useGraphStore } from "./store";
import { readDocCode, useWorkspace } from "./workspace";
import { toMarkdown } from "./model/fromMarkdown";
import { toMermaidZip } from "./model/fromMermaidZip";

export type BundleFormat = "zip" | "markdown";

/** Every document, in tab order, with what it holds now. */
export function workspaceDiagrams(): Array<{ name: string; code: string }> {
  const owner = codeOwner();
  const live = useGraphStore.getState().code;
  return useWorkspace
    .getState()
    .docs.map((doc) => ({
      name: doc.name,
      // The one on screen from the store: its last keystrokes may not have
      // reached storage yet.
      code: doc.id === owner ? live : (readDocCode(doc.id) ?? ""),
    }))
    .filter((d) => d.code.trim());
}

export function bundle(
  format: BundleFormat,
  diagrams: Array<{ name: string; code: string }>,
): { name: string; data: Blob } {
  if (format === "zip") {
    return {
      name: "diagrams.zip",
      data: new Blob([toMermaidZip(diagrams) as BlobPart], { type: "application/zip" }),
    };
  }
  return {
    name: "diagrams.md",
    data: new Blob([toMarkdown("Diagrams", diagrams)], { type: "text/markdown" }),
  };
}

/** Hand a file to the browser to save, as Save does for a single diagram. */
export function saveBlob(name: string, data: Blob): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  // Revoked on the next turn, not this one: some engines start reading the
  // URL only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}
