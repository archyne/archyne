/**
 * Treemaps, edited as the outline they are written as, beside Mermaid's
 * drawing:
 *
 *   - New… → Treemap opens one, drawn read-only, its parts as rows as deep as
 *     they nest, a section showing the total of what it holds;
 *   - a part renamed and revalued in its row, by its line alone;
 *   - from the keyboard, like an outliner: Enter adds a part after, Alt with
 *     the arrows moves it earlier, out of its section and back in, keeping
 *     what was typed;
 *   - the picked row's buttons: a part added inside a leaf takes its value;
 *     a part deleted with what it holds;
 *   - rows indented under a leaf, reported with their fix; spaces after a
 *     line, which Mermaid refuses, removed;
 *   - a style added to the picked part, and removed with every mention;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-treemap.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

type TestWindow = {
  __graphTest: {
    ready(): boolean;
    store: { getState(): { code: string; applyCode(code: string): Promise<void> } };
  };
};
const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
const code = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).__graphTest.store.getState().code);
const load = (page: Page, text: string) =>
  page.evaluate(
    (text) => (window as unknown as TestWindow).__graphTest.store.getState().applyCode(text),
    text,
  );
const waitCode = (page: Page, test: RegExp) =>
  page
    .waitForFunction(
      (src) =>
        new RegExp(src).test(
          (window as unknown as TestWindow).__graphTest.store.getState().code,
        ),
      test.source,
      { timeout: 10000 },
    )
    .then(() => true)
    .catch(() => false);
const drawn = (page: Page, text: string) =>
  page
    .waitForFunction(
      (text) => document.querySelector(".read-only-preview svg")?.textContent?.includes(text),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".treemap-editor");
/** The row whose name is `name` now, as typed — not as first rendered. */
const at = (page: Page, name: string) =>
  editor(page)
    .locator(".tm-name")
    .evaluateAll(
      (els, name) => els.findIndex((e) => (e as HTMLInputElement).value === name),
      name,
    );
const row = async (page: Page, name: string) =>
  editor(page)
    .locator(".tm-row")
    .nth(await at(page, name));
const nameOf = async (page: Page, name: string) =>
  editor(page)
    .locator(".tm-name")
    .nth(await at(page, name));
const focusedValue = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value ?? "");

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1200 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("treemap");
  check("New… → Treemap", await waitCode(page, /^treemap-beta\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its parts as rows", (await editor(page).locator(".tm-row").count()) === 11);
  const home = (await (await nameOf(page, "Home")).boundingBox())!;
  const power = (await (await nameOf(page, "Power")).boundingBox())!;
  check("as deep as they nest", power.x - home.x > 25, `${home.x} / ${power.x}`);
  check(
    "a section shows the total of what it holds",
    (await (await row(page, "Home")).locator(".tm-total").textContent())?.replace(/\D/g, "") ===
      "1320",
  );
  check("Mermaid draws it", await drawn(page, "Groceries"));
}

{
  console.log("A part, in its row");
  await (await nameOf(page, "Rent")).fill("Mortgage");
  await (await nameOf(page, "Mortgage")).blur();
  check(
    "renamed by its line alone",
    await waitCode(page, /\n {4}"Mortgage": 1200\n {4}"Bills"\n/),
  );
  await (await row(page, "Groceries")).locator(".tm-value").fill("450");
  await (await row(page, "Groceries")).locator(".tm-value").blur();
  check("revalued", await waitCode(page, /"Groceries": 450\n/));
  await page.waitForTimeout(300);
  check(
    "and its section's total follows",
    (await (await row(page, "Food")).locator(".tm-total").textContent())?.replace(/\D/g, "") ===
      "600",
  );
}

{
  console.log("From the keyboard");
  await (await nameOf(page, "Eating out")).focus();
  await page.keyboard.press("Enter");
  check(
    "Enter adds a part after, worth what the one before is",
    await waitCode(page, /"Eating out": 150\n {4}"New part": 150\n"Leisure"/),
    await code(page),
  );
  await page.waitForTimeout(200);
  check("its name focused, to be typed over", (await focusedValue(page)) === "New part");
  await page.keyboard.type("Snacks");
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑ moves it earlier, with what was typed",
    await waitCode(page, /"Groceries": 450\n {4}"Snacks": 150\n {4}"Eating out"/),
    await code(page),
  );
  await page.waitForTimeout(200);
  check("and it keeps the focus", (await focusedValue(page)) === "Snacks");
  await page.keyboard.press("Alt+ArrowLeft");
  check(
    "Alt+← moves it out of its section, after it",
    await waitCode(page, /"Eating out": 150\n"Snacks": 150\n"Leisure"/),
    await code(page),
  );
  await page.waitForTimeout(200);
  await page.keyboard.press("Alt+ArrowRight");
  check(
    "Alt+→ moves it back in, as the section's last part",
    await waitCode(page, /"Eating out": 150\n {4}"Snacks": 150\n"Leisure"/),
    await code(page),
  );
  check("drawn", await drawn(page, "Snacks"));
}

