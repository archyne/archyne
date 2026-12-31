/**
 * Mindmaps, edited visually, in a real browser:
 *
 *   - drawn as a tree, links and all, and only downloaded when one is open;
 *   - a new one from the New… menu;
 *   - grown from the keyboard: Tab a child, Enter a sibling, Alt+↑ reorder;
 *   - reshaped from the inspector, renamed in place with Ctrl+B for bold;
 *   - a branch deleted whole with Delete, moved whole by dragging from one
 *     idea to another;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-mindmap.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const MAP = `mindmap
  root((Launch))
    Marketing
      Social
    Engineering
      Backend
`;

type TestWindow = {
  __graphTest: {
    ready(): boolean;
    store: { getState(): { code: string; kind: string } };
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
const node = (page: Page, label: string) =>
  page.locator(".react-flow__node-mindmap", { hasText: label }).first();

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
    "a flowchart does not fetch the mindmap code",
    // The weight of it: the views and the model. (The two small modules the
    // canvas and inspector always import — the lazy slots, the fields — are
    // not what this is about.)
    !requested.some((u) => /MindmapViews|kinds\/mindmap/.test(u)),
    requested.filter((u) => /MindmapViews|kinds\/mindmap/.test(u)).join(", "),
  );
  await page.close();
}

const page = await context.newPage();

{
  console.log("Drawn");
  await page.goto(codeUrl(MAP));
  await ready(page);
  await node(page, "Backend").waitFor({ timeout: 20000 });
  check("every idea is drawn", (await page.locator(".react-flow__node-mindmap").count()) === 5);
  // Links are drawn once the nodes they join have been measured.
  await page
    .locator(".react-flow__edge")
    .nth(3)
    .waitFor({ state: "attached", timeout: 5000 })
    .catch(() => undefined);
  check("and every link", (await page.locator(".react-flow__edge").count()) === 4);
  const root = (await node(page, "Launch").boundingBox())!;
  const marketing = (await node(page, "Marketing").boundingBox())!;
  const engineering = (await node(page, "Engineering").boundingBox())!;
  check(
    "the branches sit on both sides of the root",
    marketing.x > root.x !== engineering.x > root.x,
    JSON.stringify({ root: root.x, marketing: marketing.x, engineering: engineering.x }),
  );
}

{
  console.log("From the keyboard");
  await node(page, "Backend").click();
  await page.keyboard.press("Tab");
  check("Tab adds a child", await waitCode(page, /Backend\n {8}New idea/));
  // The new idea is selected once the tree has been read back.
  await page
    .locator(".react-flow__node-mindmap.selected", { hasText: "New idea" })
    .waitFor({ timeout: 10000 });
  await page.keyboard.press("Enter");
  check("Enter adds a sibling", await waitCode(page, / {8}New idea\n {8}New idea/));
  await node(page, "Engineering").click();
  await page.keyboard.press("Alt+ArrowUp");
  check("Alt+↑ moves it up", await waitCode(page, /Engineering[\s\S]*Marketing/));
}

{
  console.log("Inspector and rename");
  await node(page, "Marketing").click();
  await page
    .locator("select", { has: page.locator('option[value="cloud"]') })
    .selectOption("cloud");
  check("the shape changes", await waitCode(page, /\)Marketing\(/));
  await node(page, "Social").dblclick();
  const field = page.locator(".node-rename");
  await field.waitFor({ timeout: 10000 });
  await field.evaluate((el) => (el as HTMLTextAreaElement).select());
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Enter");
  check("Ctrl+B makes it bold", await waitCode(page, /"`\*\*Social\*\*`"/), await code(page));
  check("drawn bold", (await node(page, "Social").locator("strong").count()) === 1);
}

{
  console.log("Branches");
  await node(page, "Engineering").click();
  await page.keyboard.press("Delete");
  check(
    "Delete takes the whole branch",
    await waitCode(page, /^(?![\s\S]*Engineering)(?![\s\S]*Backend)[\s\S]*Marketing/),
    await code(page),
  );
  // Back, for the drag.
  await page.keyboard.press("Control+z");
  await waitCode(page, /Engineering/);
  await node(page, "Backend").waitFor({ timeout: 10000 });
  // Undo does not move the view; bring the whole map into it, as a reader would.
  await page.locator(".react-flow__controls-fitview").click();
  await page.waitForTimeout(500);
  // Drag from Marketing's handle onto Backend: Backend moves under it.
  const from = node(page, "Marketing");
  await from.hover();
  const handle = from.locator(".react-flow__handle-right");
  const h = (await handle.boundingBox())!;
  const t = (await node(page, "Backend").boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 12 });
  await page.mouse.up();
  check(
    "dragging from one idea to another moves the branch under it",
    await waitCode(page, /Marketing[^\n]*\n(?: {6}[^\n]*\n)*? {6}[^\n]*Backend/),
    await code(page),
  );
}

// The view follows a structural edit once the tree has been laid out again.
await page.waitForTimeout(1000);
const offscreen = await page.evaluate(() => {
  const pane = document.querySelector(".react-flow")!.getBoundingClientRect();
  return [...document.querySelectorAll(".react-flow__node-mindmap")].filter((n) => {
    const r = n.getBoundingClientRect();
    return (
      r.left < pane.left || r.right > pane.right || r.top < pane.top || r.bottom > pane.bottom
    );
  }).length;
});
check(
  "after moving a branch, the whole map is in view",
  offscreen === 0,
  `${offscreen} off-screen`,
);
await page.screenshot({ path: "e2e-out/mindmap-e2e.png" });

{
  console.log("A new one");
  const fresh = await context.newPage();
  await fresh.goto(`${BASE}/`);
  await ready(fresh);
  await fresh
    .locator("select")
    .filter({ hasText: "New…" })
    .first()
    .selectOption({ label: "Mindmap" });
  check(
    "New… → Mindmap",
    await fresh
      .waitForFunction(
        () => (window as unknown as TestWindow).__graphTest.store.getState().kind === "mindmap",
        undefined,
        { timeout: 15000 },
      )
      .then(() => true)
      .catch(() => false),
  );
  await fresh.close();
}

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
    await p.goto(codeUrl(MAP));
    await ready(p);
    await node(p, "Backend").waitFor({ timeout: 20000 });
    await node(p, "Marketing").click();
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
console.log(failed ? "\nSOME CASES FAIL" : "\nmindmaps behave as described");
process.exit(failed ? 1 : 0);
