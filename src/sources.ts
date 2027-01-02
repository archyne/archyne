/**
 * Where the documents' sources are kept: IndexedDB, which has room for diagrams
 * with pictures in them. `localStorage`, where they were until 2.8.0, has a few
 * megabytes for everything.
 *
 * Three things `localStorage` did by itself are done here:
 *
 *   - **It was read at once.** Every source is read when the app starts, and
 *     `now` has what is stored, kept up to date by what this tab writes and by
 *     what the others say they wrote (`channel`).
 *   - **It was written at once.** A database write takes a moment, and a page
 *     may be closed in it. So a source is noted in `localStorage` until the
 *     database has it, and a note found at the start is put in (`takeIn`).
 *   - **Nothing came between reading and writing.** `put` looks at what is there
 *     in the same transaction that writes, and does not write over what this tab
 *     had not seen: `clash` is told, and keeps both.
 *
 * Where there is no database — a browser that refuses it, the unit tests — the
 * sources are in `localStorage` as they were.
 */
import { create } from "zustand";
import { isEmbedded } from "./host";

export interface Source {
  id: string;
  code: string;
  /** Which write this is. What a tab writes next says which one it follows. */
  rev: string;
  /** How many writes there have been, given by the database: which of two is later. */
  n?: number;
  /** A mark of the share link it began as: another one is another diagram, not an edit. */
  link?: string;
}

export interface Backend {
  all(): Promise<Source[]>;
  get(id: string): Promise<Source | undefined>;
  /**
   * Write `next` if nothing is there, or one of `after` is, and return what is
   * stored then: `next`, or the other one that is in its place.
   */
  put(next: Source, after: string[]): Promise<Source>;
  remove(id: string): Promise<void>;
}

export const DOC_PREFIX = "graph:doc:";
const NOTE_PREFIX = "graph:wait:";
/** Set once sources are in the database, to know that some are when it does not open. */
const USED_KEY = "graph:database";
/** What came from `localStorage`, which an older Archyne in another tab may write again. */
const OLD = "old-";
/** More than this is not noted: it would not fit, or hold up every key pressed. */
const NOTE_MAX = 1_000_000;
/** A database that has not opened by now is not going to. */
const OPEN_MS = 4000;

export const randomId = () =>
  // Enough to not collide within one browser profile; this is not a secret.
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const newId = () => `d${randomId()}`;

/**
 * Sources the browser would not store — full, or storage is blocked — by
 * document. Tried again until they are in. The page says so for as long as
 * there are any: closing it is what loses them.
 */
export const useUnstored = create<{ codes: Record<string, string> }>(() => ({ codes: {} }));

export function setUnstored(id: string, code: string | null): void {
  const { codes } = useUnstored.getState();
  if (code === null ? !Object.hasOwn(codes, id) : codes[id] === code) return;
  const { [id]: _was, ...rest } = codes;
  useUnstored.setState({ codes: code === null ? rest : { ...rest, [id]: code } });
}

/** `localStorage`, whose every method may throw. */
const local = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // nothing to do
    }
  },
  keys(prefix: string): string[] {
    try {
      return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "")
        .filter((key) => key.startsWith(prefix))
        .sort();
    } catch {
      return [];
    }
  },
};

let backend: Backend | null = null;
let channel: BroadcastChannel | null = null;
/** What is stored, or about to be if this tab is writing it. */
const now = new Map<string, Source>();
/** The write the database has, as far as this tab knows. Differs from `now` while writing. */
const base = new Map<string, string>();
/** The write under way. One at a time for each document: the next has the latest text. */
const running = new Map<string, string>();
/** What is noted in `localStorage`, as it is there. */
const notes = new Map<string, string>();

type Clash = (id: string, ours: string, theirs: string) => void;
let clash: Clash = () => undefined;
/** Told when another tab had written first. What is stored is theirs; `ours` is not. */
export function onClash(fn: Clash): void {
  clash = fn;
}

let heard: () => void = () => undefined;
/** Told when another tab has stored or deleted something. */
export function onHeard(fn: () => void): void {
  heard = fn;
}

/** Whether the sources are in the database, and may be newer there than here. */
export const inDatabase = () => backend !== null;
/** Whether there are sources in a database that did not open. */
export const isShut = () => !backend && local.get(USED_KEY) !== null;