{
  console.log("The picked row's buttons");
  await (await nameOf(page, "Travel")).click();
  await editor(page).getByRole("button", { name: "Add inside" }).click();
  check(
    "a part added inside a leaf takes its value",
    await waitCode(page, /\n {4}"Travel"\n {8}"New part": 300\n/),
    await code(page),
  );
  await page.waitForTimeout(200);
  await page.keyboard.type("Flights");
  await page.keyboard.press("Tab");
  check("and is named", await waitCode(page, /"Flights": 300\n/), await code(page));
  await (await nameOf(page, "Books")).click();
  await editor(page).getByRole("button", { name: "Delete", exact: true }).click();
  check("a part deleted", await waitCode(page, /^(?![\s\S]*Books)/));
  await (await nameOf(page, "Bills")).click();
  await editor(page).getByRole("button", { name: "Delete", exact: true }).click();
  check("with what it holds", await waitCode(page, /^(?![\s\S]*(Bills|Power|Internet))/));
}

{
  console.log("Problems");
  await load(page, `treemap-beta\n"A"\n    "leaf": 5\n        "under": 1\n`);
  await editor(page).locator(".tm-warning").waitFor({ timeout: 10000 });
  await editor(page).getByRole("button", { name: "Make “leaf” a section" }).click();
  check(
    "rows under a leaf: it becomes a section",
    await waitCode(page, /\n {4}"leaf"\n {8}"under": 1\n/),
    await code(page),
  );
  await load(page, `treemap-beta\n"A"   \n    "b": 5 \n`);
  await editor(page).getByRole("button", { name: "Remove them" }).waitFor({ timeout: 10000 });
  check("spaces after a line: the editor stays open", true);
  await editor(page).getByRole("button", { name: "Remove them" }).click();
  check("and they are removed", await waitCode(page, /^treemap-beta\n"A"\n {4}"b": 5\n$/));
  check("so Mermaid draws it", await drawn(page, "b"));
}

{
  console.log("Styles");
  await (await nameOf(page, "b")).click();
  await editor(page).getByRole("button", { name: "Add style" }).click();
  check(
    "a style added, the picked part in it",
    await waitCode(page, /"b": 5:::highlight\nclassDef highlight fill:#e45756\n/),
    await code(page),
  );
  await editor(page).getByLabel("Style 1, name").fill("hot");
  await editor(page).getByLabel("Style 1, name").blur();
  check("renamed, the part following", await waitCode(page, /"b": 5:::hot\nclassDef hot /));
  await editor(page).getByRole("button", { name: "Delete style 1" }).click();
  check(
    "removed with every mention",
    await waitCode(page, /^treemap-beta\n"A"\n {4}"b": 5\n$/),
    await code(page),
  );
}

await page.screenshot({ path: "e2e-out/treemap-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 1200 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(`${BASE}/`);
    await ready(p);
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("treemap");
    await editor(p).waitFor({ timeout: 20000 });
    await (await nameOf(p, "Rent")).click();
    await editor(p).getByRole("button", { name: "Add style" }).click();
    await editor(p).locator(".tm-style").waitFor();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".treemap-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the outline and styles, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ntreemaps behave as described");
process.exit(failed ? 1 : 0);
