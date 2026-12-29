import { describe, expect, it } from "vitest";
import { GifWriter, paletteOf } from "./gif";
import { buildMp4 } from "./mp4";

/** A reader of what the writer writes, and of nothing else: frames of colours. */
function readGif(b: Uint8Array) {
  const short = (at: number) => b[at] | (b[at + 1] << 8);
  const [width, height] = [short(6), short(8)];
  const table = b.subarray(13, 13 + 768);
  const screen = new Uint8Array(width * height);
  const frames: Array<{ ms: number; area: number; pixels: number[] }> = [];
  let at = 13 + 768;
  let ms = 0;
  let clear = -1;
  while (b[at] !== 0x3b) {
    if (b[at] === 0x21) {
      if (b[at + 1] === 0xf9) {
        ms = short(at + 4) * 10;
        clear = b[at + 3] & 1 ? b[at + 6] : -1;
      }
      at += 2;
      while (b[at]) at += b[at] + 1;
      at++;
      continue;
    }
    expect(b[at]).toBe(0x2c);
    const [x, y, w, h] = [1, 3, 5, 7].map((k) => short(at + k));
    at += 10;
    expect(b[at++]).toBe(8);
    const data: number[] = [];
    while (b[at]) {
      data.push(...b.subarray(at + 1, at + 1 + b[at]));
      at += b[at] + 1;
    }
    at++;
    const part = unpack(data);
    expect(part).toHaveLength(w * h);
    part.forEach((v, i) => {
      if (v !== clear) screen[(y + Math.floor(i / w)) * width + x + (i % w)] = v;
    });
    const pixels = [...screen].map(
      (v) => (table[3 * v] << 16) | (table[3 * v + 1] << 8) | table[3 * v + 2],
    );
    frames.push({ ms, area: w * h, pixels });
  }
  return { width, height, frames };
}

function unpack(data: number[]): number[] {
  let [bits, have, at, size] = [0, 0, 0, 9];
  const read = () => {
    while (have < size) {
      if (at >= data.length) throw new Error("the data ended before its end code");
      bits |= data[at++] << have;
      have += 8;
    }
    const code = bits & ((1 << size) - 1);
    bits >>>= size;
    have -= size;
    return code;
  };
  const out: number[] = [];
  let table: number[][] = [];
  let last: number[] | null = null;
  for (;;) {
    const code = read();
    if (code === 257) break;
    if (code === 256) {
      table = Array.from({ length: 258 }, (_, i) => [i]);
      size = 9;
      last = null;
      continue;
    }
    if (code > table.length || (code === table.length && !last))
      throw new Error(`code ${code}`);
    const now: number[] = code < table.length ? table[code] : [...last!, last![0]];
    for (const v of now) out.push(v);
    if (last && table.length < 4096) table.push([...last, now[0]]);
    if (table.length === 1 << size && size < 12) size++;
    last = now;
  }
  expect(at).toBe(data.length);
  return out;
}

const picture = (colours: number[]) =>
  new Uint8ClampedArray(colours.flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255, 255]));
/** The same numbers at each run, and no pattern for the packing to live on. */
function noise(seed: number) {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) >>> 8;
}

