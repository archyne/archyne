import {
  normalizePath,
  Notice,
  Plugin,
  TFile,
  TFolder,
  type Editor,
  type MarkdownPostProcessorContext,
} from "obsidian";
import { fenceAt, findMermaidFences, type Fence } from "../../vscode/src/fences";
import { PACK, PACK_ID } from "archyne:app-pack";
import { readPack } from "./pack";
import { pageFor } from "./page";
import { FENCE_VIEW, FILE_VIEW, FenceView, MermaidFileView } from "./views";

/** A diagram to start from, for a new file or a new block: small, and plainly an example. */
const STARTER = `flowchart TD
  A[Idea] --> B{Worth it?}
  B -->|Yes| C[Build it]
  B -->|No| D[Write it down]
`;

/**
 * Archyne in Obsidian: the Mermaid in your notes, on a canvas.
 *
 *   - a `.mmd` or `.mermaid` file in the vault opens on the canvas;
 *   - a ```` ```mermaid ```` block in a note opens beside it — from the
 *     command palette with the cursor in it, from the editor's context menu,
 *     or from the button on the block in reading view — and every edit on
 *     the canvas is written back into the block;
 *   - "New Mermaid diagram" makes a `.mmd` file, "Insert a Mermaid diagram" a
 *     block at the cursor, each opened on the canvas.
 *
 * The note stays ordinary Markdown and the file ordinary Mermaid: nothing is
 * stored anywhere else, so the vault reads the same without the plugin.
 */
