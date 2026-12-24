/**
 * User journeys on the canvas:
 *
 *   - New… → User journey lays out the sections, tasks and faces, the title
 *     and actors' legend as Mermaid does;
 *   - a task picked: renamed, scored;
 *   - a face dragged up: a better score;
 *   - a task dragged two places on: into the next section;
 *   - Enter adds a task after it, Alt+← moves it, Delete removes it;
 *   - a section renamed, deleted with its tasks;
 *   - the palette's Section; undone; the editor with nothing picked; exported;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-journey-canvas.mts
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
        nodes: Array<{ id: string; type: string; selected?: boolean; data: { label: string } }>;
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
const idOf = (page: Page, type: string, label: string) =>
  page.evaluate(
    ([type, label]) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.type === type && n.data.label === label)?.id ?? "",
    [type, label],
  );
const node = async (page: Page, type: string, label: string) =>
  page.locator(`.react-flow__node[data-id="${await idOf(page, type, label)}"]`);
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.data.label ?? null,
  );
const drag = async (page: Page, type: string, label: string, dx: number, dy: number) => {
  const b = (await (await node(page, type, label)).boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 });
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
};
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("journey");
  check("New… → User journey", await waitCode(page, /^journey\n/));
  await page.locator(".react-flow__node-jytask").first().waitFor({ timeout: 20000 });
  check("a box per task", (await page.locator(".react-flow__node-jytask").count()) === 5);
  check(
    "a band per section",
    (await page.locator(".react-flow__node-jysection").count()) === 3,
  );
  check("a face per task", (await page.locator(".react-flow__node-jyface").count()) === 5);
  // Wider than the canvas at full size: New… fits it, so every face and box
  // can be reached without moving the view.
  await page.waitForTimeout(800);
  const pane = (await page.locator(".react-flow").boundingBox())!;
  const pic = (await page.locator(".react-flow__node-jypicture").boundingBox())!;
  check(
    "shown whole when it opens",
    pic.x >= pane.x - 1 &&
      pic.y >= pane.y - 1 &&
      pic.x + pic.width <= pane.x + pane.width + 1 &&
      pic.y + pic.height <= pane.y + pane.height + 1,
    `${JSON.stringify(pic)} in ${JSON.stringify(pane)}`,
  );
  const text = (await page.locator(".react-flow .jyc-picture").textContent()) ?? "";
  check(
    "the title and the actors' legend",
    ["Ordering a coffee in the app", "Bank", "Barista", "Customer"].every((s) =>
      text.includes(s),
    ),
    text,
  );
}

{
  console.log("A task, its face");
  await (await node(page, "jytask", "Look for oat milk")).click();
  check("picked by its box", (await picked(page)) === "Look for oat milk");
  const name = inspector(page).getByLabel("Task", { exact: true });
  await name.fill("Find oat milk");
  await name.blur();
  check(
    "renamed in its line",
    await waitCode(page, /\n {4}Find oat milk: 2: Customer\n/),
    await code(page),
  );
  await settle(page);
  await inspector(page).getByLabel("How Find oat milk went").selectOption("4");
  check("scored", await waitCode(page, /Find oat milk: 4: Customer\n/), await code(page));
  await settle(page);
  const zoom = (await (await node(page, "jytask", "Pay")).boundingBox())!.width / 150;
  await drag(page, "jyface", "Pay", 0, -60 * zoom);
  await settle(page);
  check(
    "a face dragged up: a better score",
    /Pay: 5: Customer, Bank/.test(await code(page)),
    await code(page),
  );
  await drag(page, "jytask", "Open the app", 400 * zoom, 0);
  check(
    "a task dragged two places on: into the next section",
    await waitCode(
      page,
      /section Order\n {4}Pay: 5: Customer, Bank\n {4}Open the app: 4: Customer\n/,
    ),
    await code(page),
  );
  await settle(page);
  check("still picked", (await picked(page)) === "Open the app");
  await page.keyboard.press("Enter");
  check(
    "Enter: a task after it",
    await waitCode(
      page,
      /Open the app: 4: Customer\n {4}New task: 3: Customer\n {4}Make the coffee/,
    ),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Alt+ArrowLeft");
  check(
    "Alt+←: one back in its section",
    await waitCode(page, /New task: 3: Customer\n {4}Open the app/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check("Delete: gone", await waitCode(page, /^(?![\s\S]*New task)/), await code(page));
}

{
  console.log("A section");
  await settle(page);
  await (await node(page, "jysection", "Collect")).click();
  check("picked by its band", (await picked(page)) === "Collect");
  const name = inspector(page).getByLabel("Section", { exact: true });
  await name.fill("Pick-up");
  await name.blur();
  check("renamed", await waitCode(page, /\n {2}section Pick-up\n/), await code(page));
  await settle(page);
  await page.keyboard.press("Delete");
  check(
    "Delete: gone with its tasks",
    await waitCode(page, /^(?![\s\S]*(Pick-up|Pick it up))/),
    await code(page),
  );
}

{
  console.log("The palette, undo, the editor, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 10 } });
  check("the editor with nothing picked", await page.locator(".journey-editor").isVisible());
  await page.locator(".palette").getByRole("button", { name: "Section", exact: true }).click();
  check(
    "the palette's Section, last",
    await waitCode(page, /\n {2}section New section\n {4}New task: 3[^\n]*\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New section)/), await code(page));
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
    svg.includes(">Ordering a coffee in the app</text>") &&
      svg.includes(">Find oat milk</tspan>"),
  );
}

await page.screenshot({ path: "e2e-out/journey-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("journey");
    await p.locator(".react-flow__node-jytask").first().waitFor({ timeout: 20000 });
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
    await (await node(p, "jytask", "Pay")).click();
    const one = await run();
    check(`a task picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nuser journeys on the canvas behave as described");
process.exit(failed ? 1 : 0);
