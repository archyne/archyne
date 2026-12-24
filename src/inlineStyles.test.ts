import { afterEach, describe, expect, it, vi } from "vitest";
import { inlineStylesheets, rebase } from "./inlineStyles";

describe("a stylesheet's urls, made absolute", () => {
  const href = "app://abc/C:/vault/.obsidian/plugins/archyne/app/assets/main.css";

  it("resolves relative ones against the stylesheet", () => {
    expect(rebase(`a{background:url(./icon.svg)}`, href)).toBe(
      `a{background:url(app://abc/C:/vault/.obsidian/plugins/archyne/app/assets/icon.svg)}`,
    );
    expect(rebase(`a{background:url("../logo.svg")}`, href)).toBe(
      `a{background:url("app://abc/C:/vault/.obsidian/plugins/archyne/app/logo.svg")}`,
    );
  });

  it("leaves data:, absolute and fragment ones as they are", () => {
    for (const css of [
      `a{b:url(data:image/svg+xml;utf8,<svg/>)}`,
      `a{b:url('https://x.example/y.png')}`,
      `a{b:url(#marker)}`,
    ]) {
      expect(rebase(css, href)).toBe(css);
    }
  });
});

describe("stylesheet links a policy refuses, taken in as styles", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.innerHTML = "";
  });

  it("puts each linked stylesheet's text in a <style> beside it, the late ones too", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (url: string) =>
          new Response(`/* ${url.replace(/^.*\//, "")} */ a{b:url(x.png)}`),
      ),
    );
    const first = document.createElement("link");
    first.rel = "stylesheet";
    first.href = "http://localhost/assets/main.css";
    document.head.append(first);
    inlineStylesheets();
    const late = document.createElement("link");
    late.rel = "stylesheet";
    late.href = "http://localhost/assets/family.css";
    document.head.append(late);
    await vi.waitFor(() => expect(document.head.querySelectorAll("style")).toHaveLength(2));
    const styles = [...document.head.querySelectorAll("style")].map((s) => s.textContent);
    expect(styles).toContain("/* main.css */ a{b:url(http://localhost/assets/x.png)}");
    expect(styles).toContain("/* family.css */ a{b:url(http://localhost/assets/x.png)}");
  });

  it("lets a lazy chunk run when only its stylesheet failed", () => {
    inlineStylesheets();
    const e = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});
