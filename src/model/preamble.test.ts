import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { keepPreamble, splitHead } from "./preamble";
import { useGraphStore } from "../store";

const WRITTEN = 'flowchart TB\n  A["Start"]\n  B["B"]\n\n  A --> B\n';

describe("what is above a diagram's header", () => {
  it("is found past front matter, directives, comments and blank lines", () => {
    expect(splitHead("---\ntitle: x\n---\n%% note\n\nflowchart TD\n  A")).toEqual({
      preamble: "---\ntitle: x\n---\n%% note\n\n",
      header: "flowchart TD",
    });
    expect(splitHead("flowchart TD\n")?.preamble).toBe("");
    expect(splitHead("---\nunclosed\nflowchart TD")).toBeNull();
  });

  it("is kept when the canvas writes the diagram again", () => {
    for (const preamble of [
      "---\nconfig:\n  layout: elk\n  look: handDrawn\n---\n",
      '%%{init: {"flowchart": {"curve": "basis"}}}%%\n',
      "%% the checkout flow\n",
    ]) {
      expect(keepPreamble(`${preamble}flowchart TD\n  A --> B\n`, WRITTEN)).toBe(
        preamble + WRITTEN,
      );
    }
  });

  it("keeps the header's own spelling of the same family", () => {
    expect(keepPreamble("flowchart-elk TD\n  A --> B\n", WRITTEN)).toBe(
      WRITTEN.replace("flowchart TB", "flowchart-elk TB"),
    );
    expect(keepPreamble("graph LR\n  A --> B\n", WRITTEN)).toBe(
      WRITTEN.replace("flowchart TB", "graph TB"),
    );
  });

  it("leaves a writer's own preamble alone", () => {
    const own = "---\nconfig:\n  sankey:\n    showValues: false\n---\nsankey-beta\n\nA,B,1\n";
    expect(keepPreamble("---\nold: 1\n---\nsankey-beta\n\nA,B,2\n", own)).toBe(own);
  });
});

describe("an edit on the canvas", () => {
  it("keeps the front matter and the ELK header, and Mermaid still reads the file", async () => {
    for (const code of [
      "---\nconfig:\n  layout: elk\n---\nflowchart TD\n  A --> B\n",
      "flowchart-elk TD\n  A --> B\n",
    ]) {
      await useGraphStore.getState().applyCode(code);
      useGraphStore.getState().updateNodeData("A", { label: "Start" });
      await new Promise((r) => setTimeout(r, 20));
      const out = useGraphStore.getState().code;
      expect(out).toContain('A["Start"]');
      expect(out.startsWith(code.split("TD")[0])).toBe(true);
      await expect(mermaid.parse(out)).resolves.toBeTruthy();
    }
  });
});
