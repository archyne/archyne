import { beforeEach, describe, expect, it } from "vitest";
import { loadInitialCode, useGraphStore } from "../store";
import { useFileStore } from "../files";
import { documentList } from "../documents";
import { useWorkspace } from "../workspace";
import { openLaunched } from "./launch";

/** A stand-in for the handle the browser passes an installed app. */
function handle(name: string, content: string): FileSystemFileHandle {
  return {
    kind: "file",
    name,
    getFile: async () => new File([content], name, { type: "text/plain" }),
  } as unknown as FileSystemFileHandle;
}

const A = `flowchart TD\n  a["From the OS"] --> b["Opened"]\n`;
const B = `flowchart LR\n  x["Second"] --> y["File"]\n`;

beforeEach(async () => {
  localStorage.clear();
  useWorkspace.setState({ docs: [], activeId: "" });
  useFileStore.setState({ name: null, path: null, handle: null, savedCode: null });
  await useGraphStore.getState().applyCode(loadInitialCode(), { record: false });
});

describe("files the operating system opens with the installed app", () => {
  it("each lands in a tab of its own, bound to its file so Save writes back", async () => {
    const first = handle("orders.mmd", A);
    const second = handle("billing.mmd", B);
    await openLaunched([first, second]);

    const names = documentList().map((d) => d.name);
    expect(names).toContain("orders.mmd");
    expect(names).toContain("billing.mmd");
    // The last one is on screen, and it is the file, not a copy of it.
    expect(useGraphStore.getState().code).toBe(B);
    expect(useFileStore.getState().handle).toBe(second);
    expect(useFileStore.getState().savedCode).toBe(B);
  });

  it("skips a folder dropped on the app instead of failing on it", async () => {
    const before = documentList().length;
    await openLaunched([{ kind: "directory", name: "diagrams" } as FileSystemHandle]);
    expect(documentList()).toHaveLength(before);
  });
});
