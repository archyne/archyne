/**
 * Event models on the canvas:
 *
 *   - New… → Event model draws the frames left to right, each in its lane
 *     — screens, commands and read models, events — with the relations
 *     Mermaid draws from the order;
 *   - a frame picked: renamed, its data changed, made a reset frame, all in
 *     its line;
 *   - Enter adds the frame that usually follows; Alt+← moves it back along
 *     the timeline; a drag from one frame to a later one writes a `->>`,
 *     one to an earlier is refused with why; the relation is picked and
 *     deleted; a frame deleted;
 *   - the palette's Event, last; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-eventmodeling-canvas.mts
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
        edges: Array<{ id: string; source: string; target: string; selected?: boolean }>;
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
    return { code: s.code, warning: s.warning, edges: s.edges.length };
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
const idOf = (page: Page, label: string) =>
  page.evaluate(
    (label) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === label)?.id ?? "",
    label,
  );
/** The frame named `label` (the first, if two are), by its id now. */
const frame = async (page: Page, label: string) =>
  page.locator(`.react-flow__node[data-id="${await idOf(page, label)}"]`);
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.data.label ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);
/** Drag from one frame's handle on the right to another's on the left. */
const connect = async (page: Page, from: string, to: string) => {
  const a = await frame(page, from);
  const b = await frame(page, to);
  await a.hover();
  const s = (await a.locator(".react-flow__handle.source").boundingBox())!;
  const t = (await b.locator(".react-flow__handle.target").boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 12 });
  await page.mouse.up();
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("eventmodeling");
  check("New… → Event model", await waitCode(page, /^eventmodeling\n/));
  await page.locator(".react-flow .em-frame").first().waitFor({ timeout: 20000 });
  check("its frames", (await page.locator(".react-flow .em-frame").count()) === 10);
  const lanes = await page.locator(".react-flow .em-lane-label").allTextContents();
  check(
    "its lanes, top to bottom",
    lanes.join("|") === "UI/Automation|Command/Read Model|Events",
    lanes.join("|"),
  );
  const screen = (await (await frame(page, "CartScreen")).boundingBox())!;
  const add = (await (await frame(page, "AddItem")).boundingBox())!;
  const added = (await (await frame(page, "ItemAdded")).boundingBox())!;
  check(
    "left to right, a lane each, as a staircase",
    screen.x < add.x && add.x < added.x && screen.y < add.y && add.y < added.y,
  );
  // Links are drawn once the nodes they join have been measured.
  await page
    .locator(".react-flow__edge")
    .nth(8)
    .waitFor({ state: "attached", timeout: 5000 })
    .catch(() => undefined);
  check(
    "the relations Mermaid draws from the order",
    (await page.locator(".react-flow__edge").count()) === 9,
    String(await page.locator(".react-flow__edge").count()),
  );
  check(
    "its data in the frame",
    ((await (await frame(page, "AddItem")).locator(".em-data").textContent()) ?? "").includes(
      '"sku": "A-1"',
    ),
  );
}

{
  console.log("A frame");
  await (await frame(page, "AddItem")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  check("picked, its name in the inspector", (await name.inputValue()) === "AddItem");
  await name.fill("add to basket");
  await name.blur();
  check(
    "renamed in its line, as one word",
    await waitCode(page, /\n {2}tf 02 cmd AddToBasket \{ "sku": "A-1", "qty": 1 \}\n/),
    await code(page),
  );
  await settle(page);
  check("and still picked", (await picked(page)) === "AddToBasket");
  const data = inspector(page).getByLabel("Data", { exact: true });
  await data.fill('"sku": "B-2"');
  await data.blur();
  check(
    "its data changed in its line",
    await waitCode(page, /\n {2}tf 02 cmd AddToBasket \{ "sku": "B-2" \}\n/),
    await code(page),
  );
  await settle(page);
  await (await frame(page, "Fulfilment")).click();
  await inspector(page)
    .getByLabel(/Reset frame/)
    .check();
  check(
    "made a reset frame",
    await waitCode(page, /\n {2}rf 08 pcr Fulfilment\n/),
    await code(page),
  );
  await settle(page);
  check(
    "and nothing leads into it from the order",
    (await state(page)).edges === 8,
    String((await state(page)).edges),
  );
}

{
  console.log("The timeline");
  await (await frame(page, "ItemAdded")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter: the read model that follows an event, after it",
    await waitCode(page, /tf 03 evt ItemAdded\n {2}tf 11 rmo NewReadModel\n {2}tf 04/),
    await code(page),
  );
  await settle(page);
  check("picked, to be named", (await picked(page)) === "NewReadModel");
  await page.keyboard.press("Alt+ArrowLeft");
  check(
    "Alt+←: back past the event",
    await waitCode(page, /tf 11 rmo NewReadModel\n {2}tf 03 evt ItemAdded\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check(
    "Delete: the frame gone",
    await waitCode(page, /^(?![\s\S]*NewReadModel)/),
    await code(page),
  );
  await settle(page);

  await connect(page, "CartScreen", "OrderPlaced");
  check(
    "a drag to a later frame: a ->> on it",
    await waitCode(page, /\n {2}tf 07 evt OrderPlaced ->> 01\n/),
    await code(page),
  );
  await settle(page);
  await connect(page, "OrderShipped", "CartItems");
  await settle(page);
  const s = await state(page);
  check(
    "one to an earlier frame refused, with why",
    !/CartItems ->>/.test(s.code) && /written before it/.test(s.warning ?? ""),
    s.warning ?? "",
  );
  const rel = page.locator(".react-flow__edge.react-flow__edge-emrel", {
    has: page.locator("path"),
  });
  const id = await page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .edges.find((e) => e.id.startsWith("em:"))?.id ?? "",
  );
  const line = page.locator(`.react-flow__edge[data-id="${id}"] .react-flow__edge-interaction`);
  // Near where it leaves the screen, above and left of where it arrives:
  // further along, it runs under the frames of the lane between.
  const box = (await line.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.06, box.y + box.height * 0.06);
  check(
    "the relation picked",
    await inspector(page)
      .getByRole("button", { name: "Delete relation" })
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false),
    String(await rel.count()),
  );
  await inspector(page).getByRole("button", { name: "Delete relation" }).click();
  check(
    "and deleted from its line",
    await waitCode(page, /\n {2}tf 07 evt OrderPlaced\n/),
    await code(page),
  );
  await settle(page);
  await (await frame(page, "OrderShipped")).click();
  await page.keyboard.press("Delete");
  check("a frame deleted", await waitCode(page, /^(?![\s\S]*OrderShipped)/), await code(page));
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 400, y: 20 } });
  await page.locator(".palette").getByRole("button", { name: "Event", exact: true }).click();
  check(
    "the palette's Event, last",
    await waitCode(page, /\n {2}tf 10 evt NewEvent\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*NewEvent)/), await code(page));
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
    svg.includes(">AddToBasket</text>") &&
      svg.includes(">UI/Automation</text>") &&
      svg.includes("stroke-dasharray:6 4"),
  );
}

await page.screenshot({ path: "e2e-out/eventmodeling-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("eventmodeling");
    await p.locator(".react-flow .em-frame").first().waitFor({ timeout: 20000 });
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
    await (await frame(p, "ItemAdded")).click();
    const one = await run();
    check(`a frame picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nevent models on the canvas behave as described");
process.exit(failed ? 1 : 0);
