/**
 * Timelines, edited visually, in a real browser:
 *
 *   - drawn on their axis, left to right and top to bottom, and only
 *     downloaded when one is open;
 *   - grown from the keyboard: Enter a period, Tab an event, Alt+→ to move;
 *   - renamed in place; events and section set in the inspector;
 *   - a section deleted, its periods kept;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-timeline.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const DOC = `timeline
  title Roadmap
  section Discovery
    Q1 : Interviews
  section Delivery
    Q2 : Beta
`;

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
const period = (page: Page, label: string) =>
  page.locator(".react-flow__node-tlperiod", { hasText: label }).first();

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });

{
  console.log("Loaded only when needed");
  const page = await context.newPage();
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.goto(codeUrl("flowchart LR\n  a --> b\n"));
  await ready(page);
  await page.waitForTimeout(800);
  check(
    "a flowchart does not fetch the timeline code",
    !requested.some((u) => /TimelineViews|kinds\/timeline/.test(u)),
  );
  await page.close();
}

const page = await context.newPage();

{
  console.log("Drawn");
  await page.goto(codeUrl(DOC));
  await ready(page);
  await period(page, "Q2").waitFor({ timeout: 20000 });
  check("every period", (await page.locator(".react-flow__node-tlperiod").count()) === 2);
  check("every section", (await page.locator(".react-flow__node-tlsection").count()) === 2);
  check("the title", (await page.locator(".tl-title", { hasText: "Roadmap" }).count()) === 1);
  const q1 = (await period(page, "Q1").boundingBox())!;
  const q2 = (await period(page, "Q2").boundingBox())!;
  check("left to right", q2.x > q1.x && Math.abs(q2.y - q1.y) < 2);
}

{
  console.log("From the keyboard");
  await period(page, "Q1").click();
  await page.keyboard.press("Enter");
  check(
    "Enter adds a period after it",
    await waitCode(page, /Q1 : Interviews\n {4}New period\n/),
  );
  await page
    .locator(".react-flow__node-tlperiod.selected", { hasText: "New period" })
    .waitFor({ timeout: 10000 });
  await page.keyboard.press("Tab");
  check("Tab adds an event to it", await waitCode(page, /New period : New event/));
  await period(page, "Q1").click();
  await page.keyboard.press("Alt+ArrowRight");
  check(
    "Alt+→ moves it later",
    await waitCode(page, /New period : New event\n {4}Q1 : Interviews/),
  );
}

{
  console.log("Rename and inspector");
  await period(page, "Q2").locator(".tl-header").dblclick();
  const field = page.locator(".node-rename");
  await field.waitFor({ timeout: 10000 });
  await field.fill("Q2 2026");
  await page.keyboard.press("Enter");
  check("renamed in place", await waitCode(page, /Q2 2026 : Beta/), await code(page));
  await period(page, "Q2 2026").click();
  const events = page.locator("textarea.label-field");
  await events.fill("Beta\nGeneral availability");
  await events.blur();
  check(
    "events from the inspector",
    await waitCode(page, /Q2 2026 : Beta : General availability/),
  );
}

{
  console.log("Sections");
  await page.locator(".react-flow__node-tlsection", { hasText: "Delivery" }).click();
  await page.keyboard.press("Delete");
  check(
    "deleting a section keeps its periods",
    await waitCode(page, /^(?![\s\S]*Delivery)[\s\S]*Q2 2026 : Beta/),
    await code(page),
  );
}

{
  console.log("Top to bottom");
  const td = await context.newPage();
  await td.goto(codeUrl(DOC.replace("timeline", "timeline TD")));
  await ready(td);
  await period(td, "Q2").waitFor({ timeout: 20000 });
  const a = (await period(td, "Q1").boundingBox())!;
  const b = (await period(td, "Q2").boundingBox())!;
  check("one under the other, on one axis", b.y > a.y && Math.abs(b.x - a.x) < 2);
  await td.close();
}

await page.screenshot({ path: "e2e-out/timeline-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const audit = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    bypassCSP: true,
  });
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(codeUrl(DOC));
    await ready(p);
    await period(p, "Q2").waitFor({ timeout: 20000 });
    await period(p, "Q1").click();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`no violations, ${theme}`, violations.length === 0, violations.join(", "));
    await p.close();
  }
  await audit.close();
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ntimelines behave as described");
process.exit(failed ? 1 : 0);
