/**
 * Radar charts, edited on a radar beside Mermaid's drawing of them:
 *
 *   - New… → Radar chart opens one, drawn read-only, a curve's points on
 *     the radar and every value in the table;
 *   - a point dragged along its axis is written at the value it was let go
 *     at; arrow keys, Home and End move a focused point; let go where it
 *     was, nothing is written;
 *   - values, axes and curves typed, added and removed; a table pasted;
 *   - the scale and rings set;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-radar.mts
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
  __graphTest: { ready(): boolean; store: { getState(): { code: string; canUndo: boolean } } };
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
const editor = (page: Page) => page.locator(".radar-editor");
const handle = (page: Page, name: string) =>
  editor(page).getByRole("slider", { name, exact: true });

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("radar");
  check("New… → Radar chart", await waitCode(page, /^radar-beta\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check(
    "a point per axis on the radar",
    (await editor(page).getByRole("slider").count()) === 5,
  );
  check(
    "each a slider with its value",
    (await handle(page, "Model A, Speed").getAttribute("aria-valuenow")) === "8",
  );
  check("the table, an axis to a row", (await editor(page).locator("tbody tr").count()) === 5);
  check("Mermaid draws it", await drawn(page, "Model A"));
}

{
  console.log("On the radar");
  // Speed points straight up: drag its point to half way, value 5 of 10.
  const plot = (await editor(page).locator(".rd-plot").boundingBox())!;
  const dot = (await handle(page, "Model A, Speed").locator(".rd-dot").boundingBox())!;
  const centre = { x: plot.x + plot.width / 2, y: plot.y + plot.height / 2 };
  const scale = plot.width / 260;
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.mouse.down();
  await page.mouse.move(centre.x, centre.y - 92 * scale * 0.5, { steps: 8 });
  await page.mouse.up();
  check(
    "a point dragged along its axis is written there",
    await waitCode(page, /curve a\["Model A"\]\{5, 6, 9, 5, 4\}/),
    await code(page),
  );
  const before = await code(page);
  const box = (await handle(page, "Model A, Battery").locator(".rd-dot").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  check("let go where it was, nothing is written", (await code(page)) === before);
  await handle(page, "Model A, Battery").focus();
  await page.keyboard.press("ArrowUp");
  check("↑ a step up", await waitCode(page, /\{5, 6\.1, 9, 5, 4\}/), await code(page));
  await handle(page, "Model A, Battery").focus();
  await page.keyboard.press("End");
  check("End to the top of the scale", await waitCode(page, /\{5, 10, 9, 5, 4\}/));
  await editor(page).getByRole("button", { name: "Model B", exact: true }).click();
  check(
    "another curve picked, its points on the radar",
    (await handle(page, "Model B, Battery").getAttribute("aria-valuenow")) === "9",
  );
}

{
  console.log("The table");
  const cell = editor(page).getByRole("textbox", { name: "Model B, Price" });
  await cell.fill("7,5");
  await cell.blur();
  check("a value typed, decimal comma and all", await waitCode(page, /\{6, 9, 6, 8, 7\.5\}/));
  const axis = editor(page).getByLabel("Axis 4");
  await axis.fill("Weight (light)");
  await axis.blur();
  check("an axis renamed", await waitCode(page, /weight\["Weight \(light\)"\]/));
  await editor(page).getByRole("button", { name: "Add axis" }).click();
  check(
    "an axis added, a 0 for it in every curve",
    await waitCode(
      page,
      /new_axis\["New axis"\]\n[\s\S]*\{5, 10, 9, 5, 4, 0\}\n[\s\S]*7\.5, 0\}/,
    ),
    await code(page),
  );
  await editor(page).getByRole("button", { name: "Delete New axis" }).click();
  check("and removed", await waitCode(page, /^(?![\s\S]*new_axis)/));
  await editor(page).getByRole("button", { name: "Add curve" }).click();
  check(
    "a curve added",
    await waitCode(page, /\n {2}curve new_curve\["New curve"\]\{0, 0, 0, 0, 0\}\n/),
  );
  await editor(page).getByRole("button", { name: "Remove New curve" }).click();
  check("and removed", await waitCode(page, /^(?![\s\S]*new_curve)/));
  check("the drawing follows", await drawn(page, "Weight (light)"));
}

{
  console.log("Scale and paste");
  const max = editor(page).getByLabel("To", { exact: true });
  await max.fill("12");
  await max.blur();
  check("the scale", await waitCode(page, /\n {2}max 12\n/));
  await editor(page).getByLabel("Rings drawn as").selectOption("polygon");
  check("polygon rings", await waitCode(page, /graticule polygon/));
  check(
    "drawn on the radar too",
    (await editor(page).locator("polygon.rd-ring").count()) === 5,
  );
  await editor(page).getByRole("button", { name: "Paste data…" }).click();
  await editor(page)
    .getByLabel("A table from a spreadsheet or CSV")
    .fill("Skill\tAna\tBo\nSpeed\t3\t4\nPower\t5\t2,5\nCare\t4\t4\n");
  await editor(page).getByRole("button", { name: "Replace data" }).click();
  check(
    "a pasted table replaces axes and curves",
    await waitCode(
      page,
      /axis speed\["Speed"\], power\["Power"\], care\["Care"\]\n {2}curve ana\["Ana"\]\{3, 5, 4\}\n {2}curve bo\["Bo"\]\{4, 2\.5, 4\}\n/,
    ),
    await code(page),
  );
  check("the drawing follows", await drawn(page, "Ana"));
}

await page.screenshot({ path: "e2e-out/radar-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("radar");
    await editor(p).waitFor({ timeout: 20000 });
    await handle(p, "Model A, Speed").focus();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".radar-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the radar and table, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nradar charts behave as described");
process.exit(failed ? 1 : 0);
