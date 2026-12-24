/**
 * `<archyne-diagram>`: a Mermaid diagram drawn by Archyne, inline in a page.
 *
 *   import "archyne-render/element";
 *
 *   <archyne-diagram>
 *     flowchart LR
 *       a[Write] --> b[Ship]
 *   </archyne-diagram>
 *
 *   <archyne-diagram src="/diagrams/checkout.mmd" theme="light"></archyne-diagram>
 *
 * The same picture as the editor's SVG export — its layout comment, routing,
 * colours — as real SVG in the page, not an iframe: it scales with the text
 * around it, prints, and is found by the browser's find-in-page. Families
 * Archyne has no drawing for are drawn by Mermaid, which is this package's
 * peer and so already installed.
 *
 * Drawn into a shadow root, so the page's CSS cannot reach in and restyle the
 * diagram, and the diagram's cannot leak out.
 *
 * Attributes:
 *   src     a URL to fetch the source from, instead of the element's text
 *   theme   "light", "dark", or "auto" (the default: the reader's setting,
 *           followed as it changes)
 *
 * Events: `archyne-render` once drawn, `archyne-error` with `detail.error`
 * when the source cannot be fetched or parsed.
 */
import { render } from "./fromCode";
import { UnsupportedFamilyError } from "./renderSvg";
import { UnsupportedDiagramError } from "../model/diagram";

const STYLE = `
:host { display: block; }
:host([hidden]) { display: none; }
svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.error { font: 13px system-ui, sans-serif; color: #b42318; white-space: pre-wrap; }
`;

type Theme = "light" | "dark";

/**
 * The element's own text, with the indentation a page's markup gives it taken
 * off — Mermaid reads the first line's keyword, and `    flowchart LR` is
 * still that keyword, but a stray indent on the `---` of front matter is not.
 */
export function sourceOf(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const indents = lines.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(cut)).join("\n") + "\n";
}

/** The `title:` in the diagram's front matter, or Mermaid's `accTitle:`. */
export function titleOf(code: string): string | null {
  const front = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code)?.[1] ?? "";
  const title =
    /^title:\s*(.+)$/m.exec(front)?.[1] ?? /^\s*accTitle\s*:\s*(.+)$/m.exec(code)?.[1];
  const clean = title
    ?.trim()
    .replace(/^(["'])(.*)\1$/, "$2")
    .trim();
  return clean || null;
}

let mermaidIds = 0;

/** Mermaid's own rendering, for a family Archyne does not draw. */
async function withMermaid(code: string, theme: Theme): Promise<string> {
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: theme === "dark" ? "dark" : "default",
  });
  const { svg } = await mermaid.render(`archyne-diagram-${++mermaidIds}`, code);
  return svg;
}

function defineElement(): void {
  if (customElements.get("archyne-diagram")) return;

  class ArchyneDiagram extends HTMLElement {
    static observedAttributes = ["src", "theme"];

    #root = this.attachShadow({ mode: "open" });
    #source: string | null = null;
    #drawn = 0;
    #media = matchMedia("(prefers-color-scheme: dark)");
    #onMedia = () => {
      if (this.#themeAttr() === "auto") void this.#draw();
    };

    /** The diagram's source; setting it redraws. */
    get code(): string | null {
      return this.#source;
    }
    set code(value: string | null) {
      this.#source = value;
      void this.#draw();
    }

    connectedCallback() {
      // Read once: what was written between the tags is the source, and the
      // shadow root then hides that text from view.
      if (this.#source === null && !this.hasAttribute("src")) {
        this.#source = sourceOf(this.textContent ?? "");
      }
      this.#media.addEventListener("change", this.#onMedia);
      void this.#draw();
    }

    disconnectedCallback() {
      this.#media.removeEventListener("change", this.#onMedia);
    }

    attributeChangedCallback(name: string, before: string | null, after: string | null) {
      if (before === after || !this.isConnected) return;
      if (name === "src") this.#source = null;
      void this.#draw();
    }

    #themeAttr(): "light" | "dark" | "auto" {
      const theme = this.getAttribute("theme");
      return theme === "light" || theme === "dark" ? theme : "auto";
    }

    #theme(): Theme {
      const asked = this.#themeAttr();
      return asked === "auto" ? (this.#media.matches ? "dark" : "light") : asked;
    }

    async #draw() {
      // Only the latest draw may write: a theme change and a new `src` can
      // overlap, and the slower one must not win.
      const ticket = ++this.#drawn;
      try {
        let code = this.#source;
        const src = this.getAttribute("src");
        if (code === null && src) {
          const response = await fetch(src);
          if (!response.ok) throw new Error(`${src}: HTTP ${response.status}`);
          code = await response.text();
          if (ticket !== this.#drawn) return;
          this.#source = code;
        }
        if (!code?.trim()) return;
        const theme = this.#theme();
        let svg: string;
        try {
          svg = (await render(code, { theme })).svg;
        } catch (err) {
          if (!(
            err instanceof UnsupportedFamilyError ||
            (err instanceof UnsupportedDiagramError && !err.invalid)
          )) {
            throw err;
          }
          svg = await withMermaid(code, theme);
        }
        if (ticket !== this.#drawn) return;
        // Markup from Archyne's renderer, which escapes every label, or from
        // Mermaid at `securityLevel: "strict"` — never the source's own.
        this.#root.innerHTML = `<style>${STYLE}</style>${svg}`;
        // A picture needs a name to be more than "image" to a screen reader:
        // the element's own `aria-label`, else the diagram's title.
        const drawn = this.#root.querySelector("svg");
        if (drawn) {
          drawn.setAttribute("role", "img");
          drawn.setAttribute(
            "aria-label",
            this.getAttribute("aria-label") ?? titleOf(code) ?? "Diagram",
          );
        }
        this.dispatchEvent(new CustomEvent("archyne-render", { bubbles: true }));
      } catch (error) {
        if (ticket !== this.#drawn) return;
        const box = document.createElement("div");
        box.className = "error";
        box.textContent = error instanceof Error ? error.message : String(error);
        this.#root.replaceChildren(
          Object.assign(document.createElement("style"), { textContent: STYLE }),
          box,
        );
        this.dispatchEvent(
          new CustomEvent("archyne-error", { bubbles: true, detail: { error } }),
        );
      }
    }
  }

  customElements.define("archyne-diagram", ArchyneDiagram);
}

// Importable where there is no DOM — a server render, a test runner — and a
// no-op there; the element is defined the moment a browser loads it.
if (typeof customElements !== "undefined" && typeof HTMLElement !== "undefined") {
  defineElement();
}
