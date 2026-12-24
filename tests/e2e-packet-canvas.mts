/**
 * Packet diagrams on the canvas:
 *
 *   - New… → Packet diagram draws each field as wide as its bits, in rows
 *     of 32, its first and last bit over it;
 *   - a field picked: renamed, made wider — the fields after it follow;
 *   - Enter adds a field after it; Alt+← moves it along the packet; Delete;
 *   - the palette's Field; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-packet-canvas.mts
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
const field = async (page: Page, label: string) => {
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
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("packet");
  check("New… → Packet diagram", await waitCode(page, /^packet-beta\n/));
  await page.locator(".react-flow .pkc-block").first().waitFor({ timeout: 20000 });
  check("a box per field", (await page.locator(".react-flow .pkc-block").count()) === 5);
  const src = (await (await field(page, "Source port")).boundingBox())!;
  const dst = (await (await field(page, "Destination port")).boundingBox())!;
  const len = (await (await field(page, "Length")).boundingBox())!;
  check(
    "side by side in a row, the next row under",
    dst.x > src.x && Math.abs(dst.y - src.y) < 1 && len.y > src.y,
  );
  const bits = await (await field(page, "Destination port")).locator(".pkc-bits").textContent();
  check("its bits over it", bits === "1631", bits ?? "");
}

{
  console.log("A field");
  await (await field(page, "Length")).click();
  const name = inspector(page).getByLabel("Field", { exact: true });
  await name.fill("Size");
  await name.blur();
  check("renamed in its line", await waitCode(page, /\n {2}32-47: "Size"\n/), await code(page));
  await settle(page);
  const width = inspector(page).getByLabel("Bits wide");
  await width.fill("8");
  await width.blur();
  check(
    "narrower, the fields after it following",
    await waitCode(page, /32-39: "Size"\n {2}40-55: "Checksum"\n {2}56-87: "Data"\n/),
    await code(page),
  );
  await settle(page);
  check("and still picked", (await picked(page)) === "Size");
  await page.keyboard.press("Enter");
  check(
    "Enter: a field after it",
    await waitCode(page, /"Size"\n {2}40-47: "New field"\n {2}48-63: "Checksum"/),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "New field");
  await page.keyboard.press("Alt+ArrowLeft");
  check(
    "Alt+←: before the one before it",
    await waitCode(page, /32-39: "New field"\n {2}40-47: "Size"/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check(
    "Delete: gone, the bits closing up",
    await waitCode(page, /32-39: "Size"\n {2}40-55: "Checksum"/),
    await code(page),
  );
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 20 } });
  check("the field list with nothing picked", await page.locator(".packet-editor").isVisible());
  await page.locator(".palette").getByRole("button", { name: "Field", exact: true }).click();
  check(
    "the palette's Field, last",
    await waitCode(page, /"Data"\n {2}88-95: "New field"\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New field)/), await code(page));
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
    svg.includes(">Size</text>") && svg.includes(">UDP header</text>"),
  );
}

await page.screenshot({ path: "e2e-out/packet-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("packet");
    await p.locator(".react-flow .pkc-block").first().waitFor({ timeout: 20000 });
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
    await (await field(p, "Length")).click();
    const one = await run();
    check(`a field picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\npacket diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