const isWritten = (id: string) => now.get(id)?.rev === base.get(id);

function take(source: Source): void {
  now.set(source.id, source);
  base.set(source.id, source.rev);
}

function forget(id: string): void {
  now.delete(id);
  base.delete(id);
}

/** What is stored for a document, by this tab or another. */
export function storedCode(id: string): string | null {
  return backend ? (now.get(id)?.code ?? null) : local.get(DOC_PREFIX + id);
}

/** The link a document's source began as, or none. */
export const storedLink = (id: string): string | undefined => now.get(id)?.link;

/** Everything stored, in the order it was made: an id starts with when that was. */
export function storedIds(): string[] {
  if (backend) return [...now.keys()].sort();
  return local.keys(DOC_PREFIX).map((key) => key.slice(DOC_PREFIX.length));
}

/** Store a document's source. What does not get stored is in `useUnstored`. */
export function storeCode(id: string, code: string, link?: string): void {
  if (!backend) {
    setUnstored(id, local.set(DOC_PREFIX + id, code) ? null : code);
    return;
  }
  now.set(id, { id, code, rev: randomId(), ...(link ? { link } : {}) });
  note(id);
  void flush(id);
}

export function removeCode(id: string): void {
  forget(id);
  unnote(id);
  setUnstored(id, null);
  local.remove(DOC_PREFIX + id);
  if (!backend) return;
  channel?.postMessage({ id });
  // Not removed, it is found at the next start and is back in the list.
  void backend.remove(id).catch(() => undefined);
}

/** Try again with what was not stored: room may have been made since. */
export function retryCodes(): void {
  for (const [id, code] of Object.entries(useUnstored.getState().codes)) {
    if (backend) void flush(id);
    else storeCode(id, code);
  }
}

/** Whether something is being stored that closing the page now would lose. */
export const isStoring = () => [...running.keys()].some((id) => !notes.has(id));

/** Look at what the database has, which a tab that was asleep was not told. */
export async function refreshCode(id: string): Promise<void> {
  if (!backend || !isWritten(id)) return;
  try {
    const source = await backend.get(id);
    if (!isWritten(id)) return; // written here in the meantime
    if (source) take(source);
    else forget(id);
  } catch {
    // What is known is what there is.
  }
}

function note(id: string): void {
  const { code, rev, link } = now.get(id)!;
  // It follows what the database has, or will have in a moment.
  const after = [base.get(id), running.get(id)].filter(Boolean);
  const raw = code.length > NOTE_MAX ? null : JSON.stringify({ code, rev, after, link });
  // The one of a text before this must not be found in its place.
  if (raw === null || !local.set(NOTE_PREFIX + id, raw)) unnote(id);
  else notes.set(id, raw);
}

function unnote(id: string): void {
  // Only its own: another tab may have noted something of the same document.
  const key = NOTE_PREFIX + id;
  if (notes.has(id) && local.get(key) === notes.get(id)) local.remove(key);
  notes.delete(id);
}

async function flush(id: string): Promise<void> {
  const next = now.get(id);
  if (!backend || !next || running.has(id) || isWritten(id)) return;
  running.set(id, next.rev);
  const follows = base.get(id);
  let there: Source | null = null;
  try {
    there = await backend.put(next, follows ? [follows] : []);
  } catch {
    // Full, or the database has gone.
  }
  running.delete(id);
  const latest = now.get(id);
  if (!latest) return; // deleted in the meantime
  if (!there) {
    if (latest !== next) return flush(id);
    // A note is as good: it is put in at the next start.
    setUnstored(id, notes.has(id) ? null : latest.code);
    return;
  }
  const first = there.code !== next.code;
  if (!first) channel?.postMessage(there);
  if (!first && latest !== next) {
    base.set(id, there.rev);
    return flush(id);
  }
  take(there);
  unnote(id);
  setUnstored(id, null);
  local.remove(DOC_PREFIX + id); // left there if it did not fit when it was taken in
  if (latest.code !== there.code) clash(id, latest.code, there.code);
}

