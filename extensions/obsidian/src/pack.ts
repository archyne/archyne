/**
 * The editor, carried inside `main.js`.
 *
 * Obsidian's community list installs a plugin as three files — `main.js`,
 * `manifest.json`, `styles.css` — and nothing else, while the editor is a
 * whole app of a few hundred files. So, as the Excalidraw plugin does, the
 * plugin carries it: the build packs every file of the app into one archive,
 * gzips it and writes it into `main.js` as base64 (`scripts/build.mjs`); the
 * first time a canvas is opened the plugin unpacks it into its own folder,
 * from where Obsidian serves it.
 *
 * The archive is the simplest that holds files: `ARCHYNE1`, then for each
 * file its path's length, its path (UTF-8, `/`-separated), its length and
 * its bytes, the lengths 32-bit little-endian. Pure, so the repository's
 * test runner holds both halves.
 */

export interface PackedFile {
  path: string;
  data: Uint8Array;
}

const MAGIC = "ARCHYNE1";

/** Files into the archive's bytes, before compression. Used by the build. */
export function pack(files: PackedFile[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [enc.encode(MAGIC)];
  for (const f of files) {
    const path = enc.encode(f.path);
    const head = new Uint8Array(8 + path.length);
    const view = new DataView(head.buffer);
    view.setUint32(0, path.length, true);
    head.set(path, 4);
    view.setUint32(4 + path.length, f.data.length, true);
    parts.push(head, f.data);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The archive's bytes back into files. Refuses anything it did not write. */
export function unpackBytes(bytes: Uint8Array): PackedFile[] {
  const dec = new TextDecoder();
  if (dec.decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) {
    throw new Error("Not an Archyne pack");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files: PackedFile[] = [];
  let at = MAGIC.length;
  while (at < bytes.length) {
    const pathLength = view.getUint32(at, true);
    const path = dec.decode(bytes.subarray(at + 4, at + 4 + pathLength));
    const size = view.getUint32(at + 4 + pathLength, true);
    const start = at + 8 + pathLength;
    if (start + size > bytes.length) throw new Error(`Pack cut short in ${path}`);
    // A path that could climb out of the folder it is unpacked into is not
    // one this build wrote.
    if (path.startsWith("/") || path.split("/").some((s) => s === ".." || s === "")) {
      throw new Error(`Refusing a packed path: ${path}`);
    }
    files.push({ path, data: bytes.subarray(start, start + size) });
    at = start + size;
  }
  return files;
}

/** `main.js`'s base64 text, ungzipped and read: what `unpackBytes` reads, from what the build wrote. */
export async function readPack(base64: string): Promise<PackedFile[]> {
  const binary = atob(base64);
  const gz = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) gz[i] = binary.charCodeAt(i);
  const stream = new Response(gz).body!.pipeThrough(new DecompressionStream("gzip"));
  return unpackBytes(new Uint8Array(await new Response(stream).arrayBuffer()));
}
