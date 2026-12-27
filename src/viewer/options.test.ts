import { describe, expect, it } from "vitest";
import { embedSnippet, viewOptions } from "./options";
import { diagramTitle } from "../model/heading";

describe("what an embedding page can ask of the viewer", () => {
  it("follows the reader's system theme unless the page names one", () => {
    expect(viewOptions("", true).theme).toBe("dark");
    expect(viewOptions("", false).theme).toBe("light");
    expect(viewOptions("?theme=light", true).theme).toBe("light");
    expect(viewOptions("?theme=dark", false).theme).toBe("dark");
    expect(viewOptions("?theme=neon", false).theme).toBe("light");
  });

  it("draws a background and offers the edit link unless told not to", () => {
    expect(viewOptions("", false)).toMatchObject({ background: true, editLink: true });
    expect(viewOptions("?bg=transparent&edit=0", false)).toMatchObject({
      background: false,
      editLink: false,
    });
  });
});

describe("the embed snippet", () => {
  it("is an iframe on the viewer with the diagram in the fragment", () => {
    const snippet = embedSnippet(
      "https://archyne.github.io/archyne/view.html",
      "pako:abc",
      "Flow",
    );
    expect(snippet).toMatch(
      /^<iframe src="https:\/\/archyne\.github\.io\/archyne\/view\.html#pako:abc"/,
    );
    expect(snippet).toContain('title="Flow"');
    expect(snippet).toContain('loading="lazy"');
  });

  it("cannot be broken out of by a diagram's title", () => {
    const snippet = embedSnippet(
      "https://x/view.html",
      "pako:a",
      `"><script>alert(1)</script>`,
    );
    expect(snippet).not.toContain("<script>");
    expect(snippet).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("a diagram's title", () => {
  it("comes from its front matter, quoted or not", () => {
    expect(diagramTitle(`---\ntitle: "Checkout"\n---\nflowchart TD`)).toBe("Checkout");
    expect(
      diagramTitle(`---\nconfig:\n  theme: dark\ntitle: Payments flow\n---\ngraph TD`),
    ).toBe("Payments flow");
  });

  it("is null without one, and not read from the diagram body", () => {
    expect(diagramTitle("flowchart TD\n  title: not this")).toBeNull();
    expect(diagramTitle(`---\nconfig: {}\n---\ngraph TD`)).toBeNull();
  });
});
