/**
 * The installed-app promise, against a production build: visit once, lose
 * the network, and Archyne still opens and draws — every family, auto-layout
 * included — and Chromium finds nothing that stops it being installed.
 *
 * Needs the production build (the service worker exists only there):
 *   npm run build && npm run preview -- --port 4173
 *   ARCHYNE_URL=http://localhost:4173 npx tsx tests/e2e-offline.mts
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

/** One diagram per family Mermaid draws with a chunk of its own; no positions, so ELK runs. */
const FAMILIES: Array<[string, string, number]> = [
  ["flowchart", "flowchart LR\n  a[Offline] --> b[Still drawn] --> c[Laid out]\n", 3],
  ["sequence", "sequenceDiagram\n  Alice->>Bob: hi\n  Bob-->>Alice: hello\n", 2],
  ["class", "classDiagram\n  class Animal\n  class Dog\n  Animal <|-- Dog\n", 2],
  ["state", "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy\n", 3],
  ["er", "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n", 2],
];

// The production build has no `__graphTest` (it is a dev-only hook), so this
// suite reads the page itself.
const nodesDrawn = (page: Page) => page.locator(".react-flow__node").count();

// A persistent profile, not the usual throwaway context: Chromium refuses to
// install from an incognito window and would report that instead.
const profile = mkdtempSync(join(tmpdir(), "archyne-offline-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: CHANNEL,
  headless: true,
  viewport: { width: 1400, height: 900 },
});
// Localhost registers only when asked (src/pwa/register.ts).
await context.addInitScript(() => localStorage.setItem("archyne:pwa", "on"));
const page = await context.newPage();

console.log("First visit, online");
await page.goto(`${BASE}/`);
await page.locator(".react-flow__node").first().waitFor({ timeout: 30000 });
const controlled = await page
  .waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
    timeout: 60000,
  })
  .then(() => true)
  .catch(() => false);
check("a service worker takes control", controlled);
const told = await page
  .getByText("Archyne now works offline")
  .first()
  .waitFor({ timeout: 30000 })
  .then(() => true)
  .catch(() => false);
check("the user is told the app now works offline", told);

const cdp = await context.newCDPSession(page);
const { installabilityErrors } = (await cdp.send("Page.getInstallabilityErrors")) as {
  installabilityErrors: Array<{ errorId: string }>;
};
check(
  "Chromium finds nothing that stops it being installed",
  installabilityErrors.length === 0,
  installabilityErrors.map((e) => e.errorId).join(", "),
);

const cached = await page.evaluate(async () => {
  const keys = await caches.keys();
  const archyne = keys.find((k) => k.startsWith("archyne-"));
  if (!archyne) return { keys, count: 0, heavy: [] as string[] };
  const entries = (await (await caches.open(archyne)).keys()).map((r) => r.url);
  return {
    keys,
    count: entries.length,
    heavy: entries.filter((u) => /logos-|devicon-|\.wasm/.test(u)),
  };
});
check("the app's files are cached at install", cached.count > 50, JSON.stringify(cached.keys));
check(
  "the icon packs and the model runtime are not",
  cached.heavy.length === 0,
  cached.heavy.join(", "),
);

console.log("Network gone");
await context.setOffline(true);
await page.reload();
await page.locator(".react-flow__node").first().waitFor({ timeout: 30000 });
check("the app opens with no network", (await nodesDrawn(page)) > 0);

// Every family, typed into the editor as a person would: each needs
// Mermaid's parser chunk for it, and ELK to place what has no positions.
for (const [family, code, expected] of FAMILIES) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(code);
  const drawn = await page
    .waitForFunction(
      (n) => document.querySelectorAll(".react-flow__node").length >= n,
      expected,
      {
        timeout: 20000,
      },
    )
    .then(() => true)
    .catch(() => false);
  const errorShown = await page.locator(".parse-error").count();
  check(
    `${family} draws offline`,
    drawn && errorShown === 0,
    `${await nodesDrawn(page)} nodes`,
  );
}

await context.setOffline(false);
await context.close();
rmSync(profile, { recursive: true, force: true });
console.log(failed ? "\nSOME CASES FAIL" : "\nArchyne works offline");
process.exit(failed ? 1 : 0);
