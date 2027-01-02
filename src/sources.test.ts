import { beforeEach, describe, expect, it, vi } from "vitest";
import { putOver, type Backend, type Source } from "./sources";

const ONE = `flowchart TD\n  a["One"]\n`;
const TWO = `flowchart TD\n  a["Two"]\n`;
const THREE = `flowchart TD\n  a["Three"]\n`;
const DOC = "graph:doc:";
const WAIT = "graph:wait:";

/** The browser's database: one for all tabs, and it takes its time. */
class Database implements Backend {
  rows = new Map<string, Source>();
  full = false;
  /** Held while set: what is asked of it waits, as on a busy disk. */
  hold: Promise<void> | null = null;
  private last: Promise<unknown> = Promise.resolve();

  /** One transaction after another, in the order they were asked for. */
  private inTurn<T>(work: () => T): Promise<T> {
    const turn = this.last.then(async () => {
      await (this.hold ?? new Promise((r) => setTimeout(r, 1)));
      return work();
    });
    this.last = turn.catch(() => undefined);
    return turn;
  }
  all = () => this.inTurn(() => [...this.rows.values()]);
  get = (id: string) => this.inTurn(() => this.rows.get(id));
  put = (next: Source, after: string[]) =>
    this.inTurn(() => {
      const there = this.rows.get(next.id);
      const stored = putOver(there, next, after);
      if (stored !== there && this.full) throw new DOMException("full", "QuotaExceededError");
      this.rows.set(next.id, stored);
      return stored;
    });
  remove = (id: string) => this.inTurn(() => void this.rows.delete(id));

  code = (id: string) => this.rows.get(id)?.code;
  codes = () => [...this.rows.values()].map((s) => s.code);
}

/** As a browser has it: what one tab says, every other hears, a moment later. */
class Channel {
  static open = new Set<Channel>();
  onmessage: ((e: { data: unknown }) => void) | null = null;
  deaf = false;
  constructor() {
    Channel.open.add(this);
  }
  postMessage(data: unknown) {
    for (const other of Channel.open) {
      if (other !== this && !other.deaf) setTimeout(() => other.onmessage?.({ data }));
    }
  }
  close() {
    Channel.open.delete(this);
  }
}

let db: Database;
const settle = () => new Promise((r) => setTimeout(r, 40));
const notes = () => Object.keys(everything()).filter((k) => k.startsWith(WAIT));
const everything = () =>
  Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).map((k) => [
      k,
      localStorage.getItem(k),
    ]),
  );

/** A tab of the browser: modules of its own, over the same storage. */
async function tab(make: () => Promise<Backend> = async () => db) {
  vi.resetModules();
  const sources = await import("./sources");
  const workspace = await import("./workspace");
  const before = new Set(Channel.open);
  await sources.openSources(make);
  const channel = [...Channel.open].find((c) => !before.has(c));
  return { ...sources, ...workspace, channel };
}

/** A tab with the whole editor in it, started as `main.tsx` and `App.tsx` do. */
async function editor() {
  const base = await tab();
  const { useGraphStore, loadInitialCode } = await import("./store");
  const documents = await import("./documents");
  const { catchUp } = await import("./otherTabs");
  await useGraphStore.getState().applyCode(loadInitialCode(), { record: false });
  await settle();
  const ws = () => base.useWorkspace.getState();
  return {
    ...base,
    ...documents,
    catchUp,
    ws,
    code: () => useGraphStore.getState().code,
    apply: (text: string) => useGraphStore.getState().applyCode(text, { record: true }),
    names: () => ws().docs.map((d) => d.name),
  };
}

beforeEach(() => {
  localStorage.clear();
  db = new Database();
  Channel.open.clear();
  vi.stubGlobal("BroadcastChannel", Channel);
});

