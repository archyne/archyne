/**
 * Pie charts on the canvas:
 *
 *   - New… → Pie chart draws a wedge per slice, its share on it, the
 *     legend beside;
 *   - a wedge picked: renamed, given another value — the wedges follow;
 *   - Enter adds a slice after it, Alt+↑ moves it, Delete removes it;
 *   - the palette's Slice; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-pie-canvas.mts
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
        nodes: Array<{
          id: string;
          selected?: boolean;
          data: { label: string; share?: string };
        }>;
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
const wedge = async (page: Page, label: string) => {
  const id = await page.evaluate(
    (label) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === label)?.id ?? "",
    label,
  );
  return page.locator(`.react-flow__node[data-id="${id}"] .pic-wedge`);
};
const share = (page: Page, label: string) =>
  page.evaluate(
    (label) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === label)?.data.share ?? "",
    label,
  );
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.data.label ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("pie");
  check("New… → Pie chart", await waitCode(page, /^pie showData\n/));
  await page.locator(".react-flow .pic-wedge").first().waitFor({ timeout: 20000 });
  check("a wedge per slice", (await page.locator(".react-flow .pic-wedge").count()) === 4);
  check(
    "its share on it",
    (await share(page, "Building")) === "50%",
    await share(page, "Building"),
  );
  const legend = await page.locator(".react-flow .pic-legend").allTextContents();
  check("the legend beside, with values", legend.includes("Building [22]"), legend.join("|"));
}

{
  console.log("A slice");
  await (await wedge(page, "Building")).click();
  check("picked by its wedge", (await picked(page)) === "Building");
  const name = inspector(page).getByLabel("Slice", { exact: true });
  await name.fill("Making");
  await name.blur();
  check("renamed in its line", await waitCode(page, /\n {2}"Making" : 22\n/), await code(page));
  await settle(page);
  const value = inspector(page).getByLabel("Value of Making");
  await value.fill("66");
  await value.blur();
  check("a new value", await waitCode(page, /"Making" : 66\n/), await code(page));
  await settle(page);
  check(
    "and the wedges follow",
    (await share(page, "Making")) === "75%",
    await share(page, "Making"),
  );
  check("still picked", (await picked(page)) === "Making");
  await page.keyboard.press("Enter");
  check(
    "Enter: a slice after it",
    await waitCode(page, /"Making" : 66\n {2}"New slice" : 10\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑: up one",
    await waitCode(page, /"New slice" : 10\n {2}"Making" : 66\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check("Delete: gone", await waitCode(page, /^(?![\s\S]*New slice)/), await code(page));
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 10 } });
  check("the slices' table with nothing picked", await page.locator(".pie-editor").isVisible());
  await page.locator(".palette").getByRole("button", { name: "Slice", exact: true }).click();
  check(
    "the palette's Slice, last",
    await waitCode(page, /"Support" : 4\n {2}"New slice" : 10\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New slice)/), await code(page));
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
    svg.includes(">75%</text>") && svg.includes(">Making [66]</text>"),
  );
}

await page.screenshot({ path: "e2e-out/pie-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("pie");
    await p.locator(".react-flow .pic-wedge").first().waitFor({ timeout: 20000 });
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
    await (await wedge(p, "Meetings")).click();
    const one = await run();
    check(`a slice picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\npie charts on the canvas behave as described");
process.exit(failed ? 1 : 0);
