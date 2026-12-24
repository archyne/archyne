import {
  ItemView,
  MarkdownView,
  Notice,
  TextFileView,
  TFile,
  type ViewStateResult,
  type WorkspaceLeaf,
} from "obsidian";
import {
  fenceReplacement,
  findMermaidFences,
  refindFence,
  wouldBreakFence,
  type Fence,
} from "../../vscode/src/fences";
import { ArchyneFrame } from "./frame";

export const FILE_VIEW = "archyne-file";
export const FENCE_VIEW = "archyne-fence";

/**
 * What an empty file or block opens as.
 *
 * An empty diagram does not parse, and a parse error leaves the canvas with
 * the app's sample diagram — which the first edit would then write into the
 * note. A bare header parses to an empty canvas of the right kind instead.
 */
export const EMPTY = "flowchart TD";

/** The plugin's copy of the app, as the page a view's iframe shows. */
export interface AppSource {
  page(): Promise<string>;
}

/**
 * A `.mmd` or `.mermaid` file, on the canvas.
 *
 * A `TextFileView`, so the file stays Obsidian's: it reads it, it saves it,
 * and the canvas only hands it the new text. Edits on the canvas arrive
 * already debounced; `requestSave` debounces the writes again.
 */
export class MermaidFileView extends TextFileView {
  private frame: ArchyneFrame | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly source: AppSource,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return FILE_VIEW;
  }

  getDisplayText(): string {
    return this.file?.basename ?? "Mermaid";
  }

  getIcon(): string {
    return "workflow";
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("archyne-view");
    this.frame = new ArchyneFrame(this.contentEl, {
      page: this.source.page(),
      onChange: (code) => {
        this.data = code.endsWith("\n") ? code : `${code}\n`;
        this.requestSave();
      },
    });
    if (this.data) this.frame.load(this.data.trim() ? this.data : EMPTY);
  }

  async onClose(): Promise<void> {
    this.frame?.destroy();
    this.frame = null;
  }

  getViewData(): string {
    return this.data;
  }

  setViewData(data: string, _clear: boolean): void {
    this.data = data;
    // The canvas's own edit, written and read back: nothing new to show.
    if (this.frame?.current?.replace(/\n+$/, "") === data.replace(/\n+$/, "")) return;
    this.frame?.load(data.trim() ? data : EMPTY);
  }

  clear(): void {
    this.data = "";
  }
}

/** Which block a fence view is on: the note, and the block as last seen. */
export interface FenceState extends Record<string, unknown> {
  file: string;
  index: number;
  text: string;
}

/**
 * One Mermaid block inside a note, on the canvas beside it.
 *
 * The view holds a block, not a file, so the two things a file view gets for
 * free are the work here: writing back into the block rather than over the
 * note, and keeping hold of which block it is while the note changes under
 * it. Both come from the VS Code extension's `fences.ts`, which is tested.
 *
 * While the note is open in an editor the block is rewritten through that
 * editor, so the change is one step of the note's own undo; otherwise the
 * file is rewritten in one atomic step.
 */
