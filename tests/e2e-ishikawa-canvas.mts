/**
 * Fishbone (Ishikawa) diagrams on the canvas:
 *
 *   - New… → Fishbone diagram draws the effect as the head on the right, its
 *     categories as bones alternating above and below the spine, their
 *     causes along them;
 *   - a cause picked: renamed in its line; Tab adds a cause inside it;
 *   - a category: Enter adds one after it; Alt+↑ moves one past its sibling;
 *     Delete takes it with its causes;
 *   - the effect, with nothing picked; the palette's Category; undone;
 *     exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-ishikawa-canvas.mts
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
/** The node whose text is `label`, by its id now. */
const node = async (page: Page, label: string) => {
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
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("ishikawa");
  check("New… → Fishbone diagram", await waitCode(page, /^ishikawa-beta\n/));
  await page.locator(".react-flow .ik-head").waitFor({ timeout: 20000 });
  check("the effect as the head", (await page.locator(".react-flow .ik-head").count()) === 1);
  check("its categories", (await page.locator(".react-flow .ik-category").count()) === 4);
  check("its causes", (await page.locator(".react-flow .ik-cause").count()) === 7);
  const head = (await (await node(page, "Late deliveries")).boundingBox())!;
  const people = (await (await node(page, "People")).boundingBox())!;
  const process = (await (await node(page, "Process")).boundingBox())!;
  check(
    "the head on the right, the bones alternating above and below",
    head.x > people.x && people.y < head.y && process.y > head.y,
  );
}

{
  console.log("A cause");
  await (await node(page, "Old vans")).click();
  const field = inspector(page).getByLabel("Cause", { exact: true });
  check("picked, its text in the inspector", (await field.inputValue()) === "Old vans");
  await field.fill("Ageing vans");
  await field.blur();
  check("renamed in its line", await waitCode(page, /\n {6}Ageing vans\n/), await code(page));
  await settle(page);
  check("and still picked", (await picked(page)) === "Ageing vans");
  await (await node(page, "Ageing vans")).click();
  await page.keyboard.press("Tab");
  check(
    "Tab: a cause inside it",
    await waitCode(page, /\n {6}Ageing vans\n {8}New cause\n/),
    await code(page),
  );
  await settle(page);
  check("picked, to be named", (await picked(page)) === "New cause");
}

{
  console.log("Categories");
  await (await node(page, "People")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter: a category after it and its causes",
    await waitCode(page, /Too few staff at peak\n {4}New category\n {4}Process\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "Process")).click();
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑: past its sibling, with its causes",
    await waitCode(page, /\n {4}Process\n[^]*?Orders batched once a day\n {4}New category\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "Equipment")).click();
  await page.keyboard.press("Delete");
  check(
    "Delete: with its causes",
    await waitCode(page, /^(?![\s\S]*(Equipment|Ageing vans))/),
    await code(page),
  );
}

{
  console.log("The effect, the palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
  const effect = inspector(page).getByLabel("Effect", { exact: true });
  await effect.fill("Late parcels");
  await effect.blur();
  check(
    "the effect renamed",
    await waitCode(page, /^ishikawa-beta\n {2}Late parcels\n/),
    await code(page),
  );
  await settle(page);
  await page.locator(".palette").getByRole("button", { name: "Category", exact: true }).click();
  check(
    "the palette's Category, last",
    await waitCode(page, /\n {4}New category\n[\s\S]*\n {4}New category\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check(
    "undone",
    await waitCode(page, /^(?![\s\S]*New category[\s\S]*New category)/),
    await code(page),
  );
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
    svg.includes(">Late parcels</text>") &&
      svg.includes(">Process</text>") &&
      svg.includes("<line "),
  );
}

await page.screenshot({ path: "e2e-out/ishikawa-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("ishikawa");
    await p.locator(".react-flow .ik-head").waitFor({ timeout: 20000 });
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
    await (await node(p, "Process")).click();
    const cat = await run();
    check(`a category picked, ${theme}`, cat.length === 0, cat.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nfishbone diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
