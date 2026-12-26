/**
 * Wardley maps on the canvas:
 *
 *   - New… → Wardley map draws each component where its line says, anchors,
 *     the links between them, an evolve arrow and a note;
 *   - a component dragged to another place on the map has its coordinates
 *     rewritten; renamed, it is renamed in every link;
 *   - a drag from one component to another links them; a link picked is
 *     made dashed and deleted; Enter adds what the picked one needs;
 *   - a component deleted takes its links;
 *   - the palette's Note; undone; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-wardley-canvas.mts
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
        edges: Array<{ id: string; selected?: boolean }>;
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
const node = async (page: Page, label: string) => {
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
const middle = async (page: Page, label: string) => {
  const b = (await (await node(page, label)).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("wardley");
  check("New… → Wardley map", await waitCode(page, /^wardley-beta\n/));
  await page.locator(".react-flow .wlc-node").first().waitFor({ timeout: 20000 });
  check(
    "its components and anchors",
    (await page.locator(".react-flow .wlc-node").count()) === 9,
  );
  // Links are drawn once the nodes they join have been measured.
  await page
    .locator(".react-flow__edge")
    .nth(7)
    .waitFor({ state: "attached", timeout: 5000 })
    .catch(() => undefined);
  check("its links", (await page.locator(".react-flow__edge").count()) === 8);
  check("its note", (await page.locator(".react-flow .wlc-note").count()) === 1);
  const cup = await middle(page, "Cup of Tea");
  const power = await middle(page, "Power");
  const kettle = await middle(page, "Kettle");
  check("visible things up, evolved things right", cup.y < power.y && kettle.x < power.x);
  const stages = await page.locator(".react-flow .wlc-map text").allTextContents();
  check(
    "the stages along the bottom",
    stages.includes("Genesis") && stages.includes("Commodity"),
  );
}

{
  console.log("Moving and renaming");
  const from = await middle(page, "Tea");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 120, from.y + 60, { steps: 12 });
  await page.mouse.up();
  check(
    "dragged: its coordinates rewritten",
    await waitCode(page, /\n {2}component Tea \[0\.[0-7]\d, 0\.[0-7]\d\]\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "Kettle")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  await name.fill("Boiler");
  await name.blur();
  check(
    "renamed in its line and every link",
    await waitCode(
      page,
      /component Boiler \[[\s\S]*Hot Water -> Boiler\n {2}Boiler -> Power\n[\s\S]*evolve Boiler/,
    ),
    await code(page),
  );
  await settle(page);
  check("and still picked", (await picked(page)) === "Boiler");
}

{
  console.log("Links");
  const a = await node(page, "Business");
  await a.hover();
  const s = (await a.locator(".react-flow__handle").boundingBox())!;
  const t = await middle(page, "Power");
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x, t.y, { steps: 12 });
  await page.mouse.up();
  check(
    "a drag between two: a link",
    await waitCode(page, /\n {2}Business -> Power\n/),
    await code(page),
  );
  await settle(page);
  const id = await page.evaluate(() => {
    const s = (window as unknown as TestWindow).__graphTest.store.getState();
    return s.edges.at(-1)?.id ?? "";
  });
  const box = (await page
    .locator(`.react-flow__edge[data-id="${id}"] .react-flow__edge-interaction`)
    .boundingBox())!;
  // Near where it leaves Business, clear of the other links further down.
  const near = { x: box.x + box.width * 0.12, y: box.y + box.height * 0.12 };
  await page.mouse.click(near.x, near.y);
  await inspector(page).getByLabel("Dashed").check();
  check(
    "picked and made dashed",
    await waitCode(page, /\n {2}Business -\.-> Power\n/),
    await code(page),
  );
  await settle(page);
  check("still picked", await inspector(page).getByLabel("Dashed").isChecked());
  await inspector(page).getByRole("button", { name: "Delete link" }).click();
  check(
    "and deleted",
    await waitCode(page, /^(?![\s\S]*Business -\.-> Power)/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "Cup")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter: what it needs, below it and linked",
    await waitCode(
      page,
      /component New component \[0\.58, 0\.78\][\s\S]*Cup -> New component\n/,
    ),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "New component");
  await page.keyboard.press("Delete");
  check(
    "deleted, with its link",
    await waitCode(page, /^(?![\s\S]*New component)/),
    await code(page),
  );
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 600, y: 20 } });
  await page.locator(".palette").getByRole("button", { name: "Note", exact: true }).click();
  check(
    "the palette's Note",
    await waitCode(page, /\n {2}note "New note" \[0\.20, 0\.20\]\n/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*New note)/), await code(page));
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
    svg.includes(">Boiler</text>") &&
      svg.includes(">Genesis</text>") &&
      svg.includes("stroke-width:6"),
  );
}

await page.screenshot({ path: "e2e-out/wardley-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("wardley");
    await p.locator(".react-flow .wlc-node").first().waitFor({ timeout: 20000 });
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
    await (await node(p, "Kettle")).click();
    const one = await run();
    check(`a component picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nWardley maps on the canvas behave as described");
process.exit(failed ? 1 : 0);