function hear({ data }: MessageEvent<{ id: string } | Source>): void {
  // While this tab is writing, the database says who was first.
  if (!isWritten(data.id)) return;
  if (!("code" in data)) forget(data.id);
  else if ((data.n ?? 0) > (now.get(data.id)?.n ?? 0)) take(data);
  else return;
  heard();
}

/**
 * Put in the database what is in `localStorage`: the sources of an Archyne
 * before this one, and the notes of a page closed before its last write was done.
 *
 * Each is taken out of there only once it has been read back. What does not
 * follow what the database has becomes a document of its own.
 */
async function takeIn(db: Backend): Promise<void> {
  for (const key of [...local.keys(DOC_PREFIX), ...local.keys(NOTE_PREFIX)]) {
    const raw = local.get(key);
    if (raw === null) continue;
    const old = key.startsWith(DOC_PREFIX);
    const id = key.slice((old ? DOC_PREFIX : NOTE_PREFIX).length);
    const there = now.get(id)?.rev;
    let code = raw;
    let rev = OLD + randomId();
    let after = there?.startsWith(OLD) ? [there] : [];
    let link: string | undefined;
    if (!old) {
      try {
        ({ code, rev, after, link } = JSON.parse(raw) as Source & { after: string[] });
      } catch {
        continue;
      }
    }
    const next = { id, code, rev, ...(link ? { link } : {}) };
    try {
      let stored = await db.put(next, after);
      if (stored.code !== code) {
        // The tab it is from may still be open, and have gone on since.
        if (local.get(key) !== raw) continue;
        stored = await db.put({ ...next, id: newId() }, []);
      }
      take(stored);
      if ((await db.get(stored.id))?.code === code && local.get(key) === raw) local.remove(key);
    } catch {
      // No room: it stays where it is, and is read from there.
      if (!there || after.includes(there)) now.set(id, next);
    }
  }
}

/**
 * Open the database and read what is in it. To be waited for before anything
 * else here is asked; never fails, since without one there is `localStorage`.
 */
export async function openSources(make: () => Promise<Backend> = openDatabase): Promise<void> {
  if (isEmbedded()) return;
  try {
    const late = new Promise<never>((_, no) =>
      setTimeout(() => no(new Error("late")), OPEN_MS),
    );
    const db = await Promise.race([make(), late]);
    channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("archyne");
    if (channel) channel.onmessage = hear;
    for (const source of await Promise.race([db.all(), late])) {
      if (!now.has(source.id)) take(source);
    }
    await takeIn(db);
    backend = db;
    local.set(USED_KEY, "1");
  } catch {
    channel?.close();
    channel = null;
    now.clear();
    base.clear();
  }
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error as Error);
  });

async function openDatabase(): Promise<Backend> {
  const opening = indexedDB.open("archyne-documents", 1);
  opening.onupgradeneeded = () =>
    opening.result.createObjectStore("sources", { keyPath: "id" });
  const db = await done(opening);
  // A later Archyne in another tab may need to change it.
  db.onversionchange = () => db.close();

  const write = <T>(work: (store: IDBObjectStore, result: (value: T) => void) => void) =>
    new Promise<T>((resolve, reject) => {
      const tx = db.transaction("sources", "readwrite");
      let value: T;
      // Stored when the transaction is, not when the request is: a full disk is
      // found out in between.
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error as Error);
      work(tx.objectStore("sources"), (v) => (value = v));
    });
  const read = () => db.transaction("sources").objectStore("sources");

  return {
    all: async () => (await done(read().getAll())) as Source[],
    get: async (id) => (await done(read().get(id))) as Source | undefined,
    put: (next, after) =>
      write<Source>((store, result) => {
        const asking = store.get(next.id) as IDBRequest<Source | undefined>;
        asking.onsuccess = () => {
          const there = asking.result;
          const stored = putOver(there, next, after);
          if (stored !== there) store.put(stored);
          result(stored);
        };
      }),
    remove: (id) => write<void>((store) => void store.delete(id)),
  };
}

/** What is to be stored where `there` is, and `next` comes after `after`. */
export function putOver(there: Source | undefined, next: Source, after: string[]): Source {
  if (there && (there.code === next.code || !after.includes(there.rev))) return there;
  return { ...next, n: (there?.n ?? 0) + 1 };
}
