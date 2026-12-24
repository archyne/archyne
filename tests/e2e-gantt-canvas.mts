/**
 * Gantt charts on the canvas:
 *
 *   - New… → Gantt chart draws a row per task, its bar from its start to
 *     its end, each section on its band, a milestone a diamond;
 *   - a task picked: renamed, made critical, its end changed, in its line;
 *   - Enter adds a task after it; Alt+↑ moves it up its section; Delete;
 *   - a bar dragged along the axis starts on another day; one that starts
 *     after another is refused, with why;
 *   - the palette's Milestone; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-gantt-canvas.mts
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
        warning: string | null;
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
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as TestWindow).__graphTest.store.getState();
    return { code: s.code, warning: s.warning };
  });
const code = async (page: Page) => (await state(page)).code;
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
const task = async (page: Page, label: string) => {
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
/** A bar dragged sideways by `dx` screen pixels. */
const drag = async (page: Page, label: string, dx: number) => {
  const box = (await (await task(page, label)).boundingBox())!;
  const x = box.x + Math.min(10, box.width / 2);
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 10 });
  await page.mouse.up();
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("gantt");
  check("New… → Gantt chart", await waitCode(page, /^gantt\n/));
  await page.locator(".react-flow .gnc-task").first().waitFor({ timeout: 20000 });
  check("a bar per task", (await page.locator(".react-flow .gnc-task").count()) === 4);
  const sections = await page.locator(".react-flow .gnc-section").allTextContents();
  check("its sections", sections.join("|") === "Plan|Build", sections.join("|"));
  const research = (await (await task(page, "Research")).boundingBox())!;
  const design = (await (await task(page, "Design")).boundingBox())!;
  check(
    "one after the other, a row apart",
    design.x >= research.x + research.width - 1 && design.y > research.y,
  );
  check(
    "a milestone a diamond",
    (await page.locator(".react-flow .gnc-task.milestone").count()) === 1,
  );
  check("the task list with nothing picked", await page.locator(".gantt-editor").isVisible());
}

{
  console.log("A task");
  await (await task(page, "Design")).click();
  const name = inspector(page).getByLabel("Task", { exact: true });
  check("picked, its name in the inspector", (await name.inputValue()) === "Design");
  await name.fill("Design review");
  await name.blur();
  check(
    "renamed in its line",
    await waitCode(page, /\n {4}Design review :active, d1, after r1, 4d\n/),
    await code(page),
  );
  await settle(page);
  await inspector(page).getByLabel("Critical").check();
  check(
    "made critical",
    await waitCode(page, /Design review :active, crit, d1/),
    await code(page),
  );
  await settle(page);
  const end = inspector(page).getByLabel("Duration or end");
  await end.fill("6d");
  await end.blur();
  check("its end changed", await waitCode(page, /crit, d1, after r1, 6d\n/), await code(page));
  await settle(page);
  check("and still picked", (await picked(page)) === "Design review");
}

{
  console.log("Tasks");
  await (await task(page, "Build")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter: a task after it",
    await waitCode(page, /Build :crit, b1, after d1, 10d\n {4}New task :1d\n/),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "New task");
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑: up its section",
    await waitCode(page, /section Build\n {4}New task :1d\n {4}Build/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check("Delete: gone", await waitCode(page, /^(?![\s\S]*New task)/), await code(page));
  await settle(page);
}

{
  console.log("Dragging along the axis");
  const r = (await (await task(page, "Research")).boundingBox())!;
  // Research is 5 days long: a day is its width over 5, on screen.
  await drag(page, "Research", (r.width / 5) * 2);
  check(
    "two days later",
    await waitCode(page, /Research :done, r1, 2026-01-07, 5d\n/),
    await code(page),
  );
  await settle(page);
  await drag(page, "Build", 60);
  await settle(page);
  const s = await state(page);
  check(
    "one that starts after another refused, with why",
    /after d1, 10d/.test(s.code) && /starts after another/.test(s.warning ?? ""),
    s.warning ?? "",
  );
}

{
  console.log("The palette, undo, export");
  await page.locator(".react-flow__pane").click({ position: { x: 400, y: 20 } });
  await page
    .locator(".palette")
    .getByRole("button", { name: "Milestone", exact: true })
    .click();
  check(
    "the palette's Milestone, last",
    await waitCode(page, /\n {4}Milestone :milestone, 0d\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check(
    "undone",
    await waitCode(page, /^(?![\s\S]*Milestone :milestone, 0d)/),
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
    svg.includes(">Design review</text>") &&
      svg.includes(">Plan</text>") &&
      svg.includes("rotate(45"),
  );
}

await page.screenshot({ path: "e2e-out/gantt-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("gantt");
    await p.locator(".react-flow .gnc-task").first().waitFor({ timeout: 20000 });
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
    await (await task(p, "Build")).click();
    const one = await run();
    check(`a task picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ngantt charts on the canvas behave as described");
process.exit(failed ? 1 : 0);
