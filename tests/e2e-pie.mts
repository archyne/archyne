/**
 * Pie charts, edited as a table of slices beside Mermaid's drawing of them:
 *
 *   - New… → Pie chart opens one, drawn read-only, its slices in the panel
 *     with their shares;
 *   - a slice's label or value changes its line and nothing else, and the
 *     drawing follows;
 *   - slices are added, moved, deleted and sorted; rows pasted from a
 *     spreadsheet replace them; the title and showData are set;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-pie.mts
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
const editor = (page: Page) => page.locator(".pie-editor");
const labels = (page: Page) =>
  editor(page)
    .locator(".pie-label")
    .evaluateAll((inputs) => inputs.map((i) => (i as HTMLInputElement).value));

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("pie");
  check("New… → Pie chart", await waitCode(page, /^pie showData\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its slices are listed", (await page.locator(".pie-slice").count()) === 4);
  check(
    "each with its share",
    (await page.locator(".pie-slice").nth(1).locator(".pie-percent").textContent()) === "50%",
  );
  check("and the total", (await page.locator(".pie-total strong").textContent()) === "44");
  check("Mermaid draws it", await drawn(page, "Building"));
}

{
  console.log("Editing a slice");
  const value = editor(page).getByLabel("Value of Support");
  await value.fill("8");
  await value.blur();
  check("its line changes", await waitCode(page, /\n {2}"Support" : 8\n/));
  check(
    "and nothing else",
    (await code(page)).includes('  "Meetings" : 12\n  "Building" : 22\n'),
  );
  const label = editor(page).locator(".pie-label").nth(0);
  await label.fill('Meetings "sync"');
  await label.blur();
  check(
    "a label with quotes stays readable",
    await waitCode(page, /\n {2}'Meetings "sync"' : 12\n/),
  );
  check("and the drawing follows", await drawn(page, 'Meetings "sync"'));
}

{
  console.log("The list");
  await editor(page).getByRole("button", { name: "Add slice" }).click();
  check(
    "a slice is added at the end",
    await waitCode(page, /"Support" : 8\n {2}"New slice" : 10\n$/),
  );
  await editor(page).getByRole("button", { name: "Move New slice up" }).click();
  check("and moved up", await waitCode(page, /"New slice" : 10\n {2}"Support" : 8\n$/));
  await editor(page).getByRole("button", { name: "Delete New slice" }).click();
  check("and deleted", await waitCode(page, /^(?![\s\S]*New slice)/));
  await editor(page).getByRole("button", { name: "Sort by size" }).click();
  await waitCode(page, /title[^\n]*\n {2}"Building"/);
  check(
    "sorted largest first",
    JSON.stringify(await labels(page)) ===
      JSON.stringify(["Building", 'Meetings "sync"', "Support", "Reviews"]),
    JSON.stringify(await labels(page)),
  );
}

{
  console.log("Pasted rows");
  await editor(page).getByRole("button", { name: "Paste data…" }).click();
  await editor(page)
    .getByLabel("Rows from a spreadsheet or CSV")
    .fill("Animal\tCount\nDogs\t386\nCats\t85,5\n");
  check(
    "are counted before they are used",
    (await editor(page).locator(".pie-paste-hint").textContent())!.startsWith("2 rows"),
  );
  await editor(page).getByRole("button", { name: "Replace slices" }).click();
  check(
    "and replace every slice, heading row left out",
    await waitCode(page, /title [^\n]*\n {2}"Dogs" : 386\n {2}"Cats" : 85\.5\n$/),
    await code(page),
  );
  check("the drawing follows", await drawn(page, "Dogs"));
}

{
  console.log("Title and values");
  const title = editor(page).getByLabel("Title");
  await title.fill("Pets");
  await title.blur();
  check("the title is set", await waitCode(page, /\n {2}title Pets\n/));
  await editor(page).getByLabel("Show values beside labels").uncheck();
  check("showData off", await waitCode(page, /^pie\n/));
  check("the drawing follows", await drawn(page, "Pets"));
}

await page.screenshot({ path: "e2e-out/pie-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    // A clean context for each, as for the gantt chart: `ready()` waits for
    // canvas nodes a pie chart has none of.
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 900 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(`${BASE}/`);
    await ready(p);
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("pie");
    await editor(p).waitFor({ timeout: 20000 });
    await editor(p).getByRole("button", { name: "Paste data…" }).click();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".pie-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the slice table, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\npie charts behave as described");
process.exit(failed ? 1 : 0);
