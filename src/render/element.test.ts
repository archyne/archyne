import { describe, expect, it } from "vitest";
import { sourceOf, titleOf } from "./element";

describe("the source written between <archyne-diagram> tags", () => {
  it("loses the indentation the page's markup gave it, and nothing else", () => {
    const text = "\n    ---\n    title: Flow\n    ---\n    flowchart LR\n      a --> b\n  ";
    expect(sourceOf(text)).toBe("---\ntitle: Flow\n---\nflowchart LR\n  a --> b\n");
  });

  it("keeps blank lines inside, and handles Windows line endings", () => {
    expect(sourceOf("  graph TD\r\n\r\n    a --> b\r\n")).toBe("graph TD\n\n  a --> b\n");
  });

  it("is empty for an empty element", () => {
    expect(sourceOf("   \n  ").trim()).toBe("");
  });
});

describe("the name a drawn diagram is given", () => {
  it("is the front matter's title, or Mermaid's accTitle", () => {
    expect(titleOf(`---\ntitle: "Checkout"\n---\nflowchart TD`)).toBe("Checkout");
    expect(titleOf("flowchart TD\n  accTitle: Release pipeline\n  a --> b")).toBe(
      "Release pipeline",
    );
  });

  it("is null when the diagram names nothing", () => {
    expect(titleOf("flowchart TD\n  a --> b")).toBeNull();
  });
});
