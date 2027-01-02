import { create } from "zustand";
import { isEmbedded } from "./host";
import { diagramTitle } from "./model/heading";
import { isSaved, savedMark } from "./saved";
import {
  inDatabase,
  isShut,
  newId,
  onClash,
  removeCode,
  retryCodes,
  setUnstored,
  storeCode,
  storedCode,
  storedIds,
  storedLink,
  useUnstored,
} from "./sources";
import { toast } from "./toast";

/**
 * The set of diagrams a user is working on, and which one is on screen.
 *
 * Before this there was one `graph:code` key in localStorage, so opening a
 * second diagram replaced the first and working on five meant five browser
 * tabs. That is the first thing anyone hits who uses Archyne for real work
 * rather than for one drawing.
 *
 * Two deliberate choices in how this is stored:
 *
 *   - **Each document's source is stored by itself**, in the database
 *     (`sources.ts`), with only metadata in the index. Every keystroke writes
 *     one source instead of rewriting the whole workspace, and a quota error
 *     while saving one diagram cannot take the others down with it.
 *   - **The file binding is per document.** A document opened from disk keeps
 *     its own path or handle, so switching away and back still saves in
 *     place. `useFileStore` holds the binding for whichever document is
 *     active; this store swaps it on the way in and out.
 *
 * Two tabs of the browser share all of it, and each holds its own copy in
 * memory. So nothing is written here without looking at what is there: the
 * index is merged with what another tab put in it (`mergeDocs`), and a text
 * another tab changed is kept beside ours instead of being replaced
 * (`writeDocCode`). `otherTabs.ts` is the other half, which brings on screen
 * what another tab did.
 *
 * In embed mode none of this applies: the host owns the data, there is one
 * document, and nothing is stored.
 */

const INDEX_KEY = "graph:workspace";
/** The single-document key this replaces. Read once, to migrate, then removed. */
const LEGACY_KEY = "graph:code";
const INDEX_VERSION = 1;

/**
 * In embed mode the host owns the data — never touch localStorage.
 *
 * This used to read `?embed=1` itself, which was the whole of embedding until
 * a VS Code webview became the second kind: there is no query string to put
 * the flag in there, so the check silently answered no and Archyne wrote the
 * host's file into its own storage — the copy it would then show, briefly,
 * the next time it opened. One predicate now answers for both.
 */
export const EMBEDDED = isEmbedded();

/**
 * What is known about a document without loading its source.
 *
 * The file-binding fields mirror `useFileStore`: `handle` is deliberately not
 * persisted, because a `FileSystemFileHandle` does not survive a reload
 * through JSON. A reloaded document keeps its name and still opens; it simply
 * needs a Save-as the first time, which is what happened before this existed
 * too.
 */
export interface DocMeta {
  id: string;
  /** Display name. A file-backed document shows its basename. */
  name: string;
  /** Last edit, for ordering the list most-recent-first. */
  updatedAt: number;
  /** Desktop absolute path, when the desktop bridge opened this document. */
  path: string | null;
  /** Browser handle, when the File System Access API opened it. Not persisted. */
  handle: FileSystemFileHandle | null;
  /**
   * Source as last written to (or read from) disk; null for a scratch document.
   * Only its mark (`saved.ts`) is in the index, so compare with `isSaved`.
   */
  savedCode: string | null;
}

type StoredDoc = Omit<DocMeta, "handle">;

interface StoredIndex {
  v: number;
  activeId: string;
  docs: StoredDoc[];
}

export interface WorkspaceState {
  docs: DocMeta[];
  activeId: string;
}

/** Each document's source as this tab last read it from storage, or wrote it. */
const known = new Map<string, string>();

/** The link each of them began as, which is stored with it. */
const links = new Map<string, string | undefined>();

/** Whether `code` is what this tab last read or wrote: nothing of its own is in it. */
export function isKnownCode(id: string, code: string): boolean {
  return known.get(id) === code;
}

function readDocCode(id: string): string | null {
  const { codes } = useUnstored.getState();
  if (Object.hasOwn(codes, id)) return codes[id];
  const code = storedCode(id);
  if (code !== null) {
    known.set(id, code);
    links.set(id, storedLink(id));
  }
  return code;
}

