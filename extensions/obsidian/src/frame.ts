/**
 * The canvas inside an Obsidian view: Archyne's own build, from the plugin's
 * folder, in an iframe.
 *
 * An iframe rather than the app's React tree mounted into the view, because
 * the app is a whole page — its stylesheet, its keyboard handling and its
 * stores are written for a document of its own, and Obsidian's is shared by
 * every plugin. The two sides speak the embed protocol (`src/embed.ts` in the
 * app): `ready`, then `load` from here, `change` from there.
 *
 * The page carries `peer=parent`, telling the app that the page framing it is
 * the host — it cannot be told by origin, Obsidian's being `app://obsidian.md`,
 * which the URL parser gives an opaque origin — and `file=host`, which hides
 * the app's own Open, Save and document tabs: the note or the `.mmd` is
 * Obsidian's, as in VS Code. See `page.ts` for why it is a `srcdoc`.
 */

export interface FrameHost {
  /** The app's page, made loadable as a `srcdoc` (see `page.ts`). */
  page: Promise<string>;
  /** The canvas changed the diagram: here is all of it. */
  onChange(code: string): void;
}

export class ArchyneFrame {
  readonly iframe: HTMLIFrameElement;
  private ready = false;
  private pending: string | null = null;
  /**
   * The text the canvas last sent, or that was last loaded into it.
   *
   * The two sides would otherwise chase each other: an edit on the canvas
   * reaches the file, the file's change comes back as a load, and the canvas
   * reports the load as an edit. Comparing text rather than counting messages
   * means a change made elsewhere while one is in flight still gets through.
   */
  current: string | null = null;
  private readonly listener: (e: MessageEvent) => void;
  private readonly themeObserver: MutationObserver;

  constructor(
    parent: HTMLElement,
    private readonly host: FrameHost,
  ) {
    this.iframe = parent.createEl("iframe", { cls: "archyne-frame" });
    this.iframe.setAttribute("title", "Archyne");
    this.followTheme();
    // Obsidian swaps `theme-dark` for `theme-light` on the body.
    this.themeObserver = new MutationObserver(() => this.followTheme());
    this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });

    this.listener = (e: MessageEvent) => {
      if (e.source !== this.iframe.contentWindow) return;
      const msg = e.data as { type?: unknown; code?: unknown };
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "ready") {
        this.ready = true;
        this.followTheme();
        if (this.pending !== null) this.send(this.pending);
        this.pending = null;
      } else if (msg.type === "change" && typeof msg.code === "string") {
        if (msg.code === this.current) return;
        this.current = msg.code;
        this.host.onChange(msg.code);
      }
    };
    window.addEventListener("message", this.listener);

    void host.page.then((html) => {
      this.iframe.srcdoc = html;
    });
  }

  /** Put this diagram on the canvas, unless it is what the canvas already holds. */
  load(code: string): void {
    if (code === this.current) return;
    this.current = code;
    if (this.ready) this.send(code);
    else this.pending = code;
  }

  private send(code: string): void {
    // `*`: the frame's origin is Obsidian's `app://` one, which no target
    // string can name. What it holds is the page this class wrote into it,
    // which has no link out of itself to follow.
    this.iframe.contentWindow?.postMessage({ type: "load", code }, "*");
  }

  /** Obsidian's theme, light or dark, told to the canvas. */
  private followTheme(): void {
    const theme = document.body.classList.contains("theme-light") ? "light" : "dark";
    this.iframe.style.colorScheme = theme;
    if (this.ready) this.iframe.contentWindow?.postMessage({ type: "theme", theme }, "*");
  }

  destroy(): void {
    window.removeEventListener("message", this.listener);
    this.themeObserver.disconnect();
    this.iframe.remove();
  }
}
