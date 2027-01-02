/**
 * A diagram and its file across a restart, in the real desktop app: its page is
 * a `file:` one, where a browser may have other rules about its database.
 *
 * Run:  npm run build, then npx tsx tests/e2e-desktop-file.mts
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron } from "playwright";
import { storedSources } from "./env.mts";

const dir = mkdtempSync(join(tmpdir(), "archyne-file-"));
const file = join(dir, "kept.mmd");
let failed = 0;
const check = (label: string, ok: boolean, detail = "") => {
  if (ok) return console.log(`✓ ${label}`);
  failed++;
  console.error(`✗ ${label} — ${detail}`);
};

async function start() {
  const app = await electron.launch({
    args: ["desktop/main.cjs", `--user-data-dir=${join(dir, "profile")}`],
  });
  // The system's own dialog cannot be clicked from here: it answers, and counts.
  await app.evaluate(({ dialog }, path) => {
    const g = globalThis as unknown as { asked: number };
    g.asked = 0;
    dialog.showSaveDialog = () => {
      g.asked++;
      return Promise.resolve({ canceled: false, filePath: path });
    };
  }, file);
  const page = await app.firstWindow();
  await page.waitForSelector(".react-flow__node", { timeout: 60_000 });
  const asked = () => app.evaluate(() => (globalThis as unknown as { asked: number }).asked);
  /** Give the first node another name. */
  const rename = async (name: string) => {
    await page.locator(".react-flow__node").first().dblclick();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      (n) => document.querySelector(".react-flow__nodes")?.textContent?.includes(n),
      name,
      { timeout: 10_000 },
    );
  };
  const save = async () => {
    await page.keyboard.press("ControlOrMeta+s");
    await page.waitForTimeout(700);
  };
  /** At once: with something unsaved, closing the window would ask first. */
  const quit = async () => {
    const gone = app.waitForEvent("close");
    await app.evaluate(({ app: shell }) => shell.exit(0)).catch(() => undefined);
    await gone;
  };
  return { app, page, asked, rename, save, quit };
}

const onDisk = () => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

try {
  const one = await start();
  await one.rename("First name");
  await one.save();
  check("the first Save asks where", (await one.asked()) === 1, `${await one.asked()} times`);
  check("and writes the file", onDisk().includes("First name"), onDisk());
  await one.rename("Second name");
  await one.page.waitForTimeout(500);
  const kept = Object.values(await storedSources(one.page));
  check(
    "the diagram is in the database",
    kept.some((code) => code.includes("Second name")),
    JSON.stringify(kept).slice(0, 200),
  );
  await one.quit();

  const two = await start();
  const shown = await two.page.locator(".react-flow__nodes").textContent();
  check("it is there after a restart", Boolean(shown?.includes("Second name")), shown ?? "");
  check("the file was left alone", onDisk().includes("First name"), onDisk());
  await two.save();
  check("Save goes back to its file", onDisk().includes("Second name"), onDisk());
  check("without asking where", (await two.asked()) === 0, `${await two.asked()} times`);
  await two.quit();
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}

if (failed) process.exit(1);
console.log("\na diagram keeps its file across a restart");
