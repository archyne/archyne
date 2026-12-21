/**
 * User journeys, edited as their sections and tasks beside Mermaid's drawing:
 *
 *   - New… → User journey opens one, drawn read-only, its tasks in the panel;
 *   - a task's score picked from five faces, by pointer and by the arrow
 *     keys; its line alone rewritten, and the drawing follows;
 *   - actors added as chips — several in a row without leaving the field —
 *     removed, and renamed once for every task;
 *   - each actor's journey and average shown;
 *   - tasks and sections added, moved and deleted;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-journey.mts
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
const drawn = (page: Page, text: string) =>
  page
    .waitForFunction(
      (text) => document.querySelector(".read-only-preview svg")?.textContent?.includes(text),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".journey-editor");
const task = (page: Page, name: string) =>
  editor(page).locator(".jr-task", {
    has: page.locator(`input.jr-task-name[value="${name}"]`),
  });
const average = (page: Page, actor: string) =>
  editor(page)
    .locator(".jr-actor", { has: page.getByLabel(`Name of ${actor}`, { exact: true }) })
    .locator(".jr-average")
    .textContent();

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("journey");
  check("New… → User journey", await waitCode(page, /^journey\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its tasks are listed", (await editor(page).locator(".jr-task").count()) === 5);
  check(
    "each with its score picked",
    await task(page, "Look for oat milk").getByRole("radio", { name: "2, bad" }).isChecked(),
  );
  check("Mermaid draws it", await drawn(page, "Look for oat milk"));
}

{
  console.log("Scores");
  await task(page, "Look for oat milk").getByRole("radio", { name: "5, very good" }).click();
  check("a face picked", await waitCode(page, /\n {4}Look for oat milk: 5: Customer\n/));
  check("and nothing else", (await code(page)).includes("    Open the app: 4: Customer\n"));
  await task(page, "Look for oat milk").getByRole("radio", { name: "5, very good" }).focus();
  await page.keyboard.press("ArrowLeft");
  check(
    "the arrow keys move along the faces",
    await waitCode(page, /Look for oat milk: 4: Customer/),
  );
}

{
  console.log("Actors");
  const add = editor(page).getByLabel("Add an actor to Make the coffee");
  await add.fill("Manager");
  await page.keyboard.press("Enter");
  check("an actor added", await waitCode(page, /Make the coffee: 4: Barista, Manager\n/));
  check(
    "the field keeps the focus for the next",
    (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) ===
      "Add an actor to Make the coffee",
  );
  await page.keyboard.type("Customer");
  await page.keyboard.press("Enter");
  check(
    "and the next",
    await waitCode(page, /Make the coffee: 4: Barista, Manager, Customer\n/),
    await code(page),
  );
  await editor(page)
    .getByRole("button", { name: "Remove Manager from Make the coffee" })
    .click();
  check("one removed", await waitCode(page, /Make the coffee: 4: Barista, Customer\n/));
  const rename = editor(page).getByLabel("Name of Customer", { exact: true });
  await rename.fill("Guest");
  await rename.blur();
  check(
    "renamed once, in every task",
    await waitCode(
      page,
      /^(?![\s\S]*Customer)[\s\S]*Open the app: 4: Guest\n[\s\S]*Pay: 3: Guest, Bank\n/,
    ),
    await code(page),
  );
  check("each actor's average", (await average(page, "Guest"))?.trim() === "4");
  check("the drawing follows", await drawn(page, "Guest"));
}

{
  console.log("Tasks and sections");
  await editor(page)
    .locator(".jr-section")
    .nth(1)
    .getByRole("button", { name: "Add task" })
    .click();
  check(
    "a task after the section's last, with its actors",
    await waitCode(
      page,
      /Make the coffee: 4: Barista, Guest\n {4}New task: 3: Barista, Guest\n/,
    ),
    await code(page),
  );
  await editor(page).getByRole("button", { name: "Move New task up" }).click();
  check("moved up", await waitCode(page, /New task: 3: Barista, Guest\n {4}Make the coffee/));
  await editor(page).getByRole("button", { name: "Delete New task" }).click();
  check("and deleted", await waitCode(page, /^(?![\s\S]*New task)/));
  await editor(page).getByRole("button", { name: "Add section" }).click();
  check(
    "a section at the end",
    await waitCode(page, /\n {2}section New section\n {4}New task: 3/),
  );
  await editor(page)
    .getByRole("button", { name: "Delete section New section and its tasks" })
    .click();
  check(
    "deleted with its tasks",
    await waitCode(page, /^(?![\s\S]*New section)(?![\s\S]*New task)/),
  );
}

await page.screenshot({ path: "e2e-out/journey-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 1100 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(`${BASE}/`);
    await ready(p);
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("journey");
    await editor(p).waitFor({ timeout: 20000 });
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".journey-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the journey editor, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nuser journeys behave as described");
process.exit(failed ? 1 : 0);
