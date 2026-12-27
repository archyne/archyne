/** In a file of its own: the set it replaces is replaced for all of it. */
import { describe, expect, it, vi } from "vitest";

describe("a Font Awesome set", () => {
  it("asks again for a set that could not be fetched, and calls no name wrong", async () => {
    let online = false;
    vi.doMock("@iconify-json/fa6-solid", () => ({
      get icons() {
        if (!online) throw new Error("offline");
        return { prefix: "fa6-solid", icons: { user: { body: "<path/>" } } };
      },
    }));
    const { labelIconHtml, isNoIcon } = await import("./labelIcons");
    expect(await labelIconHtml("fa:user")).toBe("");
    expect(isNoIcon("fa:user")).toBe(false);
    online = true;
    expect(await labelIconHtml("fa:user")).toContain("<path/>");
  });
});
