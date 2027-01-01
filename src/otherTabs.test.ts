import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadInitialCode, SAMPLE, useGraphStore } from "./store";
import { useFileStore } from "./files";
import { createDoc, deleteDoc, onlyHere, switchTo } from "./documents";
import { catchUp } from "./otherTabs";
import { useToasts } from "./toast";
import {
  DOC_PREFIX,
  INDEX_KEY,
  markLinkDoc,
  mergeDocs,
  retryUnstored,
  takeFound,
  useUnstored,
  useWorkspace,
  type DocMeta,
} from "./workspace";

const ONE = `flowchart TD\n  a["One"]\n`;
const TWO = `flowchart TD\n  a["Two"]\n`;
const THREE = `flowchart TD\n  a["Three"]\n`;

const ws = () => useWorkspace.getState();
const names = () => ws().docs.map((d) => d.name);
const code = () => useGraphStore.getState().code;
const apply = (text: string) => useGraphStore.getState().applyCode(text, { record: true });
const stored = (id: string) => localStorage.getItem(DOC_PREFIX + id);
const index = () =>
  JSON.parse(localStorage.getItem(INDEX_KEY)!) as { activeId: string; docs: DocMeta[] };

async function boot() {
  await useGraphStore.getState().applyCode(loadInitialCode(), { record: false });
}

/** Another tab: the same storage, and a memory of its own. */
async function otherTab() {
  vi.resetModules();
  const tab = await import("./workspace");
  tab.useWorkspace.setState(tab.loadWorkspace(SAMPLE).state);
  return {
    ...tab,
    add(name: string, text: string) {
      const doc = tab.blankDoc(name);
      tab.writeDocCode(doc.id, text);
      tab.useWorkspace.setState((s) => ({ docs: [...s.docs, doc], activeId: doc.id }));
      tab.saveIndex();
      return doc.id;
    },
    remove(id: string) {
      tab.removeDocCode(id);
      const docs = tab.useWorkspace.getState().docs.filter((d) => d.id !== id);
      tab.useWorkspace.setState({ docs, activeId: docs[0]?.id ?? "" });
      tab.saveIndex();
    },
  };
}

/** A browser with no room for a document's source, until the function returned is called. */
function full(): () => void {
  const real = localStorage.setItem.bind(localStorage);
  const spy = vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
    if (key.startsWith(DOC_PREFIX)) throw new DOMException("full", "QuotaExceededError");
    real(key, value);
  });
  return () => spy.mockRestore();
}

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ docs: [], activeId: "" });
  useUnstored.setState({ codes: {} });
  useFileStore.setState({ name: null, path: null, handle: null, savedCode: null });
  useToasts.setState({ toasts: [] });
  takeFound();
});
afterEach(() => vi.restoreAllMocks());

describe("the list of diagrams, with two tabs open", () => {
  it("keeps what the other tab made when this one writes", async () => {
    await boot();
    const other = await otherTab();
    const id = other.add("Theirs", TWO);

    await apply(ONE); // writes the list this tab had in memory
    expect(index().docs.map((d) => d.id)).toContain(id);
    expect(names()).toEqual(["Untitled", "Theirs"]);
  });

  it("keeps what each of the two made", async () => {
    await boot();
    const other = await otherTab();
    const here = await createDoc();
    const there = other.add("Theirs", TWO);
    await createDoc();
    const ids = index().docs.map((d) => d.id);
    expect(ids).toHaveLength(4);
    expect(ids).toEqual(expect.arrayContaining([here, there]));
  });

  it("does not bring back what the other tab deleted", async () => {
    await boot();
    const first = ws().activeId;
    await createDoc();
    const other = await otherTab();
    other.remove(first);

    await apply(ONE);
    expect(index().docs.map((d) => d.id)).not.toContain(first);
  });

  it("still deletes here what the other tab has", async () => {
    await boot();
    const first = ws().activeId;
    await createDoc();
    const other = await otherTab();
    await deleteDoc(first);
    other.add("Theirs", TWO);
    expect(index().docs.map((d) => d.id)).not.toContain(first);
    expect(index().docs).toHaveLength(2);
  });

  const doc = (id: string, over: Partial<DocMeta> = {}): DocMeta => ({
    id,
    name: id,
    updatedAt: 1,
    path: null,
    handle: null,
    savedCode: null,
    ...over,
  });

  it("takes each field from the tab that changed it", () => {
    const [merged] = mergeDocs(
      [doc("a")],
      [doc("a", { savedCode: ONE, updatedAt: 5 })],
      [doc("a", { name: "Renamed", updatedAt: 3 })],
      "a",
    );
    expect(merged).toMatchObject({ name: "Renamed", savedCode: ONE, updatedAt: 5 });
  });

  it("takes the order from the tab that changed it", () => {
    const abc = [doc("a"), doc("b"), doc("c")];
    const cab = [doc("c"), doc("a"), doc("b")];
    const ids = (docs: DocMeta[]) => docs.map((d) => d.id).join("");
    expect(ids(mergeDocs(abc, abc, cab, "a"))).toBe("cab");
    expect(ids(mergeDocs(abc, cab, abc, "a"))).toBe("cab");
    expect(ids(mergeDocs(abc, cab, [...abc, doc("d")], "a"))).toBe("cabd");
    expect(ids(mergeDocs(abc, [...abc, doc("n")], cab, "a"))).toBe("cabn");
  });
});

