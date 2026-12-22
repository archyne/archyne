/**
 * Radar charts on the canvas:
 *
 *   - New… → Radar chart draws the rings, axes, title and legend, a shape
 *     per curve and a point per value;
 *   - a point picked: given another value, its axis renamed;
 *   - a point dragged out along its axis: a bigger value;
 *   - Enter adds an axis after it, Alt+→ moves it, Delete removes it;
 *   - a curve picked by its area: renamed, deleted;
 *   - the palette's Curve; undone; the table with nothing picked; exported;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-radar-canvas.mts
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
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const middle = async (page: Page, id: string) => {
  const b = (await node(page, id).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.id ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("radar");
  check("New… → Radar chart", await waitCode(page, /^radar-beta\n/));
  await page.locator(".react-flow .rdc-shape").first().waitFor({ timeout: 20000 });
  check("a shape per curve", (await page.locator(".react-flow .rdc-shape").count()) === 2);
  check("a point per value", (await page.locator(".react-flow .rdc-point").count()) === 10);
  const text = (await page.locator(".react-flow .rdc-picture").textContent()) ?? "";
  check(
    "the rings, axes, title and legend behind",
    ["Two laptops compared", "Speed", "Lightness", "Model A"].every((s) => text.includes(s)),
    text,
  );
}

{
  console.log("A point");
  await node(page, "rd0-0").click();
  check("picked", (await picked(page)) === "rd0-0");
  const value = inspector(page).getByLabel("Model A on Speed");
  await value.fill("7");
  await value.blur();
  check(
    "a new value",
    await waitCode(page, /curve a\["Model A"\]\{7, 6, 9, 5, 4\}/),
    await code(page),
  );
  await settle(page);
  const axis = inspector(page).getByLabel("Axis", { exact: true });
  await axis.fill("Pace");
  await axis.blur();
  check(
    "its axis renamed",
    await waitCode(page, /axis speed\["Pace"\], battery/),
    await code(page),
  );
  await settle(page);
  // Model B on Screen (6 of 10), out along its axis.
  const from = await middle(page, "rd1-2");
  const centre = await middle(page, "rd-picture");
  const dx = from.x - centre.x;
  const dy = from.y - centre.y;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx * 0.2, from.y + dy * 0.2, { steps: 6 });
  await page.mouse.move(from.x + dx * 0.4, from.y + dy * 0.4, { steps: 6 });
  await page.mouse.up();
  await settle(page);
  const screen = Number(/curve b\["Model B"\]\{6, 9, (\d+)/.exec(await code(page))?.[1]);
  check("dragged out along its axis: a bigger value", screen > 6, await code(page));

  await node(page, "rd0-0").click();
  await page.keyboard.press("Enter");
  check(
    "Enter: an axis after it",
    await waitCode(page, /axis speed\["Pace"\], new_axis\["New axis"\], battery/),
    await code(page),
  );
  await settle(page);
  check("its point picked", (await picked(page)) === "rd0-1");
  await page.keyboard.press("Alt+ArrowRight");
  check(
    "Alt+→: one round",
    await waitCode(page, /battery\["Battery"\], new_axis\["New axis"\]\n/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check(
    "Delete: the axis gone, in every curve",
    await waitCode(page, /^(?![\s\S]*new_axis)[\s\S]*\{7, 6, 9, 5, 4\}/),
    await code(page),
  );
}

{
  console.log("A curve");
  await settle(page);
  // Where Model A reaches past Model B: on Screen, 9 to Model B's 8 now.
  const a = await middle(page, "rd0-2");
  const centre = await middle(page, "rd-picture");
  await page.mouse.click(
    centre.x + (a.x - centre.x) * 0.96,
    centre.y + (a.y - centre.y) * 0.96,
  );
  check("picked by its area", (await picked(page)) === "rdc0", String(await picked(page)));
  const name = inspector(page).getByLabel("Curve", { exact: true });
  await name.fill("Model C");
  await name.blur();
  check("renamed", await waitCode(page, /curve a\["Model C"\]/), await code(page));
  await settle(page);
  await page.keyboard.press("Delete");
  check(
    "Delete: the curve gone",
    await waitCode(page, /^(?![\s\S]*Model C)/),
    await code(page),
  );
}

{
  console.log("The palette, undo, the table, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 10 } });
  check("the table with nothing picked", await page.locator(".radar-editor").isVisible());
  await page.locator(".palette").getByRole("button", { name: "Curve", exact: true }).click();
  check(
    "the palette's Curve",
    await waitCode(page, /curve new_curve\["New curve"\]\{0, 0, 0, 0, 0\}/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*new_curve)/), await code(page));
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
    svg.includes(">Pace</text>") && svg.includes(">Model B</text>"),
    svg.slice(0, 200),
  );
}

await page.screenshot({ path: "e2e-out/radar-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("radar");
    await p.locator(".react-flow .rdc-shape").first().waitFor({ timeout: 20000 });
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
    await node(p, "rd1-3").click();
    const one = await run();
    check(`a point picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nradar charts on the canvas behave as described");
process.exit(failed ? 1 : 0);
