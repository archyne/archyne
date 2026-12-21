/**
 * Block diagrams, edited as a grid — in the inspector when nothing on the
 * canvas is picked, and as the editor of a file Mermaid refuses (see
 * e2e-block-canvas for the canvas):
 *
 *   - New… → Block diagram opens one, drawn on the canvas, its blocks in a grid
 *     of its columns, each as wide as it spans, groups holding their own;
 *   - a block picked (by pointer or by keyboard) and its label, shape and
 *     width changed, by its line alone; moved past its neighbour; deleted;
 *   - a block added inside a group, picked to be named; a group's columns;
 *   - an id renamed, its links following; links added, edited, deleted;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-block.mts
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
      (text) => document.querySelector(".react-flow")?.textContent?.includes(text),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".block-editor");
const cell = (page: Page, name: string) =>
  editor(page).locator(".blk-cell", { hasText: name }).first();
const picked = (page: Page) => editor(page).locator(".blk-picked");

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1200 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("block");
  check("New… → Block diagram", await waitCode(page, /^block-beta\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its blocks in a grid", (await editor(page).locator(".blk-cell").count()) === 4);
  const web = (await cell(page, "Web app").boundingBox())!;
  const api = (await cell(page, "API").boundingBox())!;
  check(
    "each as wide as it spans: API two columns to Web app's one",
    Math.abs(api.width - (web.width * 2 + 4)) < 3 && Math.abs(api.y - web.y) < 2,
    `${web.width} / ${api.width}`,
  );
  check(
    "the group spanning all three, its blocks inside",
    (await editor(page).locator(".blk-group .blk-cell").count()) === 2,
  );
  check("the canvas draws it", await drawn(page, "Postgres"));
}

{
  console.log("A block");
  await cell(page, "API").click();
  check(
    "picked, its fields shown",
    (await picked(page).getByLabel("Label").inputValue()) === "API",
  );
  await picked(page).getByLabel("Label").fill("API (v2)");
  await picked(page).getByLabel("Label").blur();
  check(
    "relabelled by its line alone",
    await waitCode(page, /\n {2}web\["Web app"\] api\["API \(v2\)"\]:2\n/),
  );
  await picked(page).getByLabel("Shape").selectOption("hexagon");
  check("reshaped", await waitCode(page, /api\{\{"API \(v2\)"\}\}:2/));
  await picked(page).getByLabel("Width in columns").fill("1");
  await picked(page).getByLabel("Width in columns").blur();
  check("narrowed", await waitCode(page, /api\{\{"API \(v2\)"\}\}\n/), await code(page));
  await picked(page).getByRole("button", { name: "Earlier" }).click();
  check(
    "moved before its neighbour",
    await waitCode(page, /\n {2}api\{\{"API \(v2\)"\}\} web\["Web app"\]\n/),
  );
  check(
    "and still picked where it went",
    (await picked(page).getByLabel("Label").inputValue()) === "API (v2)",
  );
  check("the drawing follows", await drawn(page, "API (v2)"));
}

{
  console.log("From the keyboard");
  await cell(page, "Web app").focus();
  await page.keyboard.press("Enter");
  check(
    "a block is a button: Enter picks it",
    (await picked(page).getByLabel("Label").inputValue()) === "Web app",
  );
}

{
  console.log("Groups");
  await editor(page).getByRole("button", { name: "Group Data, 3 columns wide" }).click();
  await picked(page).getByRole("button", { name: "Add block inside" }).click();
  check(
    "a block added inside, at the end of its grid",
    await waitCode(
      page,
      /db\[\("Postgres"\)\] cache\["Redis"\] new_block\["New block"\]\n {2}end/,
    ),
    await code(page),
  );
  check(
    "and picked, to be named",
    (await picked(page).getByLabel("Label").inputValue()) === "New block",
  );
  await editor(page).getByRole("button", { name: "Group Data, 3 columns wide" }).click();
  await picked(page).getByLabel("Columns", { exact: true }).fill("3");
  await picked(page).getByLabel("Columns", { exact: true }).blur();
  check(
    "the group's columns, first thing in it",
    await waitCode(page, /block:data\["Data"\]:3\n {4}columns 3\n/),
    await code(page),
  );
}

{
  console.log("Ids and links");
  await cell(page, "Postgres").click();
  await picked(page).getByLabel("Id", { exact: true }).fill("postgres");
  await picked(page).getByLabel("Id", { exact: true }).blur();
  check(
    "an id renamed, and the link to it",
    await waitCode(page, /postgres\[\("Postgres"\)\][\s\S]*api --> postgres\n/),
    await code(page),
  );
  await editor(page).getByLabel("Link 1, label").fill("calls");
  await editor(page).getByLabel("Link 1, label").blur();
  check("a link labelled", await waitCode(page, /web -- "calls" --> api\n/));
  await cell(page, "Redis").click();
  await editor(page).getByRole("button", { name: "Add link" }).click();
  check(
    "a link added from the picked block",
    await waitCode(page, /\n {2}cache --> new_block\n/),
    await code(page),
  );
  await editor(page).getByRole("button", { name: "Delete link 3" }).click();
  check("and deleted", await waitCode(page, /^(?![\s\S]*cache --> new_block)/));
  await cell(page, "New block").click();
  await picked(page).getByRole("button", { name: "Delete", exact: true }).click();
  check("a block deleted", await waitCode(page, /^(?![\s\S]*new_block)/));
  check("drawn", await drawn(page, "calls"));
}

await page.screenshot({ path: "e2e-out/block-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("block");
    await editor(p).waitFor({ timeout: 20000 });
    await cell(p, "API").click();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".block-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the grid and fields, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nblock diagrams behave as described");
process.exit(failed ? 1 : 0);
