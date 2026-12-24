/**
 * Venn diagrams on the canvas:
 *
 *   - New… → Venn diagram draws a circle per set, as big as its size, and
 *     each written overlap's label where the circles cross;
 *   - a set picked: relabelled, given another size — the circles follow;
 *   - a drag from one set to another writes their union; a union deleted;
 *     a set deleted takes the unions naming it;
 *   - the palette's Set; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-venn-canvas.mts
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
const area = async (page: Page, label: string) => {
  const id = await page.evaluate(
    (label) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === label)?.id ?? "",
    label,
  );
  return page.locator(`.react-flow__node[data-id="${id}"]`);
};
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);
/** Click a set where nothing is drawn over it: the far side from its neighbours. */
const pickSet = async (page: Page, label: string, side: "left" | "right") => {
  const b = (await (await area(page, label)).boundingBox())!;
  await page.mouse.click(
    side === "left" ? b.x + b.width * 0.12 : b.x + b.width * 0.88,
    b.y + b.height / 2,
  );
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("venn");
  check("New… → Venn diagram", await waitCode(page, /^venn-beta\n/));
  await page.locator(".react-flow .vnc-set").first().waitFor({ timeout: 20000 });
  check("a circle per set", (await page.locator(".react-flow .vnc-set").count()) === 3);
  check("a label per overlap", (await page.locator(".react-flow .vnc-union").count()) === 2);
  const code1 = (await (await area(page, "Code")).boundingBox())!;
  const ops = (await (await area(page, "Operations")).boundingBox())!;
  check("as big as its size", code1.width > ops.width);
}

{
  console.log("A set");
  await pickSet(page, "Operations", "left");
  const label = inspector(page).getByLabel("Label", { exact: true });
  check("picked", (await label.inputValue()) === "Operations");
  await label.fill("Ops team");
  await label.blur();
  check(
    "relabelled in its line",
    await waitCode(page, /\n {2}set Ops \["Ops team"\]: 15\n/),
    await code(page),
  );
  await settle(page);
  const before = (await (await area(page, "Ops team")).boundingBox())!.width;
  await pickSet(page, "Ops team", "left");
  const size = inspector(page).getByLabel("Size", { exact: true });
  await size.fill("40");
  await size.blur();
  check("a new size", await waitCode(page, /set Ops \["Ops team"\]: 40\n/), await code(page));
  await settle(page);
  check(
    "and its circle grows",
    (await (await area(page, "Ops team")).boundingBox())!.width > before,
  );
}

{
  console.log("Unions");
  const design = await area(page, "Design");
  await design.hover();
  const h = (await design.locator(".react-flow__handle").boundingBox())!;
  const ops = (await (await area(page, "Ops team")).boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(ops.x + ops.width * 0.15, ops.y + ops.height / 2, { steps: 12 });
  await page.mouse.up();
  check(
    "a drag between two sets: their union",
    await waitCode(page, /\n {2}union Design,Ops\n/),
    await code(page),
  );
  await settle(page);
  await (await area(page, "Platform")).click();
  await page.keyboard.press("Delete");
  check("a union deleted", await waitCode(page, /^(?![\s\S]*Platform)/), await code(page));
  await settle(page);
  // By its name, which venn.js puts where it is alone.
  await (await area(page, "Design")).locator(".vnc-label").click();
  await page.keyboard.press("Delete");
  check(
    "a set deleted, with its unions",
    await waitCode(page, /^(?![\s\S]*(set Design|Front-end|union Design))/),
    await code(page),
  );
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 20 } });
  await page.locator(".palette").getByRole("button", { name: "Set", exact: true }).click();
  check("the palette's Set", await waitCode(page, /\n {2}set Set1\n/), await code(page));
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*Set1)/), await code(page));
  const url = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "dark",
    }),
  );
  const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
  check("exported as drawn", svg.includes(">Ops team</text>") && svg.includes("<circle "));
}

await page.screenshot({ path: "e2e-out/venn-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("venn");
    await p.locator(".react-flow .vnc-set").first().waitFor({ timeout: 20000 });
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
    await (await area(p, "Front-end")).click();
    const one = await run();
    check(`a union picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nVenn diagrams on the canvas behave as described");
process.exit(failed ? 1 : 0);
