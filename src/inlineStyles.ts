import { hostParams } from "./host";

/**
 * Stylesheets, taken in as `<style>` when a host's policy will not let them
 * load as `<link>` — asked for with `styles=inline`.
 *
 * Obsidian's plugin shows Archyne as an iframe's `srcdoc` (see
 * `extensions/obsidian/src/page.ts`), and a `srcdoc` inherits the framing
 * page's Content-Security-Policy. Obsidian's allows stylesheets from its own
 * origin and inline ones, not from the plugin's folder — so every `<link
 * rel="stylesheet">` the build writes, and every one Vite adds when a lazy
 * chunk with CSS arrives, is refused. The text of each is fetched (fetching is
 * not what the policy limits) and put in a `<style>` beside it, its `url()`s
 * made absolute, since they were written relative to the stylesheet's own
 * address and a `<style>` resolves against the page's.
 *
 * Vite waits for a lazy chunk's stylesheet before running the chunk and
 * gives up on the import when it fails to load; that refusal is the expected
 * one here, so it is let through and the chunk runs while its style follows.
 */
export function inlineStylesheets(): void {
  const swap = (link: HTMLLinkElement) => {
    if (link.rel !== "stylesheet" || link.dataset.inlined) return;
    link.dataset.inlined = "1";
    const href = link.href;
    void fetch(href)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status} ${href}`))))
      .then((css) => {
        const style = document.createElement("style");
        style.dataset.href = href;
        style.textContent = rebase(css, href);
        link.after(style);
      })
      .catch((err: unknown) => console.error("[archyne] Stylesheet not loaded:", err));
  };
  document.querySelectorAll("link").forEach(swap);
  new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes) if (n instanceof HTMLLinkElement) swap(n);
  }).observe(document.head, { childList: true });
  window.addEventListener("vite:preloadError", (e) => e.preventDefault());
}

/** Every relative `url()` in `css` made absolute against the stylesheet's address. */
export function rebase(css: string, href: string): string {
  return css.replace(
    /url\(\s*(["']?)([^"')]+)\1\s*\)/g,
    (whole, quote: string, url: string) => {
      if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url)) return whole;
      try {
        return `url(${quote}${new URL(url, href).href}${quote})`;
      } catch {
        return whole;
      }
    },
  );
}

if (hostParams().get("styles") === "inline") inlineStylesheets();
