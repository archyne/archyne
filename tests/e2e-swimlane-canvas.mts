/**
 * Swimlane diagrams on the canvas:
 *
 *   - New… → Swimlane diagram lays its lanes side by side, each as long as
 *     the process, every step inside its lane in the order of the flow;
 *   - a step dragged into another lane joins it, in the file too;
 *   - a lane renamed; the header kept;
 *   - turned left to right and laid out again: the lanes become rows;
 *   - exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-swimlane-canvas.mts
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
    store: { getState(): { code: string } };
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
const box = async (page: Page, id: string) => (await node(page, id).boundingBox())!;
const inside = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) =>
  a.x >= b.x &&
  a.y >= b.y &&
  a.x + a.width <= b.x + b.width &&
  a.y + a.height <= b.y + b.height;
const settle = (page: Page) => page.waitForTimeout(500);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("swimlane");
  check("New… → Swimlane diagram", await waitCode(page, /^swimlane-beta\n/));
  await node(page, "ship").waitFor({ timeout: 20000 });
  await settle(page);
  const [c, s, k] = [
    await box(page, "customer"),
    await box(page, "shop"),
    await box(page, "courier"),
  ];
  check(
    "its lanes side by side, each as long as the process",
    Math.abs(c.y - s.y) < 2 &&
      Math.abs(s.y - k.y) < 2 &&
      Math.abs(c.height - k.height) < 2 &&
      c.x < s.x &&
      s.x < k.x,
    JSON.stringify([c, s, k]),
  );
  check(
    "every step inside its lane",
    inside(await box(page, "order"), c) &&
      inside(await box(page, "pay"), c) &&
      inside(await box(page, "check"), s) &&
      inside(await box(page, "pack"), s) &&
      inside(await box(page, "ship"), k),
  );
  const [o, ch, pa, sh] = [
    await box(page, "order"),
    await box(page, "check"),
    await box(page, "pack"),
    await box(page, "ship"),
  ];
  check("in the order of the flow", o.y < ch.y && ch.y < pa.y && pa.y < sh.y);
  check(
    "one auto-layout, no menu",
    await page.getByRole("button", { name: "Auto-layout" }).isVisible(),
  );
}

{
  console.log("A step moved to another lane");
  const pay = await box(page, "pay");
  const shop = await box(page, "shop");
  await page.mouse.move(pay.x + pay.width / 2, pay.y + pay.height / 2);
  await page.mouse.down();
  await page.mouse.move(shop.x + shop.width / 2, pay.y + pay.height / 2, { steps: 10 });
  await page.mouse.up();
  check(
    "joins it, in the file too",
    await waitCode(page, /subgraph shop \["Shop"\][^]*?pay\["Pay"\][^]*?end/),
    await code(page),
  );
  check("the header kept", (await code(page)).startsWith("swimlane-beta\n"));
}

{
  console.log("A lane renamed");
  await settle(page);
  await node(page, "customer").click({ position: { x: 30, y: 10 } });
  const label = page.locator(".inspector").first().getByLabel("Label", { exact: true });
  await label.fill("Buyer");
  await label.blur();
  check("renamed", await waitCode(page, /subgraph customer \["Buyer"\]/), await code(page));
}

{
  console.log("Left to right");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
  await page.getByRole("combobox", { name: /direction/i }).selectOption("LR");
  check("the header says so", await waitCode(page, /^swimlane-beta LR\n/), await code(page));
  await page.getByRole("button", { name: "Auto-layout" }).click();
  await settle(page);
  await settle(page);
  const [c, s] = [await box(page, "customer"), await box(page, "shop")];
  check("the lanes become rows", Math.abs(c.x - s.x) < 2 && c.y < s.y, JSON.stringify([c, s]));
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
    ["customer", "shop", "courier", "order", "ship"].every((id) =>
      svg.includes(`data-id="${id}"`),
    ),
  );
}

await page.screenshot({ path: "e2e-out/swimlane-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("swimlane");
    await node(p, "ship").waitFor({ timeout: 20000 });
    await node(p, "check").click();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(
        { include: [".react-flow", ".inspector", ".palette"] },
        { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] } },
      );
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`a step picked, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nswimlane diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