const docName = (id: string) => useWorkspace.getState().docs.find((d) => d.id === id)?.name;

export function writeDocCode(id: string, code: string): void {
  if (EMBEDDED) return;
  const stored = storedCode(id);
  if (stored !== code) {
    if (stored !== null && stored !== known.get(id)) {
      // Another tab wrote since, or this one never knew there was a text. With nothing new of ours, theirs stays.
      if (isKnownCode(id, code)) return setUnstored(id, null);
      return keepBoth(id, code, stored);
    }
    storeCode(id, code, links.get(id));
    if (Object.hasOwn(useUnstored.getState().codes, id)) return;
  } else if (!inDatabase()) setUnstored(id, null);
  known.set(id, code);
}

function keepBoth(id: string, ours: string, theirs: string): void {
  // A link opened there is another diagram: this one keeps its name.
  moveApart(id, ours, replacedByLink(id, theirs) ? docName(id) : undefined);
}
onClash(keepBoth);

/** Try again with what could not be stored: room may have been made since. */
export function retryUnstored(): void {
  retryCodes();
  saveIndex();
}

type Moved = (from: string, to: string) => void;
const movers: Moved[] = [];

/** Told when what this tab has of a document becomes a document of its own. */
export function onMoved(fn: Moved): void {
  movers.push(fn);
}

/**
 * What this tab has of document `id` becomes another document, and `id` is left
 * as the other tab wrote it. Ours moves rather than theirs, so that neither tab
 * has the diagram on its screen changed for the other's.
 *
 * It has no file, like any copy: two documents would save over the same one.
 */
export function moveApart(id: string, code: string, name?: string): void {
  const { docs, activeId } = useWorkspace.getState();
  const was = docs.find((d) => d.id === id)?.name ?? "Untitled";
  const own = blankDoc(
    name ??
      freeName(
        `${was} copy`,
        docs.map((d) => d.name),
      ),
  );
  setUnstored(id, null);
  useWorkspace.setState({
    docs: [...docs, own],
    activeId: activeId === id ? own.id : activeId,
  });
  for (const fn of movers) fn(id, own.id);
  writeDocCode(own.id, code);
  saveIndex();
  if (!name) toast("tabs.kept", "note", { name: was, copy: own.name });
}

function removeDocCode(id: string): void {
  known.delete(id);
  links.delete(id);
  removeCode(id);
}

/** The index as this tab last read or wrote it: what tells its changes from another tab's. */
let seenIndex: string | null = null;

function rawIndex(): string | null {
  try {
    return localStorage.getItem(INDEX_KEY);
  } catch {
    return null;
  }
}

function parseIndex(raw: string | null): StoredIndex | null {
  if (!raw) return null;
  try {
    const index = JSON.parse(raw) as StoredIndex;
    if (index?.v !== INDEX_VERSION || !Array.isArray(index.docs)) return null;
    // Until 2.8.0 it had the whole text.
    const docs = index.docs.map((d) => ({ ...d, savedCode: savedMark(d.savedCode) }));
    return { ...index, docs };
  } catch {
    // Malformed: as if there were none, rather than failing to boot.
    return null;
  }
}

/** What is saved of a document, as text if it is what the document has. */
function savedText({ id, savedCode }: StoredDoc): string | null {
  const code = storedCode(id);
  return code !== null && isSaved(code, savedCode) ? code : savedCode;
}

const fromStored = (doc: StoredDoc): DocMeta => ({
  ...doc,
  savedCode: savedText(doc),
  handle: null,
});

/** Documents in the list whose source cannot be read now: the database did not open. */
let unread: StoredDoc[] = [];
/** How many diagrams there are that cannot be read until the database opens. */
export const unreadCount = () => unread.length;

/**
 * This tab's documents with what another tab did to the list since `base`, the
 * list both started from: what it added is added, what it removed is removed,
 * and of a document both have, each field is from whoever changed it.
 *
 * `keep` stays even if the other tab removed it — the document on screen.
 */