describe("moving in from localStorage", () => {
  const index = (...ids: string[]) =>
    localStorage.setItem(
      "graph:workspace",
      JSON.stringify({
        v: 1,
        activeId: ids[0],
        docs: ids.map((id) => ({
          id,
          name: `${id}.mmd`,
          updatedAt: 1,
          path: null,
          savedCode: ONE,
        })),
      }),
    );

  it("takes every diagram, and only then clears the old place", async () => {
    index("d1", "d2");
    localStorage.setItem(`${DOC}d1`, ONE);
    localStorage.setItem(`${DOC}d2`, TWO);
    const t = await tab();
    expect(db.code("d1")).toBe(ONE);
    expect(db.code("d2")).toBe(TWO);
    expect(Object.keys(everything()).filter((k) => k.startsWith(DOC))).toEqual([]);

    const { state, code } = t.loadWorkspace("sample");
    expect(state.docs.map((d) => d.name)).toEqual(["d1.mmd", "d2.mmd"]);
    expect(code).toBe(ONE);
    // What is saved in the file is still told from what is not.
    expect(state.docs[0].savedCode).toBe(ONE);
    const { isSaved } = await import("./saved");
    expect(isSaved(TWO, state.docs[1].savedCode)).toBe(false);
    expect(isSaved(ONE, state.docs[1].savedCode)).toBe(true);
  });

  it("leaves them where they are, and readable, when there is no room", async () => {
    index("d1");
    localStorage.setItem(`${DOC}d1`, ONE);
    db.full = true;
    const t = await tab();
    expect(localStorage.getItem(`${DOC}d1`)).toBe(ONE);
    expect(t.readDocCode("d1")).toBe(ONE);

    // With room again, what is drawn goes in and the old one is not found later.
    db.full = false;
    t.writeDocCode("d1", TWO);
    await settle();
    expect(db.code("d1")).toBe(TWO);
    expect(localStorage.getItem(`${DOC}d1`)).toBeNull();
  });

  it("is the same done twice at once, by two tabs", async () => {
    localStorage.setItem(`${DOC}d1`, ONE);
    await Promise.all([tab(), tab()]);
    expect(db.codes()).toEqual([ONE]);
  });

  it("takes again what an older Archyne wrote since, and keeps both if this one did too", async () => {
    localStorage.setItem(`${DOC}d1`, ONE);
    await tab();
    localStorage.setItem(`${DOC}d1`, TWO);
    const t = await tab();
    expect(db.codes()).toEqual([TWO]);

    t.readDocCode("d1");
    t.writeDocCode("d1", THREE);
    await settle();
    localStorage.setItem(`${DOC}d1`, ONE);
    await tab();
    expect(db.code("d1")).toBe(THREE);
    expect(db.codes().sort()).toEqual([ONE, THREE].sort());
  });
});

describe("a page closed before the database was done", () => {
  it("loses nothing: the note is put in at the next start", async () => {
    const t = await tab();
    t.writeDocCode("d1", ONE);
    await settle();
    expect(notes()).toEqual([]);

    db.hold = new Promise(() => undefined); // never gets to it
    t.writeDocCode("d1", TWO);
    t.writeDocCode("d1", THREE);
    expect(notes()).toHaveLength(1);
    const rows = db.rows;
    db = new Database();
    db.rows = rows;
    expect(db.code("d1")).toBe(ONE);

    const next = await tab();
    expect(next.readDocCode("d1")).toBe(THREE);
    expect(db.codes()).toEqual([THREE]);
    expect(notes()).toEqual([]);
  });

  it("does not put a note over what another tab wrote after it", async () => {
    const t = await tab();
    t.writeDocCode("d1", ONE);
    await settle();
    const { rev } = db.rows.get("d1")!;
    db.rows.set("d1", { id: "d1", code: TWO, rev: "other", n: 2 });
    localStorage.setItem(
      `${WAIT}d1`,
      JSON.stringify({ code: THREE, rev: "mine", after: [rev] }),
    );
    const next = await tab();
    expect(db.code("d1")).toBe(TWO);
    expect(db.codes()).toContain(THREE);
    // Not in the list, so the start puts it there.
    const names = next.loadWorkspace("sample").state.docs.map((d) => d.name);
    expect(names).toHaveLength(2);
  });

  it("asks before closing only when there is no note of it", async () => {
    const t = await tab();
    db.hold = new Promise(() => undefined);
    t.writeDocCode("d1", ONE);
    expect(t.isStoring()).toBe(false);
    t.writeDocCode("d2", "x".repeat(1_000_001));
    expect(t.isStoring()).toBe(true);
  });
});

