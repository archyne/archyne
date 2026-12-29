/**
 * The exports that move, through the dialog a person uses, and read back by the
 * browser's own decoders: a GIF, an SVG that plays, a video.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-film.mts [folder to keep the files in]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

const KEEP = process.argv[2];
let failed = false;
const check = (label: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
};

const FLOW = `flowchart LR
  ask([Order]) -->|new| check{In stock?}
  check -->|yes| pack[Pack it]
  check -->|no| wait[(Backlog)]
  pack --> send@{ shape: docs, label: "Send" }
`;
const SEQUENCE = `sequenceDiagram
  participant A as Shop
  participant B as Bank
  A->>B: Pay
  alt fine
    B-->>A: Paid
  else not
    B-->>A: Refused
  end
  Note over A: Done
`;

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const dialog = page.getByRole("dialog");

  const open = async (code: string) => {
    await page.goto("about:blank");
    await page.goto(codeUrl(code));
    await page.locator(".react-flow__node").nth(1).waitFor();
    await page.waitForTimeout(600);
  };
  const choose = async (format: string, options: Record<string, string> = {}) => {
    await page.getByRole("button", { name: "Export…" }).first().click();
    await dialog.getByLabel("Format").selectOption(format);
    for (const [label, value] of Object.entries(options)) {
      await dialog.getByLabel(label).selectOption(value);
    }
    await dialog.locator(".export-preview[aria-busy=false] img").waitFor();
  };
  const save = async (name: string, button: string) => {
    const started = Date.now();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: `Export ${button}` }).click(),
    ]);
    const bytes = await readFile((await download.path())!);
    if (KEEP) {
      await mkdir(KEEP, { recursive: true });
      await writeFile(join(KEEP, name), bytes);
    }
    await dialog.waitFor({ state: "hidden" });
    console.log(
      `  · ${name}: ${Math.round(bytes.length / 1024)} KB in ${Date.now() - started} ms`,
    );
    return bytes;
  };

  /** Each frame of a GIF: how long it is, and how much of it is not its ground. */
  const framesOf = (bytes: Buffer) =>
    page.evaluate(async (b64) => {
      const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const decoder = new ImageDecoder({ data, type: "image/gif" });
      await decoder.tracks.ready;
      await decoder.completed;
      const track = decoder.tracks.selectedTrack!;
      const frames: Array<{ ms: number; ink: number; ground: string }> = [];
      const canvas = document.createElement("canvas");
      for (let i = 0; i < track.frameCount; i++) {
        const { image } = await decoder.decode({ frameIndex: i });
        canvas.width = image.displayWidth;
        canvas.height = image.displayHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(image, 0, 0);
        const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        for (let k = 0; k < px.length; k += 4) {
          if (px[k] !== px[0] || px[k + 1] !== px[1] || px[k + 2] !== px[2]) ink++;
        }
        const ground = [...px.slice(0, 3)].join();
        frames.push({ ms: (image.duration ?? 0) / 1000, ink, ground });
        image.close();
      }
      return { frames, loops: track.repetitionCount, width: canvas.width };
    }, bytes.toString("base64"));
  const rising = (inks: number[]) => inks.every((v, i) => i === 0 || v >= inks[i - 1] * 0.995);

  console.log("GIF, step by step");
  await open(FLOW);
  await choose("gif", { "Each step": "700" });
  check("no renderer to choose", (await dialog.getByLabel("Source").count()) === 0);
  check("nothing to copy", (await dialog.getByRole("button", { name: /Copy/ }).count()) === 0);
  check(
    "no transparent ground",
    (await dialog.getByLabel("Background").locator("option[value=transparent]").count()) === 0,
  );
  const gif = await framesOf(await save("steps.gif", "GIF"));
  check("goes round for ever", gif.loops === Infinity || gif.loops === null, gif.loops);
  const total = gif.frames.reduce((sum, f) => sum + f.ms, 0);
  check("lasts four steps and a rest", Math.abs(total - 4300) < 100, total);
  check(
    "has more on it at each frame",
    rising(gif.frames.map((f) => f.ink)),
    gif.frames.map((f) => f.ink),
  );
  check("and starts with little", gif.frames[0].ink < gif.frames.at(-1)!.ink / 3);
  check(
    "on its ground",
    gif.frames.every((f) => f.ground === gif.frames[0].ground),
  );

  console.log("GIF, links that run");
  await choose("gif", { Animation: "flow", Background: "light" });
  check("no steps to time", (await dialog.getByLabel("Each step").count()) === 0);
  const flow = await framesOf(await save("links.gif", "GIF"));
  check(
    "a round of dashes, on white",
    flow.frames.length === 12 && flow.frames[0].ground === "255,255,255",
    flow.frames.length,
  );

  console.log("GIF of a sequence");
  await open(SEQUENCE);
  await choose("gif", { "Each step": "700" });
  const seq = await framesOf(await save("sequence.gif", "GIF"));
  check(
    "is uncovered from the top",
    rising(seq.frames.map((f) => f.ink)) && seq.frames[0].ink < seq.frames.at(-1)!.ink / 2,
    seq.frames.map((f) => f.ink),
  );

  console.log("SVG");
  await open(FLOW);
  await choose("svg-motion", { Background: "transparent", "Each step": "700" });
  const svg = (await save("steps.svg", "SVG")).toString("utf8");
  check("plays by itself", svg.includes("@keyframes film-1") && !svg.includes("<script"));
  const show = await context.newPage();
  await show.setContent(svg);
  const seen = async (ms: number) => {
    await show.evaluate((ms) => {
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = ms;
      }
    }, ms);
    return show
      .locator('[class^="film-"]')
      .evaluateAll((els) => els.filter((el) => getComputedStyle(el).opacity === "1").length);
  };
  const [start, middle, end] = [await seen(0), await seen(1500), await seen(4000)];
  check("nothing, some, and all of it", start === 0 && middle > 0 && end > middle, [
    start,
    middle,
    end,
  ]);
  await show.close();

  console.log("Video");
  await choose("mp4", { "Each step": "700" });
  const mp4 = await save("steps.mp4", "MP4");
  // On a page of its own: the app's says no to any video.
  const player = await context.newPage();
  // tsx names the functions it compiles, with a helper the page does not have.
  await player.evaluate("globalThis.__name = (f) => f");
  const video = await player.evaluate(async (b64) => {
    const v = document.createElement("video");
    v.muted = true;
    v.src = `data:video/mp4;base64,${b64}`;
    const until = (what: string) =>
      new Promise((ok, no) => {
        v.addEventListener(what, ok, { once: true });
        v.addEventListener("error", () => no(new Error(v.error?.message)), { once: true });
      });
    await until("loadeddata");
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const inks: number[] = [];
    let ground: number[] = [];
    for (const at of [0.1, 1.2, 2, 4]) {
      const there = until("seeked");
      v.currentTime = at;
      await there;
      ctx.drawImage(v, 0, 0);
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      ground = [...px.slice(0, 3)];
      let ink = 0;
      for (let k = 0; k < px.length; k += 4) {
        if (Math.abs(px[k] - px[0]) + Math.abs(px[k + 1] - px[1]) > 24) ink++;
      }
      inks.push(ink);
    }
    return { seconds: v.duration, width: v.videoWidth, height: v.videoHeight, inks, ground };
  }, mp4.toString("base64"));
  console.log(
    `  · ${mp4.includes("avc1") ? "H.264" : "VP9"}, ${video.width}×${video.height}, ground ${video.ground}`,
  );
  check("is as long as its steps", Math.abs(video.seconds - 4.3) < 0.1, video.seconds);
  check("fills up", rising(video.inks) && video.inks[0] < video.inks[3] / 3, video.inks);
  const [r, g, b] = gif.frames[0].ground.split(",").map(Number);
  check(
    "in the colours of the drawing",
    [r, g, b].every((v, i) => Math.abs(v - video.ground[i]) <= 4),
    [gif.frames[0].ground, video.ground],
  );

  console.log("Pressed before the preview has caught up");
  await page.getByRole("button", { name: "Export…" }).first().click();
  await dialog.locator(".export-preview[aria-busy=false] img").waitFor();
  await dialog.getByLabel("Format").selectOption("svg-motion");
  const early = (await save("early.svg", "SVG")).toString("utf8");
  check(
    "saves what was chosen, not what is shown",
    early.includes("@keyframes film-1"),
    early.slice(0, 60),
  );

  console.log("Closing while it is made");
  await choose("mp4", { "Each step": "3000" });
  let late = false;
  page.once("download", () => (late = true));
  await dialog.getByRole("button", { name: "Export MP4" }).click();
  await page.waitForTimeout(150);
  const making = dialog.getByRole("button", { name: /^\d+%$/ });
  check("says how far it is", (await making.count()) === 1);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  check("Escape closes it", (await dialog.count()) === 0);
  await page.waitForTimeout(4000);
  check("saves nothing", !late);
  check("no error on the page", errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
