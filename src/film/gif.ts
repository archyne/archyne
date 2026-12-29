/**
 * A GIF written from frames of pixels: one table of colours for all of them,
 * and of each frame only the part that changed.
 */

export interface GifFrame {
  /** RGBA, opaque. */
  data: Uint8ClampedArray;
  ms: number;
}

/** The last entry of the table: a pixel that stays as the frame before had it. */
const SAME = 255;
/** The colours that cover the most are kept as they are; the others are gathered. */
const EXACT = 96;

/** The 255 colours that say these pictures best. */
export function paletteOf(pictures: Uint8ClampedArray[]): Uint8Array {
  const counts = new Map<number, number>();
  for (const data of pictures) {
    for (let i = 0; i < data.length; i += 4) {
      const c = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }
  const all = [...counts].sort((a, b) => b[1] - a[1]);
  const table = new Uint8Array(256 * 3);
  let n = 0;
  const put = (r: number, g: number, b: number) => table.set([r, g, b], 3 * n++);
  const kept = all.length <= SAME ? all.length : EXACT;
  for (const [c] of all.slice(0, kept)) put(c >> 16, (c >> 8) & 255, c & 255);

  // The rest in boxes, the widest and fullest cut in two until there are enough.
  const boxes = all.length > kept ? [boxOf(all.slice(kept))] : [];
  while (boxes.length > 0 && boxes.length < SAME - kept) {
    let widest = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].span > 0 && (widest < 0 || boxes[i].worth > boxes[widest].worth)) widest = i;
    }
    if (widest < 0) break;
    const { colours, shift } = boxes[widest];
    colours.sort((a, b) => ((a[0] >> shift) & 255) - ((b[0] >> shift) & 255));
    const half = colours.reduce((sum, c) => sum + c[1], 0) / 2;
    let cut = 0;
    for (let sum = 0; cut < colours.length - 1 && sum < half; cut++) sum += colours[cut][1];
    cut = Math.max(1, cut);
    boxes.splice(widest, 1, boxOf(colours.slice(0, cut)), boxOf(colours.slice(cut)));
  }
  for (const { colours } of boxes) {
    let [r, g, b, total] = [0, 0, 0, 0];
    for (const [c, k] of colours) {
      r += (c >> 16) * k;
      g += ((c >> 8) & 255) * k;
      b += (c & 255) * k;
      total += k;
    }
    put(Math.round(r / total), Math.round(g / total), Math.round(b / total));
  }
  return table;
}

interface ColourBox {
  colours: Array<[number, number]>;
  /** The channel it is widest in, as a shift, and how wide that is. */
  shift: number;
  span: number;
  worth: number;
}

function boxOf(colours: Array<[number, number]>): ColourBox {
  const low = [255, 255, 255];
  const high = [0, 0, 0];
  let total = 0;
  for (const [c, n] of colours) {
    total += n;
    for (let k = 0; k < 3; k++) {
      const v = (c >> (16 - 8 * k)) & 255;
      low[k] = Math.min(low[k], v);
      high[k] = Math.max(high[k], v);
    }
  }
  const spans = low.map((v, k) => high[k] - v);
  const span = Math.max(...spans);
  return { colours, shift: 16 - 8 * spans.indexOf(span), span, worth: span * Math.sqrt(total) };
}

/** Each colour's nearest in the table, found once. */
function nearestIn(table: Uint8Array): (c: number) => number {
  const known = new Map<number, number>();
  return (c) => {
    let at = known.get(c);
    if (at === undefined) {
      const [r, g, b] = [c >> 16, (c >> 8) & 255, c & 255];
      let best = Infinity;
      at = 0;
      for (let i = 0; i < SAME; i++) {
        const [dr, dg, db] = [table[3 * i] - r, table[3 * i + 1] - g, table[3 * i + 2] - b];
        const far = 3 * dr * dr + 6 * dg * dg + db * db;
        if (far < best) {
          best = far;
          at = i;
        }
      }
      known.set(c, at);
    }
    return at;
  };
}

/** Bytes, in room that grows. */
class Bytes {
  private room = new Uint8Array(1 << 16);
  length = 0;
  push(...values: number[]): void {
    for (const v of values) this.byte(v);
  }
  byte(v: number): void {
    if (this.length === this.room.length) {
      const more = new Uint8Array(this.room.length * 2);
      more.set(this.room);
      this.room = more;
    }
    this.room[this.length++] = v;
  }
  short(v: number): void {
    this.push(v & 255, (v >> 8) & 255);
  }
  patchShort(at: number, v: number): void {
    this.room[at] = v & 255;
    this.room[at + 1] = (v >> 8) & 255;
  }
  done(): Uint8Array<ArrayBuffer> {
    return this.room.slice(0, this.length);
  }
}