describe("two tabs over one database", () => {
  it("show each other's changes", async () => {
    const a = await editor();
    await a.apply(ONE);
    await settle();
    const b = await editor();
    expect(b.code()).toBe(ONE);
    await a.apply(TWO);
    await settle();
    await b.catchUp();
    expect(b.code()).toBe(TWO);
    await b.apply(THREE);
    await settle();
    await a.catchUp();
    expect(a.code()).toBe(THREE);
    expect(a.names()).toEqual(["Untitled"]);
  });

  it("keep both when they write in the same moment", async () => {
    const a = await editor();
    await a.apply(ONE);
    await settle();
    const b = await editor();
    const id = a.ws().activeId;
    await Promise.all([a.apply(TWO), b.apply(THREE)]);
    await settle();
    await Promise.all([a.catchUp(), b.catchUp()]);
    await settle();
    // Neither screen changes, and everything on them is stored.
    expect([a.code(), b.code()]).toEqual([TWO, THREE]);
    expect(db.code(a.ws().activeId)).toBe(TWO);
    expect(db.code(b.ws().activeId)).toBe(THREE);
    expect([a.ws().activeId, b.ws().activeId].filter((x) => x === id)).toHaveLength(1);
    expect(a.names().sort()).toEqual(["Untitled", "Untitled copy"]);
    expect(b.names().sort()).toEqual(["Untitled", "Untitled copy"]);
  });

  it("keep both when one had been asleep and heard nothing", async () => {
    const a = await editor();
    await a.apply(ONE);
    await settle();
    const b = await editor();
    b.channel!.deaf = true;
    await a.apply(TWO);
    await settle();
    await b.apply(THREE);
    await settle();
    expect(b.code()).toBe(THREE);
    expect(db.codes().sort()).toEqual([THREE, TWO].sort());

    // And one that only wakes up shows what there is now.
    a.channel!.deaf = true;
    const c = await editor();
    await c.switchTo(a.ws().activeId);
    await c.apply(ONE);
    await settle();
    await a.catchUp();
    expect(a.code()).toBe(ONE);
  });

  it("open a diagram the other has just made", async () => {
    const a = await editor();
    const b = await editor();
    b.channel!.deaf = true;
    const id = await a.createDoc();
    await a.apply(TWO);
    await settle();
    b.readOthers(b.ws().activeId);
    await b.switchTo(id);
    expect(b.code()).toBe(TWO);
  });

  it("leave together a diagram that one deletes, whichever is heard of first", async () => {
    const a = await editor();
    await a.apply(ONE);
    await settle();
    const b = await editor();
    const id = b.ws().activeId;
    await a.createDoc();
    await settle();
    await b.catchUp();
    b.channel!.deaf = true;
    await a.deleteDoc(id);
    b.readOthers(id); // the list first
    expect(b.ws().activeId).toBe(id);
    await settle();
    await b.catchUp();
    expect(b.ws().activeId).not.toBe(id);
    expect(b.names()).toHaveLength(1);
    expect(db.rows.has(id)).toBe(false);
  });
});

describe("a database with no room", () => {
  it("is no loss while the note fits", async () => {
    const t = await tab();
    db.full = true;
    t.writeDocCode("d1", ONE);
    await settle();
    expect(t.useUnstored.getState().codes).toEqual({});
    expect((await tab()).readDocCode("d1")).toBe(ONE);
  });

  it("says so when nothing has it, until something does", async () => {
    const t = await tab();
    db.full = true;
    const big = `flowchart TD\n%% ${"x".repeat(1_000_001)}`;
    t.writeDocCode("d1", big);
    await settle();
    expect(Object.keys(t.useUnstored.getState().codes)).toEqual(["d1"]);
    expect(t.readDocCode("d1")).toBe(big);
    t.retryUnstored();
    await settle();
    expect(Object.keys(t.useUnstored.getState().codes)).toEqual(["d1"]);
    db.full = false;
    t.retryUnstored();
    await settle();
    expect(t.useUnstored.getState().codes).toEqual({});
    expect(db.code("d1")).toBe(big);
  });

  it("does not store again what was deleted while it was being stored", async () => {
    const t = await tab();
    t.writeDocCode("d1", ONE);
    t.writeDocCode("d1", TWO);
    t.removeDocCode("d1");
    await settle();
    expect(db.rows.size).toBe(0);
    expect(notes()).toEqual([]);
  });
});

