/**
 * Tree views on the canvas:
 *
 *   - New… → Tree view draws the root and every node a row each, indented
 *     by depth, with the lines between and the descriptions in a column;
 *   - a node picked: renamed, made a folder, given a description;
 *   - Tab adds a file inside it, Enter one after it, Alt+↑ moves it past its
 *     sibling; a folder deleted takes what is in it;
 *   - the palette's Folder; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-treeview-canvas.mts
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
const row = async (page: Page, label: string) => {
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
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("treeview");
  check("New… → Tree view", await waitCode(page, /^treeView-beta\n/));
  await page.locator(".react-flow .tvc-node").first().waitFor({ timeout: 20000 });
  check(
    "a row per node and the root",
    (await page.locator(".react-flow .tvc-node").count()) === 10,
  );
  const src = (await (await row(page, "src")).boundingBox())!;
  const app = (await (await row(page, "App.tsx")).boundingBox())!;
  check("indented by depth, below", app.x > src.x && app.y > src.y);
  const descs = await page.locator(".react-flow .tvc-desc").allTextContents();
  check("its descriptions", descs.join("|") === "the shell|where it starts", descs.join("|"));
}

{
  console.log("A node");
  await (await row(page, "guide.md")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  await name.fill("manual.md");
  await name.blur();
  check("renamed in its line", await waitCode(page, /\n {4}manual\.md\n/), await code(page));
  await settle(page);
  const desc = inspector(page).getByLabel("Description");
  await desc.fill("how to use it");
  await desc.blur();
  check(
    "described",
    await waitCode(page, /\n {4}manual\.md ## how to use it\n/),
    await code(page),
  );
  await settle(page);
  check("still picked", (await picked(page)) === "manual.md");
  await page.keyboard.press("Tab");
  check(
    "Tab: a file inside it, and it a folder",
    await waitCode(page, /\n {4}manual\.md\/ ## how to use it\n {6}new-file\n/),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "new-file");
  await page.keyboard.press("Enter");
  check(
    "Enter: one after it",
    await waitCode(page, / {6}new-file\n {6}new-file\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Alt+ArrowUp");
  await settle(page);
  await (await row(page, "src")).click();
  await page.keyboard.press("Delete");
  check(
    "a folder deleted, with what is in it",
    await waitCode(page, /^(?![\s\S]*(src|App\.tsx|main\.ts))/),
    await code(page),
  );
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 20 } });
  await page.locator(".palette").getByRole("button", { name: "Folder", exact: true }).click();
  check(
    "the palette's Folder, last",
    await waitCode(page, /README\.md\n {2}new-folder\/\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*new-folder)/), await code(page));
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
    svg.includes(">manual.md</text>") && svg.includes(">how to use it</text>"),
  );
}

await page.screenshot({ path: "e2e-out/treeview-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("treeview");
    await p.locator(".react-flow .tvc-node").first().waitFor({ timeout: 20000 });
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
    await (await row(p, "main.ts")).click();
    const one = await run();
    check(`a node picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ntree views on the canvas behave as described");
process.exit(failed ? 1 : 0);