describe("one diagram open in two tabs", () => {
  it("shows what the other tab drew, and Ctrl+Z takes it back", async () => {
    await boot();
    await apply(ONE);
    const other = await otherTab();
    other.writeDocCode(ws().activeId, TWO);

    expect(await catchUp()).toBe(true);
    expect(code()).toBe(TWO);
    other.writeDocCode(ws().activeId, THREE);
    await catchUp();
    expect(code()).toBe(THREE);
    expect(names()).toEqual(["Untitled"]);

    await useGraphStore.getState().undo();
    expect(code()).toBe(ONE);
  });

  it("keeps both when this tab writes without having seen the other's", async () => {
    await boot();
    await apply(ONE);
    const other = await otherTab();
    other.writeDocCode(ws().activeId, TWO);

    const shared = ws().activeId;
    useFileStore.setState({ name: "a.mmd", path: "/a.mmd", savedCode: ONE });
    await apply(THREE);
    // Theirs stays where their tab has it; ours is the one that moves.
    expect(stored(shared)).toBe(TWO);
    expect(names()).toEqual(["Untitled", "Untitled copy"]);
    expect(ws().activeId).toBe(ws().docs[1].id);
    expect(stored(ws().activeId)).toBe(THREE);
    expect(code()).toBe(THREE);
    // And saving it does not land on the file of the other.
    expect(useFileStore.getState()).toMatchObject({ name: null, path: null, savedCode: null });
    expect(useToasts.getState().toasts.at(-1)?.text).toContain("Untitled copy");

    // Once, not at every letter typed from here on.
    await apply(ONE);
    expect(names()).toHaveLength(2);
    expect(stored(shared)).toBe(TWO);
  });

  it("keeps apart a text typed before the other's was seen, parse and all", async () => {
    await boot();
    await apply(ONE);
    const shared = ws().activeId;
    const other = await otherTab();
    const reading = apply(ONE); // still being read when the move happens
    other.writeDocCode(shared, TWO);
    useGraphStore.getState().setCodeFromEditor(THREE);
    await reading;
    await vi.waitFor(() => expect(stored(ws().activeId)).toBe(THREE));
    await new Promise((r) => setTimeout(r, 600)); // the pause before it is read back
    expect(stored(shared)).toBe(TWO);
    expect(code()).toBe(THREE);
    expect(names()).toHaveLength(2);
  });

  it("stays on a link's diagram when it is edited before another link is seen", async () => {
    await boot();
    const first = ws().activeId;
    markLinkDoc(first, ONE);
    await apply(ONE);
    const other = await otherTab();
    other.adoptSharedAtBoot(other.useWorkspace.getState(), ONE, TWO, SAMPLE);
    await apply(THREE);
    expect(stored(first)).toBe(TWO);
    expect(stored(ws().activeId)).toBe(THREE);
    expect(useToasts.getState().toasts).toEqual([]);
  });

  it("does not write an old text over a newer one when it has nothing of its own", async () => {
    await boot();
    await apply(ONE);
    const other = await otherTab();
    other.writeDocCode(ws().activeId, TWO);
    await createDoc(); // leaving a document writes it
    expect(stored(ws().docs[0].id)).toBe(TWO);
    expect(names()).toEqual(["Untitled", "Untitled 2"]);
  });

  it("leaves with the other tab when it deletes the diagram", async () => {
    await boot();
    await apply(ONE);
    const first = ws().activeId;
    const other = await otherTab();
    const next = other.add("Next", TWO);
    other.remove(first);

    await catchUp();
    expect(ws().activeId).toBe(next);
    expect(code()).toBe(TWO);
    expect(stored(first)).toBeNull();
  });

  it("does not leave when there is something here the other tab never saw", async () => {
    await boot();
    await apply(ONE);
    const first = ws().activeId;
    const other = await otherTab();
    const room = full();
    await apply(THREE);
    room();
    other.add("Next", TWO);
    other.remove(first);

    await catchUp();
    expect(ws().activeId).toBe(first);
    expect(code()).toBe(THREE);
    retryUnstored();
    expect(stored(first)).toBe(THREE);
    expect(index().docs.map((d) => d.id)).toContain(first);
  });

  it("stays on its diagram when a link is opened in another tab", async () => {
    await boot();
    const first = ws().activeId;
    markLinkDoc(first, ONE);
    await apply(ONE); // opened from a link, and not touched
    const other = await otherTab();
    const opened = other.adoptSharedAtBoot(other.useWorkspace.getState(), ONE, TWO, SAMPLE);
    expect(opened.id).toBe(first);

    await catchUp();
    expect(code()).toBe(ONE);
    expect(ws().activeId).not.toBe(first);
    expect(stored(ws().activeId)).toBe(ONE);
    expect(stored(first)).toBe(TWO);
    expect(ws().docs).toHaveLength(2);

    // What is drawn from here on is its own.
    await apply(THREE);
    expect(stored(first)).toBe(TWO);
    await catchUp();
    expect(code()).toBe(THREE);
    expect(ws().docs).toHaveLength(2);
  });

  it("follows an edit of a diagram that came from a link, and its undo", async () => {
    await boot();
    const id = ws().activeId;
    markLinkDoc(id, ONE);
    await apply(ONE);
    const other = await otherTab();
    for (const text of [TWO, ONE]) {
      other.writeDocCode(id, text);
      await catchUp();
      expect(code()).toBe(text);
    }
    expect(ws().docs).toHaveLength(1);
  });

  it("follows the other tab's save, and keeps its own", async () => {
    await boot();
    await apply(ONE);
    const id = ws().activeId;
    const other = await otherTab();
    other.patchDoc(id, { savedCode: ONE, name: "one.mmd" });
    await catchUp();
    expect(useFileStore.getState().savedCode).toBe(ONE);
    expect(names()).toEqual(["one.mmd"]);

    useFileStore.setState({ savedCode: TWO }); // saved here since
    other.patchDoc(id, { name: "renamed.mmd" });
    await catchUp();
    expect(useFileStore.getState().savedCode).toBe(TWO);
  });
});

