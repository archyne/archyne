/**
 * Quadrant charts, edited on a plot beside Mermaid's drawing of them:
 *
 *   - New… → Quadrant chart opens one, drawn read-only, its points on the
 *     plot where Mermaid puts them;
 *   - a point dragged on the plot lands at the coordinates it was let go
 *     at, its line alone rewritten, and the drawing follows;
 *   - clicking an empty spot adds a point there; arrow keys nudge the
 *     focused point; Delete removes it;
 *   - coordinates, axes and quadrant names typed in the fields;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-quadrant.mts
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
      (text) => document.querySelector(".read-only-preview svg")?.textContent?.includes(text),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".quadrant-editor");
const point = (page: Page, name: string) =>
  editor(page).locator(".qd-point", { hasText: name }).first();
/** The plot's box, and where (x, y) in chart terms is on the page. */
const plotAt = async (page: Page, x: number, y: number) => {
  const box = (await editor(page).locator(".qd-plot").boundingBox())!;
  return { x: box.x + x * box.width, y: box.y + (1 - y) * box.height };
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("quadrantChart");
  check("New… → Quadrant chart", await waitCode(page, /^quadrantChart\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its points are on the plot", (await editor(page).locator(".qd-point").count()) === 4);
  const dot = (await point(page, "Offline sync").boundingBox())!;
  const want = await plotAt(page, 0.8, 0.85);
  check(
    "where their coordinates put them",
    Math.abs(dot.x + dot.width / 2 - want.x) < 3 &&
      Math.abs(dot.y + dot.height / 2 - want.y) < 3,
  );
  check("Mermaid draws it", await drawn(page, "Offline sync"));
}

{
  console.log("Dragged");
  const dot = (await point(page, "Dark mode").boundingBox())!;
  const to = await plotAt(page, 0.6, 0.4);
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  check(
    "lands where it was let go",
    await waitCode(page, /\n {2}Dark mode: \[0\.(59|6|61), 0\.(39|4|41)\]\n/),
    await code(page),
  );
  check("and nothing else moved", (await code(page)).includes("  Offline sync: [0.8, 0.85]\n"));
}

{
  console.log("From the keyboard");
  await point(page, "New icons").focus();
  await page.keyboard.press("ArrowRight");
  check("→ nudges it right", await waitCode(page, /New icons: \[0\.21, 0\.25\]/));
  await point(page, "New icons").focus();
  await page.keyboard.press("Shift+ArrowUp");
  check("Shift+↑ a bigger step up", await waitCode(page, /New icons: \[0\.21, 0\.35\]/));
  await point(page, "Rewrite").focus();
  await page.keyboard.press("Delete");
  check("Delete removes it", await waitCode(page, /^(?![\s\S]*Rewrite)/));
}

{
  console.log("Added on the plot");
  const at = await plotAt(page, 0.1, 0.9);
  await page.mouse.click(at.x, at.y);
  check(
    "clicking an empty spot adds a point there",
    await waitCode(page, /\n {2}New point: \[0\.(09|1|11), 0\.(89|9|91)\]\n/),
    await code(page),
  );
  const name = editor(page).getByLabel("Point", { exact: true }).last();
  await name.fill("Plugins (beta)");
  await name.blur();
  check(
    "named in the list, quoted for Mermaid",
    await waitCode(page, /\n {2}"Plugins \(beta\)": \[/),
  );
  const y = editor(page).getByLabel("y of Plugins (beta)");
  await y.fill("0,75");
  await y.blur();
  check(
    "a coordinate typed, decimal comma and all",
    await waitCode(page, /"Plugins \(beta\)": \[0\.\d+, 0\.75\]/),
  );
  check("and the drawing follows", await drawn(page, "Plugins (beta)"));
}

{
  console.log("Axes and quadrants");
  const right = editor(page).getByLabel("X axis, right");
  await right.fill("High effort: months");
  await right.blur();
  check(
    "an axis end, quoted",
    await waitCode(page, /x-axis Low effort --> "High effort: months"\n/),
  );
  const q2 = editor(page).getByLabel("Top left");
  await q2.fill("Quick wins");
  await q2.blur();
  check("a quadrant's name", await waitCode(page, /quadrant-2 Quick wins\n/));
  check(
    "shown on the plot",
    (await editor(page).locator(".qd-cell-2").textContent()) === "Quick wins",
  );
  check("and drawn", await drawn(page, "Quick wins"));
}

await page.screenshot({ path: "e2e-out/quadrant-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("quadrantChart");
    await editor(p).waitFor({ timeout: 20000 });
    await point(p, "Dark mode").focus();
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".quadrant-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the plot and fields, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nquadrant charts behave as described");
process.exit(failed ? 1 : 0);