export class GifWriter {
  private readonly out = new Bytes();
  private readonly near: (c: number) => number;
  private before: Uint8Array | null = null;
  /** What the frame before still has to last, for one with nothing new in it. */
  private delayAt = 0;
  private delay = 0;

  constructor(
    private readonly width: number,
    private readonly height: number,
    table: Uint8Array,
  ) {
    this.near = nearestIn(table);
    const { out } = this;
    out.push(...[..."GIF89a"].map((c) => c.charCodeAt(0)));
    out.short(width);
    out.short(height);
    // A table of 256 colours, for every frame.
    out.push(0xf7, 0, 0);
    for (const v of table) out.byte(v);
    // Round and round.
    out.push(0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  }

  add({ data, ms }: GifFrame): void {
    const { width, height, out, before } = this;
    const now = new Uint8Array(width * height);
    let [x1, y1, x2, y2] = [width, height, -1, -1];
    let seen = -1;
    let index = 0;
    for (let i = 0, y = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        const c = (data[4 * i] << 16) | (data[4 * i + 1] << 8) | data[4 * i + 2];
        if (c !== seen) index = this.near((seen = c));
        now[i] = index;
        if (before && before[i] === index) continue;
        if (x < x1) x1 = x;
        if (x > x2) x2 = x;
        if (y < y1) y1 = y;
        y2 = y;
      }
    }
    const hundredths = Math.max(2, Math.round(ms / 10));
    if (x2 < 0) {
      // Nothing changed: the frame before stays longer.
      this.delay = Math.min(65535, this.delay + hundredths);
      this.setDelay();
      return;
    }
    out.push(0x21, 0xf9, 4, before ? 0x05 : 0x04);
    this.delayAt = out.length;
    this.delay = hundredths;
    out.short(hundredths);
    out.push(SAME, 0, 0x2c);
    const [w, h] = [x2 - x1 + 1, y2 - y1 + 1];
    for (const v of [x1, y1, w, h]) out.short(v);
    out.push(0);
    const part = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y + y1) * width + x + x1;
        part[y * w + x] = before && before[i] === now[i] ? SAME : now[i];
      }
    }
    writeLzw(part, out);
    this.before = now;
  }

  private setDelay(): void {
    this.out.patchShort(this.delayAt, this.delay);
  }

  done(): Uint8Array<ArrayBuffer> {
    this.out.byte(0x3b);
    return this.out.done();
  }
}

/** The indices, packed as GIF has them: LZW with codes of 9 to 12 bits, in blocks of 255. */
function writeLzw(pixels: Uint8Array, out: Bytes): void {
  const CLEAR = 256;
  const END = 257;
  // Open addressing: `prefix << 8 | pixel` to its code.
  const SIZE = 1 << 14;
  const keys = new Int32Array(SIZE).fill(-1);
  const codes = new Uint16Array(SIZE);
  out.byte(8);
  const block = new Uint8Array(255);
  let filled = 0;
  const flush = () => {
    if (!filled) return;
    out.byte(filled);
    for (let i = 0; i < filled; i++) out.byte(block[i]);
    filled = 0;
  };
  let bits = 0;
  let have = 0;
  let size = 9;
  const emit = (code: number) => {
    bits |= code << have;
    have += size;
    while (have >= 8) {
      block[filled++] = bits & 255;
      if (filled === 255) flush();
      bits >>>= 8;
      have -= 8;
    }
  };
  let next = END + 1;
  emit(CLEAR);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = (prefix << 8) | pixels[i];
    let slot = (Math.imul(key, 0x9e3779b1) >>> 18) & (SIZE - 1);
    while (keys[slot] !== -1 && keys[slot] !== key) slot = (slot + 1) & (SIZE - 1);
    if (keys[slot] === key) {
      prefix = codes[slot];
      continue;
    }
    emit(prefix);
    prefix = pixels[i];
    if (next < 4096) {
      keys[slot] = key;
      codes[slot] = next++;
      if (next > 1 << size && size < 12) size++;
    } else {
      emit(CLEAR);
      keys.fill(-1);
      next = END + 1;
      size = 9;
    }
  }
  emit(prefix);
  // A reader has made one more code by now, and may be reading wider ones.
  if (next === 1 << size && size < 12) size++;
  emit(END);
  if (have > 0) {
    block[filled++] = bits & 255;
    if (filled === 255) flush();
  }
  flush();
  out.byte(0);
}
