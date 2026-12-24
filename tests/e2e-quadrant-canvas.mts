/**
 * Quadrant charts on the canvas:
 *
 *   - New… → Quadrant chart draws the quadrants, their labels and the
 *     points where Mermaid puts them;
 *   - a point dragged lands at the coordinates it was let go at, its line
 *     alone rewritten; renamed; its coordinates typed;
 *   - Enter adds a point beside it; Delete removes one;
 *   - the palette's Point; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-quadrant-canvas.mts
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
const point = async (page: Page, label: string) => {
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

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("quadrant");
  check("New… → Quadrant chart", await waitCode(page, /^quadrantChart\n/));
  await page.locator(".react-flow .qdc-point").first().waitFor({ timeout: 20000 });
  check("its points", (await page.locator(".react-flow .qdc-point").count()) === 4);
  const labels = await page.locator(".react-flow .qdc-chart text").allTextContents();
  check(
    "its quadrants and axes",
    ["Do first", "Avoid", "Low effort", "High impact"].every((l) => labels.includes(l)),
    labels.join("|"),
  );
  const offline = (await (await point(page, "Offline sync")).boundingBox())!;
  const icons = (await (await point(page, "New icons")).boundingBox())!;
  check("high and right, low and left", offline.x > icons.x && offline.y < icons.y);
}

{
  console.log("A point");
  const icons = (await (await point(page, "New icons")).boundingBox())!;
  const chart = (await page.locator(".react-flow .qdc-chart rect").first().boundingBox())!;
  // The quadrants are each half the plot: across by a quarter is half a quadrant.
  await page.mouse.move(icons.x + icons.width / 2, icons.y + icons.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    icons.x + icons.width / 2 + chart.width / 2,
    icons.y + icons.height / 2,
    {
      steps: 12,
    },
  );
  await page.mouse.up();
  check(
    "dragged: its coordinates rewritten",
    await waitCode(page, /\n {2}New icons: \[0\.4[4-6], 0\.2[4-6]\]\n/),
    await code(page),
  );
  await settle(page);
  check("and picked", (await picked(page)) === "New icons");
  const name = inspector(page).getByLabel("Point", { exact: true });
  await name.fill("Icon refresh");
  await name.blur();
  check(
    "renamed in its line",
    await waitCode(page, /\n {2}Icon refresh: \[/),
    await code(page),
  );
  await settle(page);
  const up = inspector(page).getByLabel("Up (0 to 1)");
  await up.fill("0.9");
  await up.blur();
  check(
    "its place typed",
    await waitCode(page, /Icon refresh: \[0\.4\d, 0\.9\]/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Escape");
  await (await point(page, "Icon refresh")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter: a point beside it",
    await waitCode(page, /\n {2}New point: \[/),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "New point");
  await page.keyboard.press("Delete");
  check("Delete: gone", await waitCode(page, /^(?![\s\S]*New point)/), await code(page));
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 20 } });
  check(
    "the chart's own fields with nothing picked",
    await page.locator(".quadrant-editor").isVisible(),
  );
  await page.locator(".palette").getByRole("button", { name: "Point", exact: true }).click();
  check(
    "the palette's Point",
    await waitCode(page, /\n {2}New point: \[0\.5, 0\.5\]\n/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New point)/), await code(page));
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
    svg.includes(">Icon refresh</text>") && svg.includes(">Do first</text>"),
  );
}

await page.screenshot({ path: "e2e-out/quadrant-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("quadrant");
    await p.locator(".react-flow .qdc-point").first().waitFor({ timeout: 20000 });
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
    await (await point(p, "Rewrite")).click();
    const one = await run();
    check(`a point picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nquadrant charts on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
