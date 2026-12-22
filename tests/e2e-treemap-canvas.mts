/**
 * Treemaps on the canvas:
 *
 *   - New… → Treemap lays each section round what it holds, each leaf as
 *     big as its value, under the title;
 *   - a leaf picked: renamed, given another value — the boxes follow;
 *   - Enter adds a part after it, Tab one inside it, Alt+↑ moves it past its
 *     sibling; a section deleted takes what it holds;
 *   - the palette's Section; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-treemap-canvas.mts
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
    exportWith(o: Record<string, unknown>): Promise<string>;
    store: {
      getState(): {
        code: string;
        nodes: Array<{ id: string; selected?: boolean; data: { label: string } }>;
      };
    };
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
const part = async (page: Page, label: string) => {
  const id = await page.evaluate(
    (label) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === label)?.id ?? "",
    label,
  );
  return page.locator(`.react-flow__node[data-id="${id}"]`);
};
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.data.label ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);
const area = async (page: Page, label: string) => {
  const b = (await (await part(page, label)).boundingBox())!;
  return b.width * b.height;
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("treemap");
  check("New… → Treemap", await waitCode(page, /^treemap-beta\n/));
  await page.locator(".react-flow .tmc-leaf").first().waitFor({ timeout: 20000 });
  check("its sections", (await page.locator(".react-flow .tmc-section").count()) === 4);
  check("its leaves", (await page.locator(".react-flow .tmc-leaf").count()) === 7);
  const home = (await (await part(page, "Home")).boundingBox())!;
  const rent = (await (await part(page, "Rent")).boundingBox())!;
  check(
    "a leaf inside its section",
    rent.x >= home.x && rent.y >= home.y && rent.x + rent.width <= home.x + home.width + 1,
  );
  check("as big as its value", (await area(page, "Rent")) > (await area(page, "Power")) * 5);
  check(
    "the title over it",
    (await page.locator(".react-flow .tmc-title").textContent()) === "Monthly budget",
  );
}

{
  console.log("A part");
  await (await part(page, "Books")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  await name.fill("Novels");
  await name.blur();
  check("renamed in its line", await waitCode(page, /\n {4}"Novels": 40\n/), await code(page));
  await settle(page);
  const before = await area(page, "Novels");
  const value = inspector(page).getByLabel("Value", { exact: true });
  await value.fill("300");
  await value.blur();
  check("a new value", await waitCode(page, /\n {4}"Novels": 300\n/), await code(page));
  await settle(page);
  check("and the box grows", (await area(page, "Novels")) > before * 2);
  check("still picked", (await picked(page)) === "Novels");
  await page.keyboard.press("Enter");
  check(
    "Enter: a part after it",
    await waitCode(page, /"Novels": 300\n {4}"New item": 300\n/),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "New item");
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑: past its sibling",
    await waitCode(page, /"New item": 300\n {4}"Novels": 300\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Tab");
  check(
    "Tab: a part inside it",
    await waitCode(page, /\n {4}"New item"\n {8}"New item 2": 300\n/),
    await code(page),
  );
  await settle(page);
  // On its header: the rest of it is what it holds.
  await (await part(page, "Bills")).click({ position: { x: 12, y: 10 } });
  await page.keyboard.press("Delete");
  check(
    "a section deleted, with what it holds",
    await waitCode(page, /^(?![\s\S]*(Bills|Power|Internet))/),
    await code(page),
  );
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 20 } });
  check("the outline with nothing picked", await page.locator(".treemap-editor").isVisible());
  await page.locator(".palette").getByRole("button", { name: "Section", exact: true }).click();
  check(
    "the palette's Section",
    await waitCode(page, /"New section"\n {4}"New item 3": 10\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New section)/), await code(page));
  const url = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "dark",
    }),
  );
  const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
  check(
    "exported as drawn",
    svg.includes(">Novels</text>") && svg.includes(">Monthly budget</text>"),
  );
}

await page.screenshot({ path: "e2e-out/treemap-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("treemap");
    await p.locator(".react-flow .tmc-leaf").first().waitFor({ timeout: 20000 });
    await p.addScriptTag({ path: axePath });
    const run = () =>
      p.evaluate(async () => {
        // @ts-expect-error axe is injected above, not imported.
        const results = await window.axe.run(
          { include: [".react-flow", ".inspector"] },
          { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] } },
        );
        return (results.violations as Array<{ id: string }>).map((v) => v.id);
      });
    const none = await run();
    check(`nothing picked, ${theme}`, none.length === 0, none.join(", "));
    await (await part(p, "Rent")).click();
    const one = await run();
    check(`a part picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ntreemaps on the canvas behave as described");
process.exit(failed ? 1 : 0);
