/**
 * Every document's earlier versions, kept in the browser.
 *
 * Undo is a stack in memory, capped and gone on reload; this is the record
 * that survives — restore points taken on their own (when a file is opened,
 * saved, rewritten on disk by an agent, before Generate replaces the drawing,
 * every few minutes while you work) and versions you name yourself.
 *
 * IndexedDB, not localStorage: the documents already live in localStorage,
 * whose few megabytes are shared by the whole origin, and a history of a
 * diagram that carries its own icons would crowd them out. Where IndexedDB is
 * missing (some private windows, the test environment) the same API keeps the
 * versions in memory for the session.
 *
 * Nothing here runs when Archyne is embedded: the host owns the document and
 * its history.
 */
import { create } from "zustand";
import { isEmbedded } from "../host";

export type Reason =
  | "opened"
  | "auto"
  | "saved"
  | "beforeExternal"
  | "external"
  | "beforeReload"
  | "beforeGenerate"
  | "beforeRestore"
  | "manual"
  | "named";

export interface Version {
  id: number;
  docId: string;
  /** When it was taken, ms since the epoch. */
  at: number;
  code: string;
  reason: Reason;
  /** Set for a version named by the user. Never pruned. */
  name: string | null;
}

/** Unnamed restore points kept per document; the oldest go first. */
export const KEEP_UNNAMED = 60;

interface Backend {
  add(version: Omit<Version, "id">): Promise<number>;
  list(docId: string): Promise<Version[]>;
  put(version: Version): Promise<void>;
  remove(ids: number[]): Promise<void>;
}

export function memoryBackend(): Backend {
  const rows = new Map<number, Version>();
  let next = 1;
  return {
    add: async (version) => {
      const id = next++;
      rows.set(id, { ...version, id });
      return id;
    },
    list: async (docId) => [...rows.values()].filter((v) => v.docId === docId),
    put: async (version) => void rows.set(version.id, version),
    remove: async (ids) => ids.forEach((id) => rows.delete(id)),
  };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function indexedDbBackend(): Backend {
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("archyne-history", 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore("versions", {
        keyPath: "id",
        autoIncrement: true,
      });
      store.createIndex("docId", "docId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const store = async (mode: IDBTransactionMode) =>
    (await opening).transaction("versions", mode).objectStore("versions");
  return {
    add: async (version) => Number(await request((await store("readwrite")).add(version))),
    list: async (docId) =>
      (await request((await store("readonly")).index("docId").getAll(docId))) as Version[],
    put: async (version) => void (await request((await store("readwrite")).put(version))),
    remove: async (ids) => {
      const s = await store("readwrite");
      await Promise.all(ids.map((id) => request(s.delete(id))));
    },
  };
}

let backend: Backend = typeof indexedDB !== "undefined" ? indexedDbBackend() : memoryBackend();

/** For tests: start from an empty store. */
export function setBackend(next: Backend): void {
  backend = next;
}

/**
 * Bumped on every change, so a list on screen knows to read again. The
 * versions themselves stay in the database rather than in memory: a long
 * history of a large diagram is megabytes nobody is looking at.
 */
export const useHistoryRevision = create<{ revision: number }>(() => ({ revision: 0 }));
const changed = () => useHistoryRevision.setState((s) => ({ revision: s.revision + 1 }));

/** A document's versions, newest first. */
export async function listVersions(docId: string): Promise<Version[]> {
  const all = await backend.list(docId);
  return all.sort((a, b) => b.at - a.at || b.id - a.id);
}

/**
 * Keep `code` as a version of `docId`.
 *
 * Nothing is added when the newest version already holds exactly this text —
 * a save right after an autosave point is the same moment twice. Naming such a
 * duplicate names the existing version instead. Returns the version that now
 * holds the text, or null when there was nothing to keep.
 */
export async function checkpoint(
  docId: string,
  code: string,
  reason: Reason,
  name: string | null = null,
): Promise<Version | null> {
  if (!docId || !code.trim() || isEmbedded()) return null;
  const versions = await listVersions(docId);
  const latest = versions[0];
  if (latest && latest.code === code) {
    if (name && !latest.name) {
      const named = { ...latest, name, reason: "named" as const };
      await backend.put(named);
      changed();
      return named;
    }
    return latest;
  }
  const version: Omit<Version, "id"> = { docId, at: Date.now(), code, reason, name };
  const id = await backend.add(version);

  const unnamed = [version, ...versions].filter((v) => !v.name);
  const surplus = unnamed.slice(KEEP_UNNAMED).map((v) => (v as Version).id);
  if (surplus.length) await backend.remove(surplus);
  changed();
  return { ...version, id };
}

export async function renameVersion(version: Version, name: string): Promise<void> {
  const trimmed = name.trim();
  await backend.put({
    ...version,
    name: trimmed || null,
    reason: trimmed ? "named" : version.reason,
  });
  changed();
}

export async function deleteVersion(id: number): Promise<void> {
  await backend.remove([id]);
  changed();
}

/** Drop a document's whole history, when the document itself is deleted. */
export async function forgetDocument(docId: string): Promise<void> {
  const ids = (await backend.list(docId)).map((v) => v.id);
  if (ids.length) await backend.remove(ids);
  changed();
}