export function mergeDocs(
  base: StoredDoc[],
  mine: DocMeta[],
  theirs: StoredDoc[],
  keep: string,
): DocMeta[] {
  const was = new Map(base.map((d) => [d.id, d]));
  const now = new Map(theirs.map((d) => [d.id, d]));
  const here = new Map(mine.map((d) => [d.id, d]));

  const both = (doc: DocMeta): DocMeta => {
    const before = was.get(doc.id);
    const other = now.get(doc.id);
    if (!before || !other) return doc;
    const take = <K extends "name" | "path">(key: K): StoredDoc[K] =>
      doc[key] === before[key] ? other[key] : doc[key];
    const saved = savedMark(doc.savedCode);
    return {
      ...doc,
      name: take("name"),
      path: take("path"),
      savedCode:
        saved === savedMark(before.savedCode) && saved !== savedMark(other.savedCode)
          ? savedText(other)
          : doc.savedCode,
      updatedAt: Math.max(doc.updatedAt, other.updatedAt),
    };
  };

  const ours = mine.filter((d) => now.has(d.id) || !was.has(d.id) || d.id === keep).map(both);
  const added = theirs.filter((d) => !here.has(d.id) && !was.has(d.id)).map(fromStored);

  // The order is the other tab's, unless this one is what changed it.
  const order = (docs: StoredDoc[], within: Map<string, unknown>) =>
    docs.flatMap((d) => (within.has(d.id) ? [d.id] : [])).join();
  const all = [...ours, ...added];
  if (order(mine, was) !== order(base, here)) return all;
  const at = new Map(theirs.map((d, i) => [d.id, i]));
  const place = (d: DocMeta) => at.get(d.id) ?? theirs.length;
  return all.sort((a, b) => place(a) - place(b));
}

/** `state` with what another tab did to the list, if it did anything. */
function withOthers(state: WorkspaceState, keep: string): WorkspaceState {
  const raw = rawIndex();
  const theirs = raw === seenIndex ? null : parseIndex(raw);
  if (!theirs) return state;
  const base = parseIndex(seenIndex)?.docs ?? [];
  return { ...state, docs: mergeDocs(base, state.docs, theirs.docs, keep) };
}

/** Store the list, and return it as stored: with what another tab did to it. */
function writeIndex(state: WorkspaceState): WorkspaceState {
  if (EMBEDDED) return state;
  const next = withOthers(state, state.activeId);
  const stored: StoredIndex = {
    v: INDEX_VERSION,
    activeId: next.activeId,
    // `handle` is dropped: a FileSystemFileHandle does not survive JSON.
    docs: [
      ...next.docs.map(({ handle: _handle, ...rest }) => ({
        ...rest,
        savedCode: savedMark(rest.savedCode),
      })),
      ...unread, // theirs to find again, not ours to drop
    ],
  };
  const raw = JSON.stringify(stored);
  try {
    localStorage.setItem(INDEX_KEY, raw);
    seenIndex = raw;
  } catch {
    // The next write tries again, and a document whose source is stored is
    // found at the next start even if the list does not say it (`findLost`).
  }
  return next;
}

/** Store the list this tab holds. */
export function saveIndex(): void {
  const state = useWorkspace.getState();
  const next = writeIndex(state);
  if (next !== state) useWorkspace.setState({ docs: next.docs });
}

/**
 * Take in what another tab did to the list, writing nothing. `keep` is the
 * document that stays whatever the other tab did: the one on screen, unless it
 * was removed there and this tab has nothing of its own in it.
 */
export function readOthers(keep: string): void {
  const raw = rawIndex();
  const theirs = parseIndex(raw);
  if (!theirs || (raw === seenIndex && keep)) return;
  const state = useWorkspace.getState();
  // The list may have been seen before the deletion of the source was heard of.
  const here = (d: DocMeta) =>
    keep || d.id !== state.activeId || theirs.docs.some((t) => t.id === d.id);
  const docs = withOthers(state, keep).docs.filter(here);
  seenIndex = raw;
  if (docs.length !== state.docs.length || docs.some((d, i) => d !== state.docs[i])) {
    useWorkspace.setState({ docs });
  }
}

function blankDoc(name: string): DocMeta {
  return {
    id: newId(),
    name,
    updatedAt: Date.now(),
    path: null,
    handle: null,
    savedCode: null,
  };
}