describe("a browser that does not store the work", () => {
  it("says so until there is room, and then stores it", async () => {
    await boot();
    await apply(ONE);
    const id = ws().activeId;
    const room = full();
    await apply(TWO);
    expect(onlyHere().map((d) => d.id)).toEqual([id]);
    expect(stored(id)).toBe(ONE);

    retryUnstored();
    expect(onlyHere()).toHaveLength(1);
    room();
    retryUnstored();
    expect(onlyHere()).toEqual([]);
    expect(stored(id)).toBe(TWO);
  });

  it("keeps the work when switching away and back", async () => {
    await boot();
    await apply(ONE);
    const first = ws().activeId;
    const second = await createDoc();
    await switchTo(first);
    full();
    await apply(THREE);
    await switchTo(second);
    await switchTo(first);
    expect(code()).toBe(THREE);
    expect(onlyHere().map((d) => d.id)).toEqual([first]);
  });

  it("is satisfied with a file that has it", async () => {
    await boot();
    full();
    await apply(TWO);
    expect(onlyHere()).toHaveLength(1);
    useFileStore.setState({ savedCode: TWO });
    expect(onlyHere()).toEqual([]);
  });

  it("forgets what is undone, or deleted", async () => {
    await boot();
    await apply(ONE);
    full();
    await apply(TWO);
    await apply(ONE);
    expect(onlyHere()).toEqual([]);
    await apply(TWO);
    useUnstored.setState((s) => ({ codes: { [ws().activeId]: s.codes[ws().activeId] } }));
    const id = ws().activeId;
    await deleteDoc(id);
    expect(Object.keys(useUnstored.getState().codes)).not.toContain(id);
  });
});

describe("diagrams that had dropped out of the list", () => {
  it("are back at the next start, by their titles", async () => {
    await boot();
    await apply(ONE);
    const id = ws().activeId;
    localStorage.setItem(`${DOC_PREFIX}dlost1`, `---\ntitle: Payments\n---\n${TWO}`);
    localStorage.setItem(`${DOC_PREFIX}dlost2`, THREE);
    localStorage.setItem(`${DOC_PREFIX}dlost3`, SAMPLE);
    localStorage.setItem(`${DOC_PREFIX}dlost4`, "  \n");
    await boot();
    expect(names()).toEqual(["Untitled", "Payments", "Recovered diagram"]);
    expect(ws().activeId).toBe(id);
    expect(takeFound()).toBe(2);
    await boot();
    expect(names()).toHaveLength(3);
    expect(takeFound()).toBe(0);
  });

  it("are found when the list itself is unreadable", async () => {
    await boot();
    await apply(ONE);
    localStorage.setItem(INDEX_KEY, "{not json");
    await boot();
    expect(code()).toBe(ONE);
  });

  it("are not made out of a diagram deleted while it was being read", async () => {
    await boot();
    await createDoc();
    const id = ws().activeId;
    const reading = apply(TWO);
    await deleteDoc(id);
    await reading;
    useGraphStore.getState().setCodeFromEditor(ONE);
    expect(stored(id)).toBeNull();
  });
});
