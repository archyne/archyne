/**
 * Version history, end to end in a real browser:
 *
 *   - a document gets a baseline the moment it opens, and a named version
 *     from the History tab;
 *   - comparing a version with the canvas marks what was added, removed,
 *     changed and moved, and shows the text line by line;
 *   - Restore puts the version back as an ordinary edit, and Ctrl+Z takes it
 *     back;
 *   - the history survives a reload (IndexedDB);
 *   - the dialog has no WCAG 2.2 AA violations, in both themes.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-history.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const POS = '%% graph:positions {"a":{"x":0,"y":0},"b":{"x":220,"y":0},"c":{"x":440,"y":0}}';
const REVIEWED = `flowchart LR\n  a[Cart] --> b[Pay]\n  b --> c[Ship]\n${POS}\n`;
const LATER =
  `flowchart LR\n  a[Basket] --> b[Pay]\n  b --> d[Refund]\n` +
  '%% graph:positions {"a":{"x":0,"y":0},"b":{"x":220,"y":120},"d":{"x":440,"y":200}}\n';

type TestWindow = {
  __graphTest: {
    ready(): boolean;
    store: {
      getState(): {
        code: string;
        applyCode(code: string, opts?: { record?: boolean }): Promise<void>;
      };
    };
  };
};

const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    {
      timeout: 30000,
    },
  );
const code = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).__graphTest.store.getState().code);
const apply = (page: Page, text: string) =>
  page.evaluate(
    (text) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .applyCode(text, { record: true }),
    text,
  );
const openHistory = async (page: Page) => {
  await page.getByRole("button", { name: "More" }).click();
  await page
    .getByRole("group", { name: "More" })
    .getByRole("button", { name: "Version history…" })
    .click();
  await page.locator(".history-modal").waitFor({ timeout: 15000 });
};
const closeHistory = async (page: Page) => {
  await page
    .locator(".history-modal")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.locator(".history-modal").waitFor({ state: "hidden", timeout: 15000 });
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await context.newPage();

console.log("Versions");
await page.goto(codeUrl(REVIEWED));
await ready(page);
await openHistory(page);
await page.locator(".history-item").first().waitFor({ timeout: 15000 });
check(
  "a baseline is kept when the document opens",
  (await page.locator(".history-item").first().textContent())?.includes("Opened") ?? false,
);

await apply(page, REVIEWED.replace("Ship", "Ship it"));
await page.getByPlaceholder("Name this version (optional)").fill("Before the review");
await page.getByRole("button", { name: "Save version" }).click();
// The dialog opens on the newest version that differs from the canvas.
await page.locator(".history-item.named").first().waitFor({ timeout: 15000 });
check(
  "a named version is saved from the dialog",
  (await page.locator(".history-item.named .history-label").first().textContent()) ===
    "Before the review",
);
const named = await code(page);
await closeHistory(page);

console.log("Compare");
await apply(page, LATER);
await openHistory(page);
await page.locator(".history-item.named .history-open").first().click();
await page.locator(".compare-picture svg").waitFor({ timeout: 30000 });
// No named helper inside: tsx wraps those in `__name()`, which the page lacks.
const marks = await page.evaluate(() =>
  Object.fromEntries(
    ["added", "removed", "changed", "moved"].map((c) => [
      c,
      document.querySelectorAll(`.compare-picture .diff-${c}`).length,
    ]),
  ),
);
check(
  "added, removed, changed and moved are all marked",
  Object.values(marks).every((n) => n > 0),
  JSON.stringify(marks),
);
const legend = (await page.locator(".compare-legend").textContent()) ?? "";
check(
  "the legend counts them in words",
  /added/.test(legend) && /removed/.test(legend),
  legend,
);
await page.screenshot({ path: "e2e-out/history-compare.png" });

await page.getByRole("button", { name: "Code", exact: true }).click();
await page.locator(".compare-code").waitFor({ timeout: 10000 });
check(
  "the text view marks added and removed lines",
  (await page.locator(".compare-code .line-added").count()) > 0 &&
    (await page.locator(".compare-code .line-removed").count()) > 0,
);

console.log("Restore");
await page.getByRole("button", { name: "Restore this version" }).click();
await page.locator(".history-modal").waitFor({ state: "hidden", timeout: 15000 });
check(
  "the canvas holds the restored version",
  (await code(page)) === named,
  (await code(page)).slice(0, 50),
);
await page.locator(".react-flow__pane").click({ position: { x: 600, y: 400 } });
await page.keyboard.press("Control+z");
await page
  .waitForFunction(
    (later) => (window as unknown as TestWindow).__graphTest.store.getState().code === later,
    LATER,
    {
      timeout: 10000,
    },
  )
  .then(
    () => check("Ctrl+Z takes the restore back", true),
    async () => check("Ctrl+Z takes the restore back", false, (await code(page)).slice(0, 50)),
  );
await openHistory(page);
// The list is read from IndexedDB after the dialog opens: wait for the entry
// itself rather than for whichever item lands first.
const keptShown = await page
  .locator(".history-item .history-label", { hasText: "Before a restore" })
  .first()
  .waitFor({ timeout: 15000 })
  .then(() => true)
  .catch(() => false);
const kept = await page.locator(".history-item .history-label").allTextContents();
check("what was on screen before the restore was kept too", keptShown, kept.join(" | "));

console.log("Two versions");
await page.locator(".history-item.named .history-open").first().click();
const pair = page.getByLabel("Compared with");
const later = await pair.locator("option", { hasText: "Before a restore" }).textContent();
await pair.selectOption({ label: later! });
await page.locator(".compare-picture .diff-added").first().waitFor({ timeout: 15000 });
const forward = await page.locator(".compare-legend").textContent();
// The other way round it is the same step in time, and says the same.
await page
  .locator(".history-item", { hasText: "Before a restore" })
  .locator(".history-open")
  .click();
await pair.selectOption({
  label: (await pair.locator("option", { hasText: "Before the review" }).textContent())!,
});
await page.locator(".compare-picture .diff-added").first().waitFor({ timeout: 15000 });
check(
  "compared with each other, from the older to the newer",
  /[1-9]\d* added/.test(forward ?? "") &&
    (await page.locator(".compare-legend").textContent()) === forward,
  forward ?? "",
);
await closeHistory(page);
await apply(page, "classDiagram\n  class Till");
await openHistory(page);
await page.locator(".history-item.named .history-open").first().click();
await page.getByText("different kinds of diagram").waitFor({ timeout: 15000 });
check(
  "of another kind: the older one is shown as it was",
  (await page.locator(".compare-picture svg").textContent())?.includes("Ship it") ?? false,
);
await closeHistory(page);
await apply(page, LATER);

console.log("An import");
await page
  .locator('input[type="file"]')
  .first()
  .setInputFiles(
    new URL("./fixtures/shop.d2", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"),
  );
await page
  .locator(".import-modal")
  .getByRole("button", { name: "Import", exact: true })
  .click();
await page.locator(".import-modal").waitFor({ state: "hidden", timeout: 15000 });
await openHistory(page);
await page.locator(".history-item").first().waitFor({ timeout: 15000 });
await page.locator(".history-item .history-open").first().click();
check(
  "is kept as it came",
  await page
    .getByText("The two are the same.")
    .waitFor({ timeout: 15000 })
    .then(() => true)
    .catch(() => false),
);
await closeHistory(page);
await page.locator(".doc-tab").first().click();

console.log("Reload");
await page.reload();
await ready(page);
await openHistory(page);
await page.locator(".history-item").first().waitFor({ timeout: 15000 });
const after = await page.locator(".history-item .history-label").allTextContents();
check("the history survives a reload", after.includes("Before the review"), after.join(" | "));

console.log("Accessibility (axe, WCAG 2.2 AA)");
const audit = await browser.newContext({
  viewport: { width: 1400, height: 900 },
  bypassCSP: true,
});
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
for (const theme of ["dark", "light"]) {
  const p = await audit.newPage();
  await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
  await p.goto(codeUrl(REVIEWED));
  await ready(p);
  await apply(p, LATER);
  await openHistory(p);
  await p.locator(".history-item").first().waitFor({ timeout: 15000 });
  await p.addScriptTag({ path: axePath });
  const run = () =>
    p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
  await p.locator(".compare-picture svg").waitFor({ timeout: 30000 });
  const dialog = await run();
  check(`version history dialog, ${theme}`, dialog.length === 0, dialog.join(", "));
  await p.close();
}
await audit.close();

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nversion history behaves as described");
process.exit(failed ? 1 : 0);