describe("a GIF", () => {
  it("gives back the pixels, of a few colours exactly", () => {
    const next = noise(7);
    const colours = Array.from({ length: 200 }, () => next() & 0xffffff);
    const [w, h] = [160, 120];
    const first = Array.from({ length: w * h }, () => colours[next() % 200]);
    const second = first.map((c, i) => (i % w > 100 && i > w * 40 ? colours[next() % 200] : c));
    const shown = [first, second].map(picture);
    const gif = new GifWriter(w, h, paletteOf(shown));
    shown.forEach((data, i) => gif.add({ data, ms: 70 + i * 930 }));
    const read = readGif(gif.done());
    expect(read).toMatchObject({ width: w, height: h });
    expect(read.frames.map((f) => f.ms)).toEqual([70, 1000]);
    expect(read.frames[0].pixels).toEqual(first);
    expect(read.frames[1].pixels).toEqual(second);
    expect(read.frames[1].area).toBeLessThan(59 * 80 + 1);
  });

  // The codes widen at certain lengths: each of them, and around where they start again.
  it("is right whatever its length", () => {
    const next = noise(3);
    const table = paletteOf([picture([0, 0xffffff, 0xff0000])]);
    for (const size of [1, 2, 254, 255, 256, 257, 258, 510, 511, 512, 513, 3837, 3838, 3839]) {
      const pixels = Array.from({ length: size }, () => [0, 0xffffff, 0xff0000][next() % 3]);
      for (const drawn of [pixels, pixels.fill(0, size >> 1)]) {
        const gif = new GifWriter(size, 1, table);
        gif.add({ data: picture(drawn), ms: 100 });
        expect(readGif(gif.done()).frames[0].pixels, String(size)).toEqual(drawn);
      }
    }
  });

  it("keeps a frame longer when nothing changed", () => {
    const data = picture([1, 2, 3, 4]);
    const gif = new GifWriter(2, 2, paletteOf([data]));
    for (let i = 0; i < 3; i++) gif.add({ data, ms: 100 });
    expect(readGif(gif.done()).frames.map((f) => f.ms)).toEqual([300]);
  });

  it("is near, where there are more colours than it holds", () => {
    const next = noise(11);
    const many = Array.from({ length: 4000 }, () => next() & 0xffffff);
    // Its ground is most of a drawing, and must be the very colour.
    const pixels = [...many, ...Array<number>(4000).fill(0x0f172a)];
    const data = picture(pixels);
    const gif = new GifWriter(80, 100, paletteOf([data]));
    gif.add({ data, ms: 100 });
    const read = readGif(gif.done()).frames[0].pixels;
    expect(read.slice(4000).every((c) => c === 0x0f172a)).toBe(true);
    const off = many.map((c, i) =>
      Math.max(...[16, 8, 0].map((k) => Math.abs(((c >> k) & 255) - ((read[i] >> k) & 255)))),
    );
    expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(40);
  });
});

describe("an MP4", () => {
  const text = (b: Uint8Array) => String.fromCharCode(...b);
  const int = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint32(at);
  const HOLDS = /^(moov|trak|mdia|minf|dinf|stbl)$/;
  /** Every box by its name, and that each is as long as it says. */
  function boxes(b: Uint8Array, out = new Map<string, Uint8Array>()) {
    let at = 0;
    while (at < b.length) {
      const size = int(b, at);
      const name = text(b.subarray(at + 4, at + 8));
      expect(size).toBeGreaterThanOrEqual(8);
      expect(at + size).toBeLessThanOrEqual(b.length);
      const body = b.subarray(at + 8, at + size);
      out.set(name, body);
      if (HOLDS.test(name)) boxes(body, out);
      at += size;
    }
    return out;
  }
  const samples = [5, 1, 2, 9].map((n, i) => ({
    data: new Uint8Array(n).fill(i + 1),
    key: i % 2 === 0,
  }));
  const base = { width: 640, height: 360, fps: 30, samples };

  it("says where its frames are, and which can be started from", () => {
    const file = buildMp4({
      ...base,
      codec: "avc1.640033",
      description: new Uint8Array([1, 2]),
    });
    const all = boxes(file);
    const at = int(all.get("stco")!, 8);
    expect([...file.subarray(at, at + 17)]).toEqual(samples.flatMap((s) => [...s.data]));
    expect(int(all.get("stsz")!, 8)).toBe(4);
    expect([0, 1, 2, 3].map((i) => int(all.get("stsz")!, 12 + 4 * i))).toEqual([5, 1, 2, 9]);
    expect([
      int(all.get("stss")!, 4),
      int(all.get("stss")!, 8),
      int(all.get("stss")!, 12),
    ]).toEqual([2, 1, 3]);
    expect(int(all.get("mdhd")!, 12)).toBe(30);
    expect(text(all.get("stsd")!)).toContain("avcC\x01\x02");
  });

  it("says which VP9 it is, and in what colours", () => {
    const colour = { primaries: 1, transfer: 13, matrix: 1, full: false };
    const stsd = text(
      boxes(buildMp4({ ...base, codec: "vp09.00.51.08", colour })).get("stsd")!,
    );
    expect(stsd).toContain("vpcC\x01\0\0\0\0\x33\x82");
    expect(stsd).toContain("colrnclx\0\x01\0\x0d\0\x01\0");
  });
});