/** `base`, or "`base` 2", "`base` 3" — whichever is free. */
function freeName(base: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`;
    if (!names.has(candidate)) return candidate;
  }
}

/**
 * Documents whose source is stored and which the list does not have.
 *
 * Until 2.8.0 a tab wrote the list it had in memory over whatever was there,
 * so a diagram made in another tab dropped out of it, its source left behind
 * under its key with no way to open it. Deleting a document removes its source,
 * so what is found here was never deleted. Blank ones and the sample are left.
 */
function findLost(docs: StoredDoc[], sample: string): DocMeta[] {
  const ids = new Set(docs.map((d) => d.id));
  const names = docs.map((d) => d.name);
  const lost: DocMeta[] = [];
  for (const id of storedIds()) {
    const code = ids.has(id) ? null : storedCode(id);
    if (!code?.trim() || code === sample) continue;
    const name = freeName(diagramTitle(code) ?? "Recovered diagram", names);
    names.push(name);
    lost.push({ ...blankDoc(name), id });
  }
  return lost;
}

let found = 0;

/** How many diagrams the start put back in the list. Says it once. */
export function takeFound(): number {
  const n = found;
  found = 0;
  return n;
}

/**
 * Build the initial workspace, migrating a pre-workspace diagram if one is
 * there. The migration is one-way and deliberate: the old key is removed
 * only after the document has been written under its new one, so an
 * interrupted migration leaves the diagram readable rather than lost.
 */
export function loadWorkspace(fallbackCode: string): { state: WorkspaceState; code: string } {
  if (EMBEDDED) {
    const doc = blankDoc("Untitled");
    return { state: { docs: [doc], activeId: doc.id }, code: fallbackCode };
  }

  seenLink = rawLinkMark();
  seenIndex = rawIndex();
  const stored = parseIndex(seenIndex);
  const readable = (d: StoredDoc) => !isShut() || storedCode(d.id) !== null;
  unread = (stored?.docs ?? []).filter((d) => !readable(d));
  const listed = (stored?.docs ?? []).filter(readable).map(fromStored);
  const lost = findLost(listed, fallbackCode);
  const docs = [...listed, ...lost];
  if (docs.length) {
    const active = docs.find((d) => d.id === stored?.activeId) ?? docs[0];
    const state = { docs, activeId: active.id };
    found += lost.length;
    if (lost.length) writeIndex(state);
    return { state, code: readDocCode(active.id) ?? fallbackCode };
  }

  // No workspace yet. Adopt a single-document diagram if one is there.
  let legacy: string | null = null;
  try {
    legacy = localStorage.getItem(LEGACY_KEY);
  } catch {
    // no storage
  }

  const doc = blankDoc("Untitled");
  const code = legacy ?? fallbackCode;
  const state: WorkspaceState = { docs: [doc], activeId: doc.id };
  writeDocCode(doc.id, code);
  writeIndex(state);
  if (legacy !== null) {
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      // The document is already saved under its new key; leaving the old one
      // behind is untidy, not harmful.
    }
  }
  return { state, code };
}

export const useWorkspace = create<WorkspaceState>(() => ({
  docs: [],
  activeId: "",
}));

/** The active document's metadata. Never null once the store is initialised. */
export function activeDoc(): DocMeta | undefined {
  const { docs, activeId } = useWorkspace.getState();
  return docs.find((d) => d.id === activeId);
}

/** Replace the metadata of one document, then persist the index. */
export function patchDoc(id: string, patch: Partial<Omit<DocMeta, "id">>): void {
  const next = useWorkspace.getState().docs.map((d) => (d.id === id ? { ...d, ...patch } : d));
  useWorkspace.setState({ docs: next });
  saveIndex();
}

/** Note that the active document changed, for the most-recent-first ordering. */
export function touchActive(): void {
  const { activeId } = useWorkspace.getState();
  if (activeId) patchDoc(activeId, { updatedAt: Date.now() });
}

/**
 * The document last filled from a share link, and what the link held.
 *
 * Kept so that a second link can tell an untouched one from one the user has
 * since worked on: clicking through three links in a row should not leave
 * three tabs behind, and a link must never land on top of real work.
 */
const LINK_KEY = "graph:linkDoc";

/** The mark as this tab last saw it, to know one another tab has made since. */
let seenLink: string | null = null;

function rawLinkMark(): string | null {
  try {
    return localStorage.getItem(LINK_KEY);
  } catch {
    return null;
  }
}

function readLinkMark(): { id: string; code: string } | null {
  try {
    const raw = rawLinkMark();
    if (!raw) return null;
    const mark = JSON.parse(raw) as { id?: unknown; code?: unknown };
    return typeof mark.id === "string" && typeof mark.code === "string"
      ? { id: mark.id, code: mark.code }
      : null;
  } catch {
    return null;
  }
}

/** Remember that `id` now holds `code`, straight from a link. Before it is stored. */
export function markLinkDoc(id: string, code: string): void {
  if (EMBEDDED) return;
  links.set(id, savedMark(code));
  try {
    localStorage.setItem(LINK_KEY, JSON.stringify({ id, code }));
  } catch {
    // best-effort: without the mark the next link opens beside, which is safe
  }
  seenLink = rawLinkMark();
}

/**
 * Whether another tab has, since this was last asked, opened a link into
 * document `id`, which now holds `code`. It may: nobody had worked on it. But
 * that is another diagram, not a change to the one this tab is showing.
 */
export function replacedByLink(id: string, code: string | null): boolean {
  // Stored with the text, so that neither is seen without the other, and it
  // still says so once the other tab has gone on to edit what it opened.
  if (inDatabase()) return code !== null && storedLink(id) !== links.get(id);
  const raw = rawLinkMark();
  if (raw === seenLink) return false;
  seenLink = raw;
  const mark = readLinkMark();
  return mark?.id === id && mark.code === code;
}

/**
 * Whether a shared diagram may take the place of document `doc`, whose source
 * is `code`, rather than open beside it.
 *
 * Only when nothing of the user's is in it: it is still the sample a first
 * visit starts with, or it is itself a link that has not been edited since it
 * was opened. A document bound to a file never qualifies — replacing it would
 * make its next Save write the link's diagram over that file.
 *
 * Before this, `?code=` wrote into whichever document was active, so opening
 * a link someone sent replaced the diagram you had been working on.
 */
export function mayReplaceWithLink(doc: DocMeta, code: string, sample: string): boolean {
  if (doc.path || doc.handle || doc.savedCode !== null) return false;
  if (code === sample) return true;
  const mark = readLinkMark();
  return mark !== null && mark.id === doc.id && mark.code === code;
}

/**
 * A tab name for a diagram that arrived by link: its `title:` when it has one,
 * otherwise "Shared diagram", numbered like "Untitled" when that is taken.
 */
export function linkDocName(code: string, taken: Iterable<string>): string {
  return freeName(diagramTitle(code) ?? "Shared diagram", taken);
}

/**
 * Put a shared diagram into the workspace at boot. Returns the new state and
 * the id that now holds `shared`; the caller installs the state.
 */
export function adoptSharedAtBoot(
  state: WorkspaceState,
  activeCode: string,
  shared: string,
  sample: string,
): { state: WorkspaceState; id: string } {
  const active = state.docs.find((d) => d.id === state.activeId);
  let next: WorkspaceState;
  let id: string;
  if (active && mayReplaceWithLink(active, activeCode, sample)) {
    // Renamed too: a tab still called "Untitled" over somebody's diagram
    // reads as though the link had not opened.
    id = active.id;
    const others = state.docs.filter((d) => d.id !== id).map((d) => d.name);
    const name = linkDocName(shared, others);
    next = { ...state, docs: state.docs.map((d) => (d.id === id ? { ...d, name } : d)) };
  } else {
    const doc = blankDoc(
      linkDocName(
        shared,
        state.docs.map((d) => d.name),
      ),
    );
    next = { docs: [...state.docs, doc], activeId: doc.id };
    id = doc.id;
  }
  markLinkDoc(id, shared);
  writeDocCode(id, shared);
  next = writeIndex(next);
  return { state: next, id };
}

export { readDocCode, removeDocCode, freeName, blankDoc, INDEX_KEY, LEGACY_KEY };
export { DOC_PREFIX, storedCode, useUnstored } from "./sources";
