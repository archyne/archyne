/**
 * Sankey diagrams on the canvas:
 *
 *   - New… → Sankey diagram draws its nodes as bars and its flows as bands,
 *     laid out from the flows, with the flows as a table beside it;
 *   - a bar picked: renamed — every flow follows, the comments stay, and it
 *     stays picked — and its flows' amounts set; Enter adds a node it feeds;
 *   - a band picked: its amount set; an end moved so it would loop, refused;
 *     deleted;
 *   - a flow dragged from one bar to another; the palette's Flow;
 *   - undone like any other edit;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-sankey-canvas.mts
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
    store: {
      getState(): {
        code: string;
        warning: string | null;
        nodes: Array<{ id: string; data: { label: string } }>;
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
/** The canvas id of the node called `name`. */
const idOf = (page: Page, name: string) =>
  page.evaluate(
    (name) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === name)?.id ?? "",
    name,
  );
const bar = async (page: Page, name: string) =>
  page.locator(`.react-flow__node[data-id="${await idOf(page, name)}"]`);
const inspector = (page: Page) => page.locator(".inspector").first();

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("sankey");
  check("New… → Sankey diagram", await waitCode(page, /^sankey-beta\n/));
  await page.locator(".react-flow .skc-flow").first().waitFor({ timeout: 20000 });
  check("its nodes as bars", (await page.locator(".react-flow .skc-node").count()) === 7);
  check("its flows as bands", (await page.locator(".react-flow .skc-flow").count()) === 6);
  const solar = (await (await bar(page, "Solar")).boundingBox())!;
  const grid = (await (await bar(page, "Grid")).boundingBox())!;
  const homes = (await (await bar(page, "Homes")).boundingBox())!;
  check(
    "sources, then the grid, then the ends",
    solar.x < grid.x && grid.x < homes.x,
    `${solar.x} ${grid.x} ${homes.x}`,
  );
  check("the grid as tall as all it carries", grid.height > solar.height * 2);
  check(
    "with the flows as a table beside it",
    await page
      .locator(".sankey-editor")
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false),
  );
}

{
  console.log("A bar");
  await (await bar(page, "Grid")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  check("picked, its name in the inspector", (await name.inputValue()) === "Grid");
  await name.fill("National grid");
  await name.blur();
  check(
    "renamed in every flow, the comment kept",
    await waitCode(
      page,
      /%% source,target,value\nSolar,National grid,40\nWind,National grid,25\nGas,National grid,35\nNational grid,Homes,45\n/,
    ),
    await code(page),
  );
  await page.waitForTimeout(300);
  check(
    "and still picked",
    (await inspector(page).getByLabel("Name", { exact: true }).inputValue()) ===
      "National grid",
  );
  const toHomes = inspector(page).getByLabel("To Homes");
  await toHomes.fill("50");
  await toHomes.blur();
  check("a flow's amount set from the bar", await waitCode(page, /National grid,Homes,50\n/));
  await page.waitForTimeout(300);
  await (await bar(page, "National grid")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter adds a node it feeds",
    await waitCode(page, /National grid,New node,10\n$/),
    await code(page),
  );
}

{
  console.log("A band");
  // Solar's band, by its middle.
  const band = page.locator(".react-flow .skc-flow").first();
  await band.locator(".skc-band").click();
  const amount = inspector(page).getByLabel("Amount");
  check("picked, its amount in the inspector", (await amount.inputValue()) === "40");
  await amount.fill("30");
  await amount.blur();
  check("its amount set", await waitCode(page, /\nSolar,National grid,30\n/), await code(page));
  await page.waitForTimeout(300);
  const before = await code(page);
  await inspector(page).getByLabel("From").selectOption({ label: "Homes" });
  await page.waitForTimeout(300);
  check(
    "moved to come back round: refused",
    (await code(page)) === before &&
      /come back round/.test(
        (await page.evaluate(
          () => (window as unknown as TestWindow).__graphTest.store.getState().warning,
        )) ?? "",
      ),
  );
  await inspector(page).getByRole("button", { name: "Delete flow" }).click();
  check("deleted", await waitCode(page, /^(?![\s\S]*Solar,)/), await code(page));
}

{
  console.log("New flows");
  const from = (await bar(page, "Losses")).locator(".react-flow__handle-right");
  const to = (await bar(page, "Industry")).locator(".react-flow__handle-left");
  await (await bar(page, "Losses")).hover();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  check(
    "dragged from bar to bar",
    await waitCode(page, /\nLosses,Industry,10\n/),
    await code(page),
  );
  // On the empty canvas, to pick nothing. Inside it: 900 across was past its
  // right edge, on the code panel.
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 10 } });
  await page.getByRole("button", { name: "Flow", exact: true }).click();
  check(
    "the palette's Flow: a node fed by the last",
    await waitCode(page, /New node 2,10\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New node 2)/), await code(page));
}

await page.screenshot({ path: "e2e-out/sankey-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("sankey");
    await p.locator(".react-flow .skc-flow").first().waitFor({ timeout: 20000 });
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
    await (await bar(p, "Grid")).click();
    const node = await run();
    check(`a bar picked, ${theme}`, node.length === 0, node.join(", "));
    await p.locator(".react-flow .skc-flow").first().locator(".skc-band").click();
    const flow = await run();
    check(`a band picked, ${theme}`, flow.length === 0, flow.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nsankey diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
