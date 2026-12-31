/**
 * Use case diagrams on the canvas:
 *
 *   - New… → Use case diagram draws actors as figures, use cases as
 *     ellipses inside their system boundary, every relationship, the
 *     include dashed with its keyword;
 *   - a use case picked: renamed where its name is written, boxed;
 *   - an actor added from the palette, related to a use case by dragging;
 *   - a relationship picked: labelled, its head changed; an include made an
 *     extend — only what Mermaid takes between its ends is offered;
 *   - an actor deleted with its relationships, its neighbour kept;
 *   - a node dragged: only its place written; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-usecase-canvas.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

type Store = {
  getState(): {
    code: string;
    nodes: Array<{ id: string; selected?: boolean }>;
    edges: Array<{ id: string; source: string; target: string }>;
    selectOnly(id: string, t: "node" | "edge"): void;
  };
};
type TestWindow = {
  __graphTest: {
    ready(): boolean;
    exportWith(o: Record<string, unknown>): Promise<string>;
    store: Store;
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
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);
/** The relationship from `source` to `target` picked, through the store. */
const pickLink = (page: Page, source: string, target: string) =>
  page.evaluate(
    ([source, target]) => {
      const store = (window as unknown as TestWindow).__graphTest.store.getState();
      const link = store.edges.find((e) => e.source === source && e.target === target);
      if (link) store.selectOnly(link.id, "edge");
    },
    [source, target],
  );

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("usecase");
  check("New… → Use case diagram", await waitCode(page, /^usecase-beta\n/));
  await node(page, "Browse").waitFor({ timeout: 20000 });
  await page.locator(".react-flow .uc-case").nth(2).waitFor({ timeout: 10000 });
  check("its actors as figures", (await page.locator(".react-flow .uc-actor").count()) === 2);
  check("its use cases", (await page.locator(".react-flow .uc-case").count()) === 3);
  check("its system boundary", (await page.locator(".react-flow .group-node").count()) === 1);
  await page.locator(".react-flow__edge").nth(3).waitFor({ timeout: 10000 });
  check("its relationships", (await page.locator(".react-flow__edge").count()) === 4);
  check(
    "the include with its keyword",
    (await page.locator(".react-flow", { hasText: "«include»" }).count()) === 1,
  );
  const shop = (await node(page, "shop").boundingBox())!;
  const buy = (await node(page, "Buy").boundingBox())!;
  check("its use cases inside the boundary", buy.x > shop.x && buy.y > shop.y);
}

{
  console.log("A use case");
  await node(page, "Browse").click();
  const name = inspector(page).getByLabel("Alias", { exact: true });
  check(
    "picked, its name in the inspector",
    (await name.inputValue()) === "Browse the catalogue",
  );
  await name.fill("Search");
  await name.blur();
  check(
    "renamed where it is written",
    await waitCode(page, /\n {4}Browse\(Search\)\n/),
    await code(page),
  );
  await settle(page);
  await inspector(page).getByLabel("Shape").selectOption("rect");
  check("boxed", await waitCode(page, /\n {4}Browse\[Search\]\n/), await code(page));
}

{
  console.log("A new actor, related by dragging");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
  await page.locator(".palette").getByRole("button", { name: "Actor", exact: true }).click();
  check("added", await waitCode(page, /\n {2}actor actor1\(Actor\)\n/), await code(page));
  await settle(page);
  const from = node(page, "actor1").locator(".react-flow__handle-right");
  const to = node(page, "Buy").locator(".react-flow__handle-left");
  await node(page, "actor1").hover();
  const a = (await from.boundingBox())!;
  await node(page, "Buy").hover();
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  check(
    "related to a use case",
    await waitCode(page, /\n {2}actor1 --> Buy\n/),
    await code(page),
  );
}

{
  console.log("A relationship");
  await settle(page);
  await pickLink(page, "Customer", "Browse");
  const label = inspector(page).getByLabel("Label", { exact: true });
  await label.fill("searches");
  await label.blur();
  check(
    "labelled",
    await waitCode(page, /\n {2}Customer -- "searches" --> Browse\n/),
    await code(page),
  );
  await settle(page);
  await inspector(page).getByLabel("Arrowhead").selectOption({ label: "None" });
  check(
    "its head taken off",
    await waitCode(page, /\n {2}Customer -- "searches" -- Browse\n/),
    await code(page),
  );
  await settle(page);
  check(
    "between an actor and a use case, no include offered",
    (await inspector(page).getByLabel("Relationship").locator("option").allTextContents()).join(
      ",",
    ) === "Association",
  );
  await pickLink(page, "Buy", "Pay");
  await inspector(page).getByLabel("Relationship").selectOption("extend");
  check(
    "an include made an extend",
    await waitCode(page, /\n {2}Buy \.\.>:extend Pay\n/),
    await code(page),
  );
}

{
  console.log("Deleting, dragging, undo, export");
  await settle(page);
  await node(page, "Clerk").click();
  await page.keyboard.press("Delete");
  check(
    "an actor deleted with its relationships, its neighbour kept",
    await waitCode(
      page,
      /\n {2}actor Customer\n(?![\s\S]*Clerk)[\s\S]*actor actor1\(Actor\)\n {2}actor1 --> Buy\n/,
    ),
    await code(page),
  );
  await settle(page);
  const before = (await code(page)).replace(/%% graph:.*\n?/g, "");
  const box = (await node(page, "Pay").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 80, { steps: 8 });
  await page.mouse.up();
  await settle(page);
  const after = (await code(page)).replace(/%% graph:.*\n?/g, "");
  check(
    "a node dragged: only its place written",
    (await waitCode(page, /%% graph:positions/)) && after === before,
    `${JSON.stringify(before.slice(-60))} vs ${JSON.stringify(after.slice(-60))}`,
  );
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /Clerk/), await code(page));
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
    ["Customer", "Browse", "Buy", "Pay", "shop"].every((id) =>
      svg.includes(`data-id="${id}"`),
    ) && svg.includes("«"),
  );
}

await page.screenshot({ path: "e2e-out/usecase-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("usecase");
    await node(p, "Browse").waitFor({ timeout: 20000 });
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
    await node(p, "Browse").click();
    const picked = await run();
    check(`a use case picked, ${theme}`, picked.length === 0, picked.join(", "));
    await pickLink(p, "Buy", "Pay");
    const link = await run();
    check(`a relationship picked, ${theme}`, link.length === 0, link.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nuse case diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
