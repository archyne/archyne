import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { isMarkdownWithMermaid, markdownDiagrams, toMarkdown } from "./fromMarkdown";
import { fileNames, toMermaidZip, zippedDiagrams } from "./fromMermaidZip";
import { openAsMermaid } from "../importFile";

const README = `---
title: Project docs
---

# Architecture

Some prose.

\`\`\`mermaid
flowchart LR
  a --> b
\`\`\`

## Checkout *flow*

\`\`\`js
const notADiagram = true;
\`\`\`

~~~mermaid
sequenceDiagram
  A->>B: hi
~~~

Payments
--------

- A list item with a diagram:

  \`\`\`mermaid
  graph TD
    x --> y
  \`\`\`

::: mermaid
erDiagram
  A ||--o{ B : has
:::

\`\`\`mermaid
graph TD
  second --> under_same_heading
\`\`\`
`;

describe("Mermaid diagrams in a Markdown document", () => {
  const found = markdownDiagrams(README);

  it("finds every fence: backticks, tildes, indented in a list, Azure DevOps", () => {
    expect(found.map((d) => d.code.split("\n")[0])).toEqual([
      "flowchart LR",
      "sequenceDiagram",
      "graph TD",
      "erDiagram",
      "graph TD",
    ]);
  });

  it("skips code blocks in other languages", () => {
    expect(found.some((d) => d.code.includes("notADiagram"))).toBe(false);
  });

  it("names each after the heading above it, markup stripped, front matter ignored", () => {
    expect(found.map((d) => d.title)).toEqual([
      "Architecture",
      "Checkout flow",
      "Payments",
      "Payments (2)",
      "Payments (3)",
    ]);
  });

  it("takes off the indentation a list gave the fence", () => {
    expect(found[2].code).toBe("graph TD\n  x --> y\n");
  });

  it("falls back to the diagram's own title, then to a number", () => {
    const named = markdownDiagrams("```mermaid\n---\ntitle: Own\n---\ngraph TD\n  a\n```\n");
    expect(named[0].title).toBe("Own");
    expect(markdownDiagrams("```mermaid\ngraph TD\n  a\n```\n")[0].title).toBe("Diagram 1");
  });

  it("runs an unclosed fence to the end of the document", () => {
    expect(markdownDiagrams("```mermaid\ngraph TD\n  a --> b")[0].code).toBe(
      "graph TD\n  a --> b\n",
    );
  });

  it("knows a document with none from one with some", () => {
    expect(isMarkdownWithMermaid("# Title\n\n```js\nx\n```\n")).toBe(false);
    expect(isMarkdownWithMermaid(README)).toBe(true);
  });
});

describe("a workspace as one Markdown document", () => {
  const docs = [
    { name: "Checkout.mmd", code: 'flowchart LR\n  a["`**bold** label`"] --> b\n' },
    { name: "States", code: "stateDiagram-v2\n  [*] --> Idle\n%% graph:positions {}\n" },
  ];

  it("reads back as the same diagrams, under the same names", () => {
    const back = markdownDiagrams(toMarkdown("Diagrams", docs));
    expect(back.map((d) => d.title)).toEqual(["Checkout", "States"]);
    expect(back.map((d) => d.code)).toEqual(docs.map((d) => d.code));
  });

  it("uses a fence longer than any run of backticks in a label", () => {
    const longest = toMarkdown("D", [{ name: "x", code: "graph TD\n  a[```]\n" }]);
    expect(longest).toContain("````mermaid");
  });
});

describe("a zip of Mermaid files", () => {
  const zip = zipSync({
    "docs/b.mmd": strToU8("graph TD\n  b\n"),
    "a.mermaid": strToU8("graph TD\n  a\n"),
    "README.md": strToU8("# not a diagram"),
    "__MACOSX/docs/._b.mmd": strToU8("junk"),
    "empty.mmd": strToU8("   "),
  });

  it("opens each .mmd and .mermaid, in path order, and nothing else", () => {
    expect(zippedDiagrams(zip)?.map((d) => d.path)).toEqual(["a.mermaid", "docs/b.mmd"]);
  });

  it("is not one when it holds no Mermaid, or is not a zip at all", () => {
    expect(zippedDiagrams(zipSync({ "x.txt": strToU8("x") }))).toBeNull();
    expect(zippedDiagrams(strToU8("plain text"))).toBeNull();
  });

  it("round-trips a workspace, names made safe and distinct", () => {
    const docs = [
      { name: "Plan: v1/v2?", code: "graph TD\n  a\n" },
      { name: "plan  v1 v2", code: "graph TD\n  b\n" },
    ];
    const back = zippedDiagrams(toMermaidZip(docs))!;
    expect(back.map((d) => d.code).sort()).toEqual(["graph TD\n  a\n", "graph TD\n  b\n"]);
    expect(fileNames(["a\u0007b", "", "x.mmd"])).toEqual(["a b.mmd", "diagram.mmd", "x.mmd"]);
  });
});

describe("importing a collection", () => {
  it("offers a Markdown file's diagrams as pages, all ticked, named by heading", async () => {
    const opened = await openAsMermaid({
      name: "README.md",
      content: README,
      path: null,
      handle: null,
    });
    expect(opened.imported?.format).toBe("markdown");
    expect(opened.imported?.collection).toBe(true);
    expect(opened.imported?.pages).toHaveLength(5);
    expect(opened.file.name).toBe("README.mmd");
    const third = await openAsMermaid(opened.source, undefined, 2);
    expect(third.file.content).toBe("graph TD\n  x --> y\n");
  });

  it("offers a zip's files as pages", async () => {
    const bytes = toMermaidZip([
      { name: "One", code: "graph TD\n  one\n" },
      { name: "Two", code: "graph TD\n  two\n" },
    ]);
    const opened = await openAsMermaid({
      name: "diagrams.zip",
      content: "",
      bytes,
      path: null,
      handle: null,
    });
    expect(opened.imported?.format).toBe("zip");
    expect(opened.imported?.pages).toEqual(["One", "Two"]);
  });

  it("says plainly when there is nothing in it to import", async () => {
    await expect(
      openAsMermaid({ name: "notes.md", content: "# Just prose", path: null, handle: null }),
    ).rejects.toThrow(/no Mermaid diagram/);
    const bytes = zipSync({ "x.txt": strToU8("x") });
    await expect(
      openAsMermaid({ name: "stuff.zip", content: "", bytes, path: null, handle: null }),
    ).rejects.toThrow(/no \.mmd/);
  });
});
