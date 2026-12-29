import { inlinePictures } from "../export";
import {
  animatedSvg,
  canRun,
  makeFilm,
  momentsOf,
  stillAt,
  type Film,
  type Motion,
} from "./film";
import { GifWriter, paletteOf } from "./gif";
import { buildMp4, type Mp4Track } from "./mp4";

/** The moving exports: an SVG that plays, a GIF, a video. */

export type { Motion };
export interface FilmOptions {
  background: string;
  /** Pixel density, as a PNG's. */
  scale: number;
  /** How far it is, from 0 to 1. */
  progress?: (done: number) => void;
  signal?: AbortSignal;
}

export async function filmOf(
  still: string,
  graph: Parameters<typeof makeFilm>[1],
  motion: Motion,
): Promise<Film> {
  const lines = canRun(still);
  let film = makeFilm(
    await inlinePictures(still),
    graph,
    motion.what === "flow" && !lines ? { ...motion, what: "build" } : motion,
  );
  // One thing alone, or all of it at once: nothing to build, so the lines run.
  if (film.motion.what === "build" && film.count === 0 && lines) {
    film = makeFilm(await inlinePictures(still), graph, { ...motion, what: "flow" });
  }
  return film;
}

export { animatedSvg };

/** The longest side of one, whatever the density: each frame is a whole picture. */
const LONGEST = { gif: 1600, mp4: 1920 };
const GIF_EVERY = 70;
const FPS = 30;

/** The frames of a film as pixels, each picture of it drawn once while it is in use. */
class Screen {
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  private readonly drawn = new Map<string, HTMLCanvasElement>();

  constructor(
    private readonly film: Film,
    private readonly background: string,
    zoom: number,
    even: boolean,
  ) {
    const side = (v: number) =>
      Math.max(2, even ? 2 * Math.ceil((v * zoom) / 2) : Math.round(v * zoom));
    this.width = side(film.width);
    this.height = side(film.height);
    this.canvas = this.sheet();
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
  }

  private sheet(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    return canvas;
  }

  private async picture(stage: number, phase: number, settled = false) {
    const key = `${stage} ${phase}`;
    const known = this.drawn.get(key);
    if (known) return known;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stillAt(this.film, stage, phase))}`;
    await img.decode();
    const canvas = this.sheet();
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.drawImage(img, 0, 0, this.width, this.height);
    this.drawn.set(key, canvas);
    // A round of the dashes for this step and the one before, and no more.
    for (const old of this.drawn.keys()) {
      const of = Number(old.split(" ")[0]);
      if (of < stage - 1 || (of < stage && settled)) this.drawn.delete(old);
    }
    return canvas;
  }

  async show(stage: number, shown: number, phase: number): Promise<void> {
    const { ctx } = this;
    if (shown < 1) {
      ctx.drawImage(await this.picture(stage - 1, phase), 0, 0);
      const next = await this.picture(stage, phase);
      ctx.globalAlpha = shown;
      ctx.drawImage(next, 0, 0);
      ctx.globalAlpha = 1;
    } else ctx.drawImage(await this.picture(stage, phase, true), 0, 0);
  }

  pixels(): Uint8ClampedArray {
    return this.ctx.getImageData(0, 0, this.width, this.height).data;
  }
}

const zoomOf = (film: Film, scale: number, longest: number) =>
  Math.min(scale, longest / film.width, longest / film.height);

export async function gifOf(film: Film, options: FilmOptions): Promise<Blob> {
  const { background, scale, progress, signal } = options;
  const screen = new Screen(film, background, zoomOf(film, scale, LONGEST.gif), false);
  // The whole of it, and half there, which is what the frames between are like.
  await screen.show(film.count, 1, 0);
  const whole = screen.pixels();
  screen.ctx.globalAlpha = 0.5;
  screen.ctx.fillStyle = background;
  screen.ctx.fillRect(0, 0, screen.width, screen.height);
  screen.ctx.globalAlpha = 1;
  const gif = new GifWriter(screen.width, screen.height, paletteOf([whole, screen.pixels()]));
  const moments = momentsOf(film, GIF_EVERY, true);
  for (const [i, { stage, shown, phase, ms }] of moments.entries()) {
    signal?.throwIfAborted();
    await screen.show(stage, shown, phase);
    gif.add({ data: screen.pixels(), ms });
    progress?.((i + 1) / moments.length);
  }
  return new Blob([gif.done()], { type: "image/gif" });
}

/** H.264 first, which every program plays; where a browser has no encoder for it, VP9. */
const CODECS = ["avc1.640033", "avc1.4d0033", "avc1.42e033", "avc1.42e01f", "vp09.00.51.08"];

export const canFilm = (): boolean => typeof VideoEncoder === "function";

async function codecFor(width: number, height: number): Promise<VideoEncoderConfig> {
  for (const codec of CODECS) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      framerate: FPS,
      // Flat colours and thin lines: plenty for them, and still a small file.
      bitrate: Math.max(1_500_000, Math.round(width * height * FPS * 0.08)),
      ...(codec.startsWith("avc1") ? { avc: { format: "avc" } } : {}),
    };
    const { supported } = await VideoEncoder.isConfigSupported(config).catch(() => ({
      supported: false,
    }));
    if (supported) return config;
  }
  throw new Error("this browser cannot encode video");
}

/** The numbers of the standard for what the encoder says of its colours. */
const COLOURS: Record<string, number> = {
  bt709: 1,
  bt470bg: 5,
  smpte170m: 6,
  "iec61966-2-1": 13,
  rgb: 0,
};

export async function mp4Of(film: Film, options: FilmOptions): Promise<Blob> {
  const { background, scale, progress, signal } = options;
  const screen = new Screen(film, background, zoomOf(film, scale, LONGEST.mp4), true);
  const config = await codecFor(screen.width, screen.height);
  const track: Mp4Track = {
    codec: config.codec,
    width: screen.width,
    height: screen.height,
    fps: FPS,
    samples: [],
  };
  let failed: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      track.samples.push({ data, key: chunk.type === "key" });
      const said = meta?.decoderConfig;
      if (said?.description) {
        const d = said.description;
        track.description = new Uint8Array(
          ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d,
        );
      }
      const c = said?.colorSpace;
      if (c?.primaries && c.transfer && c.matrix) {
        track.colour = {
          primaries: COLOURS[c.primaries] ?? 2,
          transfer: COLOURS[c.transfer] ?? 2,
          matrix: COLOURS[c.matrix] ?? 2,
          full: c.fullRange === true,
        };
      }
    },
    error: (err) => {
      failed = err;
    },
  });
  try {
    encoder.configure(config);
    // Links that run have no end: some seconds of them.
    const moments = momentsOf(film, 1000 / FPS, false, 8);
    for (const [i, { stage, shown, phase }] of moments.entries()) {
      signal?.throwIfAborted();
      if (failed) throw failed as Error;
      await screen.show(stage, shown, phase);
      const frame = new VideoFrame(screen.canvas, {
        timestamp: Math.round((i * 1_000_000) / FPS),
        duration: Math.round(1_000_000 / FPS),
      });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      progress?.((i + 1) / moments.length);
    }
    await encoder.flush();
    if (failed) throw failed as Error;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  return new Blob([buildMp4(track)], { type: "video/mp4" });
}
