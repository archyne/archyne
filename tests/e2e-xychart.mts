/**
 * XY charts, their data edited as a table beside Mermaid's drawing:
 *
 *   - New… → XY chart opens one, drawn read-only, its data in the table;
 *   - a cell changes its series' line and nothing else, Enter goes down a
 *     column, and the drawing follows;
 *   - rows and series added, moved, removed; a series turned into a line;
 *   - a table pasted from a spreadsheet replaces the data;
 *   - axes, range and orientation set;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-xychart.mts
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
const editor = (page: Page) => page.locator(".xy-editor");

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("xychart");
  check("New… → XY chart", await waitCode(page, /^xychart-beta\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("a row per category", (await editor(page).locator("tbody tr").count()) === 6);
  check("a column per series", (await editor(page).locator(".xy-series-name").count()) === 2);
  check("Mermaid draws it", await drawn(page, "Monthly sales"));
}

{
  console.log("Cells");
  const cell = editor(page).getByLabel("Revenue, Feb");
  await cell.fill("29,5");
  await page.keyboard.press("Enter");
  check(
    "a value, decimal comma and all",
    await waitCode(page, /bar "Revenue" \[22, 29\.5, 35/),
  );
  check(
    "and nothing else",
    (await code(page)).includes('line "Target" [25, 28, 31, 34, 37, 40]'),
  );
  check(
    "Enter goes down the column",
    (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) ===
      "Revenue, Mar",
  );
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  check("and typing there replaces its value", await waitCode(page, /\[22, 29\.5, 0, 31/));
  const cat = editor(page).getByLabel("Category 1");
  await cat.fill("January (est.)");
  await cat.blur();
  check(
    "a category, quoted for Mermaid",
    await waitCode(page, /x-axis \["January \(est\.\)", Feb/),
  );
  check("the drawing follows", await drawn(page, "January (est.)"));
}

{
  console.log("Rows and series");
  await editor(page).getByRole("button", { name: "Add row" }).click();
  check(
    "a row at the end, 0 in every series",
    await waitCode(page, /Jun, New\][\s\S]*50, 0\][\s\S]*40, 0\]/),
  );
  await editor(page).getByRole("button", { name: "Move New up" }).click();
  check(
    "moved up, its values with it",
    await waitCode(page, /May, New, Jun\][\s\S]*42, 0, 50\]/),
  );
  await editor(page).getByRole("button", { name: "Delete New" }).click();
  check("and deleted", await waitCode(page, /^(?![\s\S]*New\b)/));
  await editor(page).getByRole("button", { name: "Add line" }).click();
  check(
    "a line series, one value per row",
    await waitCode(page, /\n {2}line \[0, 0, 0, 0, 0, 0\]\n$/),
  );
  await editor(page).getByLabel("Name of series 3").fill("Last year");
  await editor(page).getByLabel("Name of series 3").blur();
  check("named", await waitCode(page, /line "Last year" \[0, 0/));
  await editor(page).getByLabel("Kind of Last year").selectOption("bar");
  check("turned into bars", await waitCode(page, /\n {2}bar "Last year" \[/));
  await editor(page).getByRole("button", { name: "Remove Last year" }).click();
  check("and removed", await waitCode(page, /^(?![\s\S]*Last year)/));
}

{
  console.log("Pasted");
  await editor(page).getByRole("button", { name: "Paste data…" }).click();
  await editor(page)
    .getByLabel("A table from a spreadsheet or CSV")
    .fill("Quarter\tSales\tCosts\nQ1\t10\t4\nQ2\t12,5\t5\nQ3\t9\t6\n");
  check(
    "counted before it is used",
    (await editor(page).locator(".xy-paste-hint").textContent())!.startsWith(
      "3 rows and 2 series",
    ),
  );
  await editor(page).getByRole("button", { name: "Replace data" }).click();
  check(
    "replaces the data, each series keeping its kind",
    await waitCode(
      page,
      /x-axis \[Q1, Q2, Q3\]\n[\s\S]*bar "Sales" \[10, 12\.5, 9\]\n {2}line "Costs" \[4, 5, 6\]\n$/,
    ),
    await code(page),
  );
  check("the drawing follows", await drawn(page, "Q3"));
}

{
  console.log("Axes and orientation");
  const yMax = editor(page).getByLabel("Y axis to");
  await yMax.fill("20");
  await yMax.blur();
  check("the y range", await waitCode(page, /y-axis "Revenue \(k€\)" 0 --> 20\n/));
  const xTitle = editor(page).getByLabel("X axis title");
  await xTitle.fill("Quarter");
  await xTitle.blur();
  check("the x title", await waitCode(page, /x-axis "Quarter" \[Q1, Q2, Q3\]/));
  await editor(page).getByLabel("Horizontal").check();
  check("horizontal", await waitCode(page, /^xychart-beta horizontal\n/));
}

await page.screenshot({ path: "e2e-out/xychart-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 1000 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(`${BASE}/`);
    await ready(p);
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("xychart");
    await editor(p).waitFor({ timeout: 20000 });
    await editor(p).getByRole("button", { name: "Paste data…" }).click();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".xy-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the table, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nXY charts behave as described");
process.exit(failed ? 1 : 0);
