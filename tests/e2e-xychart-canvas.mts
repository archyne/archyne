/**
 * XY charts on the canvas:
 *
 *   - New… → XY chart draws a bar per value, a line with a point on each,
 *     the axes and legend as Mermaid's chart builder lays them out;
 *   - a bar picked: given another value, its category renamed;
 *   - a point dragged up along the value axis: a bigger value;
 *   - Enter adds a category after it, Alt+→ moves it, Delete removes it;
 *   - the palette's Line; undone; the table with nothing picked; exported;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-xychart-canvas.mts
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
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.id ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("xychart");
  check("New… → XY chart", await waitCode(page, /^xychart-beta\n/));
  await page.locator(".react-flow .xyc-bar").first().waitFor({ timeout: 20000 });
  check("a bar per value", (await page.locator(".react-flow .xyc-bar").count()) === 6);
  check(
    "a point on the line per value",
    (await page.locator(".react-flow .xyc-point").count()) === 6,
  );
  const text = (await page.locator(".react-flow .xyc-picture").textContent()) ?? "";
  check(
    "the title, axes and legend behind",
    ["Monthly sales", "Jan", "Revenue (k€)", "Target"].every((s) => text.includes(s)),
    text,
  );
}

{
  console.log("A bar, a point");
  await node(page, "xy4-1").click();
  check("picked by its bar", (await picked(page)) === "xy4-1");
  const value = inspector(page).getByLabel("Revenue in Feb");
  await value.fill("33");
  await value.blur();
  check("a new value", await waitCode(page, /bar "Revenue" \[22, 33, 35/), await code(page));
  await settle(page);
  const category = inspector(page).getByLabel("Category", { exact: true });
  await category.fill("February");
  await category.blur();
  check(
    "its category renamed",
    await waitCode(page, /x-axis \[Jan, February, Mar/),
    await code(page),
  );
  await settle(page);
  const box = (await node(page, "xy5-2").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 30, { steps: 8 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, { steps: 8 });
  await page.mouse.up();
  await settle(page);
  const mar = Number(/line "Target" \[25, 28, (-?[\d.]+)/.exec(await code(page))?.[1]);
  check("a point dragged up: a bigger value", mar > 31, await code(page));
  check(
    "the line still the same length",
    /line "Target" \[(?:[\d.]+, ){5}[\d.]+\]/.test(await code(page)),
  );

  await node(page, "xy4-1").click();
  await page.keyboard.press("Enter");
  check(
    "Enter: a category after it",
    await waitCode(page, /x-axis \[Jan, February, New, Mar/),
    await code(page),
  );
  await settle(page);
  check("the new one picked", (await picked(page)) === "xy4-2");
  await page.keyboard.press("Alt+ArrowRight");
  check(
    "Alt+→: one along",
    await waitCode(page, /x-axis \[Jan, February, Mar, New, Apr/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check(
    "Delete: gone, in every series",
    await waitCode(
      page,
      /x-axis \[Jan, February, Mar, Apr[^\n]*\n[\s\S]*bar "Revenue" \[22, 33, 35, 31, 42, 50\]/,
    ),
    await code(page),
  );
}

{
  console.log("The palette, undo, the table, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 10 } });
  check("the table with nothing picked", await page.locator(".xy-editor").isVisible());
  await page.locator(".palette").getByRole("button", { name: "Line", exact: true }).click();
  check(
    "the palette's Line, last",
    await waitCode(page, /\n {2}line \[0, 0, 0, 0, 0, 0\]\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*line \[0)/), await code(page));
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
    svg.includes(">February</text>") && svg.includes(">Monthly sales</text>"),
  );
}

await page.screenshot({ path: "e2e-out/xychart-canvas-e2e.png" });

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
    await p.locator(".react-flow .xyc-bar").first().waitFor({ timeout: 20000 });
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
    await node(p, "xy5-0").click();
    const one = await run();
    check(`a point picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nXY charts on the canvas behave as described");
process.exit(failed ? 1 : 0);
