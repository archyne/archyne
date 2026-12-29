/**
 * An MP4 of one video track, put together from what the browser's own encoder
 * gives: every frame as long as the next, the whole of the index at the front.
 */

export interface Mp4Track {
  /** `avc1…` or `vp09…`, as the encoder was asked for it. */
  codec: string;
  /** What the encoder says its decoder needs (H.264: the `avcC`). */
  description?: Uint8Array;
  colour?: { primaries: number; transfer: number; matrix: number; full: boolean };
  width: number;
  height: number;
  fps: number;
  samples: Array<{ data: Uint8Array; key: boolean }>;
}

type Part = number[] | Uint8Array;

const u8 = (...v: number[]) => v;
const u16 = (...v: number[]) => v.flatMap((n) => [(n >>> 8) & 255, n & 255]);
const u32 = (...v: number[]) =>
  v.flatMap((n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const chars = (s: string) => [...s].map((c) => c.charCodeAt(0));

function join(parts: Part[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (type: string, ...parts: Part[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), chars(type), body]);
};
/** One with a version and flags. */
const full = (type: string, version: number, flags: number, ...parts: Part[]) =>
  box(type, u32(((version << 24) | flags) >>> 0), ...parts);

/** No turning, no scaling. */
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

export function buildMp4(track: Mp4Track): Uint8Array<ArrayBuffer> {
  const { width, height, fps, samples } = track;
  const count = samples.length;
  const length = Math.round((count / fps) * 1000);
  const ftyp = box(
    "ftyp",
    chars("isom"),
    u32(512),
    chars(track.codec.startsWith("avc1") ? "isomiso2avc1mp41" : "isomiso2mp41"),
  );
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));

  const index = (dataAt: number) =>
    box(
      "moov",
      full(
        "mvhd",
        0,
        0,
        u32(0, 0, 1000, length, 0x10000),
        u16(0x100, 0),
        u32(0, 0),
        MATRIX,
        u32(0, 0, 0, 0, 0, 0, 2),
      ),
      box(
        "trak",
        full(
          "tkhd",
          0,
          3,
          u32(0, 0, 1, 0, length, 0, 0),
          u16(0, 0, 0, 0),
          MATRIX,
          u32(width * 65536, height * 65536),
        ),
        box(
          "mdia",
          full("mdhd", 0, 0, u32(0, 0, fps, count), u16(0x55c4, 0)),
          full("hdlr", 0, 0, u32(0), chars("vide"), u32(0, 0, 0), chars("Video\0")),
          box(
            "minf",
            full("vmhd", 0, 1, u16(0, 0, 0, 0)),
            box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
            box(
              "stbl",
              full("stsd", 0, 0, u32(1), sampleEntry(track)),
              full("stts", 0, 0, u32(1, count, 1)),
              full("stss", 0, 0, u32(keys.length, ...keys)),
              // All of them in one run, straight after the index.
              full("stsc", 0, 0, u32(1, 1, count, 1)),
              full("stsz", 0, 0, u32(0, count), u32(...samples.map((s) => s.data.length))),
              full("stco", 0, 0, u32(1, dataAt)),
            ),
          ),
        ),
      ),
    );

  const size = samples.reduce((sum, s) => sum + s.data.length, 0);
  const dataAt = ftyp.length + index(0).length + 8;
  return join([
    ftyp,
    index(dataAt),
    u32(size + 8),
    chars("mdat"),
    ...samples.map((s) => s.data),
  ]);
}

function sampleEntry({ codec, description, colour, width, height }: Mp4Track): Uint8Array {
  const avc = codec.startsWith("avc1");
  return box(
    avc ? "avc1" : "vp09",
    u32(0),
    u16(0, 1),
    u32(0, 0, 0, 0),
    u16(width, height),
    u32(0x480000, 0x480000, 0),
    u16(1),
    new Uint8Array(32),
    u16(24, 0xffff),
    avc ? box("avcC", description ?? []) : vp9Config(codec),
    colour
      ? box(
          "colr",
          chars("nclx"),
          u16(colour.primaries, colour.transfer, colour.matrix),
          u8(colour.full ? 128 : 0),
        )
      : [],
  );
}

/** `vp09.00.51.08`: the profile, the level and the depth, as its box has them. */
function vp9Config(codec: string): Uint8Array {
  const [profile, level, depth] = codec.split(".").slice(1).map(Number);
  return full("vpcC", 1, 0, u8(profile, level, (depth << 4) | (1 << 1), 1, 1, 1), u16(0));
}
