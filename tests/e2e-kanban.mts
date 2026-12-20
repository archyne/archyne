/**
 * Kanban boards, edited visually, in a real browser:
 *
 *   - drawn as columns of cards, and only downloaded when one is open;
 *   - a card dragged to another column, and to another place in its own;
 *   - grown and moved from the keyboard: Enter a card, Alt+arrows to move;
 *   - renamed in place; priority, assignee and column set in the inspector;
 *   - a column deleted with its cards;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-kanban.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const DOC = `kanban
  Todo
    [Write the brief]
    [Book the venue]
  [In progress]
    [Design the poster]@{ assigned: 'Ana' }
  Done
    [Pick a date]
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
const card = (page: Page, label: string) =>
  page.locator(".react-flow__node-kbcard", { hasText: label }).first();
const column = (page: Page, label: string) =>
  page.locator(".react-flow__node-kbcolumn", { hasText: label }).first();

/** Press on a card's middle, and let it go with its middle at (x, y). */
async function drag(page: Page, label: string, x: number, y: number) {
  const box = (await card(page, label).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await page.mouse.up();
}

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
    "a flowchart does not fetch the kanban code",
    !requested.some((u) => /KanbanViews|kinds\/kanban/.test(u)),
  );
  await page.close();
}

const page = await context.newPage();

{
  console.log("Drawn");
  await page.goto(codeUrl(DOC));
  await ready(page);
  await card(page, "Pick a date").waitFor({ timeout: 20000 });
  check("every column", (await page.locator(".react-flow__node-kbcolumn").count()) === 3);
  check("every card", (await page.locator(".react-flow__node-kbcard").count()) === 4);
  const todo = (await column(page, "Todo").boundingBox())!;
  const doing = (await column(page, "In progress").boundingBox())!;
  check(
    "columns side by side",
    doing.x > todo.x + todo.width && Math.abs(doing.y - todo.y) < 2,
  );
  const brief = (await card(page, "Write the brief").boundingBox())!;
  const venue = (await card(page, "Book the venue").boundingBox())!;
  check(
    "cards stacked inside their column",
    venue.y > brief.y + brief.height &&
      brief.x > todo.x &&
      brief.x + brief.width < todo.x + todo.width,
  );
  check(
    "the column counts its cards",
    (await column(page, "Todo").locator(".kb-count").textContent()) === "2",
  );
  check(
    "a card shows its assignee",
    (await card(page, "Design the poster").locator(".kb-card-meta").textContent())!.includes(
      "Ana",
    ),
  );
}

{
  console.log("Dragged");
  const doing = (await column(page, "In progress").boundingBox())!;
  const poster = (await card(page, "Design the poster").boundingBox())!;
  await drag(page, "Write the brief", doing.x + doing.width / 2, poster.y + poster.height + 30);
  check(
    "to another column, below the card there",
    await waitCode(
      page,
      /\[In progress\]\n {4}\[Design the poster\][^\n]*\n {4}\[Write the brief\]/,
    ),
    await code(page),
  );
  // It is laid back into its column, not left where the pointer let it go.
  await page.waitForTimeout(300);
  const brief = (await card(page, "Write the brief").boundingBox())!;
  const posterNow = (await card(page, "Design the poster").boundingBox())!;
  check(
    "and laid out there",
    Math.abs(brief.x - posterNow.x) < 2 && brief.y > posterNow.y + posterNow.height,
  );
  check(
    "both columns recount",
    (await column(page, "Todo").locator(".kb-count").textContent()) === "1" &&
      (await column(page, "In progress").locator(".kb-count").textContent()) === "2",
  );
  const top = (await card(page, "Design the poster").boundingBox())!;
  await drag(page, "Write the brief", top.x + top.width / 2, top.y + 4);
  check(
    "to another place in its own column",
    await waitCode(page, /\[In progress\]\n {4}\[Write the brief\]\n {4}\[Design the poster\]/),
    await code(page),
  );
  const before = await code(page);
  const venue = (await card(page, "Book the venue").boundingBox())!;
  await drag(
    page,
    "Book the venue",
    venue.x + venue.width / 2 + 20,
    venue.y + venue.height / 2 + 6,
  );
  await page.waitForTimeout(500);
  const after = (await card(page, "Book the venue").boundingBox())!;
  check(
    "let go where it was: back in place, the text unchanged",
    (await code(page)) === before &&
      Math.abs(after.x - venue.x) < 2 &&
      Math.abs(after.y - venue.y) < 2,
  );
}

{
  console.log("From the keyboard");
  await card(page, "Pick a date").click();
  await page.keyboard.press("Enter");
  check(
    "Enter adds a card after it",
    await waitCode(page, /\[Pick a date\]\n {4}\[New card\]\n/),
  );
  await page
    .locator(".react-flow__node-kbcard.selected", { hasText: "New card" })
    .waitFor({ timeout: 10000 });
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑ moves it up",
    await waitCode(page, /Done\n {4}\[New card\]\n {4}\[Pick a date\]/),
  );
  await page.keyboard.press("Alt+ArrowLeft");
  check(
    "Alt+← moves it to the column before",
    await waitCode(page, /\[In progress\]\n {4}\[New card\]/),
    await code(page),
  );
}

{
  console.log("Rename and inspector");
  await card(page, "New card").dblclick();
  const field = page.locator(".node-rename");
  await field.waitFor({ timeout: 10000 });
  await field.fill("Print the flyers");
  await page.keyboard.press("Enter");
  check("renamed in place", await waitCode(page, /\[Print the flyers\]/), await code(page));
  await card(page, "Print the flyers").click();
  await page.getByLabel("Priority").selectOption("Very High");
  check(
    "priority from the inspector",
    await waitCode(page, /\[Print the flyers\]@\{ priority: 'Very High' \}/),
    await code(page),
  );
  const assignee = page.getByLabel("Assigned to", { exact: true });
  await assignee.fill("Bo");
  await assignee.blur();
  check(
    "assignee from the inspector",
    await waitCode(page, /\[Print the flyers\]@\{ assigned: 'Bo', priority: 'Very High' \}/),
    await code(page),
  );
}

{
  console.log("Columns");
  await column(page, "Done").locator(".kb-column-head").click();
  await page.keyboard.press("Delete");
  check(
    "deleting a column takes its cards with it",
    await waitCode(page, /^(?![\s\S]*Done)(?![\s\S]*Pick a date)[\s\S]*Print the flyers/),
    await code(page),
  );
}

await page.screenshot({ path: "e2e-out/kanban-e2e.png" });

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
    await p.goto(
      codeUrl(
        DOC.replace(
          "[Write the brief]",
          "[Write the brief]@{ ticket: MC-1, priority: 'High' }",
        ),
      ),
    );
    await ready(p);
    await card(p, "Pick a date").waitFor({ timeout: 20000 });
    await card(p, "Write the brief").click();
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
console.log(failed ? "\nSOME CASES FAIL" : "\nkanban boards behave as described");
process.exit(failed ? 1 : 0);
