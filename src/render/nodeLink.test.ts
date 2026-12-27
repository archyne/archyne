import { describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { isSafeHref, openableHref } from "./nodeLink";

describe("a node's link in the picture", () => {
  it("is round the node, with its tip and where it opens", async () => {
    const { svg } = await render(
      'flowchart LR\n a --> b\n click a "https://x.example/?a=1&b=2" "One #lt; two" _blank\n click b "docs/b.md"',
    );
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const [a, b] = [...doc.querySelectorAll("a")];
    expect(a.getAttribute("href")).toBe("https://x.example/?a=1&b=2");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener");
    expect(a.querySelector("title")!.textContent).toBe("One < two");
    expect(a.querySelector('[data-id="a"]')).not.toBeNull();
    expect(b.getAttribute("href")).toBe("docs/b.md");
    expect(b.hasAttribute("target")).toBe(false);
  });

  it("is left out when following it would run something", async () => {
    const { svg } = await render('flowchart LR\n a --> b\n click a "javascript:alert(1)"');
    expect(svg).not.toMatch(/<a |javascript/);
  });

  it.each([
    ["javascript:alert(1)", false],
    [" JavaScript:alert(1)", false],
    ["java\tscript:alert(1)", false],
    ["\u0001javascript:alert(1)", false],
    ["data:text/html,x", false],
    ["vbscript:x", false],
    ["https://x.example", true],
    ["docs/javascript:x", true],
    ["#part", true],
    ["obsidian://open", true],
  ])("%j", (href, safe) => expect(isSafeHref(href)).toBe(safe));

  it("opens a page or a mail from the app, and nothing on the computer", () => {
    expect(openableHref("https://x.example")).toBe("https://x.example");
    expect(openableHref("mailto:a@x.example")).toBe("mailto:a@x.example");
    for (const href of ["file:///C:/x.exe", "ms-msdt:/id", "docs/x.md", "#a"]) {
      expect(openableHref(href)).toBeUndefined();
    }
  });
});
