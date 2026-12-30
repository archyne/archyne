/**
 * A canvas nobody touches does nothing, for every kind New… offers.
 *
 * What is counted is the frames the page asks for, not time: a view that has
 * itself measured at every render, and renders when measured, asks for one
 * after another for ever. It looks the same as any other, and everything on
 * the page is slow.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-idle.mts
 */
import { chromium } from "playwright";
import { BASE, CHANNEL } from "./env.mts";

/** More than these in a second is something going on. */
const A_FEW = 5;

let failed = false;
const check = (label: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

type Win = {
  __frames: number;
  __graphTest?: {
    ready(): boolean;
    store: { getState(): { code: string; nodes: unknown[]; seqItems: unknown[] } };
  };
};

const browser = await chromium.launch({ channel: CHANNEL });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await context.addInitScript(() => {
  const w = window as unknown as Win;
  const ask = window.requestAnimationFrame.bind(window);
  w.__frames = 0;
  window.requestAnimationFrame = (then) => {
    w.__frames++;
    return ask(then);
  };
});

const open = async () => {
  const page = await context.newPage();
  await page.goto(`${BASE}/`);
  await page.waitForFunction(() => (window as unknown as Win).__graphTest?.ready(), null, {
    timeout: 30000,
  });
  return page;
};

const first = await open();
const kinds = await first
  .getByRole("combobox", { name: "New diagram" })
  .locator("option")
  .evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
await first.close();
check("New… has its kinds", kinds.length > 20, kinds.length);

const one = async (kind: string) => {
  const page = await open();
  const before = await page.evaluate(
    () => (window as unknown as Win).__graphTest!.store.getState().code,
  );
  await page.getByRole("combobox", { name: "New diagram" }).selectOption(kind);
  await page.waitForFunction(
    (before) => {
      const app = (window as unknown as Win).__graphTest!;
      const s = app.store.getState();
      return app.ready() && s.code !== before && s.nodes.length + s.seqItems.length > 0;
    },
    before,
    { timeout: 20000 },
  );
  // It may still be drawing; what never comes to rest is what is looked for.
  let frames = Infinity;
  for (let k = 0; k < 12 && frames > A_FEW; k++) {
    frames = await page.evaluate(async () => {
      const w = window as unknown as Win;
      const from = w.__frames;
      await new Promise((done) => setTimeout(done, 1000));
      return w.__frames - from;
    });
  }
  await page.close();
  return () => check(kind, frames <= A_FEW, `${frames} frames asked for in a second`);
};

// A few at a time: each is a page of its own.
for (let k = 0; k < kinds.length; k += 4) {
  const some = kinds.slice(k, k + 4);
  for (const tell of await Promise.all(
    some.map((kind) =>
      one(kind).catch((e) => () => check(kind, false, String(e).slice(0, 200))),
    ),
  ))
    tell();
}

await browser.close();
console.log(failed ? "\nFAILED" : "\nAll good.");
process.exit(failed ? 1 : 0);
