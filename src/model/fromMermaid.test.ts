import { describe, expect, it } from "vitest";
import { getMermaid, MAX_TEXT_SIZE, readMermaid } from "./fromMermaid";

describe("the mermaid every drawing goes through", () => {
  it("draws a diagram longer than mermaid's own 50,000 characters", async () => {
    // aks-baseline, imported from draw.io with its icons as data URIs, is
    // 57,000: the preview and export showed "Maximum text size in diagram
    // exceeded" in its place.
    const mermaid = await getMermaid();
    const long = `flowchart LR\n  a["${"x".repeat(60_000)}"]\n`;
    expect((await readMermaid(mermaid, long)).type).toBe("flowchart-v2");
    await expect(mermaid.parse(long)).resolves.toBeTruthy();
    expect(MAX_TEXT_SIZE).toBeGreaterThan(1_000_000);
  });
});