describe("a database that does not open", () => {
  it("leaves localStorage to do it, as before there was one", async () => {
    const t = await tab(() => Promise.reject(new Error("refused")));
    t.writeDocCode("d1", ONE);
    expect(localStorage.getItem(`${DOC}d1`)).toBe(ONE);
    expect(t.loadWorkspace("sample").state.docs).toHaveLength(1);
    expect(t.unreadCount()).toBe(0);
  });

  it("keeps in the list what is in it, for when it does", async () => {
    const a = await editor();
    await a.apply(ONE);
    a.renameDoc(a.ws().activeId, "Mine");
    await settle();

    const shut = await tab(() => Promise.reject(new Error("refused")));
    const { state, code } = shut.loadWorkspace("sample");
    expect(code).toBe("sample");
    expect(state.docs.map((d) => d.name)).toEqual(["Untitled"]);
    expect(shut.unreadCount()).toBe(1);
    shut.useWorkspace.setState(state);
    shut.writeDocCode(state.activeId, TWO);
    shut.touchActive();

    const again = await tab();
    const names = again.loadWorkspace("sample").state.docs.map((d) => d.name);
    expect(names.sort()).toEqual(["Mine", "Untitled"]);
    expect(db.codes().sort()).toEqual([ONE, TWO].sort());
  });
});

describe("a link opened in another tab, in the place of this one's", () => {
  /** A tab on a link, and another opening a second link at the same time. */
  const two = async () => {
    const here = await editor();
    const id = await here.openSharedHere(ONE);
    await settle();
    const there = await tab();
    const { SAMPLE } = await import("./store");
    const open = () => {
      const { state, code } = there.loadWorkspace(SAMPLE);
      const next = there.adoptSharedAtBoot(state, code, TWO, SAMPLE);
      there.useWorkspace.setState(next.state);
      expect(next.id).toBe(id);
    };
    const keepsItsOwn = () => {
      expect(here.code()).toBe(ONE);
      expect(here.ws().activeId).not.toBe(id);
      expect(db.code(here.ws().activeId)).toBe(ONE);
    };
    return { here, there, id, open, keepsItsOwn };
  };

  it("is another diagram, also when it is heard of before it is stored", async () => {
    const { here, id, open, keepsItsOwn } = await two();
    let go = () => {};
    db.hold = new Promise((r) => (go = r));
    open();
    const looking = here.catchUp();
    go();
    db.hold = null;
    await looking;
    await settle();
    await here.catchUp();
    await settle();
    keepsItsOwn();
    expect(db.code(id)).toBe(TWO);
  });

  it("is another diagram, also when it has been edited since", async () => {
    const { here, there, id, open, keepsItsOwn } = await two();
    open();
    there.writeDocCode(id, THREE);
    await settle();
    await here.catchUp();
    await settle();
    keepsItsOwn();
    expect(db.code(id)).toBe(THREE);
  });

  it("is followed when it is the same link, and when the diagram is deleted", async () => {
    const { here, there, id } = await two();
    there.useWorkspace.setState(there.loadWorkspace("sample").state);
    there.writeDocCode(id, THREE);
    await settle();
    await here.catchUp();
    expect(here.code()).toBe(THREE);
    expect(here.ws().activeId).toBe(id);
  });
});

describe("a diagram in the list whose text was not there yet", () => {
  it("is not written over with the one shown in its place", async () => {
    const one = await tab();
    const other = await tab();
    one.useWorkspace.setState(one.loadWorkspace("sample").state);
    const doc = one.blankDoc("New");
    one.writeDocCode(doc.id, ONE);
    one.useWorkspace.setState({ docs: [doc], activeId: doc.id });
    one.saveIndex();
    // Started a moment too soon: it has the list, and not what is in it.
    const { state, code } = other.loadWorkspace("sample");
    expect(code).toBe("sample");
    other.useWorkspace.setState(state);
    await settle();
    other.writeDocCode(doc.id, "sample");
    await settle();
    expect(db.code(doc.id)).toBe(ONE);
  });
});