export class FenceView extends ItemView {
  private frame: ArchyneFrame | null = null;
  private state: FenceState | null = null;
  /** The block's text after this view last wrote it, to know our own change coming back. */
  private written: string | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly source: AppSource,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return FENCE_VIEW;
  }

  getDisplayText(): string {
    if (!this.state) return "Mermaid block";
    const name = this.state.file.replace(/^.*\//, "").replace(/\.md$/, "");
    return `${name} — diagram ${this.state.index + 1}`;
  }

  getIcon(): string {
    return "workflow";
  }

  getState(): Record<string, unknown> {
    return { ...(this.state ?? {}) };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const s = state as Partial<FenceState> | null;
    if (s && typeof s.file === "string" && typeof s.index === "number") {
      this.state = { file: s.file, index: s.index, text: String(s.text ?? "") };
      await this.refresh();
      this.retitle();
    }
    await super.setState(state, result);
  }

  /**
   * The tab and the pane's header follow the block the view now holds. The
   * view is created before its state arrives, so both first read "Mermaid
   * block"; Obsidian redraws the tab when asked (an API it does not publish,
   * hence the guard) and not the header, which is set here.
   */
  private retitle(): void {
    (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
    this.containerEl.querySelector(".view-header-title")?.setText(this.getDisplayText());
  }

  /** Whether this view already holds that block. */
  holds(file: string, fence: Fence): boolean {
    return this.state?.file === file && this.state.index === fence.index;
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("archyne-view");
    this.frame = new ArchyneFrame(this.contentEl, {
      page: this.source.page(),
      onChange: (code) => void this.write(code),
    });
    // The note changed — typed in an editor, or written by anything else.
    this.registerEvent(
      this.app.workspace.on("editor-change", (_editor, info) => {
        if (info.file?.path === this.state?.file) void this.refresh();
      }),
    );
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file.path === this.state?.file) void this.refresh();
      }),
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (this.state && oldPath === this.state.file) {
          this.state = { ...this.state, file: file.path };
          this.retitle();
        }
      }),
    );
    await this.refresh();
  }

  async onClose(): Promise<void> {
    this.frame?.destroy();
    this.frame = null;
  }

  private note(): TFile | null {
    const file = this.state && this.app.vault.getAbstractFileByPath(this.state.file);
    return file instanceof TFile ? file : null;
  }

  /** The note open in an editor, when it is: its text is newer than the disk's. */
  private editorOf(file: TFile): MarkdownView | null {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.file?.path === file.path) return view;
    }
    return null;
  }

  private async text(file: TFile): Promise<string> {
    return this.editorOf(file)?.editor.getValue() ?? (await this.app.vault.read(file));
  }

  /** Find the block again in the note as it is now, and show it if it changed. */
  private async refresh(): Promise<void> {
    const file = this.note();
    if (!file || !this.state || !this.frame) return;
    const fence = this.locate(await this.text(file));
    if (!fence) return;
    this.state = { ...this.state, index: fence.index, text: fence.text };
    if (fence.text === this.written) return;
    this.frame.load(fence.text.trim() ? fence.text : EMPTY);
  }

  private locate(source: string): Fence | null {
    if (!this.state) return null;
    const previous = { index: this.state.index, text: this.state.text } as Fence;
    return refindFence(findMermaidFences(source.replace(/\r\n/g, "\n")), previous);
  }

  private async write(code: string): Promise<void> {
    const file = this.note();
    if (!file || !this.state) return;
    const source = await this.text(file);
    const fence = this.locate(source);
    if (!fence) {
      new Notice("That Mermaid block is no longer in the note.");
      return;
    }
    if (wouldBreakFence(code, fence.marker)) {
      new Notice("Not written: a line of the diagram would close the code block holding it.");
      return;
    }
    const body = fenceReplacement(code, fence.indent);
    this.written = code.replace(/\n+$/, "");
    this.state = { ...this.state, index: fence.index, text: this.written };
    const editor = this.editorOf(file)?.editor;
    if (editor) {
      editor.replaceRange(
        body,
        { line: fence.startLine, ch: 0 },
        { line: fence.endLine, ch: 0 },
      );
      return;
    }
    await this.app.vault.process(file, (data) => {
      const crlf = data.includes("\r\n");
      const lines = data.replace(/\r\n/g, "\n").split("\n");
      // Found again against the block as it was before this write.
      const now = refindFence(findMermaidFences(lines.join("\n")), fence);
      if (!now) return data;
      const next = [
        ...lines.slice(0, now.startLine),
        ...(body ? body.replace(/\n$/, "").split("\n") : []),
        ...lines.slice(now.endLine),
      ].join("\n");
      return crlf ? next.replace(/\n/g, "\r\n") : next;
    });
  }
}
