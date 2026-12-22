/**
 * Agent flows on the canvas:
 *
 *   - New… → Agent flow draws each step in the shape agentflow gives it,
 *     the review flow as a group round its steps;
 *   - the palette's Tool adds a subroutine step; a step dragged into the
 *     group joins it, written `flow … end`; a step renamed;
 *   - a step connected to another; the header kept; the direction changed;
 *   - exported as drawn; no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-agentflow-canvas.mts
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
    store: { getState(): { code: string; nodes: Array<{ id: string; selected?: boolean }> } };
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
const settle = (page: Page) => page.waitForTimeout(500);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("agentflow");
  check("New… → Agent flow", await waitCode(page, /^agentflow LR\n/));
  await node(page, "send").waitFor({ timeout: 20000 });
  await settle(page);
  check(
    "each step its shape",
    (await node(page, "enough")
      .locator(".shape-diamond, [data-shape='diamond'], svg")
      .count()) > 0,
  );
  const review = await box(page, "review");
  const check1 = await box(page, "check");
  check(
    "the review flow a group round its step",
    check1.x >= review.x &&
      check1.y >= review.y &&
      check1.x + check1.width <= review.x + review.width,
  );
  const palette = await page.locator(".palette").getByRole("button").allTextContents();
  check(
    "a palette of agentflow's steps",
    ["Task", "Tool", "Decision", "Input", "Action", "Flow"].every((l) =>
      palette.some((p) => p.includes(l)),
    ),
    palette.join("|"),
  );
}

{
  console.log("Steps");
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
  await page.locator(".palette").getByRole("button", { name: "Tool", exact: true }).click();
  check(
    "the palette's Tool: a subroutine",
    await waitCode(page, /\n\s+\w+\[\[[^\]]+\]\]\n/),
    await code(page),
  );
  await settle(page);
  await node(page, "plan").dblclick();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Plan it");
  await page.keyboard.press("Enter");
  check("renamed", await waitCode(page, /plan\("Plan it"\)|plan\(Plan it\)/), await code(page));
  await settle(page);
  const send = await box(page, "send");
  const rev = await box(page, "review");
  await page.mouse.move(send.x + send.width / 2, send.y + send.height / 2);
  await page.mouse.down();
  await page.mouse.move(rev.x + rev.width / 2, rev.y + rev.height - 20, { steps: 12 });
  await page.mouse.up();
  check(
    "a step dragged into the flow joins it, written flow … end",
    await waitCode(page, /flow review \["Review"\][^]*?send\[[^]*?end/),
    await code(page),
  );
  check("the header kept", (await code(page)).startsWith("agentflow LR\n"));
  check("no subgraph written", !(await code(page)).includes("subgraph"));
}

{
  console.log("Direction, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
  await page.getByRole("combobox", { name: /direction/i }).selectOption("TB");
  check("top to bottom", await waitCode(page, /^agentflow TB\n/), await code(page));
  const url = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "dark",
    }),
  );
  const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
  check("exported as drawn", svg.includes("Plan it") && svg.includes("Search the docs"));
}

await page.screenshot({ path: "e2e-out/agentflow-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("agentflow");
    await node(p, "send").waitFor({ timeout: 20000 });
    await p.addScriptTag({ path: axePath });
    const run = () =>
      p.evaluate(async () => {
        // @ts-expect-error axe is injected above, not imported.
        const results = await window.axe.run(
          { include: [".react-flow", ".inspector", ".palette"] },
          { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] } },
        );
        return (results.violations as Array<{ id: string }>).map((v) => v.id);
      });
    const none = await run();
    check(`nothing picked, ${theme}`, none.length === 0, none.join(", "));
    await node(p, "plan").click();
    const one = await run();
    check(`a step picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nagent flows on the canvas behave as described");
process.exit(failed ? 1 : 0);