export default class ArchynePlugin extends Plugin {
  async onload(): Promise<void> {
    const source = { page: () => this.page() };
    this.registerView(FILE_VIEW, (leaf) => new MermaidFileView(leaf, source));
    this.registerView(FENCE_VIEW, (leaf) => new FenceView(leaf, source));
    this.registerExtensions(["mmd", "mermaid"], FILE_VIEW);

    this.addCommand({
      id: "open-block",
      name: "Open the Mermaid block at the cursor on the canvas",
      editorCheckCallback: (checking, editor, ctx) => {
        const file = ctx.file;
        const fence = file && this.fenceAtCursor(editor);
        if (!file || !fence) return false;
        if (!checking) void this.openFence(file, fence);
        return true;
      },
    });

    this.addCommand({
      id: "insert-block",
      name: "Insert a Mermaid diagram and open it on the canvas",
      editorCallback: (editor, ctx) => {
        const file = ctx.file;
        if (!file) return;
        const at = editor.getCursor();
        // On a line of its own, whatever the cursor was in the middle of.
        const before = at.ch > 0 || editor.getLine(at.line).trim() !== "" ? "\n" : "";
        const line = at.line + (before ? 1 : 0);
        editor.replaceRange(`${before}\`\`\`mermaid\n${STARTER}\`\`\`\n`, {
          line: at.line,
          ch: editor.getLine(at.line).length,
        });
        const fence = fenceAt(findMermaidFences(editor.getValue()), line);
        if (fence) void this.openFence(file, fence);
      },
    });

    this.addCommand({
      id: "new-file",
      name: "New Mermaid diagram",
      callback: () => void this.newFile(),
    });

    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        const file = info.file;
        const fence = file && this.fenceAtCursor(editor);
        if (!file || !fence) return;
        menu.addItem((item) =>
          item
            .setTitle("Edit diagram on the canvas")
            .setIcon("workflow")
            .onClick(() => void this.openFence(file, fence)),
        );
      }),
    );

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFolder)) return;
        menu.addItem((item) =>
          item
            .setTitle("New Mermaid diagram")
            .setIcon("workflow")
            .onClick(() => void this.newFile(file)),
        );
      }),
    );

    // Reading view: a button on each rendered Mermaid block.
    this.registerMarkdownPostProcessor((el, ctx) => this.decorate(el, ctx));
  }

  private loaded: Promise<string> | null = null;

  /** The app's page, from the plugin's folder, ready for a view's iframe; read once. */
  page(): Promise<string> {
    this.loaded ??= (async () => {
      const dir =
        this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
      await this.unpackApp(normalizePath(`${dir}/app`));
      const index = normalizePath(`${dir}/app/index.html`);
      const html = await this.app.vault.adapter.read(index);
      return pageFor(html, this.app.vault.adapter.getResourcePath(index));
    })();
    this.loaded.catch((err: unknown) => {
      // Reported once, and tried again the next time a canvas opens.
      console.error("[archyne]", err);
      new Notice("Archyne could not set up its editor. Reinstalling the plugin may help.");
      this.loaded = null;
    });
    return this.loaded;
  }

  /**
   * The editor this `main.js` carries, unpacked into `folder` — unless the
   * same pack is there already. Once per version: the marker is written last,
   * so an unpack cut short is redone rather than half-used. See `pack.ts`.
   */
  private async unpackApp(folder: string): Promise<void> {
    const adapter = this.app.vault.adapter;
    const marker = normalizePath(`${folder}/.archyne-pack`);
    if ((await adapter.exists(marker)) && (await adapter.read(marker)).trim() === PACK_ID)
      return;
    const notice = new Notice("Archyne: setting up the editor…", 0);
    try {
      if (await adapter.exists(folder)) await adapter.rmdir(folder, true);
      const made = new Set<string>();
      const mkdirs = async (dir: string) => {
        if (made.has(dir)) return;
        const parent = dir.slice(0, dir.lastIndexOf("/"));
        if (parent && parent !== dir) await mkdirs(parent);
        if (!(await adapter.exists(dir))) await adapter.mkdir(dir);
        made.add(dir);
      };
      for (const file of await readPack(PACK)) {
        const path = normalizePath(`${folder}/${file.path}`);
        await mkdirs(path.slice(0, path.lastIndexOf("/")));
        await adapter.writeBinary(path, file.data.slice().buffer as ArrayBuffer);
      }
      // Many vaults are git repositories: the unpacked editor is the plugin's
      // own cache, rebuilt from main.js, and has no place in their history.
      await adapter.write(normalizePath(`${folder}/.gitignore`), "*\n");
      await adapter.write(marker, PACK_ID);
    } finally {
      notice.hide();
    }
  }

  private fenceAtCursor(editor: Editor): Fence | null {
    const fences = findMermaidFences(editor.getValue().replace(/\r\n/g, "\n"));
    const line = editor.getCursor().line;
    // Inside the block or on either fence line, not merely near it.
    return fences.find((f) => line >= f.openLine && line <= f.endLine) ?? null;
  }

  /** Open a block on the canvas, beside its note — or bring forward the view already on it. */
  async openFence(file: TFile, fence: Fence): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType(FENCE_VIEW)) {
      if (leaf.view instanceof FenceView && leaf.view.holds(file.path, fence)) {
        await this.app.workspace.revealLeaf(leaf);
        return;
      }
    }
    const leaf = this.app.workspace.getLeaf("split", "vertical");
    await leaf.setViewState({
      type: FENCE_VIEW,
      active: true,
      state: { file: file.path, index: fence.index, text: fence.text },
    });
  }

  /** A new `.mmd` with a starter diagram, in `folder` or beside the note open now. */
  private async newFile(folder?: TFolder): Promise<void> {
    const active = this.app.workspace.getActiveFile();
    const dir = folder?.path ?? active?.parent?.path ?? "";
    const base = dir && dir !== "/" ? `${dir}/` : "";
    let path = normalizePath(`${base}Diagram.mmd`);
    for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) {
      path = normalizePath(`${base}Diagram ${n}.mmd`);
    }
    try {
      const file = await this.app.vault.create(path, STARTER);
      await this.app.workspace.getLeaf("tab").openFile(file);
    } catch (err) {
      new Notice(
        `Could not create ${path}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** In reading view, an "Edit on canvas" button over each Mermaid block. */
  private decorate(el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
    const info = ctx.getSectionInfo(el);
    if (!info) return;
    const first = info.text.split("\n")[info.lineStart] ?? "";
    if (!/^\s*(`{3,}|~{3,})\s*(mermaid|mmd)\b/i.test(first)) return;
    const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
    if (!(file instanceof TFile)) return;
    const fence = fenceAt(findMermaidFences(info.text.replace(/\r\n/g, "\n")), info.lineStart);
    if (!fence) return;
    el.addClass("archyne-block");
    const button = el.createEl("button", {
      cls: "archyne-edit clickable-icon",
      text: "Edit on canvas",
    });
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.openFence(file, fence);
    });
  }

  onunload(): void {
    // Obsidian detaches the plugin's views itself; nothing else is held.
  }
}
