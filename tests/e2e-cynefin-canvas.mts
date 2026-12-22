/**
 * Cynefin frameworks on the canvas:
 *
 *   - New… → Cynefin framework draws the four domains and Confusion, each
 *     item a badge under its domain's name, the transitions as arrows;
 *   - an item dragged into another domain moves there in the file;
 *   - an item renamed, one added after it with Enter, one deleted;
 *   - with nothing picked, transitions added and removed in the inspector;
 *   - exported as drawn; no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-cynefin-canvas.mts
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
const badge = async (page: Page, label: string) => {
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
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("cynefin");
  check("New… → Cynefin framework", await waitCode(page, /^cynefin-beta\n/));
  await page.locator(".react-flow .cfc-item").first().waitFor({ timeout: 20000 });
  check("a badge per item", (await page.locator(".react-flow .cfc-item").count()) === 6);
  const texts = await page.locator(".react-flow .cfc-picture text").allTextContents();
  check(
    "its domains and Confusion",
    ["Complex", "Complicated", "Chaotic", "Clear", "Confusion"].every((d) => texts.includes(d)),
  );
  const market = (await (await badge(page, "New market launch")).boundingBox())!;
  const payroll = (await (await badge(page, "Payroll")).boundingBox())!;
  check("complex up left, clear down right", market.x < payroll.x && market.y < payroll.y);
}

{
  console.log("Items");
  const payroll = (await (await badge(page, "Payroll")).boundingBox())!;
  const market = (await (await badge(page, "New market launch")).boundingBox())!;
  // Into Complex: up and to the left, where New market launch is.
  await page.mouse.move(payroll.x + payroll.width / 2, payroll.y + payroll.height / 2);
  await page.mouse.down();
  await page.mouse.move(market.x + market.width / 2, market.y + market.height * 3, {
    steps: 14,
  });
  await page.mouse.up();
  check(
    "dragged into Complex: moved there in the file",
    await waitCode(
      page,
      /complex\n {4}"New market launch"\n {4}"Team culture"\n {4}"Payroll"\n/,
    ),
    await code(page),
  );
  await settle(page);
  check("and picked", (await picked(page)) === "Payroll");
  const name = inspector(page).getByLabel("Item", { exact: true });
  await name.fill("Pay runs");
  await name.blur();
  check("renamed in its line", await waitCode(page, /\n {4}"Pay runs"\n/), await code(page));
  await settle(page);
  await page.keyboard.press("Enter");
  check(
    "Enter: an item after it",
    await waitCode(page, /"Pay runs"\n {4}"New item"\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check("Delete: gone", await waitCode(page, /^(?![\s\S]*New item)/), await code(page));
}

{
  console.log("Transitions");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 10 } });
  const panel = inspector(page);
  await panel.locator("select").nth(0).selectOption("clear");
  await panel.locator("select").nth(1).selectOption("chaotic");
  await panel.getByLabel("Why (optional)").fill("Complacency");
  await panel.getByRole("button", { name: "Add transition" }).click();
  check(
    "one added",
    await waitCode(page, /\n {2}clear --> chaotic : "Complacency"\n$/),
    await code(page),
  );
  await settle(page);
  await panel
    .getByRole("button", { name: /Remove the transition from Complex to Complicated/ })
    .click();
  check(
    "one removed",
    await waitCode(page, /^(?![\s\S]*complex --> complicated)/),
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
    svg.includes(">Pay runs</text>") && svg.includes(">Complacency</text>"),
  );
}

await page.screenshot({ path: "e2e-out/cynefin-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("cynefin");
    await p.locator(".react-flow .cfc-item").first().waitFor({ timeout: 20000 });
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
    await (await badge(p, "Payroll")).click();
    const one = await run();
    check(`an item picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nCynefin frameworks on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
