// @vitest-environment node
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pack, readPack, unpackBytes } from "./pack";

const enc = new TextEncoder();
const FILES = [
  { path: "index.html", data: enc.encode("<!doctype html>") },
  { path: "assets/main-abc.js", data: enc.encode("export const é = '→';") },
  { path: "assets/empty.css", data: new Uint8Array(0) },
  { path: "logo.png", data: new Uint8Array([0, 255, 137, 80, 78, 71]) },
];

describe("the editor packed into main.js", () => {
  it("comes back file for file, byte for byte, as the build wrote it", async () => {
    // What the build does: pack, gzip, base64.
    const base64 = gzipSync(pack(FILES)).toString("base64");
    const back = await readPack(base64);
    expect(back.map((f) => f.path)).toEqual(FILES.map((f) => f.path));
    back.forEach((f, i) => expect([...f.data]).toEqual([...FILES[i].data]));
  });

  it("refuses what it did not write, and paths that leave its folder", () => {
    expect(() => unpackBytes(enc.encode("PK\u0003\u0004 a zip"))).toThrow(
      /Not an Archyne pack/,
    );
    for (const path of ["../main.js", "/etc/passwd", "assets//x.js", "a/../../b"]) {
      expect(() => unpackBytes(pack([{ path, data: new Uint8Array(1) }]))).toThrow(/Refusing/);
    }
    const cut = pack(FILES).subarray(0, 40);
    expect(() => unpackBytes(cut)).toThrow();
  });
});
