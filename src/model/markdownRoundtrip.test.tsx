import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { useGraphStore } from "../store";
import { render as renderCode } from "../render/fromCode";
import { emphasisKey, toggleEmphasis } from "./emphasis";
import { labelToText, textToLabel } from "./label";
import { plateSize } from "../labels";
import { Label } from "../components/Label";

const DOC = [
  "flowchart LR",
  '  subgraph team["`**Team** _A_`"]',
  '    a["`**Bold** and _italic_',
  'second line`"]',
  "  end",
  '  a -->|"`edge **b**`"| b["plain *stars*"]',
  "",
].join("\n");

async function editSomethingElse(): Promise<string> {
  await useGraphStore.getState().applyCode(DOC, { record: false });
  useGraphStore.getState().updateNodeData("b", { label: "renamed" });
  await new Promise((r) => setTimeout(r, 300));
  return useGraphStore.getState().code;
}

describe("markdown strings survive an edit on the canvas", () => {
  it("in nodes, connections and subgraph titles", async () => {
    const code = await editSomethingElse();
    expect(code).toContain('a["`**Bold** and _italic_\nsecond line`"]');
    expect(code).toContain('|"`edge **b**`"|');
    expect(code).toContain('subgraph team ["`**Team** _A_`"]');
  });

  it("and a plain label stays plain, its asterisks characters", async () => {
    await useGraphStore.getState().applyCode(DOC, { record: false });
    useGraphStore.getState().updateNodeData("a", { label: "x" });
    await new Promise((r) => setTimeout(r, 300));
    expect(useGraphStore.getState().code).toContain('b["plain *stars*"]');
  });
});

describe("the exported picture", () => {
  it("draws bold and italic as styled text, without the marks", async () => {
    const { svg } = await renderCode(DOC);
    expect(svg).toContain('<tspan font-weight="700">Bold</tspan>');
    expect(svg).toContain('<tspan font-style="italic">italic</tspan>');
    expect(svg).toContain('<tspan font-weight="700">b</tspan>');
    expect(svg).not.toContain("**Bold**");
    // The plain label keeps its asterisks: it says them.
    expect(svg).toContain("plain *stars*");
  });

  it("measures a markdown plate without its marks", () => {
    expect(plateSize("**word**", true).w).toBeLessThan(plateSize("**word**", false).w);
  });
});

describe("the canvas label", () => {
  it("is strong and em elements, never markup from the label", () => {
    const { container } = render(<Label text={"**B** _i_ <img src=x>"} markdown />);
    expect(container.querySelector("strong")?.textContent).toBe("B");
    expect(container.querySelector("em")?.textContent).toBe("i");
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img src=x>");
  });
});

describe("Ctrl+B and Ctrl+I", () => {
  it("wrap the selection, and unwrap it again", () => {
    const on = toggleEmphasis("make this bold", 5, 9, "bold");
    expect(on).toEqual({ value: "make **this** bold", start: 7, end: 11 });
    expect(toggleEmphasis(on.value, on.start, on.end, "bold").value).toBe("make this bold");
    expect(toggleEmphasis("make **this** bold", 5, 13, "bold").value).toBe("make this bold");
  });

  it("take the word under the caret when nothing is selected", () => {
    expect(toggleEmphasis("one two three", 5, 5, "italic").value).toBe("one _two_ three");
  });

  it("leave an empty pair to type into on an empty field", () => {
    expect(toggleEmphasis("", 0, 0, "bold")).toEqual({ value: "****", start: 2, end: 2 });
  });

  it("are the keys, with Ctrl or ⌘ and nothing else", () => {
    const k = (key: string, extra = {}) => ({
      key,
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      ...extra,
    });
    expect(emphasisKey(k("b"))).toBe("bold");
    expect(emphasisKey(k("I"))).toBe("italic");
    expect(emphasisKey(k("b", { shiftKey: true }))).toBeNull();
    expect(emphasisKey(k("b", { ctrlKey: false }))).toBeNull();
    expect(emphasisKey(k("b", { ctrlKey: false, metaKey: true }))).toBe("bold");
  });
});

describe("a markdown label in a text field", () => {
  it("keeps its newlines as newlines, where a plain one uses <br>", () => {
    expect(textToLabel("a\nb", true)).toBe("a\nb");
    expect(textToLabel("a\nb")).toBe("a<br>b");
    expect(labelToText("a<br>b\nc", true)).toBe("a\nb\nc");
  });
});
