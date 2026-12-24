/**
 * Gantt charts, edited as a task list beside Mermaid's drawing of them:
 *
 *   - New… → Gantt chart opens one, drawn on the canvas, its tasks listed in
 *     the panel with nothing picked;
 *   - a task's fields change its line and nothing else, and the canvas
 *     follows;
 *   - tasks are added, moved and deleted; the title is set;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-gantt.mts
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
  __graphTest: { ready(): boolean; store: { getState(): { code: string } } };
};
const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
const code = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).__graphTest.store.getState().code);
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
const task = (page: Page, name: string) =>
  page.locator(".gantt-task", { has: page.locator(".gantt-name", { hasText: name }) }).first();
const open = async (page: Page, name: string) => {
  const row = task(page, name);
  if ((await row.getAttribute("class"))?.includes("open")) return row;
  await row.locator(".gantt-summary").click();
  await row.locator(".gantt-fields").waitFor({ timeout: 5000 });
  return row;
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("gantt");
  check("New… → Gantt chart", await waitCode(page, /^gantt\n/));
  await page.locator(".gantt-editor").waitFor({ timeout: 20000 });
  check("its tasks are listed", (await page.locator(".gantt-task").count()) === 4);
  await page.locator(".react-flow .gnc-task").first().waitFor({ timeout: 20000 });
  check("drawn on the canvas", (await page.locator(".react-flow .gnc-task").count()) === 4);
}

{
  console.log("Editing a task");
  const design = await open(page, "Design");
  const end = design.getByLabel("Duration or end");
  await end.fill("6d");
  await end.blur();
  check("its line changes", await waitCode(page, /\n {4}Design :active, d1, after r1, 6d\n/));
  check(
    "and nothing else",
    (await code(page)).includes("    Research :done, r1, 2026-01-05, 5d\n"),
  );
  await (await open(page, "Design")).getByLabel("Critical").check();
  check("tags too", await waitCode(page, /Design :active, crit, d1, after r1, 6d/));
  await (await open(page, "Design")).getByLabel("Status").selectOption("done");
  check("and status", await waitCode(page, /Design :crit, done, d1/));
}

{
  console.log("Tasks and title");
  await page.locator(".gantt-section").nth(1).getByRole("button", { name: "Add task" }).click();
  check(
    "a task is added at the end of its section",
    await waitCode(page, /Launch[^\n]*\n {4}New task :1d\n$/),
  );
  await (await open(page, "New task")).getByRole("button", { name: "Move up" }).click();
  check("and moved up", await waitCode(page, /New task :1d\n {4}Launch/));
  await (await open(page, "New task")).getByRole("button", { name: "Delete task" }).click();
  check("and deleted", await waitCode(page, /^(?![\s\S]*New task)/));
  const title = page.locator(".gantt-editor").getByLabel("Title");
  await title.fill("Launch plan");
  await title.blur();
  check("the title is set", await waitCode(page, /title Launch plan/));
  const drawnTitle = await page
    .waitForFunction(
      () =>
        document.querySelector(".react-flow .gnc-chart")?.textContent?.includes("Launch plan"),
      undefined,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
  check("and the drawing follows", drawnTitle);
}

await page.screenshot({ path: "e2e-out/gantt-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    // A clean context for each: the one before left a gantt chart as the open
    // document, and `ready()` waits for canvas nodes a gantt chart has none of.
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 900 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(`${BASE}/`);
    await ready(p);
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("gantt");
    await p.locator(".gantt-editor").waitFor({ timeout: 20000 });
    await p.locator(".gantt-summary").first().click();
    await p.locator(".gantt-fields").waitFor({ timeout: 5000 });
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".gantt-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the task list, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ngantt charts behave as described");
process.exit(failed ? 1 : 0);
