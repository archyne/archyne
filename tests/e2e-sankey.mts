/**
 * Sankey diagrams' flows and nodes, edited as a table — in the inspector
 * when nothing on the canvas is picked (see e2e-sankey-canvas for the canvas):
 *
 *   - New… → Sankey diagram opens one, drawn on the canvas, its flows listed
 *     and each node with what flows in and out;
 *   - a flow's amount or ends change its line and nothing else, and the
 *     drawing follows; a node renamed once is renamed in every flow;
 *   - a flow that loops back is named before Mermaid fails on it, marked on
 *     the canvas, and the warning goes when the loop does;
 *   - flows added, moved, deleted, and replaced by pasted rows;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-sankey.mts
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
  __graphTest: { ready(): boolean; store: { getState(): { code: string } } };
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
const drawn = (page: Page, text: string) =>
  page
    .waitForFunction(
      (text) =>
        [...document.querySelectorAll(".react-flow .skc-name")].some(
          (n) => n.textContent === text,
        ),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".sankey-editor");
const totals = (page: Page, name: string) =>
  editor(page)
    .locator(".sk-node", { has: page.getByLabel(`Name of ${name}`, { exact: true }) })
    .locator(".sk-totals")
    .textContent();

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("sankey");
  check("New… → Sankey diagram", await waitCode(page, /^sankey-beta\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its flows are listed", (await editor(page).locator("tbody tr").count()) === 6);
  check("each node once", (await editor(page).locator(".sk-node").count()) === 7);
  check("with what flows in and out", (await totals(page, "Grid")) === "in 100 · out 100");
  check("the canvas draws it", await drawn(page, "Industry"));
}

{
  console.log("Editing");
  const amount = editor(page).getByLabel("Amount of Grid → Losses");
  await amount.fill("10");
  await amount.blur();
  check("an amount changes its line", await waitCode(page, /\nGrid,Losses,10\n/));
  check("and nothing else", (await code(page)).includes("\nSolar,Grid,40\nWind,Grid,25\n"));
  check(
    "a node that no longer balances says by how much",
    (await totals(page, "Grid")) === "in 100 · out 95 (5 unaccounted)",
    String(await totals(page, "Grid")),
  );
  const grid = editor(page).getByLabel("Name of Grid", { exact: true });
  await grid.fill("National grid, UK");
  await grid.blur();
  check(
    "a node renamed in every flow, quoted for CSV",
    await waitCode(
      page,
      /Solar,"National grid, UK",40\n[\s\S]*"National grid, UK",Losses,10\n$/,
    ),
    await code(page),
  );
  check("the drawing follows", await drawn(page, "National grid, UK"));
}

{
  console.log("A loop");
  const to = editor(page).getByLabel("Flow 6, to");
  await to.fill("Solar");
  await to.blur();
  await editor(page).locator(".sk-warning").waitFor({ timeout: 10000 });
  check(
    "is named before Mermaid fails on it",
    (await editor(page).locator(".sk-warning li").allTextContents()).join("|") ===
      "Solar → National grid, UK|National grid, UK → Solar",
    (await editor(page).locator(".sk-warning li").allTextContents()).join("|"),
  );
  check(
    "and the canvas marks the flows that loop",
    await page
      .waitForFunction(
        () => document.querySelectorAll(".react-flow .skc-flow.looped").length === 2,
        undefined,
        {
          timeout: 15000,
        },
      )
      .then(() => true)
      .catch(() => false),
  );
  await page.keyboard.press("Control+z");
  check(
    "undone, the warning goes",
    await editor(page)
      .locator(".sk-warning")
      .waitFor({ state: "detached", timeout: 10000 })
      .then(() => true)
      .catch(() => false),
  );
}

{
  console.log("The list");
  await editor(page).getByRole("button", { name: "Add flow" }).click();
  check(
    "a flow onward from where the last one went",
    await waitCode(page, /\nLosses,New node,10\n$/),
    await code(page),
  );
  await editor(page).getByRole("button", { name: "Move Losses → New node up" }).click();
  check("moved up", await waitCode(page, /\nLosses,New node,10\n[^\n]*Losses,10\n$/));
  await editor(page).getByRole("button", { name: "Delete Losses → New node" }).click();
  check("and deleted", await waitCode(page, /^(?![\s\S]*New node)/));
  await editor(page).getByRole("button", { name: "Paste data…" }).click();
  await editor(page)
    .getByLabel("Rows from a spreadsheet or CSV")
    .fill("From\tTo\tAmount\nCoal\tPower\t30\nPower\tHomes\t22,5\n");
  check(
    "pasted rows are counted",
    (await editor(page).locator(".sk-paste .sk-hint").textContent())!.startsWith("2 flows"),
  );
  await editor(page).getByRole("button", { name: "Replace flows" }).click();
  check(
    "and replace every flow, the heading row left out",
    await waitCode(page, /%% source,target,value\nCoal,Power,30\nPower,Homes,22\.5\n$/),
    await code(page),
  );
  check("the drawing follows", await drawn(page, "Coal"));
}

await page.screenshot({ path: "e2e-out/sankey-e2e.png" });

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
    // With a loop, so the warning is audited too.
    await p.goto(`${BASE}/?code=${encodeURIComponent("sankey-beta\nA,B,10\nB,A,2\nB,C,8\n")}`);
    await editor(p).locator(".sk-warning").waitFor({ timeout: 20000 });
    await editor(p).getByRole("button", { name: "Paste data…" }).click();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".sankey-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the flows and nodes, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nsankey diagrams behave as described");
process.exit(failed ? 1 : 0);
